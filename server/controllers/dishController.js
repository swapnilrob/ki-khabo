import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Dish from "../models/Dish.js";
import Restaurant from "../models/Restaurant.js";
import Review from "../models/Review.js";
import Order from "../models/Order.js";
import { describeDietaryFit } from "../utils/applyDietaryFilter.js";
import { getRemainingCalories } from "../utils/dailyIntakeSummary.js";
import { checkImageUrl, replaceImage, deleteImages } from "../utils/images.js";

// Guard against invalid ObjectIds — without this Mongoose throws a CastError
// that the shared error middleware turns into an ugly 500.
const assertValidId = (id, res, label = "id") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error(`Invalid ${label}`);
  }
};

// Consistent shape for every dish we send to the client
const publicDish = (d) => ({
  id: d._id,
  restaurant: d.restaurant,
  name: d.name,
  description: d.description,
  price: d.price,
  category: d.category,
  imageUrl: d.imageUrl,
  dietaryTags: d.dietaryTags,
  allergens: d.allergens,
  nutrition: d.nutrition,
  nutritionVerified: d.nutritionVerified,
  isAvailable: d.isAvailable,
  averageRating: d.averageRating,
  totalReviews: d.totalReviews,
  createdAt: d.createdAt,
});

// Finds the logged-in owner's restaurant, or throws.
const getOwnedRestaurant = async (userId, res) => {
  const restaurant = await Restaurant.findOne({ owner: userId });
  if (!restaurant) {
    res.status(404);
    throw new Error("No restaurant registered for this account");
  }
  return restaurant;
};

// ─────────────────────────────────────────────────────────────
// PUBLIC
// ─────────────────────────────────────────────────────────────

// @desc   Full restaurant profile + its menu (the M1-2 profile page)
// @route  GET /api/dishes/restaurant/:restaurantId
// @access Public
export const getRestaurantProfile = asyncHandler(async (req, res) => {
  const { restaurantId } = req.params;
  assertValidId(restaurantId, res, "restaurant id");

  const restaurant = await Restaurant.findOne({
    _id: restaurantId,
    status: "approved",
    isActive: true,
  }).select("-tradeLicenseNo -rejectionReason -reviewedBy -reviewedAt");

  if (!restaurant) {
    res.status(404);
    throw new Error("Restaurant not found or not yet approved");
  }

  const allDishes = await Dish.find({
    restaurant: restaurantId,
    isAvailable: true,
  }).sort({ category: 1, name: 1 });

  // M1-3 — nothing is hidden. Each dish says how it fits the logged-in
  // user (allergens they flagged, diets it isn't tagged for) so the page can
  // warn instead of silently dropping dishes. req.user is only set when
  // optionalAuth found a valid token; guests get dietary: null.
  const dishes = allDishes.map((d) => ({ ...publicDish(d), dietary: describeDietaryFit(d, req.user) }));
  const conflictCount = dishes.filter((d) => d.dietary && !d.dietary.fits).length;

  // Group the menu by category so the frontend can render sections directly
  const menuByCategory = dishes.reduce((acc, d) => {
    (acc[d.category] ||= []).push(d);
    return acc;
  }, {});

  res.json({
    success: true,
    restaurant: {
      id: restaurant._id,
      businessName: restaurant.businessName,
      address: restaurant.address,
      city: restaurant.city,
      phone: restaurant.phone,
      location: restaurant.location,
      cuisineTypes: restaurant.cuisineTypes,
      openingHours: restaurant.openingHours,
      priceRange: restaurant.priceRange,
      coverImage: restaurant.coverImage || "",
      averageRating: restaurant.averageRating,
      totalReviews: restaurant.totalReviews,
    },
    menuCount: dishes.length,
    // Dishes that clash with the user's allergies/diet (shown, but flagged)
    conflictCount,
    hasDietaryProfile: dishes.some((d) => d.dietary),
    menuByCategory,
    menu: dishes,
  });
});

// @desc   "For you" strip on the restaurant page: dishes you ordered here
//         before, plus suggestions that fit your diet and today's calories.
//         Guests (and first-time visitors) get the restaurant's most popular
//         dishes. Rule-based and instant; the page offers the AI Assistant
//         for a deeper, conversational answer.
// @route  GET /api/dishes/restaurant/:restaurantId/for-you
// @access Public (optionalAuth personalises it)
export const getRestaurantForYou = asyncHandler(async (req, res) => {
  const { restaurantId } = req.params;
  assertValidId(restaurantId, res, "restaurant id");

  const restaurant = await Restaurant.findOne({ _id: restaurantId, status: "approved", isActive: true })
    .select("businessName");
  if (!restaurant) {
    res.status(404);
    throw new Error("Restaurant not found or not yet approved");
  }

  const rid = restaurant._id;
  const viewer = req.user?.role === "user" ? req.user : null;
  const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const countedStatuses = ["approved", "completed"];

  const [dishes, popularAgg, mineAgg, calories] = await Promise.all([
    Dish.find({ restaurant: rid, isAvailable: true }),
    // Most-ordered dishes here in the last 30 days (everyone)
    Order.aggregate([
      { $match: { restaurant: rid, type: "order", status: { $in: countedStatuses }, createdAt: { $gte: monthAgo } } },
      { $unwind: "$items" },
      { $group: { _id: "$items.dish", qty: { $sum: "$items.quantity" } } },
    ]),
    // What this user has ordered here before
    viewer
      ? Order.aggregate([
          { $match: { user: viewer._id, restaurant: rid, type: "order", status: { $in: countedStatuses } } },
          { $unwind: "$items" },
          {
            $group: {
              _id: "$items.dish",
              timesOrdered: { $sum: "$items.quantity" },
              lastOrderedAt: { $max: "$createdAt" },
            },
          },
          { $sort: { lastOrderedAt: -1, timesOrdered: -1 } },
        ])
      : [],
    viewer ? getRemainingCalories(viewer) : null,
  ]);

  const byId = new Map(dishes.map((d) => [String(d._id), d]));
  const popularity = new Map(popularAgg.map((p) => [String(p._id), p.qty]));

  const shape = (d, reasons = []) => ({
    ...publicDish(d),
    dietary: describeDietaryFit(d, viewer),
    reasons,
  });

  // ── Order again (still on the menu) ──
  const orderAgain = mineAgg
    .filter((m) => byId.has(String(m._id)))
    .slice(0, 4)
    .map((m) => ({
      ...shape(byId.get(String(m._id)), [
        `You've ordered this ${m.timesOrdered} time${m.timesOrdered === 1 ? "" : "s"}`,
      ]),
      timesOrdered: m.timesOrdered,
      lastOrderedAt: m.lastOrderedAt,
    }));
  const taken = new Set(orderAgain.map((d) => String(d.id)));

  // ── Suggestions ──
  const remaining = calories?.remaining ?? null;
  const prefs = viewer?.dietaryPreferences || [];

  const scored = dishes
    .filter((d) => !taken.has(String(d._id)))
    .map((d) => {
      const fit = describeDietaryFit(d, viewer);
      const cal = d.nutrition?.calories || 0;
      const sold = popularity.get(String(d._id)) || 0;
      const withinCalories = remaining != null && cal > 0 && cal <= remaining;
      // Never suggest something the user is allergic to or that breaks their diet
      if (fit && !fit.fits) return null;

      const score =
        (d.averageRating || 0) * Math.min(d.totalReviews || 0, 10) + // well-rated, with some reviews behind it
        Math.min(sold, 30) * 1.5 + // popular this month
        (withinCalories ? 15 : 0); // fits what's left of today's calories

      const reasons = [];
      if (fit && prefs.length) reasons.push(`Fits your ${prefs.join(" + ")} diet`);
      if (withinCalories) reasons.push(`${cal} kcal — within the ${remaining} kcal you have left today`);
      if (d.averageRating > 0 && d.totalReviews > 0) reasons.push(`${d.averageRating}★ from ${d.totalReviews} review${d.totalReviews === 1 ? "" : "s"}`);
      if (sold > 0) reasons.push(`Ordered ${sold} time${sold === 1 ? "" : "s"} here this month`);
      if (reasons.length === 0) reasons.push("Popular pick on this menu");

      return { d, score, reasons };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || (b.d.averageRating || 0) - (a.d.averageRating || 0));

  const suggestions = scored.slice(0, 3).map(({ d, reasons }) => shape(d, reasons.slice(0, 2)));

  res.json({
    success: true,
    restaurant: { id: rid, businessName: restaurant.businessName },
    personalized: !!viewer,
    orderAgain,
    suggestions,
    calories: calories ? { goal: calories.goal, consumed: calories.consumed, remaining: calories.remaining } : null,
    // Prefilled question for the AI Assistant (Premium) on this menu
    aiPrompt: `I'm looking at the menu of ${restaurant.businessName}. Based on my goal and what I've eaten today, what should I order?`,
  });
});

// @desc   One dish with its live review rating
// @route  GET /api/dishes/:id
// @access Public
export const getDishById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res, "dish id");

  const dish = await Dish.findById(id).populate(
    "restaurant",
    "businessName city status isActive"
  );

  // Dishes of pending/rejected/deactivated restaurants aren't public
  if (!dish || dish.restaurant?.status !== "approved" || !dish.restaurant?.isActive) {
    res.status(404);
    throw new Error("Dish not found");
  }

  // Live rating from Shakib's Review model (M1-4)
  const rating = await Review.getDishRating(dish._id);

  res.json({
    success: true,
    dish: { ...publicDish(dish), restaurant: dish.restaurant },
    rating,
  });
});

// ─────────────────────────────────────────────────────────────
// OWNER
// ─────────────────────────────────────────────────────────────

// @desc   Owner's own full menu (including unavailable dishes)
// @route  GET /api/dishes/my/menu
// @access Private/Owner
export const getMyMenu = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);

  const dishes = await Dish.find({ restaurant: restaurant._id }).sort({
    category: 1,
    name: 1,
  });

  res.json({
    success: true,
    restaurant: { id: restaurant._id, businessName: restaurant.businessName },
    count: dishes.length,
    dishes: dishes.map(publicDish),
  });
});

// @desc   Add a dish to the owner's menu
// @route  POST /api/dishes
// @access Private/Owner
export const createDish = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);

  if (restaurant.status !== "approved") {
    res.status(403);
    throw new Error("Your restaurant must be approved before adding menu items");
  }

  const {
    name, description, price, category, imageUrl,
    dietaryTags, allergens, nutrition, isAvailable,
  } = req.body;

  if (!name || price == null) {
    res.status(400);
    throw new Error("Dish name and price are required");
  }
  // An uploaded picture, or an https:// link to one
  const picture = await checkImageUrl(imageUrl, req.user._id, res, { allowExternal: true, field: "dish picture" });

  const dish = await Dish.create({
    restaurant: restaurant._id,
    name,
    description: description || "",
    price,
    category: category || "main",
    imageUrl: picture,
    dietaryTags: dietaryTags || [],
    allergens: allergens || [],
    nutrition: nutrition || {},
    isAvailable: isAvailable !== undefined ? isAvailable : true,
  });

  res.status(201).json({ success: true, dish: publicDish(dish) });
});

// @desc   Update one of the owner's dishes
// @route  PUT /api/dishes/:id
// @access Private/Owner
export const updateDish = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res, "dish id");

  const restaurant = await getOwnedRestaurant(req.user._id, res);

  const dish = await Dish.findById(id);
  if (!dish) {
    res.status(404);
    throw new Error("Dish not found");
  }

  // Ownership check — an owner may only touch their own menu
  if (dish.restaurant.toString() !== restaurant._id.toString()) {
    res.status(403);
    throw new Error("You can only edit dishes on your own menu");
  }

  const fields = [
    "name", "description", "price", "category",
    "dietaryTags", "allergens", "isAvailable",
  ];
  fields.forEach((f) => {
    if (req.body[f] !== undefined) dish[f] = req.body[f];
  });

  let oldPicture = null;
  if (req.body.imageUrl !== undefined) {
    const picture = await checkImageUrl(req.body.imageUrl, req.user._id, res, { allowExternal: true, field: "dish picture" });
    if (picture !== dish.imageUrl) oldPicture = dish.imageUrl;
    dish.imageUrl = picture;
  }

  // Merge nutrition so a partial update doesn't wipe the other macros.
  // Only an actual change needs admin re-verification — the edit form sends
  // the nutrition block on every save (even a price change), which used to
  // un-verify every edited dish.
  if (req.body.nutrition && typeof req.body.nutrition === "object") {
    const before = dish.nutrition?.toObject?.() || {};
    const merged = { ...before, ...req.body.nutrition };
    const changed = Object.keys(req.body.nutrition).some((k) => Number(merged[k]) !== Number(before[k] ?? 0));
    if (changed) {
      dish.nutrition = merged;
      dish.nutritionVerified = false;
    }
  }

  await dish.save();
  if (oldPicture) await replaceImage(oldPicture, dish.imageUrl);
  res.json({ success: true, dish: publicDish(dish) });
});

// @desc   Delete one of the owner's dishes
// @route  DELETE /api/dishes/:id
// @access Private/Owner
export const deleteDish = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res, "dish id");

  const restaurant = await getOwnedRestaurant(req.user._id, res);

  const dish = await Dish.findById(id);
  if (!dish) {
    res.status(404);
    throw new Error("Dish not found");
  }
  if (dish.restaurant.toString() !== restaurant._id.toString()) {
    res.status(403);
    throw new Error("You can only delete dishes from your own menu");
  }

  await dish.deleteOne();
  await deleteImages([dish.imageUrl]);
  res.json({ success: true, message: "Dish removed", id });
}); 
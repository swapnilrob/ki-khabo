import asyncHandler from "express-async-handler";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import Order from "../models/Order.js";
import Settings from "../models/Settings.js";
import { spicyDishFilter, isSpicy } from "../utils/spice.js";
import { findAreaByName } from "../utils/dhakaAreas.js";

// Escape user input before using it inside a RegExp, so a search like
// "Cafe (24)" can't break the query or become a slow catastrophic regex.
const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Turn "italian,thai" (or ["italian","thai"]) into a clean array.
const toArray = (val) =>
  (Array.isArray(val) ? val : String(val || "").split(","))
    .map((s) => s.trim())
    .filter(Boolean);

// Fields the public should never see, even on an approved restaurant.
const PROJECT_PUBLIC = {
  tradeLicenseNo: 0,
  rejectionReason: 0,
  reviewedBy: 0,
  reviewedAt: 0,
};

const COUNTED = ["approved", "completed"];
const DAY = 24 * 60 * 60 * 1000;

// Smart Restaurant Insights for one page of results (M1-1): popular
// dishes, orders this week ("trending"), featured slot, and — when the
// search matched dish names — which dishes matched.
const addInsights = async (restaurants, dishRegex, dishFits = null) => {
  if (restaurants.length === 0) return restaurants;
  const ids = restaurants.map((r) => r._id);

  const [dishes, soldByDish, weekOrders, settings] = await Promise.all([
    Dish.find({ restaurant: { $in: ids }, isAvailable: true })
      .select("name description price nutrition.calories restaurant averageRating totalReviews")
      .lean(),
    Order.aggregate([
      { $match: { restaurant: { $in: ids }, type: "order", status: { $in: COUNTED }, createdAt: { $gte: new Date(Date.now() - 30 * DAY) } } },
      { $unwind: "$items" },
      { $group: { _id: "$items.dish", qty: { $sum: "$items.quantity" } } },
    ]),
    Order.aggregate([
      { $match: { restaurant: { $in: ids }, status: { $in: COUNTED }, createdAt: { $gte: new Date(Date.now() - 7 * DAY) } } },
      { $group: { _id: "$restaurant", n: { $sum: 1 } } },
    ]),
    Settings.findOne({ key: "platform" }).select("featuredRestaurants").lean(),
  ]);

  const sold = new Map(soldByDish.map((s) => [String(s._id), s.qty]));
  const week = new Map(weekOrders.map((w) => [String(w._id), w.n]));
  const featured = new Set((settings?.featuredRestaurants || []).map(String));

  const dishesBy = new Map();
  for (const d of dishes) {
    const key = String(d.restaurant);
    if (!dishesBy.has(key)) dishesBy.set(key, []);
    dishesBy.get(key).push(d);
  }

  const popularity = (d) => (sold.get(String(d._id)) || 0) * 3 + (d.averageRating || 0) * Math.min(d.totalReviews || 0, 10);

  const view = (d) => ({ id: d._id, name: d.name, price: d.price, calories: d.nutrition?.calories || 0 });

  return restaurants.map((r) => {
    const own = dishesBy.get(String(r._id)) || [];
    // Dishes that explain the match: by name when the search hit a dish,
    // otherwise any dish meeting the price/kcal/spicy filters
    const fitting = dishFits ? own.filter(dishFits) : own;
    const named = dishRegex ? fitting.filter((d) => dishRegex.test(d.name)) : [];
    const matched = named.length ? named : dishFits ? fitting : [];
    const ordersThisWeek = week.get(String(r._id)) || 0;
    return {
      ...r,
      dishCount: own.length,
      popularDishes: [...own]
        .sort((a, b) => popularity(b) - popularity(a))
        .slice(0, 3)
        .map((d) => ({ id: d._id, name: d.name, price: d.price })),
      matchedDishes: matched.slice(0, 3).map(view),
      ordersThisWeek,
      trending: ordersThisWeek >= 3,
      featured: featured.has(String(r._id)),
    };
  });
};

// @desc   Search + filter approved restaurants (M1-1)
// @route  GET /api/discover/restaurants
// @access Public
//
// Query params (all optional):
//   q          text search — restaurant name, cuisine OR dish name ("biryani")
//   city       partial, case-insensitive city match
//   cuisine    comma list -> matches ANY (e.g. cuisine=thai,italian)
//   priceRange comma list -> $ , $$ , $$$
//   minRating  0-5, keeps restaurants with averageRating >= this
//   lat,lng    user's location -> distance on every result + "nearest" sort
//   radius     metres — ONLY limits results when given. Without it, turning
//              on location never hides restaurants (ones without a map pin
//              just have distance: null and sort last).
//   sort       "rating" | "name" | "distance" (distance needs lat,lng)
//   maxPrice   only restaurants with a dish at or under this price (৳)
//   maxKcal    only restaurants with a dish at or under this many kcal
//   spicy      "1" -> only restaurants with a spicy dish
//   area       Dhaka area name ("Gulshan") -> used as lat,lng when those
//              aren't given (Chat-to-Order hands its area over this way)
//   (when several dish filters are given, ONE dish must meet all of them)
//   page,limit pagination (defaults 1, 12; limit capped at 50)
export const searchRestaurants = asyncHandler(async (req, res) => {
  const { q, city, cuisine, priceRange, minRating, radius, sort } = req.query;
  let { lat, lng } = req.query;
  if ((lat == null || lng == null) && typeof req.query.area === "string") {
    const area = findAreaByName(req.query.area);
    if (area) ({ lat, lng } = area);
  }

  // ── Dish-level filters (Chat-to-Order / Discover chips) ─────────
  const maxPrice = parseFloat(req.query.maxPrice);
  const maxKcal = parseFloat(req.query.maxKcal);
  const wantSpicy = req.query.spicy === "1" || req.query.spicy === "true";
  const dishCond = {};
  if (maxPrice > 0) dishCond.price = { $lte: maxPrice };
  if (maxKcal > 0) dishCond["nutrition.calories"] = { $gt: 0, $lte: maxKcal };
  if (wantSpicy) Object.assign(dishCond, spicyDishFilter());
  const hasDishCond = Object.keys(dishCond).length > 0;
  const dishFits = hasDishCond
    ? (d) =>
        (!(maxPrice > 0) || d.price <= maxPrice) &&
        (!(maxKcal > 0) || ((d.nutrition?.calories || 0) > 0 && d.nutrition.calories <= maxKcal)) &&
        (!wantSpicy || isSpicy(d))
    : null;

  // ── Build the base filter every branch shares ───────────────────
  const match = { status: "approved", isActive: true };
  const term = typeof q === "string" ? q.trim().slice(0, 60) : "";
  let dishRegex = null;

  if (term) {
    dishRegex = new RegExp(escapeRegex(term), "i");
    // Restaurants serving a dish with that name count as matches too
    const dishHits = await Dish.distinct("restaurant", { name: dishRegex, isAvailable: true, ...dishCond });
    match.$or = [{ businessName: dishRegex }, { cuisineTypes: dishRegex }, { _id: { $in: dishHits } }];
  }
  if (hasDishCond) {
    const fitting = await Dish.distinct("restaurant", { isAvailable: true, ...dishCond });
    match._id = { $in: fitting };
  }
  if (city) match.city = { $regex: escapeRegex(city), $options: "i" };

  const cuisines = toArray(cuisine);
  if (cuisines.length) match.cuisineTypes = { $in: cuisines };

  const prices = toArray(priceRange).filter((p) => ["$", "$$", "$$$"].includes(p));
  if (prices.length) match.priceRange = { $in: prices };

  const min = parseFloat(minRating);
  if (!Number.isNaN(min) && min > 0) match.averageRating = { $gte: min };

  // ── Pagination ──────────────────────────────────────────────────
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
  const skip = (page - 1) * limit;

  // ── Geo? (only if BOTH lat and lng are valid numbers) ───────────
  const latN = parseFloat(lat);
  const lngN = parseFloat(lng);
  const hasGeo = !Number.isNaN(latN) && !Number.isNaN(lngN) && Math.abs(latN) <= 90 && Math.abs(lngN) <= 180;
  const radiusN = parseFloat(radius);

  const pipeline = [];

  if (hasGeo) {
    // $geoNear MUST be the first stage; it also applies `match` for us
    // and returns nearest-first with a computed `distance` field (metres).
    const geoNear = {
      near: { type: "Point", coordinates: [lngN, latN] },
      distanceField: "distance",
      spherical: true,
      query: match,
    };
    if (radiusN > 0) geoNear.maxDistance = radiusN;
    pipeline.push({ $geoNear: geoNear });
    // Restaurants still on the default [0,0] pin have no real location
    pipeline.push({
      $addFields: {
        hasLocation: { $ne: ["$location.coordinates", [0, 0]] },
        distance: { $cond: [{ $eq: ["$location.coordinates", [0, 0]] }, null, "$distance"] },
      },
    });
  } else {
    pipeline.push({ $match: match });
  }

  // ── Sorting ─────────────────────────────────────────────────────
  if (sort === "name") pipeline.push({ $sort: { businessName: 1 } });
  else if (sort === "distance" && hasGeo) pipeline.push({ $sort: { hasLocation: -1, distance: 1 } });
  else pipeline.push({ $sort: { averageRating: -1, totalReviews: -1, businessName: 1 } });

  // ── One round-trip for both the page and the total count ────────
  pipeline.push({
    $facet: {
      meta: [{ $count: "total" }],
      data: [{ $skip: skip }, { $limit: limit }, { $project: { ...PROJECT_PUBLIC, hasLocation: 0 } }],
    },
  });

  const [result] = await Restaurant.aggregate(pipeline);
  const total = result?.meta?.[0]?.total || 0;
  const restaurants = await addInsights(result?.data || [], dishRegex, dishFits);

  res.json({
    success: true,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
    count: restaurants.length,
    restaurants,
  });
});

// @desc   Distinct values to populate the filter UI (cuisine + price chips)
// @route  GET /api/discover/filters
// @access Public
export const getFilterOptions = asyncHandler(async (req, res) => {
  const base = { status: "approved", isActive: true };
  const [cuisines, cities] = await Promise.all([
    Restaurant.distinct("cuisineTypes", base),
    Restaurant.distinct("city", base),
  ]);

  res.json({
    success: true,
    cuisines: cuisines.filter(Boolean).sort(),
    cities: cities.filter(Boolean).sort(),
    priceRanges: ["$", "$$", "$$$"],
  });
});

import asyncHandler from "express-async-handler";
import SavedDish from "../models/SavedDish.js";
import Dish from "../models/Dish.js";
import { assertValidId, cleanString } from "../utils/validate.js";

const DISH_FIELDS = "name price imageUrl restaurant";
const populateDish = {
  path: "dish",
  select: DISH_FIELDS,
  populate: { path: "restaurant", select: "businessName city" },
};

// Shape a saved-dish entry for the client (dish populated with the basics)
const publicSavedDish = (s) => ({
  id: s._id,
  collectionName: s.collectionName,
  dish: s.dish?._id
    ? {
        id: s.dish._id,
        name: s.dish.name,
        price: s.dish.price,
        imageUrl: s.dish.imageUrl,
        restaurant: s.dish.restaurant?._id
          ? { id: s.dish.restaurant._id, businessName: s.dish.restaurant.businessName, city: s.dish.restaurant.city }
          : s.dish.restaurant
            ? { id: s.dish.restaurant }
            : null,
      }
    : null,
  createdAt: s.createdAt,
});

// @desc   Save a dish into a personal collection (default "Favorites")
// @route  POST /api/saved-dishes
// @access Private (user)
export const saveDish = asyncHandler(async (req, res) => {
  const { dish } = req.body;
  assertValidId(dish, res, "dish id");

  const existingDish = await Dish.findById(dish);
  if (!existingDish) {
    res.status(404);
    throw new Error("Dish not found");
  }

  const name = cleanString(req.body.collectionName) || "Favorites";

  // Friendly duplicate check (the unique index is the real guarantee)
  const dupe = await SavedDish.findOne({
    user: req.user._id,
    dish,
    collectionName: name,
  });
  if (dupe) {
    res.status(409);
    throw new Error(`This dish is already saved in "${name}"`);
  }

  const saved = await SavedDish.create({
    user: req.user._id,
    dish,
    collectionName: name,
  });
  await saved.populate(populateDish);

  res.status(201).json({ success: true, saved: publicSavedDish(saved) });
});

// @desc   Remove a dish from a collection
// @route  DELETE /api/saved-dishes/:id
// @access Private (owner of that saved entry)
export const unsaveDish = asyncHandler(async (req, res) => {
  assertValidId(req.params.id, res, "saved dish id");
  const saved = await SavedDish.findById(req.params.id);
  if (!saved) {
    res.status(404);
    throw new Error("Saved dish not found");
  }
  if (saved.user.toString() !== req.user._id.toString()) {
    res.status(403);
    throw new Error("You can only remove your own saved dishes");
  }

  await saved.deleteOne();
  res.json({ success: true, message: "Removed from collection" });
});

// @desc   Current user's saved dishes (optionally filtered by collection)
// @route  GET /api/saved-dishes/mine?collection=Favorites
// @access Private (user)
export const getMySavedDishes = asyncHandler(async (req, res) => {
  const filter = { user: req.user._id };
  const collection = cleanString(req.query.collection);
  if (collection) filter.collectionName = collection;

  const saved = await SavedDish.find(filter).populate(populateDish).sort({ createdAt: -1 });

  // A dish the owner deleted leaves a dangling save — hide it
  const visible = saved.filter((s) => s.dish).map(publicSavedDish);
  res.json({ success: true, count: visible.length, saved: visible });
});

// @desc   Current user's collection names + dish counts
// @route  GET /api/saved-dishes/collections
// @access Private (user)
export const getMyCollections = asyncHandler(async (req, res) => {
  const collections = await SavedDish.getCollectionsSummary(req.user._id);
  const total = collections.reduce((sum, c) => sum + c.count, 0);
  res.json({ success: true, total, collections });
});

// @desc   Lightweight "what have I saved" lookup for menu pages
//         → [{ id, dish, collectionName }]
// @route  GET /api/saved-dishes/ids
// @access Private (user)
export const getMySavedIds = asyncHandler(async (req, res) => {
  const saved = await SavedDish.find({ user: req.user._id }).select("dish collectionName").lean();
  res.json({
    success: true,
    saved: saved.map((s) => ({ id: s._id, dish: s.dish, collectionName: s.collectionName })),
  });
});

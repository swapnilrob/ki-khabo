import asyncHandler from "express-async-handler";
import FoodList from "../models/FoodList.js";
import Dish from "../models/Dish.js";
import Restaurant from "../models/Restaurant.js";
import { getEngagement, EMPTY_ENGAGEMENT, deleteSocialFor } from "../utils/socialEngagement.js";
import { assertValidId, cleanString } from "../utils/validate.js";

const MAX_ITEMS = 100;
const PUBLIC_PAGE = 50;

// Populate everything a list card/detail needs in one place
const populateList = (query) =>
  query
    .populate("owner", "name")
    .populate({
      path: "items.dish",
      select: "name price imageUrl restaurant",
      populate: { path: "restaurant", select: "businessName" },
    })
    .populate("items.restaurant", "businessName city priceRange status isActive");

// Items whose dish/restaurant was deleted (or a restaurant that is no longer
// public) are dropped from what the client sees.
const visibleItems = (items = []) =>
  items.filter((it) =>
    it.itemType === "dish"
      ? it.dish?._id
      : it.restaurant?._id && it.restaurant.status === "approved" && it.restaurant.isActive
  );

// Shape a list for the client
const publicFoodList = (l, engagement = EMPTY_ENGAGEMENT, { withItems = true } = {}) => {
  const items = visibleItems(l.items);
  return {
    id: l._id,
    owner: l.owner?._id ? { id: l.owner._id, name: l.owner.name } : { id: l.owner },
    title: l.title,
    description: l.description,
    isPublic: l.isPublic,
    itemCount: items.length,
    items: withItems
      ? items.map((it) => ({
          id: it._id,
          itemType: it.itemType,
          dish: it.dish?._id
            ? {
                id: it.dish._id,
                name: it.dish.name,
                price: it.dish.price,
                imageUrl: it.dish.imageUrl,
                restaurant: it.dish.restaurant?._id
                  ? { id: it.dish.restaurant._id, businessName: it.dish.restaurant.businessName }
                  : null,
              }
            : null,
          restaurant: it.restaurant?._id
            ? {
                id: it.restaurant._id,
                businessName: it.restaurant.businessName,
                city: it.restaurant.city,
                priceRange: it.restaurant.priceRange,
              }
            : null,
          note: it.note,
          addedAt: it.addedAt,
        }))
      : undefined,
    ...engagement,
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
};

// Cards for a list of lists, with like/comment counts
const shapeMany = async (lists, viewerId) => {
  const eng = await getEngagement("food_list", lists.map((l) => l._id), viewerId);
  return lists.map((l) => publicFoodList(l, eng.get(String(l._id)), { withItems: false }));
};

// Loads a list and checks the caller owns it
const getOwnedList = async (req, res) => {
  assertValidId(req.params.id, res, "list id");
  const list = await FoodList.findById(req.params.id);
  if (!list) {
    res.status(404);
    throw new Error("List not found");
  }
  if (!list.owner.equals(req.user._id)) {
    res.status(403);
    throw new Error("You can only edit your own list");
  }
  return list;
};

// Re-reads the saved list fully populated and sends it back
const respondWithList = async (res, saved, viewer, status = 200) => {
  const list = await populateList(FoodList.findById(saved._id));
  const eng = await getEngagement("food_list", [list._id], viewer?._id);
  res.status(status).json({ success: true, list: publicFoodList(list, eng.get(String(list._id))) });
};

// @desc   Create a new food list
// @route  POST /api/food-lists
// @access Private (user)
export const createFoodList = asyncHandler(async (req, res) => {
  const title = cleanString(req.body.title);
  if (!title) {
    res.status(400);
    throw new Error("A list title is required");
  }

  const list = await FoodList.create({
    owner: req.user._id,
    title,
    description: cleanString(req.body.description),
    isPublic: req.body.isPublic == null ? true : !!req.body.isPublic,
    items: [],
  });

  await respondWithList(res, list, req.user, 201);
});

// @desc   Browse public lists, optionally text-searched (?search=biriyani)
//         Empty lists are hidden — there's nothing to discover in them yet.
// @route  GET /api/food-lists
// @access Public (optionalAuth adds likedByMe)
export const getPublicFoodLists = asyncHandler(async (req, res) => {
  const filter = { isPublic: true, "items.0": { $exists: true } };
  const search = cleanString(req.query.search);
  if (search) {
    filter.$text = { $search: search.slice(0, 100) };
  }

  const lists = await FoodList.find(filter)
    .populate("owner", "name")
    .populate("items.dish", "_id")
    .populate("items.restaurant", "_id status isActive")
    .sort({ createdAt: -1 })
    .limit(PUBLIC_PAGE);

  const shaped = (await shapeMany(lists, req.user?._id)).filter((l) => l.itemCount > 0);
  res.json({ success: true, count: shaped.length, lists: shaped });
});

// @desc   Current user's own lists (public + private, including empty)
// @route  GET /api/food-lists/mine
// @access Private (user)
export const getMyFoodLists = asyncHandler(async (req, res) => {
  const lists = await FoodList.find({ owner: req.user._id })
    .populate("owner", "name") // so the client can recognise its own lists
    .populate("items.dish", "_id")
    .populate("items.restaurant", "_id status isActive")
    .sort({ createdAt: -1 });

  const shaped = await shapeMany(lists, req.user._id);
  res.json({ success: true, count: shaped.length, lists: shaped });
});

// @desc   A user's public lists (for their profile page)
// @route  GET /api/food-lists/user/:userId
// @access Public
export const getUserFoodLists = asyncHandler(async (req, res) => {
  assertValidId(req.params.userId, res, "user id");
  const isMe = req.user && req.user._id.equals(req.params.userId);
  const filter = { owner: req.params.userId };
  if (!isMe) filter.isPublic = true;

  const lists = await FoodList.find(filter)
    .populate("owner", "name")
    .populate("items.dish", "_id")
    .populate("items.restaurant", "_id status isActive")
    .sort({ createdAt: -1 })
    .limit(PUBLIC_PAGE);

  const shaped = await shapeMany(lists, req.user?._id);
  res.json({ success: true, count: shaped.length, lists: shaped });
});

// @desc   View a single list
// @route  GET /api/food-lists/:id
// @access Public (if isPublic) / owner-only otherwise
export const getFoodListById = asyncHandler(async (req, res) => {
  assertValidId(req.params.id, res, "list id");
  const list = await populateList(FoodList.findById(req.params.id));

  if (!list) {
    res.status(404);
    throw new Error("List not found");
  }

  const isOwner = req.user && list.owner?._id?.equals(req.user._id);
  if (!list.isPublic && !isOwner) {
    // 404 rather than 403 so private lists aren't confirmed to exist
    res.status(404);
    throw new Error("List not found");
  }

  const eng = await getEngagement("food_list", [list._id], req.user?._id);
  res.json({ success: true, list: publicFoodList(list, eng.get(String(list._id))) });
});

// @desc   Edit a list's title/description/visibility
// @route  PUT /api/food-lists/:id
// @access Private (owner only)
export const updateFoodList = asyncHandler(async (req, res) => {
  const list = await getOwnedList(req, res);

  const { title, description, isPublic } = req.body;
  if (title != null) {
    const t = cleanString(title);
    if (!t) {
      res.status(400);
      throw new Error("A list title is required");
    }
    list.title = t;
  }
  if (description != null) list.description = cleanString(description);
  if (isPublic != null) list.isPublic = !!isPublic;

  await list.save();
  await respondWithList(res, list, req.user);
});

// @desc   Delete a list (and its likes/comments)
// @route  DELETE /api/food-lists/:id
// @access Private (owner only)
export const deleteFoodList = asyncHandler(async (req, res) => {
  const list = await getOwnedList(req, res);
  await list.deleteOne();
  await deleteSocialFor("food_list", list._id);
  res.json({ success: true, message: "List deleted" });
});

// @desc   Add a dish or restaurant to a list
// @route  POST /api/food-lists/:id/items
// @access Private (owner only)
export const addItemToList = asyncHandler(async (req, res) => {
  const { itemType, dish, restaurant } = req.body;

  if (!["dish", "restaurant"].includes(itemType)) {
    res.status(400);
    throw new Error("itemType must be 'dish' or 'restaurant'");
  }
  const refId = itemType === "dish" ? dish : restaurant;
  assertValidId(refId, res, `${itemType} id`);

  const list = await getOwnedList(req, res);

  if (list.items.length >= MAX_ITEMS) {
    res.status(400);
    throw new Error(`A list can hold at most ${MAX_ITEMS} items`);
  }

  const duplicate = list.items.some(
    (it) => it.itemType === itemType && String(it[itemType]) === String(refId)
  );
  if (duplicate) {
    res.status(409);
    throw new Error(`This ${itemType} is already in the list`);
  }

  // Confirm the referenced item exists and is public — an unapproved
  // restaurant must not leak into a public list.
  if (itemType === "dish") {
    const d = await Dish.findById(refId).populate("restaurant", "status isActive");
    if (!d || d.restaurant?.status !== "approved" || !d.restaurant?.isActive) {
      res.status(404);
      throw new Error("Dish not found");
    }
  } else {
    const r = await Restaurant.findOne({ _id: refId, status: "approved", isActive: true });
    if (!r) {
      res.status(404);
      throw new Error("Restaurant not found");
    }
  }

  list.items.push({
    itemType,
    dish: itemType === "dish" ? refId : null,
    restaurant: itemType === "restaurant" ? refId : null,
    note: cleanString(req.body.note),
  });
  await list.save();

  await respondWithList(res, list, req.user, 201);
});

// @desc   Remove an item from a list
// @route  DELETE /api/food-lists/:id/items/:itemId
// @access Private (owner only)
export const removeItemFromList = asyncHandler(async (req, res) => {
  const list = await getOwnedList(req, res);
  assertValidId(req.params.itemId, res, "item id");

  const item = list.items.id(req.params.itemId);
  if (!item) {
    res.status(404);
    throw new Error("Item not found in this list");
  }
  item.deleteOne();
  await list.save();

  await respondWithList(res, list, req.user);
});

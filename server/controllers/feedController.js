import asyncHandler from "express-async-handler";
import Follow from "../models/Follow.js";
import RestaurantFollow from "../models/RestaurantFollow.js";
import Review from "../models/Review.js";
import SavedDish from "../models/SavedDish.js";
import FoodList from "../models/FoodList.js";
import Dish from "../models/Dish.js";
import Post from "../models/Post.js";
import { postItem } from "./postController.js";
import { getEngagement, EMPTY_ENGAGEMENT } from "../utils/socialEngagement.js";

const FEED_LIMIT = 30;
const activeUser = { path: "user", select: "name avatarUrl isActive", match: { isActive: true } };

// @desc   Personalized feed — posts (yours and followed users'), reviews,
//         saved dishes and food lists from followed users, plus new dishes
//         from followed restaurants.
//         Cursor pagination: pass ?before=<nextCursor> to load older items.
// @route  GET /api/feed
// @access Private (user)
export const getFeed = asyncHandler(async (req, res) => {
  const [followingIds, restaurantIds] = await Promise.all([
    Follow.getFollowingIds(req.user._id),
    RestaurantFollow.find({ user: req.user._id }).distinct("restaurant"),
  ]);

  // Your own posts always show, even before you follow anyone
  const postAuthors = [...followingIds, req.user._id];
  const hasOwnPost = await Post.exists({ user: req.user._id });

  if (followingIds.length === 0 && restaurantIds.length === 0 && !hasOwnPost) {
    return res.json({
      success: true,
      count: 0,
      feed: [],
      nextCursor: null,
      followsAnyone: false,
      message: "Follow people or restaurants to see their activity here",
    });
  }

  // Each source returns its newest FEED_LIMIT items older than the cursor;
  // the merged top FEED_LIMIT is then exact, and its last timestamp is the
  // next cursor.
  const createdAt = {};
  const before = req.query.before ? new Date(req.query.before) : null;
  if (before && !Number.isNaN(before.getTime())) createdAt.$lt = before;
  const time = Object.keys(createdAt).length ? { createdAt } : {};

  const newest = (q) => q.sort({ createdAt: -1 }).limit(FEED_LIMIT);

  const [posts, reviews, savedDishes, foodLists, newDishes] = await Promise.all([
    newest(Post.find({ user: { $in: postAuthors }, ...time }).populate(activeUser)),
    followingIds.length
      ? newest(
          Review.find({ user: { $in: followingIds }, ...time })
            .populate(activeUser)
            .populate("restaurant", "businessName city")
            .populate("dish", "name imageUrl")
        )
      : [],
    followingIds.length
      ? newest(
          SavedDish.find({ user: { $in: followingIds }, ...time })
            .populate(activeUser)
            .populate({
              path: "dish",
              select: "name imageUrl price restaurant",
              populate: { path: "restaurant", select: "businessName" },
            })
        )
      : [],
    followingIds.length
      ? newest(
          FoodList.find({
            owner: { $in: followingIds },
            isPublic: true,
            "items.0": { $exists: true },
            ...time,
          }).populate({ path: "owner", select: "name avatarUrl isActive", match: { isActive: true } })
        )
      : [],
    restaurantIds.length
      ? newest(
          Dish.find({ restaurant: { $in: restaurantIds }, isAvailable: true, ...time }).populate({
            path: "restaurant",
            select: "businessName city status isActive",
            match: { status: "approved", isActive: true },
          })
        )
      : [],
  ]);

  const [postEng, reviewEng, listEng] = await Promise.all([
    getEngagement("post", posts.map((p) => p._id), req.user._id),
    getEngagement("review", reviews.map((r) => r._id), req.user._id),
    getEngagement("food_list", foodLists.map((l) => l._id), req.user._id),
  ]);

  // Shape everything into one envelope, skipping items whose author,
  // dish or restaurant no longer exists.
  const postItems = posts.filter((p) => p.user).map((p) => postItem(p, postEng.get(String(p._id))));

  const reviewItems = reviews
    .filter((r) => r.user && r.restaurant)
    .map((r) => ({
      activityType: "review",
      id: r._id,
      user: { id: r.user._id, name: r.user.name, avatarUrl: r.user.avatarUrl || "" },
      targetType: r.targetType,
      restaurant: { id: r.restaurant._id, businessName: r.restaurant.businessName, city: r.restaurant.city },
      dish: r.dish ? { id: r.dish._id, name: r.dish.name, imageUrl: r.dish.imageUrl } : null,
      rating: r.rating,
      comment: r.comment,
      photos: r.photos || [],
      ownerResponse: r.ownerResponse?.text || null,
      ...(reviewEng.get(String(r._id)) || EMPTY_ENGAGEMENT),
      createdAt: r.createdAt,
    }));

  const savedItems = savedDishes
    .filter((s) => s.user && s.dish)
    .map((s) => ({
      activityType: "saved_dish",
      id: s._id,
      user: { id: s.user._id, name: s.user.name, avatarUrl: s.user.avatarUrl || "" },
      collectionName: s.collectionName,
      dish: {
        id: s.dish._id,
        name: s.dish.name,
        imageUrl: s.dish.imageUrl,
        price: s.dish.price,
        restaurant: s.dish.restaurant?._id
          ? { id: s.dish.restaurant._id, businessName: s.dish.restaurant.businessName }
          : null,
      },
      createdAt: s.createdAt,
    }));

  const listItems = foodLists
    .filter((fl) => fl.owner)
    .map((fl) => ({
      activityType: "food_list",
      id: fl._id,
      user: { id: fl.owner._id, name: fl.owner.name, avatarUrl: fl.owner.avatarUrl || "" },
      title: fl.title,
      description: fl.description,
      itemCount: fl.items?.length || 0,
      ...(listEng.get(String(fl._id)) || EMPTY_ENGAGEMENT),
      createdAt: fl.createdAt,
    }));

  const dishItems = newDishes
    .filter((d) => d.restaurant)
    .map((d) => ({
      activityType: "new_dish",
      id: d._id,
      restaurant: { id: d.restaurant._id, businessName: d.restaurant.businessName, city: d.restaurant.city },
      dish: {
        id: d._id,
        name: d.name,
        price: d.price,
        imageUrl: d.imageUrl,
        category: d.category,
        calories: d.nutrition?.calories || 0,
      },
      createdAt: d.createdAt,
    }));

  // A source that filled its quota may have more items older than its last
  // one, so nothing older than that point can be shown on this page yet.
  const fullSources = [posts, reviews, savedDishes, foodLists, newDishes].filter((s) => s.length === FEED_LIMIT);
  const boundary = fullSources.length
    ? Math.max(...fullSources.map((s) => new Date(s[s.length - 1].createdAt).getTime()))
    : null;

  const merged = [...postItems, ...reviewItems, ...savedItems, ...listItems, ...dishItems]
    .filter((item) => boundary == null || new Date(item.createdAt).getTime() >= boundary)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const feed = merged.slice(0, FEED_LIMIT);

  let nextCursor = null;
  if (merged.length > FEED_LIMIT || boundary != null) {
    nextCursor = feed.length
      ? new Date(feed[feed.length - 1].createdAt).toISOString()
      : new Date(boundary).toISOString();
  }

  res.json({
    success: true,
    count: feed.length,
    feed,
    nextCursor,
    followsAnyone: followingIds.length > 0 || restaurantIds.length > 0,
  });
});

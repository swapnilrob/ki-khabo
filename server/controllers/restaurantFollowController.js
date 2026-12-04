import asyncHandler from "express-async-handler";
import RestaurantFollow from "../models/RestaurantFollow.js";
import Restaurant from "../models/Restaurant.js";
import { assertValidId } from "../utils/validate.js";

const findPublicRestaurant = (id) =>
  Restaurant.findOne({ _id: id, status: "approved", isActive: true });

const followerCount = (restaurantId) => RestaurantFollow.countDocuments({ restaurant: restaurantId });

// @desc   Follow state + follower count for a restaurant
// @route  GET /api/restaurant-follows/:restaurantId
// @access Public (optionalAuth — isFollowing is false for guests)
export const getRestaurantFollowStatus = asyncHandler(async (req, res) => {
  const { restaurantId } = req.params;
  assertValidId(restaurantId, res, "restaurant id");

  const [followers, edge] = await Promise.all([
    followerCount(restaurantId),
    req.user?.role === "user"
      ? RestaurantFollow.exists({ user: req.user._id, restaurant: restaurantId })
      : null,
  ]);

  res.json({ success: true, isFollowing: !!edge, followers });
});

// @desc   Follow a restaurant
// @route  POST /api/restaurant-follows/:restaurantId
// @access Private (user)
export const followRestaurant = asyncHandler(async (req, res) => {
  const { restaurantId } = req.params;
  assertValidId(restaurantId, res, "restaurant id");

  if (!(await findPublicRestaurant(restaurantId))) {
    res.status(404);
    throw new Error("Restaurant not found");
  }

  const exists = await RestaurantFollow.exists({ user: req.user._id, restaurant: restaurantId });
  if (exists) {
    res.status(409);
    throw new Error("You already follow this restaurant");
  }

  await RestaurantFollow.create({ user: req.user._id, restaurant: restaurantId });
  res.status(201).json({
    success: true,
    isFollowing: true,
    followers: await followerCount(restaurantId),
  });
});

// @desc   Unfollow a restaurant
// @route  DELETE /api/restaurant-follows/:restaurantId
// @access Private (user)
export const unfollowRestaurant = asyncHandler(async (req, res) => {
  const { restaurantId } = req.params;
  assertValidId(restaurantId, res, "restaurant id");

  const edge = await RestaurantFollow.findOneAndDelete({
    user: req.user._id,
    restaurant: restaurantId,
  });
  if (!edge) {
    res.status(404);
    throw new Error("You don't follow this restaurant");
  }

  res.json({
    success: true,
    isFollowing: false,
    followers: await followerCount(restaurantId),
  });
});

// @desc   Restaurants the logged-in user follows
// @route  GET /api/restaurant-follows/mine
// @access Private (user)
export const getMyFollowedRestaurants = asyncHandler(async (req, res) => {
  const edges = await RestaurantFollow.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .populate({
      path: "restaurant",
      select: "businessName city cuisineTypes averageRating priceRange",
      match: { status: "approved", isActive: true },
    });

  const restaurants = edges
    .filter((e) => e.restaurant)
    .map((e) => ({
      id: e.restaurant._id,
      businessName: e.restaurant.businessName,
      city: e.restaurant.city,
      cuisineTypes: e.restaurant.cuisineTypes,
      averageRating: e.restaurant.averageRating,
      priceRange: e.restaurant.priceRange,
      followedAt: e.createdAt,
    }));

  res.json({ success: true, count: restaurants.length, restaurants });
});

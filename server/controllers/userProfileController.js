import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import Follow from "../models/Follow.js";
import Review from "../models/Review.js";
import FoodList from "../models/FoodList.js";
import Post from "../models/Post.js";
import { getEngagement, EMPTY_ENGAGEMENT } from "../utils/socialEngagement.js";
import { assertValidId } from "../utils/validate.js";

// @desc   Public profile: header info, counts, follow state and latest reviews
//         (lists come from GET /api/food-lists/user/:userId)
// @route  GET /api/users/:userId/profile
// @access Public (optionalAuth adds isFollowing / isMe)
export const getUserProfile = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  assertValidId(userId, res, "user id");

  const user = await User.findOne({ _id: userId, role: "user", isActive: true }).select(
    "name location avatarUrl createdAt"
  );
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }

  const isMe = !!req.user && req.user._id.equals(user._id);

  const [counts, reviewCount, listCount, postCount, edge, reviews] = await Promise.all([
    Follow.getCounts(user._id),
    Review.countDocuments({ user: user._id }),
    FoodList.countDocuments(isMe ? { owner: user._id } : { owner: user._id, isPublic: true }),
    Post.countDocuments({ user: user._id }),
    req.user && !isMe ? Follow.exists({ follower: req.user._id, following: user._id }) : null,
    Review.find({ user: user._id })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate("restaurant", "businessName city")
      .populate("dish", "name imageUrl"),
  ]);

  const eng = await getEngagement("review", reviews.map((r) => r._id), req.user?._id);

  res.json({
    success: true,
    profile: {
      id: user._id,
      name: user.name,
      location: user.location,
      avatarUrl: user.avatarUrl || "",
      memberSince: user.createdAt,
      followers: counts.followers,
      following: counts.following,
      reviewCount,
      listCount,
      postCount,
      isMe,
      isFollowing: !!edge,
    },
    reviews: reviews
      .filter((r) => r.restaurant)
      .map((r) => ({
        id: r._id,
        targetType: r.targetType,
        restaurant: { id: r.restaurant._id, businessName: r.restaurant.businessName, city: r.restaurant.city },
        dish: r.dish ? { id: r.dish._id, name: r.dish.name, imageUrl: r.dish.imageUrl } : null,
        rating: r.rating,
        comment: r.comment,
        photos: r.photos || [],
        ownerResponse: r.ownerResponse?.text || null,
        ...(eng.get(String(r._id)) || EMPTY_ENGAGEMENT),
        createdAt: r.createdAt,
      })),
  });
});

import User from "../models/User.js";
import Review from "../models/Review.js";
import Like from "../models/Like.js";
import Comment from "../models/Comment.js";
import Post from "../models/Post.js";
import FoodList from "../models/FoodList.js";
import SavedDish from "../models/SavedDish.js";
import Follow from "../models/Follow.js";
import RestaurantFollow from "../models/RestaurantFollow.js";
import MealPlan from "../models/MealPlan.js";
import MealLog from "../models/MealLog.js";
import Notification from "../models/Notification.js";
import ChatMessage from "../models/ChatMessage.js";
import RewardHistory from "../models/RewardHistory.js";
import Order from "../models/Order.js";
import Image from "../models/Image.js";

// Permanently delete a food-seeker account and what belongs to it.
//
// Removed: reviews (ratings re-synced), posts, food lists, likes, comments,
// follows, saved dishes, meal plans/logs, AI chat, notifications, reward
// history and every uploaded picture.
// Kept: completed orders and subscription payments (the restaurant's and the
// platform's records). Orders still waiting on the restaurant are cancelled
// so nobody prepares food for an account that no longer exists.
export const deleteUserAccount = async (userId) => {
  const [reviews, posts, lists] = await Promise.all([
    Review.find({ user: userId }).select("restaurant dish targetType").lean(),
    Post.find({ user: userId }).select("_id").lean(),
    FoodList.find({ owner: userId }).select("_id").lean(),
  ]);

  // Likes/comments on this user's reviews, posts and lists go too
  const owned = [
    ...reviews.map((r) => ({ targetType: "review", target: r._id })),
    ...posts.map((p) => ({ targetType: "post", target: p._id })),
    ...lists.map((l) => ({ targetType: "food_list", target: l._id })),
  ];
  if (owned.length) {
    await Promise.all([Like.deleteMany({ $or: owned }), Comment.deleteMany({ $or: owned })]);
  }

  await Promise.all([
    Review.deleteMany({ user: userId }),
    Post.deleteMany({ user: userId }),
    FoodList.deleteMany({ owner: userId }),
    Like.deleteMany({ user: userId }),
    Comment.deleteMany({ user: userId }),
    SavedDish.deleteMany({ user: userId }),
    Follow.deleteMany({ $or: [{ follower: userId }, { following: userId }] }),
    RestaurantFollow.deleteMany({ user: userId }),
    MealPlan.deleteMany({ user: userId }),
    MealLog.deleteMany({ user: userId }),
    Notification.deleteMany({ user: userId }),
    ChatMessage.deleteMany({ user: userId }),
    RewardHistory.deleteMany({ user: userId }),
    Image.deleteMany({ owner: userId }),
    Order.updateMany(
      { user: userId, status: { $in: ["pending", "approved", "rescheduled"] } },
      { $set: { status: "cancelled" } }
    ),
  ]);

  // Ratings no longer include the deleted reviews
  const restaurants = new Set();
  const dishes = new Set();
  for (const r of reviews) {
    if (r.targetType === "restaurant") restaurants.add(String(r.restaurant));
    else if (r.dish) dishes.add(String(r.dish));
  }
  await Promise.all([
    ...[...restaurants].map((id) => Review.syncRestaurantRating(id)),
    ...[...dishes].map((id) => Review.syncDishRating(id)),
  ]);

  await User.deleteOne({ _id: userId });
};

import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import Restaurant from "../models/Restaurant.js";
import Settings from "../models/Settings.js";
import notify from "../utils/notify.js";
import { applicationDecisionEmail } from "../utils/emailTemplates.js";
import Review from "../models/Review.js";
import { deleteSocialFor } from "../utils/socialEngagement.js";
import { reversePoints } from "./rewardController.js";
import Dish from "../models/Dish.js";
import Order from "../models/Order.js";
import Subscription from "../models/Subscription.js";
import { dhakaDateStr, dhakaDayStart, addDays } from "../utils/dhakaTime.js";


// @desc   Platform overview stats
// @route  GET /api/admin/stats
export const getStats = asyncHandler(async (req, res) => {
  const [users, owners, pending, approved, rejected, premium] =
    await Promise.all([
      User.countDocuments({ role: "user" }),
      User.countDocuments({ role: "owner" }),
      Restaurant.countDocuments({ status: "pending" }),
      Restaurant.countDocuments({ status: "approved" }),
      Restaurant.countDocuments({ status: "rejected" }),
      // An expired subscription isn't a premium subscriber
      User.countDocuments({
        isPremium: true,
        $or: [{ premiumExpiry: null }, { premiumExpiry: { $gt: new Date() } }],
      }),
    ]);

  res.json({
    success: true,
    stats: {
      totalUsers: users,
      totalOwners: owners,
      premiumSubscribers: premium,
      pendingRestaurants: pending,
      approvedRestaurants: approved,
      rejectedRestaurants: rejected,
    },
  });
});

// Same rule as the owner analytics (M3-3): approved + completed food orders
const REVENUE_STATUSES = ["approved", "completed"];
const RANGE_DAYS = [7, 30, 90];

// @desc   Daily charts — orders, revenue and new sign-ups per Dhaka day
// @route  GET /api/admin/stats/timeseries?days=30
export const getTimeseries = asyncHandler(async (req, res) => {
  const days = RANGE_DAYS.includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const today = dhakaDateStr();
  const firstDay = addDays(today, -(days - 1));
  const since = dhakaDayStart(firstDay);
  // Group by calendar day in Bangladesh, not UTC
  const dayKey = { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Dhaka" } };

  const [orders, users, subs] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: dayKey,
          orders: { $sum: { $cond: [{ $eq: ["$type", "order"] }, 1, 0] } },
          reservations: { $sum: { $cond: [{ $eq: ["$type", "reservation"] }, 1, 0] } },
          revenue: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ["$type", "order"] }, { $in: ["$status", REVENUE_STATUSES] }] },
                "$totalAmount",
                0,
              ],
            },
          },
        },
      },
    ]),
    User.aggregate([
      { $match: { createdAt: { $gte: since }, role: { $in: ["user", "owner"] } } },
      {
        $group: {
          _id: dayKey,
          users: { $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] } },
          owners: { $sum: { $cond: [{ $eq: ["$role", "owner"] }, 1, 0] } },
        },
      },
    ]),
    Subscription.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: dayKey, subscriptionRevenue: { $sum: "$amount" } } },
    ]),
  ]);

  const byDay = (rows) => new Map(rows.map((r) => [r._id, r]));
  const o = byDay(orders);
  const u = byDay(users);
  const sb = byDay(subs);

  // Every day in the range, zeros included, so the charts have no gaps
  const series = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(firstDay, i);
    series.push({
      date,
      orders: o.get(date)?.orders || 0,
      reservations: o.get(date)?.reservations || 0,
      revenue: Math.round(o.get(date)?.revenue || 0),
      subscriptionRevenue: Math.round(sb.get(date)?.subscriptionRevenue || 0),
      newUsers: u.get(date)?.users || 0,
      newOwners: u.get(date)?.owners || 0,
    });
  }

  const sum = (k) => series.reduce((s, d) => s + d[k], 0);
  res.json({
    success: true,
    days,
    from: firstDay,
    to: today,
    series,
    totals: {
      orders: sum("orders"),
      reservations: sum("reservations"),
      revenue: sum("revenue"),
      subscriptionRevenue: sum("subscriptionRevenue"),
      newUsers: sum("newUsers"),
      newOwners: sum("newOwners"),
    },
  });
});

// @desc   List restaurants filtered by status
// @route  GET /api/admin/restaurants?status=pending
export const getRestaurants = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const filter = status ? { status } : {};

  const restaurants = await Restaurant.find(filter)
    .populate("owner", "name email phone")
    .sort({ createdAt: -1 });

  res.json({ success: true, count: restaurants.length, restaurants });
});

// @desc   Approve or reject a restaurant
// @route  PATCH /api/admin/restaurants/:id/status
export const updateRestaurantStatus = asyncHandler(async (req, res) => {
  const { status, rejectionReason } = req.body;

  if (!["approved", "rejected"].includes(status)) {
    res.status(400);
    throw new Error("Status must be either 'approved' or 'rejected'");
  }

  const restaurant = await Restaurant.findById(req.params.id).populate(
    "owner",
    "name email"
  );
  if (!restaurant) {
    res.status(404);
    throw new Error("Restaurant not found");
  }

  restaurant.status = status;
  restaurant.rejectionReason =
    status === "rejected" ? rejectionReason || "Not specified" : "";
  restaurant.reviewedBy = req.user._id;
  restaurant.reviewedAt = new Date();
  await restaurant.save();

  if (!restaurant.owner) {
    return res.json({ success: true, message: `Restaurant ${status} (owner account no longer exists)`, restaurant });
  }
  const tpl = applicationDecisionEmail(restaurant.owner.name, restaurant.businessName, status, restaurant.rejectionReason);
  notify({ userId: restaurant.owner._id, userEmail: restaurant.owner.email, type: status === "approved" ? "application_approved" : "application_rejected", title: "Restaurant " + status, message: "Your restaurant " + restaurant.businessName + " has been " + status + ".", link: "/owner", emailSubject: tpl.subject, emailHtml: tpl.html });

  res.json({
    success: true,
    message: `Restaurant ${status} successfully`,
    restaurant,
  });
});

// @desc   Deactivate / reactivate a restaurant
// @route  PATCH /api/admin/restaurants/:id/toggle-active
export const toggleRestaurantActive = asyncHandler(async (req, res) => {
  const restaurant = await Restaurant.findById(req.params.id);
  if (!restaurant) {
    res.status(404);
    throw new Error("Restaurant not found");
  }

  restaurant.isActive = !restaurant.isActive;
  await restaurant.save();

  res.json({
    success: true,
    message: restaurant.isActive
      ? "Restaurant reactivated"
      : "Restaurant deactivated",
    isActive: restaurant.isActive,
  });
});

// @desc   List all users
// @route  GET /api/admin/users?role=user
export const getUsers = asyncHandler(async (req, res) => {
  const { role } = req.query;
  const filter = role ? { role } : {};

  const users = await User.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, count: users.length, users });
});

// @desc   Deactivate / reactivate a user
// @route  PATCH /api/admin/users/:id/toggle-active
export const toggleUserActive = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) {
    res.status(404);
    throw new Error("User not found");
  }
  if (user.role === "admin") {
    res.status(400);
    throw new Error("Admin accounts cannot be deactivated");
  }

  user.isActive = !user.isActive;
  await user.save();

  res.json({
    success: true,
    message: user.isActive ? "Account reactivated" : "Account deactivated",
    isActive: user.isActive,
  });
});

// @desc   Get platform settings
// @route  GET /api/admin/settings
export const getSettings = asyncHandler(async (req, res) => {
  let settings = await Settings.findOne({ key: "platform" });
  if (!settings) settings = await Settings.create({ key: "platform" });
  res.json({ success: true, settings });
});

// @desc   Update platform settings
// @route  PUT /api/admin/settings
export const updateSettings = asyncHandler(async (req, res) => {
  const { monthlyPrice, yearlyPrice, pointsPerTaka, featuredRestaurants } =
    req.body;

  // Bad values here break pricing/rewards maths everywhere — reject them
  const positive = (v) => Number.isFinite(Number(v)) && Number(v) > 0;
  if (monthlyPrice != null && !positive(monthlyPrice)) { res.status(400); throw new Error("Monthly price must be a positive number"); }
  if (yearlyPrice != null && !positive(yearlyPrice)) { res.status(400); throw new Error("Yearly price must be a positive number"); }
  if (pointsPerTaka != null && !(Number.isInteger(Number(pointsPerTaka)) && Number(pointsPerTaka) >= 1)) {
    res.status(400);
    throw new Error("Points per ৳1 must be a whole number of at least 1");
  }

  const updates = { updatedBy: req.user._id };
  if (monthlyPrice != null) updates.monthlyPrice = Number(monthlyPrice);
  if (yearlyPrice != null) updates.yearlyPrice = Number(yearlyPrice);
  if (pointsPerTaka != null) updates.pointsPerTaka = Number(pointsPerTaka);
  if (featuredRestaurants) updates.featuredRestaurants = featuredRestaurants;

  const settings = await Settings.findOneAndUpdate(
    { key: "platform" },
    { $set: updates },
    { new: true, upsert: true, runValidators: true }
  );

  res.json({ success: true, message: "Settings updated", settings });
});

// @desc   Get all reviews, optionally only flagged
// @route  GET /api/admin/reviews?flagged=true
export const getReviews = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.flagged === "true") filter.flagged = true;

  const reviews = await Review.find(filter)
    .populate("user", "name email")
    .populate("restaurant", "businessName")
    .populate("dish", "name")
    .sort({ createdAt: -1 });

  res.json({ success: true, count: reviews.length, reviews });
});

// @desc   Remove a review (moderation)
// @route  DELETE /api/admin/reviews/:id
export const removeReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) {
    res.status(404);
    throw new Error("Review not found");
  }

  const restaurantId = review.restaurant;
  await review.deleteOne();
  await deleteSocialFor("review", review._id); // M2-4 likes & comments
  await reversePoints(review.user, "review_written", "review_removed", review._id, "Review removed by moderator");

  // Recalculate the stored averages
  await Review.syncRestaurantRating(restaurantId);
  if (review.targetType === "dish") await Review.syncDishRating(review.dish);

  res.json({ success: true, message: "Review removed" });
});

// @desc   Unflag a review (approve it after moderation)
// @route  PATCH /api/admin/reviews/:id/unflag
export const unflagReview = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) {
    res.status(404);
    throw new Error("Review not found");
  }

  review.flagged = false;
  review.flagReason = "";
  await review.save();

  res.json({ success: true, message: "Review approved" });
});

// @desc   Get dishes with unverified nutrition
// @route  GET /api/admin/dishes?verified=false
export const getDishes = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.verified === "false") filter.nutritionVerified = false;
  if (req.query.verified === "true") filter.nutritionVerified = true;

  const dishes = await Dish.find(filter)
    .populate("restaurant", "businessName")
    .sort({ createdAt: -1 });

  res.json({ success: true, count: dishes.length, dishes });
});

// @desc   Verify or reject a dish's nutritional data
// @route  PATCH /api/admin/dishes/:id/verify
export const verifyDishNutrition = asyncHandler(async (req, res) => {
  const dish = await Dish.findById(req.params.id);
  if (!dish) {
    res.status(404);
    throw new Error("Dish not found");
  }

  dish.nutritionVerified = req.body.verified !== false;
  await dish.save();

  res.json({
    success: true,
    message: dish.nutritionVerified ? "Nutrition data verified" : "Verification removed",
    nutritionVerified: dish.nutritionVerified,
  });
});
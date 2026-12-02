import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import Settings from "../models/Settings.js";
import RewardHistory from "../models/RewardHistory.js";

// M3-7 — Premium users earn loyalty points for placing orders, writing
// reviews, completing a weekly meal plan and buying/renewing a subscription.
// Points convert into ৳ credit that is taken off the next subscription.

// Fixed points per action. Orders are variable — see orderPoints().
const POINTS_TABLE = {
  review_written: 50,
  subscription_purchased: 200,
  subscription_renewed: 300,
  meal_plan_completed: 100,
};

// 1 point per ৳10 spent, at least 10 points per completed order
const ORDER_POINTS_PER_TAKA = 0.1;
const ORDER_MIN_POINTS = 10;
export const orderPoints = (amount = 0) =>
  Math.max(ORDER_MIN_POINTS, Math.floor((Number(amount) || 0) * ORDER_POINTS_PER_TAKA));

// What the Rewards page shows under "How to earn"
const EARN_RULES = [
  { action: "order_completed", label: "Complete a food order", points: `1 per ৳10 (min ${ORDER_MIN_POINTS})` },
  { action: "review_written", label: "Write a review", points: POINTS_TABLE.review_written },
  { action: "meal_plan_completed", label: "Plan all 7 days of a meal plan", points: POINTS_TABLE.meal_plan_completed },
  { action: "subscription_purchased", label: "Buy Premium", points: POINTS_TABLE.subscription_purchased },
  { action: "subscription_renewed", label: "Renew Premium", points: POINTS_TABLE.subscription_renewed },
];

// isPremium alone can be stale after expiry — check the date too
export const isPremiumActive = (user) =>
  !!user?.isPremium && (!user.premiumExpiry || user.premiumExpiry > new Date());

const getSettings = async () =>
  (await Settings.findOne({ key: "platform" })) || Settings.create({ key: "platform" });

// Safe divisor even if an admin saved 0 or a bad value
const pointsPerTakaOf = (settings) => Math.max(1, Math.floor(Number(settings?.pointsPerTaka) || 20));

// Helper — award points to a user (called by other controllers).
// Idempotent per (user, action, referenceId): the history row is written
// first under a unique index, so the same order/review/plan can never pay
// out twice, even if two requests race. Never throws — rewards must not
// break the action that triggered them.
export const awardPoints = async (userId, action, description, referenceId = null, { amount } = {}) => {
  try {
    const user = await User.findById(userId).select("isPremium premiumExpiry role");
    if (!user || user.role !== "user" || !isPremiumActive(user)) return null;

    const points = action === "order_completed" ? orderPoints(amount) : POINTS_TABLE[action];
    if (!points) return null;

    const record = await RewardHistory.create({
      user: userId,
      points,
      action,
      description,
      reference: referenceId,
    });

    const updated = await User.findByIdAndUpdate(
      userId,
      { $inc: { rewardPoints: points } },
      { new: true, projection: "rewardPoints" }
    );

    return { points, total: updated?.rewardPoints, record };
  } catch (err) {
    if (err.code !== 11000) console.error("[REWARDS] award failed:", err.message);
    return null; // 11000 = already awarded for this reference
  }
};

// Take back points when the thing that earned them is removed (e.g. a
// deleted review), so delete-and-rewrite can't farm points. Balance never
// goes below zero.
export const reversePoints = async (userId, earnedAction, reversalAction, referenceId, description) => {
  try {
    const earned = await RewardHistory.findOne({ user: userId, action: earnedAction, reference: referenceId });
    if (!earned) return null;

    await RewardHistory.create({
      user: userId,
      points: -earned.points,
      action: reversalAction,
      description,
      reference: referenceId,
    });

    const res = await User.updateOne(
      { _id: userId, rewardPoints: { $gte: earned.points } },
      { $inc: { rewardPoints: -earned.points } }
    );
    if (res.matchedCount === 0) await User.updateOne({ _id: userId }, { $set: { rewardPoints: 0 } });
    return earned.points;
  } catch (err) {
    if (err.code !== 11000) console.error("[REWARDS] reverse failed:", err.message);
    return null;
  }
};

// @desc   Get reward points summary and history
// @route  GET /api/rewards
// @access Private (user)
export const getRewards = asyncHandler(async (req, res) => {
  const [user, history, settings] = await Promise.all([
    User.findById(req.user._id).select("rewardPoints rewardCredit isPremium premiumExpiry"),
    RewardHistory.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50),
    getSettings(),
  ]);

  const pointsPerTaka = pointsPerTakaOf(settings);

  res.json({
    success: true,
    isPremium: isPremiumActive(user),
    rewardPoints: user.rewardPoints,
    rewardCredit: user.rewardCredit || 0,
    pointsPerTaka,
    // ৳ the current balance could be turned into right now
    discountValue: Math.floor(user.rewardPoints / pointsPerTaka),
    earnRules: EARN_RULES,
    history,
  });
});

// @desc   Redeem points → ৳ credit applied automatically at the next
//         subscription checkout. Any user with points may redeem (a lapsed
//         member needs the credit precisely when renewing).
// @route  POST /api/rewards/redeem
// @access Private (user)
export const redeemPoints = asyncHandler(async (req, res) => {
  const requested = Number(req.body.pointsToRedeem);
  if (!Number.isInteger(requested) || requested <= 0) {
    res.status(400);
    throw new Error("Please specify a whole number of points to redeem");
  }

  const settings = await getSettings();
  const pointsPerTaka = pointsPerTakaOf(settings);
  const discount = Math.floor(requested / pointsPerTaka);

  if (discount < 1) {
    res.status(400);
    throw new Error(`You need at least ${pointsPerTaka} points for ৳1 discount`);
  }

  // Only spend whole-taka multiples — leftover points stay in the balance
  const cost = discount * pointsPerTaka;

  // Atomic check-and-spend: no double-spend if two requests race
  const user = await User.findOneAndUpdate(
    { _id: req.user._id, rewardPoints: { $gte: cost } },
    { $inc: { rewardPoints: -cost, rewardCredit: discount } },
    { new: true }
  );
  if (!user) {
    const current = await User.findById(req.user._id).select("rewardPoints");
    res.status(400);
    throw new Error(`You only have ${current?.rewardPoints ?? 0} points available`);
  }

  await RewardHistory.create({
    user: req.user._id,
    points: -cost,
    action: "points_redeemed",
    description: `Redeemed ${cost} points for ৳${discount} subscription credit`,
  });

  res.json({
    success: true,
    message: `Redeemed ${cost} points for ৳${discount} credit — it will be taken off your next subscription`,
    discount,
    pointsSpent: cost,
    remainingPoints: user.rewardPoints,
    rewardCredit: user.rewardCredit,
  });
});

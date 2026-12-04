import asyncHandler from "express-async-handler";
import Dish from "../models/Dish.js";
import Review from "../models/Review.js";
import Restaurant from "../models/Restaurant.js";
import Order from "../models/Order.js";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

const TZ = "Asia/Dhaka";
const TZ_OFFSET = "+06:00";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const REVENUE_STATUSES = ["approved", "completed"];
const CATEGORIES = ["appetizer", "main", "dessert", "beverage", "side", "combo"];

const getOwnedRestaurant = async (userId, res) => {
  const restaurant = await Restaurant.findOne({ owner: userId });
  if (!restaurant) {
    res.status(404);
    throw new Error("No restaurant registered for this account");
  }
  return restaurant;
};

// ?from=YYYY-MM-DD&to=YYYY-MM-DD (both optional, both inclusive, Dhaka days)
// Returns a Mongo filter on createdAt plus the parsed dates.
const parseRange = (req, res) => {
  const { from, to } = req.query;
  const createdAt = {};

  const parseDay = (value, label, endOfDay) => {
    if (!DATE_RE.test(value)) {
      res.status(400);
      throw new Error(`Invalid '${label}' date — use YYYY-MM-DD`);
    }
    const d = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}${TZ_OFFSET}`);
    if (Number.isNaN(d.getTime())) {
      res.status(400);
      throw new Error(`Invalid '${label}' date`);
    }
    return d;
  };

  if (from) createdAt.$gte = parseDay(from, "from", false);
  if (to) createdAt.$lte = parseDay(to, "to", true);

  if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
    res.status(400);
    throw new Error("'from' must be on or before 'to'");
  }

  return {
    match: Object.keys(createdAt).length ? { createdAt } : {},
    start: createdAt.$gte || null,
    end: createdAt.$lte || null,
  };
};

// Daily points for ranges up to ~2 months, monthly points otherwise
const pickBucket = ({ start, end }) => {
  if (start && end && end - start <= 62 * DAY_MS) return "day";
  return "month";
};

const periodExpr = (bucket) => ({
  $dateToString: {
    format: bucket === "day" ? "%Y-%m-%d" : "%Y-%m",
    date: "$createdAt",
    timezone: TZ,
  },
});

// Joins each order item to its Dish so we know its category
const lookupDishStages = () => [
  { $unwind: "$items" },
  {
    $lookup: {
      from: Dish.collection.name,
      localField: "items.dish",
      foreignField: "_id",
      as: "dishDoc",
    },
  },
  { $unwind: { path: "$dishDoc", preserveNullAndEmptyArrays: true } },
];

// ─────────────────────────────────────────────────────────────
// Menu (current state — not date-filtered)
// ─────────────────────────────────────────────────────────────

// @desc   Menu overview stats
// @route  GET /api/analytics/menu-overview
// @access Private/Owner
export const getMenuOverview = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const dishes = await Dish.find({ restaurant: restaurant._id });

  let totalPrice = 0;
  let totalCal = 0;
  let available = 0;
  let unavailable = 0;
  const categories = {};

  dishes.forEach((d) => {
    totalPrice += d.price;
    totalCal += d.nutrition?.calories || 0;
    if (d.isAvailable) available++;
    else unavailable++;
    (categories[d.category] ||= []).push(d.name);
  });

  const categoryBreakdown = Object.entries(categories).map(([cat, items]) => ({
    category: cat,
    count: items.length,
    dishes: items,
  }));

  const priceRanges = [
    { range: "Under ৳100", count: 0 },
    { range: "৳100-300", count: 0 },
    { range: "৳300-500", count: 0 },
    { range: "Over ৳500", count: 0 },
  ];
  dishes.forEach((d) => {
    if (d.price < 100) priceRanges[0].count++;
    else if (d.price <= 300) priceRanges[1].count++;
    else if (d.price <= 500) priceRanges[2].count++;
    else priceRanges[3].count++;
  });

  res.json({
    success: true,
    overview: {
      totalDishes: dishes.length,
      available,
      unavailable,
      avgPrice: dishes.length > 0 ? Math.round(totalPrice / dishes.length) : 0,
      avgCalories: dishes.length > 0 ? Math.round(totalCal / dishes.length) : 0,
      categoryBreakdown,
      priceRanges,
    },
  });
});

// @desc   Top-rated and most-reviewed dishes (all time)
// @route  GET /api/analytics/dish-rankings
// @access Private/Owner
export const getDishRankings = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const dishes = await Dish.find({ restaurant: restaurant._id });

  // One aggregation for all dish ratings instead of one query per dish
  const ratings = await Review.aggregate([
    { $match: { targetType: "dish", dish: { $in: dishes.map((d) => d._id) } } },
    { $group: { _id: "$dish", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  const ratingMap = new Map(ratings.map((r) => [r._id.toString(), r]));

  const dishesWithRatings = dishes.map((d) => {
    const r = ratingMap.get(d._id.toString());
    return {
      id: d._id,
      name: d.name,
      category: d.category,
      price: d.price,
      calories: d.nutrition?.calories || 0,
      isAvailable: d.isAvailable,
      averageRating: r ? Math.round(r.avg * 10) / 10 : 0,
      totalReviews: r ? r.count : 0,
    };
  });

  const reviewed = dishesWithRatings.filter((d) => d.totalReviews > 0);

  res.json({
    success: true,
    rankings: {
      topRated: [...reviewed].sort((a, b) => b.averageRating - a.averageRating).slice(0, 10),
      mostReviewed: [...reviewed].sort((a, b) => b.totalReviews - a.totalReviews).slice(0, 10),
      lowestRated: [...reviewed].sort((a, b) => a.averageRating - b.averageRating).slice(0, 5),
    },
  });
});

// ─────────────────────────────────────────────────────────────
// Reviews (date-filtered)
// ─────────────────────────────────────────────────────────────

// @desc   Restaurant rating over time
// @route  GET /api/analytics/rating-trend?from&to
// @access Private/Owner
export const getRatingTrend = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);
  const bucket = pickBucket(range);

  const trend = await Review.aggregate([
    { $match: { restaurant: restaurant._id, targetType: "restaurant", ...range.match } },
    {
      $group: {
        _id: periodExpr(bucket),
        avgRating: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.json({
    success: true,
    bucket,
    trend: trend.map((t) => ({
      period: t._id,
      avgRating: Math.round(t.avgRating * 10) / 10,
      reviewCount: t.count,
    })),
  });
});

// @desc   Review summary stats
// @route  GET /api/analytics/review-summary?from&to
// @access Private/Owner
export const getReviewSummary = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);

  const reviews = await Review.find({ restaurant: restaurant._id, ...range.match });

  const total = reviews.length;
  const withResponse = reviews.filter((r) => r.ownerResponse?.text).length;

  const starDist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  reviews.forEach((r) => {
    const star = Math.round(r.rating);
    if (star >= 1 && star <= 5) starDist[star]++;
  });

  const avgRating =
    total > 0 ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / total) * 10) / 10 : 0;

  res.json({
    success: true,
    summary: {
      totalReviews: total,
      avgRating,
      restaurantReviews: reviews.filter((r) => r.targetType === "restaurant").length,
      dishReviews: reviews.filter((r) => r.targetType === "dish").length,
      responded: withResponse,
      awaitingResponse: total - withResponse,
      starDistribution: starDist,
    },
  });
});

// ─────────────────────────────────────────────────────────────
// Orders & revenue (date-filtered)
// Revenue = orders with status approved or completed.
// ─────────────────────────────────────────────────────────────

// @desc   Order overview — totals, revenue, status breakdown
// @route  GET /api/analytics/order-overview?from&to
// @access Private/Owner
export const getOrderOverview = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);
  const orders = await Order.find({ restaurant: restaurant._id, ...range.match });

  const foodOrders = orders.filter((o) => o.type === "order");
  const revenueOrders = foodOrders.filter((o) => REVENUE_STATUSES.includes(o.status));
  const totalRevenue = revenueOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

  const statusBreakdown = {};
  orders.forEach((o) => {
    statusBreakdown[o.status] = (statusBreakdown[o.status] || 0) + 1;
  });

  res.json({
    success: true,
    orderOverview: {
      totalOrders: foodOrders.length,
      totalReservations: orders.filter((o) => o.type === "reservation").length,
      totalRevenue,
      // average of orders that actually earned money (not rejected/cancelled)
      avgOrderValue: revenueOrders.length > 0 ? Math.round(totalRevenue / revenueOrders.length) : 0,
      statusBreakdown,
    },
  });
});

// @desc   Best-selling dishes by quantity
// @route  GET /api/analytics/best-sellers?from&to
// @access Private/Owner
export const getBestSellers = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);

  const result = await Order.aggregate([
    {
      $match: {
        restaurant: restaurant._id,
        type: "order",
        status: { $in: REVENUE_STATUSES },
        ...range.match,
      },
    },
    ...lookupDishStages(),
    {
      $group: {
        _id: "$items.dish",
        name: { $first: "$items.name" },
        category: { $first: { $ifNull: ["$dishDoc.category", "removed"] } },
        totalQuantity: { $sum: "$items.quantity" },
        totalRevenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        orderCount: { $sum: 1 },
      },
    },
    { $sort: { totalQuantity: -1 } },
    { $limit: 10 },
  ]);

  res.json({ success: true, bestSellers: result });
});

// @desc   Revenue over time — all dishes, or one menu category
// @route  GET /api/analytics/revenue-trend?from&to&category
// @access Private/Owner
export const getRevenueTrend = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);
  const bucket = pickBucket(range);
  const category = req.query.category && req.query.category !== "all" ? req.query.category : null;

  if (category && !CATEGORIES.includes(category)) {
    res.status(400);
    throw new Error("Unknown menu category");
  }

  const match = {
    restaurant: restaurant._id,
    type: "order",
    status: { $in: REVENUE_STATUSES },
    ...range.match,
  };

  const pipeline = category
    ? [
        { $match: match },
        ...lookupDishStages(),
        { $match: { "dishDoc.category": category } },
        {
          $group: {
            _id: periodExpr(bucket),
            revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
            orders: { $addToSet: "$_id" },
          },
        },
        { $project: { revenue: 1, orderCount: { $size: "$orders" } } },
        { $sort: { _id: 1 } },
      ]
    : [
        { $match: match },
        {
          $group: {
            _id: periodExpr(bucket),
            revenue: { $sum: "$totalAmount" },
            orderCount: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ];

  const trend = await Order.aggregate(pipeline);

  res.json({
    success: true,
    bucket,
    category: category || "all",
    revenueTrend: trend.map((t) => ({
      period: t._id,
      revenue: t.revenue,
      orderCount: t.orderCount,
    })),
  });
});

// @desc   Revenue per menu category
// @route  GET /api/analytics/revenue-by-category?from&to
// @access Private/Owner
export const getRevenueByCategory = asyncHandler(async (req, res) => {
  const restaurant = await getOwnedRestaurant(req.user._id, res);
  const range = parseRange(req, res);

  const rows = await Order.aggregate([
    {
      $match: {
        restaurant: restaurant._id,
        type: "order",
        status: { $in: REVENUE_STATUSES },
        ...range.match,
      },
    },
    ...lookupDishStages(),
    {
      $group: {
        // dishes deleted from the menu since the order are grouped as "removed"
        _id: { $ifNull: ["$dishDoc.category", "removed"] },
        revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        quantity: { $sum: "$items.quantity" },
        orders: { $addToSet: "$_id" },
      },
    },
    {
      $project: {
        _id: 0,
        category: "$_id",
        revenue: 1,
        quantity: 1,
        orderCount: { $size: "$orders" },
      },
    },
    { $sort: { revenue: -1 } },
  ]);

  const total = rows.reduce((s, r) => s + r.revenue, 0);

  res.json({
    success: true,
    totalRevenue: total,
    categories: rows.map((r) => ({
      ...r,
      share: total > 0 ? Math.round((r.revenue / total) * 1000) / 10 : 0,
    })),
  });
});

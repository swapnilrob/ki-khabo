import express from "express";
import {
  getMenuOverview,
  getDishRankings,
  getRatingTrend,
  getReviewSummary,
  getOrderOverview,
  getBestSellers,
  getRevenueTrend,
  getRevenueByCategory,
} from "../controllers/analyticsController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();
router.use(protect, authorize("owner"));

// Current menu state (no date range)
router.get("/menu-overview", getMenuOverview);
router.get("/dish-rankings", getDishRankings);

// Accept ?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get("/rating-trend", getRatingTrend);
router.get("/review-summary", getReviewSummary);
router.get("/order-overview", getOrderOverview);
router.get("/best-sellers", getBestSellers);
router.get("/revenue-trend", getRevenueTrend); // also ?category=main|dessert|…
router.get("/revenue-by-category", getRevenueByCategory);

export default router;

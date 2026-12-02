import express from "express";
import { getRewards, redeemPoints } from "../controllers/rewardController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", protect, authorize("user"), getRewards);
router.post("/redeem", protect, authorize("user"), redeemPoints);

export default router; 
import express from "express";
import { chatToOrder } from "../controllers/orderChatController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

// Chat-to-Order — food-seekers only (it builds a cart they can order)
router.post("/", protect, authorize("user"), chatToOrder);

export default router;

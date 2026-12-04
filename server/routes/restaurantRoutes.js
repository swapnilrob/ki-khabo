import express from "express";
import {
  getPublicRestaurants,
  getMyRestaurant,
  updateMyCover,
} from "../controllers/restaurantController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", getPublicRestaurants);
router.get("/my-restaurant", protect, authorize("owner"), getMyRestaurant);
router.put("/my-restaurant/cover", protect, authorize("owner"), updateMyCover);

export default router;
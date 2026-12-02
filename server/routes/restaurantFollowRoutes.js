import express from "express";
import {
  getRestaurantFollowStatus,
  followRestaurant,
  unfollowRestaurant,
  getMyFollowedRestaurants,
} from "../controllers/restaurantFollowController.js";
import { protect, authorize, optionalAuth } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/mine", protect, authorize("user"), getMyFollowedRestaurants);
router.get("/:restaurantId", optionalAuth, getRestaurantFollowStatus);
router.post("/:restaurantId", protect, authorize("user"), followRestaurant);
router.delete("/:restaurantId", protect, authorize("user"), unfollowRestaurant);

export default router;

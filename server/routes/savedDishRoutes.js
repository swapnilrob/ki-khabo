import express from "express";
import {
  saveDish,
  unsaveDish,
  getMySavedDishes,
  getMyCollections,
  getMySavedIds,
} from "../controllers/savedDishController.js";
import { protect, authorize } from "../middleware/authMiddleware.js";

const router = express.Router();

// Collections are only browsable by their owner — everything here needs auth.
router.get("/mine", protect, authorize("user"), getMySavedDishes);
router.get("/collections", protect, authorize("user"), getMyCollections);
router.get("/ids", protect, authorize("user"), getMySavedIds);
router.post("/", protect, authorize("user"), saveDish);
router.delete("/:id", protect, authorize("user"), unsaveDish);

export default router;

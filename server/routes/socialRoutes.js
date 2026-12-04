import express from "express";
import {
  likeTarget,
  unlikeTarget,
  getComments,
  addComment,
  deleteComment,
} from "../controllers/socialController.js";
import { protect, authorize, optionalAuth } from "../middleware/authMiddleware.js";

const router = express.Router();

// :targetType is "review", "post" or "food_list"
router.delete("/comments/:commentId", protect, authorize("user"), deleteComment);

router.post("/:targetType/:targetId/like", protect, authorize("user"), likeTarget);
router.delete("/:targetType/:targetId/like", protect, authorize("user"), unlikeTarget);

router.get("/:targetType/:targetId/comments", optionalAuth, getComments);
router.post("/:targetType/:targetId/comments", protect, authorize("user"), addComment);

export default router;

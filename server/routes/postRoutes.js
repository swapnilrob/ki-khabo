import express from "express";
import { createPost, deletePost, getUserPosts } from "../controllers/postController.js";
import { protect, authorize, optionalAuth } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, authorize("user"), createPost);
router.get("/user/:userId", optionalAuth, getUserPosts);
router.delete("/:id", protect, authorize("user"), deletePost);

export default router;

import express from "express";
import {
  followUser,
  unfollowUser,
  getFollowers,
  getFollowing,
  getFollowStatus,
  searchUsers,
  getSuggestions,
} from "../controllers/followController.js";
import { protect, authorize, optionalAuth } from "../middleware/authMiddleware.js";

const router = express.Router();

// ── Fixed paths (MUST be above /:userId routes) ──
router.get("/search", protect, authorize("user"), searchUsers);
router.get("/suggestions", protect, authorize("user"), getSuggestions);

// ── Public reads (profile pages are browsable before signing up) ──
// optionalAuth: a logged-in viewer also gets isFollowing per person
router.get("/:userId/followers", optionalAuth, getFollowers);
router.get("/:userId/following", optionalAuth, getFollowing);

// ── Logged-in user actions ──
router.get("/:userId/status", protect, authorize("user"), getFollowStatus);
router.post("/:userId", protect, authorize("user"), followUser);
router.delete("/:userId", protect, authorize("user"), unfollowUser);

export default router;

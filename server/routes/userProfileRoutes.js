import express from "express";
import { getUserProfile } from "../controllers/userProfileController.js";
import { optionalAuth } from "../middleware/authMiddleware.js";

const router = express.Router();

// Public — profiles are browsable before signing up
router.get("/:userId/profile", optionalAuth, getUserProfile);

export default router;

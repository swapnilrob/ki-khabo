import express from "express";
import {
  registerUser,
  registerOwner,
  login,
  getMe,
  updateMe,
  forgotPassword,
  resetPassword,
  deleteMe,
} from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/register", registerUser);
router.post("/register-owner", registerOwner);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password/:token", resetPassword);
router.route("/me").get(protect, getMe).put(protect, updateMe).delete(protect, deleteMe);

export default router;
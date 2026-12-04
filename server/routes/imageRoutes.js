import express from "express";
import { uploadImage, getImage } from "../controllers/imageController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/", protect, uploadImage);
router.get("/:id", getImage);

export default router;

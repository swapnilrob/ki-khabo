import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import Image, { IMAGE_KINDS } from "../models/Image.js";
import { parseImageDataUrl } from "../utils/images.js";

const DAILY_UPLOAD_LIMIT = 100;

// @desc   Upload one picture (a data URL the browser already shrank).
//         Returns its URL to put on an avatar, dish, review, post…
// @route  POST /api/images   { dataUrl, kind }
// @access Private
export const uploadImage = asyncHandler(async (req, res) => {
  const { dataUrl, kind } = req.body;
  if (!IMAGE_KINDS.includes(kind)) {
    res.status(400);
    throw new Error(`kind must be one of: ${IMAGE_KINDS.join(", ")}`);
  }
  if ((kind === "restaurant" || kind === "dish") && req.user.role !== "owner") {
    res.status(403);
    throw new Error("Only restaurant owners can upload restaurant or dish pictures");
  }

  const parsed = parseImageDataUrl(dataUrl);
  if (parsed.error) {
    res.status(400);
    throw new Error(parsed.error);
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const today = await Image.countDocuments({ owner: req.user._id, createdAt: { $gte: since } });
  if (today >= DAILY_UPLOAD_LIMIT) {
    res.status(429);
    throw new Error("Upload limit reached for today — try again tomorrow");
  }

  const image = await Image.create({
    owner: req.user._id,
    kind,
    contentType: parsed.contentType,
    size: parsed.buffer.length,
    data: parsed.buffer,
  });

  res.status(201).json({ success: true, id: image._id, url: `/api/images/${image._id}` });
});

// @desc   Serve a picture. Pictures never change (a new upload gets a new
//         id), so browsers may cache them for a year.
// @route  GET /api/images/:id
// @access Public
export const getImage = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    res.status(404);
    throw new Error("Picture not found");
  }
  const image = await Image.findById(id).select("contentType data").lean();
  if (!image) {
    res.status(404);
    throw new Error("Picture not found");
  }
  res.set({
    "Content-Type": image.contentType,
    "Cache-Control": "public, max-age=31536000, immutable",
    "Cross-Origin-Resource-Policy": "cross-origin", // the client is on another domain
    "X-Content-Type-Options": "nosniff",
  });
  res.send(Buffer.from(image.data.buffer || image.data));
});

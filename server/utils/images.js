import mongoose from "mongoose";
import Image from "../models/Image.js";

// Helpers for pictures stored by the Image model.
// Every picture is referenced by its URL path, e.g. "/api/images/<id>", so
// models just keep a string (Dish.imageUrl, User.avatarUrl, …).

export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024; // after the browser shrinks it
export const IMAGE_PATH_RE = /^\/api\/images\/([a-f0-9]{24})$/;

const MAGIC = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/webp": (b) => b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
};

// "data:image/jpeg;base64,…" → { contentType, buffer }, or an error message
export const parseImageDataUrl = (dataUrl) => {
  if (typeof dataUrl !== "string") return { error: "Image data is required" };
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { error: "Only JPEG, PNG or WebP pictures can be uploaded" };
  const buffer = Buffer.from(m[2], "base64");
  if (buffer.length === 0) return { error: "The picture is empty" };
  if (buffer.length > MAX_IMAGE_BYTES) return { error: "The picture is too large (max 1.5 MB)" };
  if (!MAGIC[m[1]](buffer)) return { error: "That file isn't a real picture" };
  return { contentType: m[1], buffer };
};

export const imageIdFromUrl = (url) => (typeof url === "string" ? url.match(IMAGE_PATH_RE)?.[1] || null : null);

// Validate a picture URL a user wants to attach to something.
//   ""                      → "" (remove the picture)
//   "/api/images/<id>"      → must be a picture this user uploaded
//   "https://…" (optional)  → accepted only when allowExternal is set
// Returns the clean URL, or throws with res.status(400).
export const checkImageUrl = async (url, userId, res, { allowExternal = false, field = "picture" } = {}) => {
  if (url === undefined || url === null || url === "") return "";
  if (typeof url !== "string") {
    res.status(400);
    throw new Error(`Invalid ${field}`);
  }
  const clean = url.trim();
  const id = imageIdFromUrl(clean);
  if (id) {
    const own = await Image.exists({ _id: id, owner: userId });
    if (!own) {
      res.status(400);
      throw new Error(`The ${field} must be a picture you uploaded`);
    }
    return clean;
  }
  if (allowExternal && /^https:\/\/\S{1,500}$/i.test(clean)) return clean;
  res.status(400);
  throw new Error(`Invalid ${field} — upload a picture instead`);
};

// Same, for a list (e.g. review photos)
export const checkImageList = async (urls, userId, res, { max = 3, field = "photos" } = {}) => {
  if (urls === undefined || urls === null) return [];
  if (!Array.isArray(urls)) {
    res.status(400);
    throw new Error(`${field} must be a list`);
  }
  if (urls.length > max) {
    res.status(400);
    throw new Error(`You can add up to ${max} ${field}`);
  }
  const out = [];
  for (const u of urls) {
    const clean = await checkImageUrl(u, userId, res, { field: "photo" });
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
};

// Best-effort clean-up of pictures that are no longer used
export const deleteImages = async (urls = []) => {
  const ids = (Array.isArray(urls) ? urls : [urls])
    .map(imageIdFromUrl)
    .filter((id) => id && mongoose.isValidObjectId(id));
  if (ids.length === 0) return;
  try {
    await Image.deleteMany({ _id: { $in: ids } });
  } catch (err) {
    console.warn("[IMAGES] clean-up failed:", err.message);
  }
};

// Delete the old picture when it was replaced by a different one
export const replaceImage = (oldUrl, newUrl) => (oldUrl && oldUrl !== newUrl ? deleteImages([oldUrl]) : null);

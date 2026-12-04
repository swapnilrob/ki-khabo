import mongoose from "mongoose";

// Uploaded pictures (avatars, restaurant covers, dish photos, review photos,
// community posts), stored in MongoDB itself. Render's disk is wiped on every
// deploy/restart, so files can't live there — and this needs no extra
// account or API key. The browser shrinks each picture before upload
// (≈100–300 KB), so Atlas space goes a long way.
export const IMAGE_KINDS = ["avatar", "restaurant", "dish", "review", "post"];

const imageSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: IMAGE_KINDS, required: true },
    contentType: { type: String, enum: ["image/jpeg", "image/png", "image/webp"], required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

imageSchema.index({ owner: 1, createdAt: -1 });

export default mongoose.model("Image", imageSchema);

import mongoose from "mongoose";

// A community post (M2-4): text, a picture, or both. Liked and commented on
// through the shared Like/Comment models (targetType "post").
const postSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, trim: true, maxlength: [1000, "A post can be at most 1000 characters"], default: "" },
    imageUrl: { type: String, default: "" }, // "/api/images/<id>"
  },
  { timestamps: true }
);

postSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("Post", postSchema);

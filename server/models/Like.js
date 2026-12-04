import mongoose from "mongoose";

// What can be liked/commented on in the social layer (M2-4).
export const SOCIAL_TARGETS = ["review", "food_list", "post"];

// One like per user per target. Kept generic (targetType + target) so new
// likeable things only need a new enum value.
const likeSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    targetType: { type: String, enum: SOCIAL_TARGETS, required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
);

likeSchema.index({ user: 1, targetType: 1, target: 1 }, { unique: true });
likeSchema.index({ targetType: 1, target: 1 });

export default mongoose.model("Like", likeSchema);

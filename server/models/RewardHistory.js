import mongoose from "mongoose";

const rewardHistorySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    points: {
      type: Number,
      required: true,
    },
    action: {
      type: String,
      enum: [
        "order_completed",
        "review_written",
        "review_removed", // reversal when a rewarded review is deleted
        "subscription_purchased",
        "subscription_renewed",
        "meal_plan_completed",
        "points_redeemed",
      ],
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    // The order / review / plan / subscription that earned the points
    reference: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
  },
  { timestamps: true }
);

rewardHistorySchema.index({ user: 1, createdAt: -1 });

// One award per (user, action, reference) — makes awardPoints idempotent.
// Rows without a reference (redemptions) are not constrained.
rewardHistorySchema.index(
  { user: 1, action: 1, reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: "objectId" } } }
);

export default mongoose.model("RewardHistory", rewardHistorySchema);

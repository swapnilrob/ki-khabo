import mongoose from "mongoose";

// A user following a restaurant — their new dishes show up in the user's
// community feed (M2-4). Separate from Follow, which is user → user.
const restaurantFollowSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    restaurant: { type: mongoose.Schema.Types.ObjectId, ref: "Restaurant", required: true },
  },
  { timestamps: true }
);

restaurantFollowSchema.index({ user: 1, restaurant: 1 }, { unique: true });
restaurantFollowSchema.index({ restaurant: 1 });

export default mongoose.model("RestaurantFollow", restaurantFollowSchema);

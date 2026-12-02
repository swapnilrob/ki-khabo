// One-off: recompute every dish's and restaurant's cached rating from the
// existing reviews. Needed once after the dish-rating fix — earlier code
// never wrote Dish.averageRating / totalReviews, so all dishes show 0.
//
//   cd server && npm run sync:ratings
import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import "../models/Dish.js";
import "../models/Restaurant.js";
import Review from "../models/Review.js";

dotenv.config();

const run = async () => {
  await connectDB();

  const dishIds = await Review.distinct("dish", { targetType: "dish", dish: { $ne: null } });
  for (const id of dishIds) await Review.syncDishRating(id);

  const restaurantIds = await Review.distinct("restaurant", { targetType: "restaurant" });
  for (const id of restaurantIds) await Review.syncRestaurantRating(id);

  console.log(`✅ Synced ratings for ${dishIds.length} dishes and ${restaurantIds.length} restaurants`);
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error("❌ Rating sync failed:", err.message);
  await mongoose.disconnect();
  process.exit(1);
});

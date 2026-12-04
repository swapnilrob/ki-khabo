import asyncHandler from "express-async-handler";
import Restaurant from "../models/Restaurant.js";
import { escapeRegex } from "../utils/validate.js";
import { checkImageUrl, replaceImage } from "../utils/images.js";

// @desc   Public list — approved and active only. Optional ?search= matches
//         the business name (used by the food-list "add item" picker).
// @route  GET /api/restaurants
export const getPublicRestaurants = asyncHandler(async (req, res) => {
  const filter = { status: "approved", isActive: true };
  const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
  if (search) filter.businessName = new RegExp(escapeRegex(search.slice(0, 50)), "i");

  const restaurants = await Restaurant.find(filter)
    .select("-tradeLicenseNo -rejectionReason -reviewedBy")
    .limit(search ? 20 : 0);

  res.json({ success: true, count: restaurants.length, restaurants });
});

// @desc   Owner's own restaurant
// @route  GET /api/restaurants/my-restaurant
export const getMyRestaurant = asyncHandler(async (req, res) => {
  const restaurant = await Restaurant.findOne({ owner: req.user._id });
  if (!restaurant) {
    res.status(404);
    throw new Error("No restaurant registered for this account");
  }
  res.json({ success: true, restaurant });
});
// @desc   Owner sets or removes their restaurant's featured picture
// @route  PUT /api/restaurants/my-restaurant/cover   { coverImage }  ("" removes)
// @access Private (owner)
export const updateMyCover = asyncHandler(async (req, res) => {
  const restaurant = await Restaurant.findOne({ owner: req.user._id });
  if (!restaurant) {
    res.status(404);
    throw new Error("No restaurant registered for this account");
  }
  const coverImage = await checkImageUrl(req.body.coverImage, req.user._id, res, { field: "restaurant picture" });
  const old = restaurant.coverImage;
  restaurant.coverImage = coverImage;
  await restaurant.save();
  await replaceImage(old, coverImage);
  res.json({ success: true, coverImage: restaurant.coverImage });
});

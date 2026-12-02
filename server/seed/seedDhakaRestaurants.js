// Seeds 15 approved Dhaka restaurants with menus for demos.
//
//   cd server && npm run seed:restaurants
//
// Owners: owner2@test.com … owner16@test.com, password 123456 (all).
// Safe to run again: existing owners/restaurants/dishes are updated in
// place (matched by email / owner / dish name), nothing is duplicated.
import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import User from "../models/User.js";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import { RESTAURANTS } from "./dhakaRestaurants.data.js";

dotenv.config();

const PASSWORD = "123456";
const FIRST_OWNER_NUMBER = 2; // owner2@test.com

const run = async () => {
  await connectDB();
  const admin = await User.findOne({ role: "admin" }).select("_id");

  let created = 0;
  let updated = 0;
  let dishCount = 0;

  for (const [i, r] of RESTAURANTS.entries()) {
    const n = FIRST_OWNER_NUMBER + i;
    const email = `owner${n}@test.com`;
    const phone = `01711000${String(100 + n).padStart(3, "0")}`; // 01711000102 …

    // ── Owner account ──
    let owner = await User.findOne({ email }).select("+password");
    if (owner && owner.role !== "owner") {
      console.warn(`⚠️  ${email} already exists as a "${owner.role}" — skipped ${r.businessName}`);
      continue;
    }
    if (!owner) {
      owner = await User.create({ name: r.ownerName, email, phone, password: PASSWORD, role: "owner" });
    } else {
      owner.name = r.ownerName;
      owner.password = PASSWORD; // keep demo logins predictable (re-hashed on save)
      owner.isActive = true;
      await owner.save();
    }

    // ── Restaurant (approved, so it's public immediately) ──
    const fields = {
      businessName: r.businessName,
      tradeLicenseNo: `TRAD/DNCC/2026/${String(1000 + n)}`,
      phone,
      address: r.address,
      city: "Dhaka",
      location: { type: "Point", coordinates: r.coordinates }, // [lng, lat]
      cuisineTypes: r.cuisineTypes,
      openingHours: r.openingHours,
      priceRange: r.priceRange,
      status: "approved",
      rejectionReason: "",
      reviewedBy: admin?._id,
      reviewedAt: new Date(),
      isActive: true,
    };
    let restaurant = await Restaurant.findOne({ owner: owner._id });
    if (restaurant) {
      restaurant.set(fields);
      await restaurant.save();
      updated++;
    } else {
      restaurant = await Restaurant.create({ owner: owner._id, ...fields });
      created++;
    }

    // ── Menu (upsert by dish name) ──
    for (const d of r.menu) {
      await Dish.findOneAndUpdate(
        { restaurant: restaurant._id, name: d.name },
        { $set: { ...d, restaurant: restaurant._id, isAvailable: true, nutritionVerified: true } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      );
      dishCount++;
    }

    console.log(`✅ ${email.padEnd(19)} → ${r.businessName} (${r.menu.length} dishes)`);
  }

  console.log(`\nDone: ${created} restaurants created, ${updated} updated, ${dishCount} dishes saved.`);
  console.log(`Log in as owner${FIRST_OWNER_NUMBER}@test.com … owner${FIRST_OWNER_NUMBER + RESTAURANTS.length - 1}@test.com with password ${PASSWORD}`);
  await mongoose.disconnect();
};

run().catch(async (err) => {
  console.error("❌ Seeding failed:", err.message);
  await mongoose.disconnect();
  process.exit(1);
});

import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import Restaurant from "../models/Restaurant.js";
import { generateToken } from "../utils/generateToken.js";
import { DIETARY_PREFERENCES, ALLERGENS } from "../constants/dietaryOptions.js";
import notify from "../utils/notify.js";
import { applicationReceivedEmail } from "../utils/emailTemplates.js";
import { isPremiumActive } from "./rewardController.js";

// Emails are stored lowercase (schema), so look them up the same way —
// "Swapnil@Mail.com" must find "swapnil@mail.com". Non-strings (e.g. a
// {"$ne": null} object sent as JSON) are rejected, so they can't reach the query.
const normEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase() : null);
const isText = (v) => typeof v === "string" && v.trim().length > 0;

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  location: user.location,
  isPremium: isPremiumActive(user), // an expired subscription isn't Premium
  premiumExpiry: user.premiumExpiry,
  rewardPoints: user.rewardPoints,
  dietaryPreferences: user.dietaryPreferences,
  allergies: user.allergies,
});

// @desc   Register a regular user (food seeker)
// @route  POST /api/auth/register
// @access Public
export const registerUser = asyncHandler(async (req, res) => {
  const { name, phone, password } = req.body;
  const email = normEmail(req.body.email);

  if (!isText(name) || !email || !isText(phone) || !isText(password)) {
    res.status(400);
    throw new Error("Name, email, phone and password are all required");
  }

  if (await User.findOne({ email })) {
    res.status(409);
    throw new Error("An account with this email already exists");
  }

  const user = await User.create({ name, email, phone, password, role: "user" });

  res.status(201).json({
    success: true,
    token: generateToken(user._id, user.role),
    user: publicUser(user),
  });
});

// @desc   Register a restaurant owner + create their pending restaurant
// @route  POST /api/auth/register-owner
// @access Public
export const registerOwner = asyncHandler(async (req, res) => {
  const email = normEmail(req.body.email);
  const {
    name, phone, password,
    businessName, tradeLicenseNo, cuisineTypes, priceRange,
    address, city, restaurantPhone, openingHours, latitude, longitude,
  } = req.body;

  if (![name, phone, password, businessName, tradeLicenseNo, address, city].every(isText) || !email) {
    res.status(400);
    throw new Error("Please complete all required fields in every step");
  }

  if (await User.findOne({ email })) {
    res.status(409);
    throw new Error("An account with this email already exists");
  }
  if (await Restaurant.findOne({ tradeLicenseNo })) {
    res.status(409);
    throw new Error("This trade license number is already registered");
  }

  const owner = await User.create({ name, email, phone, password, role: "owner" });

  try {
    const restaurant = await Restaurant.create({
      owner: owner._id,
      businessName,
      tradeLicenseNo,
      phone: restaurantPhone || phone,
      address,
      city,
      cuisineTypes: cuisineTypes || [],
      priceRange: priceRange || "$$",
      openingHours: openingHours || "",
      location: {
        type: "Point",
        coordinates: [Number(longitude) || 0, Number(latitude) || 0],
      },
      status: "pending",
    });

    const tpl = applicationReceivedEmail(owner.name, restaurant.businessName);
    notify({ userId: owner._id, userEmail: owner.email, type: "application_received", title: "Application received", message: "Your restaurant " + restaurant.businessName + " is under review.", link: "/owner", emailSubject: tpl.subject, emailHtml: tpl.html });

    res.status(201).json({
      success: true,
      message:
        "Registration submitted. An admin will verify your restaurant before it appears publicly.",
      token: generateToken(owner._id, owner.role),
      user: publicUser(owner),
      restaurant: {
        id: restaurant._id,
        businessName: restaurant.businessName,
        status: restaurant.status,
      },
    });
  } catch (error) {
    await User.findByIdAndDelete(owner._id);
    throw error;
  }
});

// @desc   Login for all roles
// @route  POST /api/auth/login
// @access Public
export const login = asyncHandler(async (req, res) => {
  const email = normEmail(req.body.email);
  const { password } = req.body;

  if (!email || !isText(password)) {
    res.status(400);
    throw new Error("Email and password are required");
  }

  const user = await User.findOne({ email }).select("+password");

  if (!user || !(await user.matchPassword(password))) {
    res.status(401);
    throw new Error("Invalid email or password");
  }

  if (!user.isActive) {
    res.status(403);
    throw new Error("This account has been deactivated. Contact support.");
  }

  const payload = {
    success: true,
    token: generateToken(user._id, user.role),
    user: publicUser(user),
  };

  if (user.role === "owner") {
    const restaurant = await Restaurant.findOne({ owner: user._id });
    payload.restaurant = restaurant && {
      id: restaurant._id,
      businessName: restaurant.businessName,
      status: restaurant.status,
      rejectionReason: restaurant.rejectionReason,
    };
  }

  res.json(payload);
});

// @desc   Current session (restores login on page refresh)
// @route  GET /api/auth/me
// @access Private
export const getMe = asyncHandler(async (req, res) => {
  const payload = { success: true, user: publicUser(req.user) };

  if (req.user.role === "owner") {
    const restaurant = await Restaurant.findOne({ owner: req.user._id });
    payload.restaurant = restaurant && {
      id: restaurant._id,
      businessName: restaurant.businessName,
      status: restaurant.status,
      rejectionReason: restaurant.rejectionReason,
    };
  }

  res.json(payload);
});

// @desc   Update own profile
// @route  PUT /api/auth/me
// @access Private
export const updateMe = asyncHandler(async (req, res) => {
  const { name, phone, location, password, currentPassword, dietaryPreferences, allergies } = req.body;
  const user = await User.findById(req.user._id).select("+password");

  if (isText(name)) user.name = name.trim();
  if (isText(phone)) user.phone = phone.trim();
  if (location !== undefined) user.location = typeof location === "string" ? location.trim() : "";

  // Changing the password needs the current one, so a stolen/left-open
  // session can't lock the real owner out
  if (password) {
    if (!isText(currentPassword) || !(await user.matchPassword(currentPassword))) {
      res.status(401);
      throw new Error("Current password is incorrect");
    }
    user.password = password;
  }

  // M1-3 — dietary preferences & allergies
  if (dietaryPreferences !== undefined && !Array.isArray(dietaryPreferences)) {
    res.status(400);
    throw new Error("dietaryPreferences must be a list");
  }
  if (allergies !== undefined && !Array.isArray(allergies)) {
    res.status(400);
    throw new Error("allergies must be a list");
  }

  if (dietaryPreferences !== undefined) {
    const invalid = dietaryPreferences.filter((p) => !DIETARY_PREFERENCES.includes(p));
    if (invalid.length) {
      res.status(400);
      throw new Error(`Unknown dietary preference(s): ${invalid.join(", ")}`);
    }
    user.dietaryPreferences = dietaryPreferences;
  }

  if (allergies !== undefined) {
    const invalid = allergies.filter((a) => !ALLERGENS.includes(a));
    if (invalid.length) {
      res.status(400);
      throw new Error(`Unknown allergy tag(s): ${invalid.join(", ")}`);
    }
    user.allergies = allergies;
  }

  await user.save();
  res.json({ success: true, user: publicUser(user) });
});
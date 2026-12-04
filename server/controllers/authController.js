import crypto from "crypto";
import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import Restaurant from "../models/Restaurant.js";
import { generateToken } from "../utils/generateToken.js";
import { DIETARY_PREFERENCES, ALLERGENS } from "../constants/dietaryOptions.js";
import notify from "../utils/notify.js";
import { applicationReceivedEmail, passwordResetEmail } from "../utils/emailTemplates.js";
import { isPremiumActive } from "./rewardController.js";
import sendEmail from "../utils/sendEmail.js";
import { checkImageUrl, replaceImage } from "../utils/images.js";
import { deleteUserAccount } from "../utils/deleteAccount.js";

const RESET_MINUTES = 30;
const MIN_PASSWORD = 6;
const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");
// First CLIENT_URL if several are configured (comma-separated)
const clientUrl = () => String(process.env.CLIENT_URL || "http://localhost:5173").split(",")[0].trim().replace(/\/$/, "");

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
  avatarUrl: user.avatarUrl || "",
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
  const { name, phone, location, password, currentPassword, dietaryPreferences, allergies, avatarUrl } = req.body;
  const user = await User.findById(req.user._id).select("+password");

  if (isText(name)) user.name = name.trim();

  // Profile picture: an uploaded picture's URL, or "" to remove it
  let oldAvatar = null;
  if (avatarUrl !== undefined) {
    const clean = await checkImageUrl(avatarUrl, user._id, res, { field: "profile picture" });
    if (clean !== user.avatarUrl) oldAvatar = user.avatarUrl;
    user.avatarUrl = clean;
  }
  if (isText(phone)) user.phone = phone.trim();
  if (location !== undefined) user.location = typeof location === "string" ? location.trim() : "";

  // Changing the password needs the current one, so a stolen/left-open
  // session can't lock the real owner out
  if (password) {
    if (typeof password !== "string" || password.length < MIN_PASSWORD) {
      res.status(400);
      throw new Error(`New password must be at least ${MIN_PASSWORD} characters`);
    }
    // 400, not 401: the client logs out on any 401
    if (!isText(currentPassword) || !(await user.matchPassword(currentPassword))) {
      res.status(400);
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
  if (oldAvatar) replaceImage(oldAvatar, user.avatarUrl);

  const payload = { success: true, user: publicUser(user) };
  // A password change signs out every other session; this one gets a fresh token
  if (password) payload.token = generateToken(user._id, user.role);
  res.json(payload);
});

// @desc   Email a password-reset link. Always answers the same way, so it
//         can't be used to find out which emails have accounts.
// @route  POST /api/auth/forgot-password   { email }
// @access Public
export const forgotPassword = asyncHandler(async (req, res) => {
  const email = normEmail(req.body.email);
  const reply = {
    success: true,
    message: "If an account exists for that email, a reset link is on its way. Check your inbox (and spam).",
  };
  if (!email) {
    res.status(400);
    throw new Error("Please enter your email");
  }

  const user = await User.findOne({ email, isActive: true }).select("+passwordResetExpires");
  if (!user) return res.json(reply);

  // One email per minute is plenty (stops inbox flooding)
  const recent = user.passwordResetExpires && user.passwordResetExpires.getTime() - Date.now() > (RESET_MINUTES - 1) * 60000;
  if (recent) return res.json(reply);

  const token = crypto.randomBytes(32).toString("hex");
  user.passwordResetTokenHash = hashToken(token);
  user.passwordResetExpires = new Date(Date.now() + RESET_MINUTES * 60000);
  await user.save({ validateBeforeSave: false });

  const link = `${clientUrl()}/reset-password/${token}`;
  const tpl = passwordResetEmail(user.name, link, RESET_MINUTES);
  const sent = await sendEmail({ to: user.email, subject: tpl.subject, html: tpl.html });
  // Demo accounts (@test.com) can't receive mail. With SHOW_RESET_LINKS=true
  // in a LOCAL .env the link is also printed in the server terminal.
  // Never set it on Render — anyone who can read the logs could use the link.
  if (process.env.SHOW_RESET_LINKS === "true") console.log(`[RESET LINK] ${user.email} → ${link}${sent ? "" : " (email not sent)"}`);

  res.json(reply);
});

// @desc   Set a new password with the emailed token, then log in
// @route  POST /api/auth/reset-password/:token   { password }
// @access Public
export const resetPassword = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    res.status(400);
    throw new Error(`Password must be at least ${MIN_PASSWORD} characters`);
  }
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
    res.status(400);
    throw new Error("This reset link is invalid or has expired");
  }

  const user = await User.findOne({
    passwordResetTokenHash: hashToken(token),
    passwordResetExpires: { $gt: new Date() },
    isActive: true,
  }).select("+passwordResetTokenHash +passwordResetExpires");
  if (!user) {
    res.status(400);
    throw new Error("This reset link is invalid or has expired");
  }

  user.password = password; // pre-save hashes it and logs out other sessions
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  await user.save();

  const payload = { success: true, token: generateToken(user._id, user.role), user: publicUser(user) };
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

// @desc   Permanently delete your own (food-seeker) account
// @route  DELETE /api/auth/me   { password }
// @access Private (user)
export const deleteMe = asyncHandler(async (req, res) => {
  if (req.user.role !== "user") {
    res.status(403);
    throw new Error(
      req.user.role === "owner"
        ? "Restaurant accounts can't be deleted here — contact an admin so your restaurant can be closed properly"
        : "Admin accounts can't delete themselves"
    );
  }
  const user = await User.findById(req.user._id).select("+password");
  if (!isText(req.body.password) || !(await user.matchPassword(req.body.password))) {
    res.status(400);
    throw new Error("Password is incorrect");
  }

  await deleteUserAccount(user._id);
  res.json({ success: true, message: "Your account and its data have been deleted" });
});
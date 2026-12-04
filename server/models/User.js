import mongoose from "mongoose"; 
import bcrypt from "bcryptjs";
import { DIETARY_PREFERENCES, ALLERGENS } from "../constants/dietaryOptions.js";
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email"],
    },
    phone: {
      type: String,
      required: [true, "Phone number is required"],
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters"],
      select: false,
    },
    role: {
      type: String,
      enum: ["user", "owner", "admin"],
      default: "user",
    },
    location: { type: String, default: "" },

    // M1-3 (Mostahid) — dietary preference + allergy profile
    dietaryPreferences: [{ type: String, enum: DIETARY_PREFERENCES }],
    allergies: [{ type: String, enum: ALLERGENS }],

    // M2-1 (Mostahid) — user-defined daily calorie target for the Health Dashboard
    dailyCalorieGoal: { type: Number, default: 2000, min: 800, max: 8000 },

    // M3-1 (Mostahid) — inputs for the AI Nutrition Assistant's BMR/TDEE
    // calorie calculation. All optional; the assistant asks for whichever
    // are missing before giving a personalized target.
    healthProfile: {
      heightCm: { type: Number, min: 100, max: 250 },
      weightKg: { type: Number, min: 30, max: 300 },
      age: { type: Number, min: 13, max: 100 },
      sex: { type: String, enum: ["male", "female", null], default: null },
      activityLevel: {
        type: String,
        enum: ["sedentary", "light", "moderate", "active", "very_active"],
        default: "moderate",
      },
      goal: {
        type: String,
        enum: ["weight_loss", "maintenance", "muscle_gain"],
        default: "maintenance",
      },
    },

    // Shakib (M3-6, M3-7) fills these later
    isPremium: { type: Boolean, default: false },
    premiumExpiry: { type: Date, default: null },
    subscriptionPlan: { type: String, enum: ["monthly", "yearly", null], default: null },
    rewardPoints: { type: Number, default: 0 },
    // ৳ credit from redeemed points, taken off the next subscription (M3-7)
    rewardCredit: { type: Number, default: 0, min: 0 },

    isActive: { type: Boolean, default: true },

    // Profile picture — "/api/images/<id>" (see models/Image.js)
    avatarUrl: { type: String, default: "" },

    // Forgot-password: only a SHA-256 hash of the emailed token is stored,
    // so a leaked database can't be used to reset anyone's password.
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    // Tokens issued before this moment stop working (password changed/reset)
    passwordChangedAt: { type: Date, select: false },
  },
  { timestamps: true }
);  

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  // Log out every other session — except on sign-up. One second back so a
  // token issued right after this save (same second) still counts as newer.
  if (!this.isNew) this.passwordChangedAt = new Date(Date.now() - 1000);
});

// Was this JWT (iat in seconds) issued before the last password change?
userSchema.methods.tokenIssuedBeforePasswordChange = function (iat) {
  return !!this.passwordChangedAt && iat * 1000 < this.passwordChangedAt.getTime();
};

userSchema.methods.matchPassword = function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

export default mongoose.model("User", userSchema);
import asyncHandler from "express-async-handler";
import mongoose from "mongoose";
import MealPlan from "../models/MealPlan.js";
import Dish from "../models/Dish.js";
import {
  getDhakaToday,
  sendPlanReminder,
  runDailyReminders,
} from "../utils/mealPlanReminders.js";
import RewardHistory from "../models/RewardHistory.js";
import Restaurant from "../models/Restaurant.js";
import { awardPoints } from "./rewardController.js";
import { generateWeek, PLAN_DAYS, PLAN_SLOTS } from "../utils/mealPlanGenerator.js";
import { DIETARY_PREFERENCES } from "../constants/dietaryOptions.js";
import { dhakaDateStr } from "../utils/dhakaTime.js";

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

const assertValidId = (id, res) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error("Invalid meal plan ID");
  }
};

// One query for every dish used anywhere in the plan (any restaurant)
const loadDishMap = async (days) => {
  const ids = [
    ...new Set(days.flatMap((d) => d.meals.map((m) => m.dish.toString()))),
  ];
  if (ids.length === 0) return new Map();
  const docs = await Dish.find({ _id: { $in: ids } }).populate("restaurant", "businessName");
  return new Map(docs.map((d) => [d._id.toString(), d]));
};

// M3-7: a plan with meals on all 7 days counts as a completed weekly plan.
// Pays at most once per plan (awardPoints is idempotent per reference) and
// at most once a week per user, so creating/deleting plans can't farm points.
const rewardCompletedWeek = async (plan, userId) => {
  const filledDays = new Set(plan.days.filter((d) => d.meals?.length > 0).map((d) => d.dayOfWeek));
  if (filledDays.size < 7) return null;

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recent = await RewardHistory.exists({
    user: userId,
    action: "meal_plan_completed",
    createdAt: { $gte: weekAgo },
  });
  if (recent) return null;

  return awardPoints(userId, "meal_plan_completed", `Completed weekly meal plan "${plan.name}"`, plan._id);
};

const emptyTotals = () => ({
  calories: 0, protein: 0, carbohydrates: 0, fat: 0,
  sugar: 0, sodium: 0, fiber: 0, cost: 0,
});

// Calorie + macro + cost totals for one day (duplicates counted every time)
const getDailyTotals = (meals, dishMap) =>
  meals.reduce((acc, meal) => {
    const dish = dishMap.get(meal.dish.toString());
    if (!dish) return acc;
    const n = dish.nutrition || {};
    acc.calories += n.calories || 0;
    acc.protein += n.protein || 0;
    acc.carbohydrates += n.carbohydrates || 0;
    acc.fat += n.fat || 0;
    acc.sugar += n.sugar || 0;
    acc.sodium += n.sodium || 0;
    acc.fiber += n.fiber || 0;
    acc.cost += dish.price || 0;
    return acc;
  }, emptyTotals());

// Each meal entry carries the dish's display info, so the page never has to
// look the dish up in whatever restaurant happens to be open in the picker.
const describeMeal = (meal, dishMap) => {
  const dish = dishMap.get(meal.dish.toString());
  return {
    dish: meal.dish.toString(),
    mealSlot: meal.mealSlot,
    name: dish ? dish.name : "Dish no longer available",
    price: dish ? dish.price : 0,
    calories: dish ? dish.nutrition?.calories || 0 : 0,
    restaurantName: dish?.restaurant?.businessName || "",
    unavailable: !dish || !dish.isAvailable,
  };
};

// ─────────────────────────────────────────────────────────────
// CRUD
// ─────────────────────────────────────────────────────────────

// @desc   Get all meal plans for the logged-in user
// @route  GET /api/meal-planner/my-plans
// @access Private
export const getMyMealPlans = asyncHandler(async (req, res) => {
  const plans = await MealPlan.find({ user: req.user._id })
    .select("name dailyCalorieTarget budgetPerDay isActive reminderEnabled createdAt")
    .sort({ createdAt: -1 });

  res.json({ success: true, plans });
});

// @desc   Get a single meal plan with dish info and computed daily totals
// @route  GET /api/meal-planner/:id
// @access Private
export const getMealPlanById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res);

  const plan = await MealPlan.findOne({ _id: id, user: req.user._id });
  if (!plan) {
    res.status(404);
    throw new Error("Meal plan not found");
  }

  const planObj = plan.toObject();
  const dishMap = await loadDishMap(planObj.days);

  const planWithTotals = {
    ...planObj,
    days: planObj.days.map((day) => ({
      ...day,
      meals: day.meals.map((m) => describeMeal(m, dishMap)),
      totals: getDailyTotals(day.meals, dishMap),
      effectiveCalorieTarget:
        day.calorieTarget > 0 ? day.calorieTarget : plan.dailyCalorieTarget,
      effectiveBudget:
        day.budgetTarget > 0 ? day.budgetTarget : plan.budgetPerDay,
    })),
  };

  res.json({ success: true, plan: planWithTotals });
});

// @desc   Create a new meal plan
// @route  POST /api/meal-planner
// @access Private
export const createMealPlan = asyncHandler(async (req, res) => {
  const { name, dailyCalorieTarget, budgetPerDay, days, reminderEnabled } = req.body;

  if (!name || !dailyCalorieTarget) {
    res.status(400);
    throw new Error("Name and calorie target are required");
  }

  const plan = await MealPlan.create({
    user: req.user._id,
    name,
    dailyCalorieTarget,
    budgetPerDay: budgetPerDay || 0,
    days: days || [],
    reminderEnabled: !!reminderEnabled,
  });

  const reward = await rewardCompletedWeek(plan, req.user._id);
  res.status(201).json({ success: true, plan, pointsAwarded: reward?.points || 0 });
});

// @desc   Update a meal plan
// @route  PUT /api/meal-planner/:id
// @access Private
export const updateMealPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res);

  const plan = await MealPlan.findOne({ _id: id, user: req.user._id });
  if (!plan) {
    res.status(404);
    throw new Error("Meal plan not found");
  }

  const { name, dailyCalorieTarget, budgetPerDay, days, isActive, reminderEnabled } = req.body;

  if (name) plan.name = name;
  if (dailyCalorieTarget) plan.dailyCalorieTarget = dailyCalorieTarget;
  if (budgetPerDay !== undefined) plan.budgetPerDay = budgetPerDay;
  if (days) plan.days = days;
  if (isActive !== undefined) plan.isActive = isActive;
  if (reminderEnabled !== undefined) plan.reminderEnabled = !!reminderEnabled;

  await plan.save();

  const reward = await rewardCompletedWeek(plan, req.user._id);
  res.json({ success: true, plan, pointsAwarded: reward?.points || 0 });
});

// @desc   Delete a meal plan
// @route  DELETE /api/meal-planner/:id
// @access Private
export const deleteMealPlan = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res);

  const plan = await MealPlan.findOne({ _id: id, user: req.user._id });
  if (!plan) {
    res.status(404);
    throw new Error("Meal plan not found");
  }

  await plan.deleteOne();

  res.json({ success: true, id });
});

// ─────────────────────────────────────────────────────────────
// M3-5 — Reminders
// ─────────────────────────────────────────────────────────────

// @desc   Send today's reminder for this plan right now (demo / testing)
// @route  POST /api/meal-planner/:id/send-reminder
// @access Private
export const sendReminderNow = asyncHandler(async (req, res) => {
  const { id } = req.params;
  assertValidId(id, res);

  const plan = await MealPlan.findOne({ _id: id, user: req.user._id });
  if (!plan) {
    res.status(404);
    throw new Error("Meal plan not found");
  }

  const result = await sendPlanReminder(plan, req.user, getDhakaToday());
  res.json({
    success: true,
    message: `Reminder for ${result.day} sent to ${req.user.email}`,
    ...result,
  });
});

// @desc   Trigger the daily reminder run from an external cron service.
//         Needed on Render's free tier, where the server sleeps and the
//         in-process timer can't fire. Protected by CRON_SECRET.
// @route  GET|POST /api/meal-planner/reminders/run
// @access Cron (header x-cron-secret)
export const runRemindersCron = asyncHandler(async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    res.status(503);
    throw new Error("Cron trigger is disabled (CRON_SECRET not set)");
  }
  if (req.get("x-cron-secret") !== secret) {
    res.status(401);
    throw new Error("Invalid cron secret");
  }

  const result = await runDailyReminders();
  res.json({ success: true, ...result });
});

// ─────────────────────────────────────────────────────────────
// AI weekly plan
// ─────────────────────────────────────────────────────────────

const toNumber = (v, fallback) => {
  if (v === undefined || v === null || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

// @desc   Fill all 7 days with real dishes within the calorie goal, budget
//         and diet. Creates a new plan, or refills an existing one (planId).
//         A full week earns the meal-plan reward points automatically.
// @route  POST /api/meal-planner/generate
// @access Private (user)
export const generateMealPlan = asyncHandler(async (req, res) => {
  const { planId, name, slots: rawSlots, diet: rawDiet, useAI } = req.body;

  // Existing plan to refill?
  let plan = null;
  if (planId) {
    assertValidId(planId, res);
    plan = await MealPlan.findOne({ _id: planId, user: req.user._id });
    if (!plan) {
      res.status(404);
      throw new Error("Meal plan not found");
    }
  }

  const dailyCalorieTarget = Math.round(
    toNumber(req.body.dailyCalorieTarget, plan?.dailyCalorieTarget || req.user.dailyCalorieGoal || 2000)
  );
  const budgetPerDay = Math.round(toNumber(req.body.budgetPerDay, plan?.budgetPerDay || 0));
  if (dailyCalorieTarget < 500 || dailyCalorieTarget > 10000) {
    res.status(400);
    throw new Error("Daily calorie target must be between 500 and 10000 kcal");
  }
  if (budgetPerDay < 0 || budgetPerDay > 100000) {
    res.status(400);
    throw new Error("Budget per day must be between 0 and 100000");
  }

  const slots = Array.isArray(rawSlots) && rawSlots.length
    ? PLAN_SLOTS.filter((s) => rawSlots.includes(s))
    : ["breakfast", "lunch", "dinner", "snack"];
  if (!slots.length) {
    res.status(400);
    throw new Error("Pick at least one meal (breakfast, lunch, dinner or snack)");
  }

  // Diet: what was sent, else the user's saved preferences. Allergies always apply.
  const diet = (Array.isArray(rawDiet) ? rawDiet : req.user.dietaryPreferences || []).filter((d) =>
    DIETARY_PREFERENCES.includes(d)
  );
  const allergies = req.user.allergies || [];

  // Per-day overrides already set on an existing plan are respected
  const dayOverride = (day) => plan?.days?.find((d) => d.dayOfWeek === day);
  const targets = PLAN_DAYS.map((d) => dayOverride(d)?.calorieTarget || dailyCalorieTarget);
  const budgets = PLAN_DAYS.map((d) => dayOverride(d)?.budgetTarget || budgetPerDay);

  // Real, orderable dishes with nutrition data
  const restaurants = await Restaurant.find({ status: "approved", isActive: true }).select("cuisineTypes").lean();
  const restaurantsById = new Map(restaurants.map((r) => [String(r._id), r]));
  const dishFilter = {
    restaurant: { $in: [...restaurantsById.keys()] },
    isAvailable: true,
    price: { $gt: 0 },
    "nutrition.calories": { $gt: 0 },
  };
  if (diet.length) dishFilter.dietaryTags = { $all: diet };
  if (allergies.length) dishFilter.allergens = { $nin: allergies };
  const dishes = await Dish.find(dishFilter)
    .select("name description price category nutrition restaurant dietaryTags")
    .limit(3000)
    .lean();

  let result;
  try {
    result = await generateWeek({ dishes, restaurantsById, slots, targets, budgets, diet, useAI: useAI !== false });
  } catch (err) {
    res.status(err.statusCode || 500);
    throw err;
  }

  const days = result.week.map((w) => ({
    dayOfWeek: w.dayOfWeek,
    calorieTarget: dayOverride(w.dayOfWeek)?.calorieTarget || 0,
    budgetTarget: dayOverride(w.dayOfWeek)?.budgetTarget || 0,
    meals: w.picks.map((p) => ({ dish: p.dish._id, mealSlot: p.slot })),
  }));

  if (plan) {
    plan.days = days;
    plan.dailyCalorieTarget = dailyCalorieTarget;
    plan.budgetPerDay = budgetPerDay;
    await plan.save();
  } else {
    const label = typeof name === "string" && name.trim() ? name.trim().slice(0, 100) : `AI week · ${dhakaDateStr()}`;
    plan = await MealPlan.create({ user: req.user._id, name: label, dailyCalorieTarget, budgetPerDay, days });
  }

  // M3-7 — a full week pays the meal-plan points (premium; once a week)
  const reward = await rewardCompletedWeek(plan, req.user._id);

  const daysOnTarget = result.week.filter((w) => w.fits).length;
  res.status(planId ? 200 : 201).json({
    success: true,
    plan,
    pointsAwarded: reward?.points || 0,
    summary: {
      source: result.source,
      aiDays: result.aiDays,
      daysOnTarget,
      avgCalories: Math.round(result.week.reduce((s, w) => s + w.kcal, 0) / 7),
      avgCost: Math.round(result.week.reduce((s, w) => s + w.cost, 0) / 7),
      diet,
      allergiesExcluded: allergies,
      slots,
      dishesConsidered: dishes.length,
    },
  });
});

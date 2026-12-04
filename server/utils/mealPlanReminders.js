import mongoose from "mongoose";
import MealPlan from "../models/MealPlan.js";
import Dish from "../models/Dish.js";
import notify from "./notify.js";
import { mealPlanReminderEmail } from "./emailTemplates.js";

// M3-5 — Meal Planner daily reminder emails (Swapnil)
//
// Every 10 minutes the server checks whether it is past the send hour in
// Dhaka. Plans with reminders on that haven't been emailed today get one
// email listing today's meals. `lastReminderSentOn` makes it safe to run
// as often as we like — each plan gets at most one scheduled email per day.
//
// Env is read inside functions (not at import time) because ES imports run
// before dotenv.config() in server.js.

const TZ = "Asia/Dhaka";
const SLOT_ORDER = ["breakfast", "lunch", "dinner", "snack"];
const CHECK_EVERY_MS = 10 * 60 * 1000;

const sendHour = () => {
  const h = Number(process.env.REMINDER_HOUR);
  return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 7;
};

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Today's date, weekday and hour in Dhaka — independent of the server's timezone
export const getDhakaToday = (date = new Date()) => {
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date); // "2026-12-03"
  const dayOfWeek = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, weekday: "long",
  }).format(date).toLowerCase(); // "thursday"
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(date)
  );
  return { dateKey, dayOfWeek, hour };
};

// Resolve one day's meal entries into names, restaurant, calories and price
export const buildDayMeals = async (plan, dayOfWeek) => {
  const day = plan.days.find((d) => d.dayOfWeek === dayOfWeek);
  const entries = day?.meals || [];
  if (entries.length === 0) return { meals: [], totals: { calories: 0, cost: 0 } };

  const ids = [...new Set(entries.map((m) => m.dish.toString()))];
  const dishes = await Dish.find({ _id: { $in: ids } }).populate("restaurant", "businessName");
  const dishMap = new Map(dishes.map((d) => [d._id.toString(), d]));

  const meals = entries
    .map((m) => {
      const d = dishMap.get(m.dish.toString());
      if (!d) return null; // dish was deleted by the owner
      return {
        slot: m.mealSlot,
        name: d.name,
        restaurant: d.restaurant?.businessName || "",
        calories: d.nutrition?.calories || 0,
        price: d.price || 0,
      };
    })
    .filter(Boolean)
    .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));

  const totals = meals.reduce(
    (t, m) => ({ calories: t.calories + m.calories, cost: t.cost + m.price }),
    { calories: 0, cost: 0 }
  );

  return { meals, totals };
};

// Email + in-app notification for one plan, for today
export const sendPlanReminder = async (plan, user, today = getDhakaToday()) => {
  const { meals, totals } = await buildDayMeals(plan, today.dayOfWeek);
  const dayName = capitalize(today.dayOfWeek);
  const tpl = mealPlanReminderEmail(user.name, dayName, plan.name, meals, totals);

  await notify({
    userId: user._id,
    userEmail: user.email,
    type: "meal_planner_reminder",
    title: "Today's meals — " + plan.name,
    message:
      meals.length > 0
        ? `${meals.length} meal${meals.length > 1 ? "s" : ""} planned for ${dayName} · ${totals.calories} kcal · ৳${totals.cost}`
        : `No meals planned for ${dayName}.`,
    link: "/app/meal-planner",
    emailSubject: tpl.subject,
    emailHtml: tpl.html,
  });

  return { mealCount: meals.length, totals, day: dayName };
};

let running = false;

// Sends today's reminders for every opted-in plan that hasn't had one yet
export const runDailyReminders = async () => {
  if (running) return { skipped: "already running" };
  running = true;

  try {
    const today = getDhakaToday();
    if (today.hour < sendHour()) {
      return { sent: 0, reason: `before ${sendHour()}:00 Asia/Dhaka`, date: today.dateKey };
    }

    const plans = await MealPlan.find({
      reminderEnabled: true,
      isActive: true,
      lastReminderSentOn: { $ne: today.dateKey },
    }).populate("user", "name email isActive");

    let sent = 0;
    for (const plan of plans) {
      // Claim the plan for today first so a second server instance or an
      // overlapping run can't email the same plan twice.
      const claim = await MealPlan.updateOne(
        { _id: plan._id, lastReminderSentOn: { $ne: today.dateKey } },
        { $set: { lastReminderSentOn: today.dateKey } }
      );
      if (claim.modifiedCount === 0) continue;
      if (!plan.user || plan.user.isActive === false) continue;

      // Don't email about an empty day
      const day = plan.days.find((d) => d.dayOfWeek === today.dayOfWeek);
      if (!day || day.meals.length === 0) continue;

      try {
        await sendPlanReminder(plan, plan.user, today);
        sent++;
      } catch (err) {
        console.error("[REMINDER FAIL]", plan._id.toString(), err.message);
      }
    }

    return { sent, checked: plans.length, date: today.dateKey };
  } finally {
    running = false;
  }
};

// Called once from server.js after app.listen()
export const startReminderScheduler = () => {
  if (process.env.DISABLE_REMINDERS === "true") {
    console.log("⏰ Meal-plan reminders disabled (DISABLE_REMINDERS=true)");
    return;
  }

  const tick = () => {
    if (mongoose.connection.readyState !== 1) return; // DB not connected yet
    runDailyReminders()
      .then((r) => { if (r.sent > 0) console.log("[REMINDERS]", r); })
      .catch((err) => console.error("[REMINDERS FAIL]", err.message));
  };

  setTimeout(tick, 15 * 1000); // first check shortly after boot
  setInterval(tick, CHECK_EVERY_MS);
  console.log(`⏰ Meal-plan reminders: daily from ${sendHour()}:00 Asia/Dhaka`);
};

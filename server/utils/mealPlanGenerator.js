import { getOpenAIClient, AI_MODEL } from "./openaiClient.js";

// AI weekly meal plan — fills all 7 days with real dishes that respect the
// user's calorie goal, budget, diets and allergies.
//
//  1. The AI "chef" (Groq) gets a short numbered menu and proposes a varied
//     week (this is where taste and variety come from).
//  2. Every proposed day is checked against the numbers. A day that misses
//     the calorie window or the budget is replaced by the optimizer, which
//     searches combinations of real dishes for the closest fit.
//  3. Without GROQ_API_KEY (or if the AI is slow/wrong) the optimizer plans
//     the whole week on its own, so the button always works.

export const PLAN_DAYS = ["saturday", "sunday", "monday", "tuesday", "wednesday", "thursday", "friday"];
export const PLAN_SLOTS = ["breakfast", "lunch", "dinner", "snack"];

// Share of the day's calories each meal aims for
const SLOT_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
const KCAL_TOLERANCE = 0.1; // a day "fits" within ±10 % of its target
const MAX_SAME_DISH_PER_WEEK = 2;

const BREAKFAST_WORDS = /\b(paratha|porota|egg|eggs|omelette|omelet|toast|pancake|waffle|porridge|oat|oats|dosa|idli|khichuri|bread|sandwich|croissant|muffin|bagel|chia|granola|yogurt|yoghurt|parfait|bowl|halwa|puri|luchi|nihari|cereal|smoothie)\b/i;
const BREAKFAST_CUISINES = /breakfast|caf[eé]|bakery|healthy/i;

const kcalOf = (d) => d.nutrition?.calories || 0;

// Which dishes may go in which slot
export const buildSlotPools = (dishes, restaurantsById, slots) => {
  const pools = {};
  const mains = dishes.filter((d) => ["main", "combo"].includes(d.category));
  for (const slot of slots) {
    if (slot === "lunch" || slot === "dinner") {
      pools[slot] = mains;
    } else if (slot === "snack") {
      pools[slot] = dishes.filter((d) => ["appetizer", "side", "dessert", "beverage"].includes(d.category) && kcalOf(d) >= 80);
    } else {
      // breakfast: café/bakery food, or anything that reads like breakfast
      const pool = dishes.filter((d) => {
        if (d.category === "beverage" || d.category === "dessert") return false;
        const cuisines = (restaurantsById.get(String(d.restaurant))?.cuisineTypes || []).join(" ");
        return BREAKFAST_CUISINES.test(cuisines) || BREAKFAST_WORDS.test(`${d.name} ${d.description || ""}`);
      });
      pools[slot] = pool.length >= 3 ? pool : dishes.filter((d) => d.category !== "beverage" && kcalOf(d) <= 650);
    }
  }
  return pools;
};

const shareFor = (slots) => {
  const total = slots.reduce((s, x) => s + SLOT_SHARE[x], 0);
  return Object.fromEntries(slots.map((x) => [x, SLOT_SHARE[x] / total]));
};

const dayTotals = (picks) =>
  picks.reduce((t, p) => ({ kcal: t.kcal + kcalOf(p.dish), cost: t.cost + (p.dish.price || 0) }), { kcal: 0, cost: 0 });

// Lower is better. Calorie miss is in %; going over budget costs more than
// any calorie miss, so a day only breaks the budget when nothing fits it.
const scoreDay = (picks, target, budget, usage) => {
  const { kcal, cost } = dayTotals(picks);
  let s = (Math.abs(kcal - target) / target) * 100;
  if (budget > 0 && cost > budget) s += 100 + ((cost - budget) / budget) * 300;
  const today = new Map();
  for (const p of picks) {
    const id = String(p.dish._id);
    const used = usage.get(id) || 0;
    s += used * 6; // variety across the week…
    if (used >= MAX_SAME_DISH_PER_WEEK) s += (used - MAX_SAME_DISH_PER_WEEK + 1) * 20; // …rarely more than twice
    if (today.has(id)) s += 60; // never the same dish twice in a day if avoidable
    today.set(id, true);
  }
  const rest = new Set(picks.map((p) => String(p.dish.restaurant)));
  s += (picks.length - rest.size) * 1.5; // different kitchens within the day
  return s;
};

export const dayFits = (picks, target, budget) => {
  const { kcal, cost } = dayTotals(picks);
  return Math.abs(kcal - target) <= target * KCAL_TOLERANCE && (!(budget > 0) || cost <= budget);
};

// Multi-start hill climbing over real dish combinations for one day:
// start from a random menu, then keep swapping single meals for whichever
// dish improves the score most, until no swap helps.
export const optimiseDay = ({ pools, slots, target, budget, usage, starts = 40 }) => {
  const active = slots.filter((slot) => pools[slot]?.length);
  if (!active.length) return [];
  const pick = (slot) => pools[slot][Math.floor(Math.random() * pools[slot].length)];

  let best = null;
  let bestScore = Infinity;
  for (let n = 0; n < starts; n++) {
    let picks = active.map((slot) => ({ slot, dish: pick(slot) }));
    let score = scoreDay(picks, target, budget, usage);
    for (let pass = 0; pass < 6; pass++) {
      let improved = false;
      for (let i = 0; i < picks.length; i++) {
        for (const dish of pools[picks[i].slot]) {
          if (dish === picks[i].dish) continue;
          const trial = picks.map((p, j) => (j === i ? { slot: p.slot, dish } : p));
          const sc = scoreDay(trial, target, budget, usage);
          if (sc < score - 1e-9) {
            picks = trial;
            score = sc;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
    if (score < bestScore) {
      bestScore = score;
      best = picks;
    }
  }
  return best;
};

// ── AI chef ─────────────────────────────────────────────────────────

const extractJson = (text = "") => {
  const cleaned = text.trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch { return null; }
  }
};

// Keep the prompt short: at most ~30 options per slot, best calorie fits first
const shortlist = (pools, slots, target) => {
  const share = shareFor(slots);
  const menu = [];
  const index = new Map(); // menu number → dish
  const bySlot = {};
  for (const slot of slots) {
    const aim = target * share[slot];
    const list = [...(pools[slot] || [])].sort((a, b) => Math.abs(kcalOf(a) - aim) - Math.abs(kcalOf(b) - aim)).slice(0, 30);
    bySlot[slot] = [];
    for (const d of list) {
      const key = String(d._id);
      let n = [...index.entries()].find(([, v]) => String(v._id) === key)?.[0];
      if (n == null) {
        n = index.size + 1;
        index.set(n, d);
        menu.push(`${n}. ${d.name} — ${kcalOf(d)} kcal, ৳${d.price}`);
      }
      bySlot[slot].push(n);
    }
  }
  return { menu, index, bySlot };
};

export const askAiChef = async ({ pools, slots, targets, budgets, diet }) => {
  const openai = getOpenAIClient(); // throws when GROQ_API_KEY is missing
  const { menu, index, bySlot } = shortlist(pools, slots, targets[0]);

  const prompt = `You are a nutrition-aware chef in Dhaka planning one week of meals from a restaurant menu.
Menu (number. dish — calories, price):
${menu.join("\n")}

Allowed numbers per meal:
${slots.map((s) => `- ${s}: ${bySlot[s].join(", ")}`).join("\n")}

Plan ${PLAN_DAYS.join(", ")}. Each day has exactly one dish per meal (${slots.join(", ")}).
Daily calorie targets (same order as the days): ${targets.join(", ")} kcal — stay within ±10%.
${budgets.some((b) => b > 0) ? `Daily budgets: ${budgets.map((b) => (b > 0 ? `৳${b}` : "none")).join(", ")} — never go over.` : ""}
${diet.length ? `The user follows: ${diet.join(", ")} (already applied to the menu).` : ""}
Make the week varied: avoid repeating a dish more than twice and mix cuisines.
Reply with ONLY JSON: {"days":[{"day":"saturday",${slots.map((s) => `"${s}":<number>`).join(",")}}, ...7 days]}`;

  const completion = await openai.chat.completions.create(
    {
      model: AI_MODEL,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 2500,
      temperature: 0.6,
      reasoning_effort: "low",
    },
    { timeout: 20000, maxRetries: 0 }
  );

  const parsed = extractJson(completion.choices?.[0]?.message?.content || "");
  if (!Array.isArray(parsed?.days)) return null;

  // Map back to dishes; anything invalid makes that day null (optimizer fixes it)
  return PLAN_DAYS.map((day, i) => {
    const row = parsed.days.find((d) => String(d?.day).toLowerCase() === day) || parsed.days[i];
    if (!row) return null;
    const picks = [];
    for (const slot of slots) {
      const n = Number(row[slot]);
      if (!bySlot[slot].includes(n)) return null;
      picks.push({ slot, dish: index.get(n) });
    }
    return picks;
  });
};

// ── Whole week ──────────────────────────────────────────────────────

export const generateWeek = async ({ dishes, restaurantsById, slots, targets, budgets, diet, useAI = true }) => {
  const pools = buildSlotPools(dishes, restaurantsById, slots);
  const missing = slots.filter((s) => !pools[s]?.length);
  if (missing.length) {
    const err = new Error(`Not enough dishes for ${missing.join(", ")} with your diet and allergy settings`);
    err.statusCode = 422;
    throw err;
  }

  let aiDays = null;
  if (useAI) {
    try {
      aiDays = await askAiChef({ pools, slots, targets, budgets, diet });
    } catch (err) {
      if (err.statusCode !== 503) console.warn("[MEAL-PLAN AI] falling back to optimizer:", err.message);
    }
  }

  const usage = new Map();
  const week = [];
  let aiKept = 0;
  for (let i = 0; i < PLAN_DAYS.length; i++) {
    const target = targets[i];
    const budget = budgets[i];
    let picks = aiDays?.[i];
    let source = "ai";
    // An AI day must fit the numbers and not overuse a dish
    const overused = picks?.some((p) => (usage.get(String(p.dish._id)) || 0) >= MAX_SAME_DISH_PER_WEEK);
    if (!picks || overused || !dayFits(picks, target, budget)) {
      picks = optimiseDay({ pools, slots, target, budget, usage });
      source = "optimizer";
    } else {
      aiKept++;
    }
    for (const p of picks) usage.set(String(p.dish._id), (usage.get(String(p.dish._id)) || 0) + 1);
    const { kcal, cost } = dayTotals(picks);
    week.push({ dayOfWeek: PLAN_DAYS[i], picks, kcal, cost, fits: dayFits(picks, target, budget), source });
  }

  return {
    week,
    source: aiKept === 7 ? "ai" : aiKept > 0 ? "ai+optimizer" : "optimizer",
    aiDays: aiKept,
  };
};

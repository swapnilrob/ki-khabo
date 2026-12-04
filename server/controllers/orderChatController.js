import asyncHandler from "express-async-handler";
import Restaurant from "../models/Restaurant.js";
import Dish from "../models/Dish.js";
import { parseIntentRules, parseIntentAI, mergeIntent, DIET_TAGS, CATEGORY_TERMS, MEAL_WORDS } from "../utils/orderIntent.js";
import { findAreaByName, distanceKm } from "../utils/dhakaAreas.js";
import { spiceScore } from "../utils/spice.js";

// Chat-to-Order — one sentence in, real dishes out.
//
//   "something spicy under ৳300 and 600 kcal near Gulshan"
//     → intent  { spicy, maxPrice: 300, maxCalories: 600, area: "Gulshan" }
//     → cart    best-fitting dish (+ a drink/side if the budget allows) from
//               one restaurant, ready to confirm on that restaurant's page
//     → discover the same intent as Discover filters
//
// Budget, calories, diets and the user's allergies are never relaxed. If
// nothing matches, the softer wishes (distance, dish word, cuisine, spicy)
// are loosened one at a time and each step is reported back as a note.

const DEFAULT_RADIUS_KM = 4;
const EXTRA_CATEGORIES = ["beverage", "side", "appetizer", "dessert"];

const STOPWORDS = new Set(
  "something some anything any want need give get order cart please find show me near nearby around under below within less than with without and for the from that this food meal dish dishes lunch dinner breakfast tonight today cheap light healthy good best tasty spicy spice hot taka kcal calories calorie max budget upto restaurant restaurants place places area dhaka".split(" ")
);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (w) => {
  const stem = w.endsWith("y") ? `${escapeRegex(w.slice(0, -1))}(y|ies)` : `${escapeRegex(w)}(e?s)?`;
  return new RegExp(`(^|[^a-z])${stem}([^a-z]|$)`, "i");
};
// "dishes"→"dish", "fries"→"fry", "noodles"→"noodle", "kebabs"→"kebab"
const singular = (w) => {
  if (w.length > 4 && /(ch|sh|x|z)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
};

const hasPin = (r) => {
  const c = r?.location?.coordinates;
  return Array.isArray(c) && c.length === 2 && !(c[0] === 0 && c[1] === 0);
};

// Cuisine names the user typed ("thai", "chinese") → the exact stored value.
// Diet words ("vegan") are diets, not cuisines, even if a restaurant lists them.
const matchCuisine = (text, cuisines) => {
  const lower = text.toLowerCase();
  return (
    cuisines.find((c) => !DIET_TAGS.includes(c.toLowerCase()) && wordRe(c.toLowerCase()).test(lower)) || null
  );
};

// Words from the message that really appear in some dish name/description
const dishWordsFromText = (text, dishes, skip) => {
  const words = [...new Set(text.toLowerCase().match(/[a-z]{3,}/g) || [])]
    .map(singular)
    .filter((w) => !STOPWORDS.has(w) && !skip.has(w));
  return words.filter((w) => dishes.some((d) => wordRe(w).test(`${d.name} ${d.description || ""}`))).slice(0, 3);
};

const dishView = (d, r, dist) => ({
  dishId: String(d._id),
  name: d.name,
  price: d.price,
  calories: d.nutrition?.calories || 0,
  category: d.category,
  spicy: spiceScore(d) > 0,
  dietaryTags: d.dietaryTags || [],
  restaurant: {
    _id: String(r._id),
    businessName: r.businessName,
    address: r.address,
    distanceKm: dist == null ? null : Math.round(dist * 10) / 10,
  },
});

// @desc   Turn a sentence into a cart / Discover filters from real menu items
// @route  POST /api/order-chat
// @access Private (user)
export const chatToOrder = asyncHandler(async (req, res) => {
  const message = typeof req.body.message === "string" ? req.body.message.trim() : "";
  if (!message) {
    res.status(400);
    throw new Error("Tell me what you feel like eating");
  }
  if (message.length > 300) {
    res.status(400);
    throw new Error("Please keep it under 300 characters");
  }

  const restaurants = await Restaurant.find({ status: "approved", isActive: true })
    .select("businessName address city cuisineTypes location averageRating")
    .lean();
  const cuisines = [...new Set(restaurants.flatMap((r) => r.cuisineTypes || []))].filter(Boolean).sort();

  // ── 1. Understand the request ───────────────────────────────────
  const rules = parseIntentRules(message);
  rules.cuisine = matchCuisine(message, cuisines);

  let ai = null;
  try {
    ai = await parseIntentAI(message, cuisines);
  } catch (err) {
    // No key / timeout / bad JSON — the rules parser alone is good enough
    if (err.statusCode !== 503) console.warn("[ORDER-CHAT] AI parse skipped:", err.message);
  }
  const intent = mergeIntent(rules, ai);
  if (intent.cuisine && DIET_TAGS.includes(intent.cuisine.toLowerCase())) intent.cuisine = null;
  const wantsMeal = MEAL_WORDS.test(message);

  // ── 2. Load every dish this user can safely eat ─────────────────
  const restById = new Map(restaurants.map((r) => [String(r._id), r]));
  const dishFilter = { restaurant: { $in: [...restById.keys()] }, isAvailable: true };
  if (intent.diet.length) dishFilter.dietaryTags = { $all: intent.diet };
  const allergies = req.user.allergies || [];
  if (allergies.length) dishFilter.allergens = { $nin: allergies };

  const dishes = await Dish.find(dishFilter)
    .select("name description price category nutrition dietaryTags restaurant averageRating")
    .limit(3000)
    .lean();

  // Dish words: from the AI (kept only if some dish really has them) + the text
  const skip = new Set([
    ...CATEGORY_TERMS,
    ...cuisines.map((c) => c.toLowerCase()),
    ...(intent.area ? intent.area.toLowerCase().split(/\s+/) : []),
    ...intent.diet.flatMap((d) => d.split("-")),
  ]);
  const realWord = (w) => dishes.some((d) => wordRe(w).test(`${d.name} ${d.description || ""}`));
  intent.keywords = [
    ...new Set([
      ...intent.keywords.map(singular).filter((w) => !skip.has(w) && realWord(w)),
      ...dishWordsFromText(message, dishes, skip),
    ]),
  ].slice(0, 3);

  // "burger and a drink": the dish is the main search, the course is an add-on
  const extraCategory = intent.category && intent.keywords.length ? intent.category : null;
  const mainCategory = extraCategory ? null : intent.category;
  const area = intent.area ? findAreaByName(intent.area) : null;
  const distOf = (r) =>
    area && hasPin(r) ? distanceKm(area.lat, area.lng, r.location.coordinates[1], r.location.coordinates[0]) : null;

  // ── 3. Match, loosening soft wishes only if nothing fits ────────
  const baseWish = {
    radiusKm: area ? DEFAULT_RADIUS_KM : Infinity,
    keywords: intent.keywords,
    cuisine: intent.cuisine,
    category: mainCategory,
    // "lunch" / "dinner" / "meal" → a main course, unless nothing fits
    mealOnly: wantsMeal && !mainCategory,
    spicy: intent.spicy,
  };

  const fits = (d, w) => {
    const r = restById.get(String(d.restaurant));
    if (!r) return false;
    if (intent.maxPrice && d.price > intent.maxPrice) return false;
    const kcal = d.nutrition?.calories || 0;
    if (intent.maxCalories && (kcal <= 0 || kcal > intent.maxCalories)) return false;
    if (w.category && d.category !== w.category) return false;
    if (w.mealOnly && !["main", "combo"].includes(d.category)) return false;
    if (w.cuisine && !(r.cuisineTypes || []).includes(w.cuisine)) return false;
    if (w.spicy && spiceScore(d) === 0) return false;
    if (w.keywords.length && !w.keywords.some((k) => wordRe(k).test(`${d.name} ${d.description || ""}`))) return false;
    if (area && Number.isFinite(w.radiusKm)) {
      const dist = distOf(r);
      if (dist == null || dist > w.radiusKm) return false;
    }
    return true;
  };

  const ladder = [];
  if (area) ladder.push({ change: { radiusKm: 8 }, note: `Nothing within ${DEFAULT_RADIUS_KM} km of ${area.name}, so I looked up to 8 km away.` });
  if (intent.keywords.length) ladder.push({ change: { keywords: [] }, note: `No "${intent.keywords.join('" / "')}" fit everything, so I picked other dishes.` });
  if (mainCategory) ladder.push({ change: { category: null }, note: `No ${mainCategory} fit, so I widened it to any course.` });
  if (intent.cuisine) ladder.push({ change: { cuisine: null }, note: `No ${intent.cuisine} dish fit, so I included other cuisines.` });
  if (area) ladder.push({ change: { radiusKm: 15 }, note: `Still nothing close by, so I searched up to 15 km from ${area.name}.` });
  if (baseWish.mealOnly) ladder.push({ change: { mealOnly: false }, note: "No main course fit your limits, so these are lighter dishes." });
  if (intent.spicy) ladder.push({ change: { spicy: false }, note: "Nothing spicy fit your limits, so these aren't spicy." });
  if (area) ladder.push({ change: { radiusKm: Infinity }, note: `Searched all of Dhaka — nothing fit near ${area.name}.` });

  let wish = { ...baseWish };
  const notes = [];
  let matches = dishes.filter((d) => fits(d, wish));
  for (const step of ladder) {
    if (matches.length > 0) break;
    wish = { ...wish, ...step.change };
    notes.push(step.note);
    matches = dishes.filter((d) => fits(d, wish));
  }

  // ── 4. Rank ─────────────────────────────────────────────────────
  const scoreOf = (d) => {
    const r = restById.get(String(d.restaurant));
    const kcal = d.nutrition?.calories || 0;
    const dist = distOf(r);
    let s = (r.averageRating || 0) * 0.4 + (d.averageRating || 0) * 0.3;
    if (intent.spicy) s += spiceScore(d) * 2;
    if (wish.keywords.length) s += 3;
    if (dist != null && Number.isFinite(wish.radiusKm)) s += 2 * (1 - Math.min(dist, wish.radiusKm) / wish.radiusKm);
    if (intent.maxPrice) s += 1.5 * (d.price / intent.maxPrice); // a proper meal, not a garnish
    if (intent.maxCalories) s += kcal / intent.maxCalories;
    if (!wish.category) {
      if (["main", "combo"].includes(d.category)) s += wantsMeal ? 2.5 : 0.75;
      else if (d.category === "beverage") s -= 1; // a drink alone is rarely the answer
    }
    // "biryani" as a cuisine: the biryani dishes themselves come first
    if (wish.cuisine && wordRe(wish.cuisine.toLowerCase()).test(d.name)) s += 2;
    return s;
  };
  const ranked = matches.map((d) => ({ d, s: scoreOf(d) })).sort((a, b) => b.s - a.s);

  // ── 5. Build the cart from the best restaurant ──────────────────
  let cart = null;
  if (ranked.length) {
    const top = ranked[0].d;
    const r = restById.get(String(top.restaurant));
    const items = [{ ...dishView(top, r, distOf(r)), quantity: 1 }];

    // Room left? add one drink/side from the same kitchen that still fits
    const leftMoney = intent.maxPrice ? intent.maxPrice - top.price : null;
    const leftKcal = intent.maxCalories ? intent.maxCalories - (top.nutrition?.calories || 0) : null;
    // Asked for an add-on ("and a drink") → always try; otherwise only when a budget leaves room
    const wantExtra = extraCategory || (leftMoney != null && leftMoney > 0 && ["main", "combo"].includes(top.category));
    if (wantExtra) {
      const extra = dishes
        .filter(
          (d) =>
            String(d.restaurant) === String(r._id) &&
            String(d._id) !== String(top._id) &&
            (extraCategory ? d.category === extraCategory : EXTRA_CATEGORIES.includes(d.category)) &&
            (leftMoney == null || d.price <= leftMoney) &&
            (leftKcal == null || ((d.nutrition?.calories || 0) > 0 && d.nutrition.calories <= leftKcal))
        )
        .sort((a, b) => b.price - a.price)[0];
      if (extra) items.push({ ...dishView(extra, r, distOf(r)), quantity: 1 });
    }

    cart = {
      restaurant: items[0].restaurant,
      items,
      total: items.reduce((s, i) => s + i.price * i.quantity, 0),
      calories: items.reduce((s, i) => s + i.calories * i.quantity, 0),
    };
  }

  // Other options — best dish per other restaurant first, for variety
  const seen = new Set(cart ? [cart.restaurant._id] : []);
  const suggestions = [];
  for (const { d } of ranked) {
    const rid = String(d.restaurant);
    if (seen.has(rid)) continue;
    seen.add(rid);
    const r = restById.get(rid);
    suggestions.push(dishView(d, r, distOf(r)));
    if (suggestions.length === 6) break;
  }

  // ── 6. The same request as Discover filters ─────────────────────
  const discover = {};
  if (wish.keywords[0]) discover.q = wish.keywords[0];
  if (wish.cuisine) discover.cuisine = wish.cuisine;
  if (intent.maxPrice) discover.maxPrice = String(intent.maxPrice);
  if (intent.maxCalories) discover.maxKcal = String(intent.maxCalories);
  if (wish.spicy) discover.spicy = "1";
  if (area) {
    discover.area = area.name;
    discover.lat = String(area.lat);
    discover.lng = String(area.lng);
    discover.sort = "distance";
    if (Number.isFinite(wish.radiusKm)) discover.radius = String(wish.radiusKm * 1000);
  }

  res.json({
    success: true,
    source: ai ? "ai" : "rules",
    intent: { ...intent, area: area?.name || null },
    notes,
    matchCount: matches.length,
    cart,
    suggestions,
    discover,
    allergiesExcluded: allergies,
  });
});

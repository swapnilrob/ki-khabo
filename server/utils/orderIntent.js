import { getOpenAIClient, AI_MODEL } from "./openaiClient.js";
import { DHAKA_AREAS, findAreaInText, findAreaByName } from "./dhakaAreas.js";

// Chat-to-Order — turns "something spicy under ৳300 and 600 kcal near
// Gulshan" into structured filters:
//   { spicy, maxPrice, maxCalories, area, cuisine, keywords, diet, category, mode }
//
// Two parsers run on every message:
//   • rules — regexes for money, kcal, areas, diets. Instant, never fails.
//   • AI    — Groq reads the same text for the fuzzier parts (synonyms,
//             cuisines, dish words, "light"/"cheap"...).
// Hard numbers and the area come from the rules when they found them (no
// hallucinated budgets); the AI fills whatever the rules missed. If Groq is
// down or slow, the rules result is used on its own.

export const DIET_TAGS = ["vegan", "vegetarian", "halal", "keto", "gluten-free", "dairy-free", "nut-free", "low-carb", "high-protein"];
export const CATEGORIES = ["appetizer", "main", "dessert", "beverage", "side", "combo"];

const DIET_WORDS = [
  [/\bvegan\b/i, "vegan"],
  [/\b(vegetarian|veggie|veg)\b|নিরামিষ/i, "vegetarian"],
  [/\bhalal\b/i, "halal"],
  [/\bketo\b/i, "keto"],
  [/\bgluten[- ]?free\b/i, "gluten-free"],
  [/\b(dairy[- ]?free|no dairy|lactose[- ]?free)\b/i, "dairy-free"],
  [/\b(nut[- ]?free|no nuts?)\b/i, "nut-free"],
  [/\blow[- ]?carbs?\b/i, "low-carb"],
  [/\b(high[- ]?protein|protein[- ]?rich)\b/i, "high-protein"],
];

const CATEGORY_WORDS = [
  [/\b(drink|drinks|beverage|juice|shake|smoothie|lassi|coffee|tea)\b/i, "beverage"],
  [/\b(dessert|sweet|sweets|mishti|মিষ্টি)\b/i, "dessert"],
  [/\b(starter|appetizer|snack|snacks)\b/i, "appetizer"],
  [/\b(combo|platter|set menu)\b/i, "combo"],
];

// Words that name a course, not a dish — never used as dish keywords
export const CATEGORY_TERMS = new Set(["drink", "drinks", "beverage", "beverages", "juice", "shake", "smoothie", "coffee", "tea", "dessert", "desserts", "sweet", "sweets", "mishti", "starter", "starters", "appetizer", "snack", "snacks", "side", "sides", "combo", "platter"]);

// Asking for a "lunch" / "dinner" / "meal" means a main course
export const MEAL_WORDS = /\b(lunch|dinner|meal|hungry|supper|breakfast)\b/i;

const SPICY_WORDS = /\b(spicy|spice|jhal|jhaal|chill?i|fiery|peri[- ]?peri|naga)\b|\bhot\b(?!\s*(coffee|chocolate|tea|drink|milk|dog))|ঝাল/i;
const DISCOVER_WORDS = /\b(restaurants?|places?|spots?|show me|where can|which restaurant|list)\b/i;
const ORDER_WORDS = /\b(order|cart|get me|i want|i'?m hungry|deliver|buy|eat)\b/i;

// Bangla digits → ASCII so "৩০০ টাকা" parses
const normaliseDigits = (s) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

const num = (v) => {
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const parseIntentRules = (message) => {
  const text = normaliseDigits(String(message || ""));
  const lower = text.toLowerCase();

  // ── Calories: "600 kcal", "under 600 calories" ──
  let maxCalories = null;
  const kcal = lower.match(/(\d[\d,]{1,5})\s*(k?cal|kcals|calories|calorie|cals)\b/);
  if (kcal) maxCalories = num(kcal[1]);

  // ── Money: "৳300", "300 tk", "300 taka", "under 300" (when not kcal) ──
  let maxPrice = null;
  const money =
    lower.match(/(?:৳|tk\.?|bdt|taka)\s*(\d[\d,]{1,5})/) ||
    lower.match(/(\d[\d,]{1,5})\s*(?:৳|tk\b|taka|bdt|টাকা)/);
  if (money) maxPrice = num(money[1]);
  if (!maxPrice) {
    // "under 300" / "below 450" / "budget 500" — but not the kcal number
    const bare = [...lower.matchAll(/(?:under|below|less than|within|max|budget(?: of)?|upto|up to)\s*(\d[\d,]{1,5})(?![\d,])(?!\s*(?:k?cal|calories|cals))/g)];
    if (bare.length) maxPrice = num(bare[0][1]);
  }

  const area = findAreaInText(lower);
  const diet = DIET_WORDS.filter(([re]) => re.test(text)).map(([, tag]) => tag);
  const category = CATEGORY_WORDS.find(([re]) => re.test(text))?.[1] || null;
  const spicy = SPICY_WORDS.test(text);
  const mode = DISCOVER_WORDS.test(lower) && !ORDER_WORDS.test(lower) ? "discover" : "cart";

  return {
    spicy,
    maxPrice: maxPrice && maxPrice <= 20000 ? Math.round(maxPrice) : null,
    maxCalories: maxCalories && maxCalories >= 50 && maxCalories <= 5000 ? Math.round(maxCalories) : null,
    area: area?.name || null,
    cuisine: null, // matched against the live cuisine list by the controller
    keywords: [], // matched against real dish names by the controller
    diet,
    category,
    mode,
  };
};

// ── AI parser ───────────────────────────────────────────────────────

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

const buildPrompt = (cuisines) => `You turn a food request from a user in Dhaka, Bangladesh into JSON filters for a food ordering app.
Reply with ONLY one JSON object, no prose, with exactly these keys:
{"spicy": boolean, "maxPrice": number|null, "maxCalories": number|null, "area": string|null, "cuisine": string|null, "keywords": string[], "diet": string[], "category": string|null, "mode": "cart"|"discover"}

Rules:
- maxPrice is the budget in Bangladeshi taka (৳, tk, taka). null if not given. "cheap" alone is not a number — use null.
- maxCalories is in kcal. null if not given. "light" alone is not a number — use null.
- area must be one of: ${DHAKA_AREAS.map((a) => a.name).join(", ")} — or null.
- cuisine must be one of: ${cuisines.length ? cuisines.join(", ") : "(none)"} — or null.
- keywords: up to 3 short dish words the user asked for, singular, lowercase (e.g. "biryani", "burger", "soup"). Empty array if none. Do not put "spicy", the area, the cuisine or numbers here.
- diet: any of ${DIET_TAGS.join(", ")} the user explicitly asked for.
- category: one of ${CATEGORIES.join(", ")} only if they clearly want a drink/dessert/starter/side/combo, else null.
- spicy: true if they want spicy / hot / jhal food.
- mode: "discover" if they want to browse restaurants, otherwise "cart".`;

const sanitiseAI = (raw, cuisines) => {
  if (!raw || typeof raw !== "object") return null;
  const cuisineMap = new Map(cuisines.map((c) => [c.toLowerCase(), c]));
  const area = raw.area ? findAreaByName(raw.area) : null;
  return {
    spicy: raw.spicy === true,
    maxPrice: num(raw.maxPrice) && num(raw.maxPrice) <= 20000 ? Math.round(num(raw.maxPrice)) : null,
    maxCalories: num(raw.maxCalories) && num(raw.maxCalories) <= 5000 ? Math.round(num(raw.maxCalories)) : null,
    area: area?.name || null,
    cuisine: typeof raw.cuisine === "string" ? cuisineMap.get(raw.cuisine.trim().toLowerCase()) || null : null,
    keywords: Array.isArray(raw.keywords)
      ? raw.keywords.filter((k) => typeof k === "string").map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 3 && k.length <= 30).slice(0, 3)
      : [],
    diet: Array.isArray(raw.diet) ? raw.diet.filter((d) => DIET_TAGS.includes(d)) : [],
    category: CATEGORIES.includes(raw.category) ? raw.category : null,
    mode: raw.mode === "discover" ? "discover" : "cart",
  };
};

export const parseIntentAI = async (message, cuisines = []) => {
  const openai = getOpenAIClient(); // throws (503) when GROQ_API_KEY is missing
  const completion = await openai.chat.completions.create(
    {
      model: AI_MODEL,
      messages: [
        { role: "system", content: buildPrompt(cuisines) },
        { role: "user", content: String(message).slice(0, 300) },
      ],
      max_tokens: 700,
      temperature: 0,
      reasoning_effort: "low",
    },
    { timeout: 9000, maxRetries: 0 }
  );
  return sanitiseAI(extractJson(completion.choices?.[0]?.message?.content || ""), cuisines);
};

// Rules win for numbers/area they actually found; AI fills the gaps.
export const mergeIntent = (rules, ai) => {
  if (!ai) return rules;
  return {
    spicy: rules.spicy || ai.spicy,
    maxPrice: rules.maxPrice ?? ai.maxPrice,
    maxCalories: rules.maxCalories ?? ai.maxCalories,
    area: rules.area || ai.area,
    cuisine: rules.cuisine || ai.cuisine,
    keywords: [...new Set([...rules.keywords, ...ai.keywords])].slice(0, 3),
    diet: [...new Set([...rules.diet, ...ai.diet])],
    category: rules.category || ai.category,
    mode: rules.mode === "discover" || ai.mode === "discover" ? "discover" : "cart",
  };
};

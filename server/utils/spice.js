// Dishes have no "spicy" tag, so heat is read from the dish's name and
// description. Strong words count double. Shared by Chat-to-Order and the
// Discover "spicy" filter so both agree on what spicy means.

const STRONG = ["spicy", "spice", "chilli", "chili", "chillies", "jhal", "jhaal", "naga", "fiery", "peri peri", "peri-peri", "vindaloo", "szechuan", "sichuan", "sriracha", "gochujang", "jalapeno", "jalapeño"];
const MILD = ["bhorta", "masala", "bhuna", "tikka", "tandoori", "kimchi", "tom yum", "mala", "tteokbokki", "tteok", "buffalo", "pepper"];

const toPattern = (words) => `(^|[^a-z])(${words.map((w) => w.replace(/[-]/g, "[- ]?")).join("|")})([^a-z]|$)`;

const STRONG_RE = new RegExp(toPattern(STRONG), "i");
const MILD_RE = new RegExp(toPattern(MILD), "i");

// For MongoDB $regex queries (name or description)
export const SPICY_REGEX = new RegExp(toPattern([...STRONG, ...MILD]), "i");

// 0 = not spicy, 1 = probably spicy, 2 = clearly spicy
export const spiceScore = (dish) => {
  const text = `${dish?.name || ""} ${dish?.description || ""}`;
  if (STRONG_RE.test(text)) return 2;
  if (MILD_RE.test(text)) return 1;
  return 0;
};

export const isSpicy = (dish) => spiceScore(dish) > 0;

// Mongo filter fragment: { $or: [{ name: re }, { description: re }] }
export const spicyDishFilter = () => ({ $or: [{ name: SPICY_REGEX }, { description: SPICY_REGEX }] });

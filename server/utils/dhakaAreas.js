// Dhaka neighbourhoods with approximate centre points, so "near Gulshan"
// in Chat-to-Order (and ?area= on Discover) becomes a real geo search.
// Aliases are lowercase; Bangla spellings are included for the common ones.

export const DHAKA_AREAS = [
  { name: "Gulshan 1", lat: 23.7806, lng: 90.4167, aliases: ["gulshan 1", "gulshan-1", "gulshan circle 1"] },
  { name: "Gulshan 2", lat: 23.7925, lng: 90.4142, aliases: ["gulshan 2", "gulshan-2", "gulshan circle 2"] },
  { name: "Gulshan", lat: 23.786, lng: 90.415, aliases: ["gulshan", "গুলশান"] },
  { name: "Banani", lat: 23.7937, lng: 90.4043, aliases: ["banani", "বনানী"] },
  { name: "Baridhara", lat: 23.8, lng: 90.421, aliases: ["baridhara", "বারিধারা"] },
  { name: "Bashundhara", lat: 23.815, lng: 90.427, aliases: ["bashundhara", "bashundhara r/a", "বসুন্ধরা"] },
  { name: "Niketan", lat: 23.772, lng: 90.411, aliases: ["niketan"] },
  { name: "Mohakhali", lat: 23.778, lng: 90.4, aliases: ["mohakhali", "মহাখালী"] },
  { name: "Badda", lat: 23.78, lng: 90.426, aliases: ["badda", "বাড্ডা"] },
  { name: "Rampura", lat: 23.761, lng: 90.422, aliases: ["rampura", "রামপুরা"] },
  { name: "Banasree", lat: 23.763, lng: 90.44, aliases: ["banasree", "banashree"] },
  { name: "Uttara", lat: 23.869, lng: 90.398, aliases: ["uttara", "উত্তরা"] },
  { name: "Airport", lat: 23.843, lng: 90.4, aliases: ["airport", "khilkhet"] },
  { name: "Mirpur", lat: 23.8069, lng: 90.3687, aliases: ["mirpur", "মিরপুর"] },
  { name: "Shyamoli", lat: 23.774, lng: 90.365, aliases: ["shyamoli", "shamoli"] },
  { name: "Mohammadpur", lat: 23.766, lng: 90.358, aliases: ["mohammadpur", "মোহাম্মদপুর"] },
  { name: "Lalmatia", lat: 23.755, lng: 90.368, aliases: ["lalmatia"] },
  { name: "Dhanmondi", lat: 23.7465, lng: 90.376, aliases: ["dhanmondi", "ধানমন্ডি"] },
  { name: "Tejgaon", lat: 23.764, lng: 90.392, aliases: ["tejgaon", "তেজগাঁও"] },
  { name: "Farmgate", lat: 23.758, lng: 90.389, aliases: ["farmgate", "ফার্মগেট"] },
  { name: "Karwan Bazar", lat: 23.751, lng: 90.393, aliases: ["karwan bazar", "kawran bazar", "karwan bazaar"] },
  { name: "Bangla Motor", lat: 23.7466, lng: 90.394, aliases: ["bangla motor", "banglamotor"] },
  { name: "Shahbagh", lat: 23.738, lng: 90.396, aliases: ["shahbagh"] },
  { name: "Malibagh", lat: 23.748, lng: 90.413, aliases: ["malibagh", "moghbazar", "mogbazar"] },
  { name: "Khilgaon", lat: 23.752, lng: 90.429, aliases: ["khilgaon"] },
  { name: "Paltan", lat: 23.735, lng: 90.413, aliases: ["paltan", "purana paltan"] },
  { name: "Motijheel", lat: 23.733, lng: 90.417, aliases: ["motijheel", "dilkusha", "মতিঝিল"] },
  { name: "Old Dhaka", lat: 23.718, lng: 90.4, aliases: ["old dhaka", "puran dhaka", "chawkbazar", "lalbagh", "bangshal", "nazira bazar", "পুরান ঢাকা"] },
  { name: "Wari", lat: 23.718, lng: 90.419, aliases: ["wari"] },
  { name: "Jatrabari", lat: 23.71, lng: 90.435, aliases: ["jatrabari"] },
];

// Longest alias first, so "gulshan 2" wins over "gulshan"
const ALIAS_INDEX = DHAKA_AREAS.flatMap((a) => a.aliases.map((alias) => ({ alias, area: a }))).sort(
  (x, y) => y.alias.length - x.alias.length
);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// First area mentioned in free text, or null
export const findAreaInText = (text = "") => {
  const lower = String(text).toLowerCase();
  for (const { alias, area } of ALIAS_INDEX) {
    // Latin aliases need word boundaries ("wari" inside "swarm"); Bangla
    // script has no \b support, so a plain substring match is used there.
    const latin = /^[\x20-\x7e]+$/.test(alias);
    const hit = latin ? new RegExp(`(^|[^a-z])${escape(alias)}([^a-z]|$)`).test(lower) : lower.includes(alias);
    if (hit) return area;
  }
  return null;
};

// Exact name / alias lookup (e.g. the AI's "area" field or ?area=Gulshan)
export const findAreaByName = (name = "") => {
  const key = String(name).trim().toLowerCase();
  if (!key) return null;
  return DHAKA_AREAS.find((a) => a.name.toLowerCase() === key || a.aliases.includes(key)) || findAreaInText(key);
};

// Great-circle distance in km
export const distanceKm = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

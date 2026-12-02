// Calendar days in Bangladesh time (Asia/Dhaka, UTC+6, no daylight saving).
//
// The server runs in UTC (Render), so using UTC midnight made "today" start
// at 6 AM Dhaka time: anything eaten between midnight and 6 AM landed on the
// previous day, and the dashboard's date didn't match the user's calendar.
// Every "day" in nutrition, recommendations and the AI features goes through
// these helpers instead.

const OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// "YYYY-MM-DD" of the given instant in Dhaka
export const dhakaDateStr = (date = new Date()) =>
  new Date(date.getTime() + OFFSET_MS).toISOString().slice(0, 10);

// Hour (0-23) in Dhaka
export const dhakaHour = (date = new Date()) => new Date(date.getTime() + OFFSET_MS).getUTCHours();

// UTC instant at which the given Dhaka calendar day starts
export const dhakaDayStart = (dateStr = dhakaDateStr()) => {
  const key = DATE_RE.test(dateStr || "") ? dateStr : dhakaDateStr();
  return new Date(Date.parse(`${key}T00:00:00.000Z`) - OFFSET_MS);
};

// [start, end) of a Dhaka calendar day as UTC instants
export const dhakaDayRange = (dateStr) => {
  const start = dhakaDayStart(dateStr);
  return [start, new Date(start.getTime() + DAY_MS)];
};

// Dhaka calendar date of `start` shifted by n days
export const addDays = (dateStr, n) => dhakaDateStr(new Date(dhakaDayStart(dateStr).getTime() + n * DAY_MS));

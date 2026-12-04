import api from "./axios";

// `range` is { from: "YYYY-MM-DD", to: "YYYY-MM-DD" } — either may be empty.
// Empty values are dropped so "All time" sends no params at all.
const toParams = (range = {}, extra = {}) => {
  const params = { ...range, ...extra };
  Object.keys(params).forEach((k) => {
    if (!params[k]) delete params[k];
  });
  return { params };
};

// ── Menu (current state, no range) ──
export const fetchMenuOverview = () =>
  api.get("/analytics/menu-overview").then((r) => r.data);

export const fetchDishRankings = () =>
  api.get("/analytics/dish-rankings").then((r) => r.data);

// ── Date-range aware ──
export const fetchRatingTrend = (range) =>
  api.get("/analytics/rating-trend", toParams(range)).then((r) => r.data);

export const fetchReviewSummary = (range) =>
  api.get("/analytics/review-summary", toParams(range)).then((r) => r.data);

export const fetchOrderOverview = (range) =>
  api.get("/analytics/order-overview", toParams(range)).then((r) => r.data);

export const fetchBestSellers = (range) =>
  api.get("/analytics/best-sellers", toParams(range)).then((r) => r.data);

export const fetchRevenueTrend = (range, category = "all") =>
  api
    .get("/analytics/revenue-trend", toParams(range, { category: category === "all" ? "" : category }))
    .then((r) => r.data);

export const fetchRevenueByCategory = (range) =>
  api.get("/analytics/revenue-by-category", toParams(range)).then((r) => r.data);

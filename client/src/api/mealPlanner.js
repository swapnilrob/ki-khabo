import api from "./axios";

export const fetchMyMealPlans = () =>
  api.get("/meal-planner/my-plans").then((r) => r.data);

export const fetchMealPlan = (id) =>
  api.get(`/meal-planner/${id}`).then((r) => r.data);

export const createMealPlan = (payload) =>
  api.post("/meal-planner", payload).then((r) => r.data);

export const updateMealPlan = (id, payload) =>
  api.put(`/meal-planner/${id}`, payload).then((r) => r.data);

export const deleteMealPlan = (id) =>
  api.delete(`/meal-planner/${id}`).then((r) => r.data);

// M3-5 — send today's reminder email for this plan right now
export const sendMealPlanReminder = (id) =>
  api.post(`/meal-planner/${id}/send-reminder`).then((r) => r.data);

// AI weekly plan — fills all 7 days from real dishes. Pass planId to refill
// an existing plan; otherwise a new plan is created.
export const generateMealPlan = (payload) =>
  api.post("/meal-planner/generate", payload).then((r) => r.data);

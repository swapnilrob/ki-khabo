import api from "./axios";

// M1-3 — save name/location/dietaryPreferences/allergies for the logged-in user
export const updateProfile = (payload) =>
  api.put("/auth/me", payload).then((r) => r.data);

// Always answers the same way (doesn't reveal whether the email has an account)
export const requestPasswordReset = (email) =>
  api.post("/auth/forgot-password", { email }).then((r) => r.data);

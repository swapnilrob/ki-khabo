import api from "./axios";

// Owner's own restaurant (any status)
export const fetchMyRestaurant = () =>
  api.get("/restaurants/my-restaurant").then((r) => r.data);

// Set ("/api/images/<id>") or remove ("") the featured picture
export const updateMyCover = (coverImage) =>
  api.put("/restaurants/my-restaurant/cover", { coverImage }).then((r) => r.data);

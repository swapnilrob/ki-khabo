import api from "./axios";

// ── Follow (users) ──
export const followUser = (userId) =>
  api.post(`/follows/${userId}`).then((r) => r.data);

export const unfollowUser = (userId) =>
  api.delete(`/follows/${userId}`).then((r) => r.data);

export const getFollowStatus = (userId) =>
  api.get(`/follows/${userId}/status`).then((r) => r.data);

export const getFollowers = (userId) =>
  api.get(`/follows/${userId}/followers`).then((r) => r.data);

export const getFollowing = (userId) =>
  api.get(`/follows/${userId}/following`).then((r) => r.data);

export const searchUsers = (q) =>
  api.get(`/follows/search`, { params: { q } }).then((r) => r.data);

export const getFollowSuggestions = () =>
  api.get("/follows/suggestions").then((r) => r.data);

// ── Follow (restaurants) ──
export const getRestaurantFollowStatus = (restaurantId) =>
  api.get(`/restaurant-follows/${restaurantId}`).then((r) => r.data);

export const followRestaurant = (restaurantId) =>
  api.post(`/restaurant-follows/${restaurantId}`).then((r) => r.data);

export const unfollowRestaurant = (restaurantId) =>
  api.delete(`/restaurant-follows/${restaurantId}`).then((r) => r.data);

export const getMyFollowedRestaurants = () =>
  api.get("/restaurant-follows/mine").then((r) => r.data);

// ── Profiles ──
export const getUserProfile = (userId) =>
  api.get(`/users/${userId}/profile`).then((r) => r.data);

// ── Saved Dishes ──
export const saveDish = (dish, collectionName) =>
  api.post("/saved-dishes", { dish, collectionName }).then((r) => r.data);

export const unsaveDish = (id) =>
  api.delete(`/saved-dishes/${id}`).then((r) => r.data);

export const getMySavedDishes = (collection) =>
  api.get("/saved-dishes/mine", { params: collection ? { collection } : {} }).then((r) => r.data);

export const getMyCollections = () =>
  api.get("/saved-dishes/collections").then((r) => r.data);

export const getMySavedIds = () =>
  api.get("/saved-dishes/ids").then((r) => r.data);

// ── Food Lists ──
export const createFoodList = (payload) =>
  api.post("/food-lists", payload).then((r) => r.data);

export const getPublicFoodLists = (search) =>
  api.get("/food-lists", { params: search ? { search } : {} }).then((r) => r.data);

export const getMyFoodLists = () =>
  api.get("/food-lists/mine").then((r) => r.data);

export const getUserFoodLists = (userId) =>
  api.get(`/food-lists/user/${userId}`).then((r) => r.data);

export const getFoodListById = (id) =>
  api.get(`/food-lists/${id}`).then((r) => r.data);

export const updateFoodList = (id, payload) =>
  api.put(`/food-lists/${id}`, payload).then((r) => r.data);

export const deleteFoodList = (id) =>
  api.delete(`/food-lists/${id}`).then((r) => r.data);

export const addItemToList = (listId, payload) =>
  api.post(`/food-lists/${listId}/items`, payload).then((r) => r.data);

export const removeItemFromList = (listId, itemId) =>
  api.delete(`/food-lists/${listId}/items/${itemId}`).then((r) => r.data);

export const searchRestaurants = (search) =>
  api.get("/restaurants", { params: { search } }).then((r) => r.data);

// ── Likes & comments (targetType: "review" | "food_list") ──
export const likeTarget = (targetType, targetId) =>
  api.post(`/social/${targetType}/${targetId}/like`).then((r) => r.data);

export const unlikeTarget = (targetType, targetId) =>
  api.delete(`/social/${targetType}/${targetId}/like`).then((r) => r.data);

export const getComments = (targetType, targetId) =>
  api.get(`/social/${targetType}/${targetId}/comments`).then((r) => r.data);

export const addComment = (targetType, targetId, text) =>
  api.post(`/social/${targetType}/${targetId}/comments`, { text }).then((r) => r.data);

export const deleteComment = (commentId) =>
  api.delete(`/social/comments/${commentId}`).then((r) => r.data);

// ── Feed (pass the previous response's nextCursor to load older items) ──
export const getFeed = (before) =>
  api.get("/feed", { params: before ? { before } : {} }).then((r) => r.data);

// Shared helper for error messages from the API
export const apiError = (err, fallback) => err?.response?.data?.message || fallback;

// ── Posts (text and/or picture) ──
export const createPost = (payload) =>
  api.post("/posts", payload).then((r) => r.data);

export const deletePost = (id) =>
  api.delete(`/posts/${id}`).then((r) => r.data);

export const getUserPosts = (userId) =>
  api.get(`/posts/user/${userId}`).then((r) => r.data);

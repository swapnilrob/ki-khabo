import api from "./axios";

// Chat-to-Order: one sentence → intent, a ready cart and Discover filters
export const askOrderChat = (message) =>
  api.post("/order-chat", { message }).then((r) => r.data);

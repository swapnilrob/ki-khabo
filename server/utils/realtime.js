import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import Restaurant from "../models/Restaurant.js";

// Live updates over Socket.io (orders + notifications).
//
// Every socket logs in with the same JWT the REST API uses
// (handshake `auth.token`) and joins:
//   user:<userId>              — always
//   restaurant:<restaurantId>  — owners, for their own restaurant
// Controllers call emitToUser / emitToRestaurant after a change is saved.
// Both are no-ops until initRealtime() has run, so scripts and seeds that
// import controllers never need a socket server.

let io = null;

const allowedOrigins = () =>
  String(process.env.CLIENT_URL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const initRealtime = (httpServer) => {
  const origins = allowedOrigins();
  io = new Server(httpServer, {
    cors: { origin: origins.length ? origins : true, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Not authorized"));
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select("role isActive +passwordChangedAt");
      if (!user || !user.isActive || user.tokenIssuedBeforePasswordChange(decoded.iat)) {
        return next(new Error("Not authorized"));
      }
      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      if (user.role === "owner") {
        const restaurant = await Restaurant.findOne({ owner: user._id }).select("_id");
        if (restaurant) socket.data.restaurantId = String(restaurant._id);
      }
      next();
    } catch {
      next(new Error("Not authorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(`user:${socket.data.userId}`);
    if (socket.data.restaurantId) socket.join(`restaurant:${socket.data.restaurantId}`);
  });

  return io;
};

export const emitToUser = (userId, event, payload) => {
  if (io && userId) io.to(`user:${String(userId)}`).emit(event, payload);
};

export const emitToRestaurant = (restaurantId, event, payload) => {
  if (io && restaurantId) io.to(`restaurant:${String(restaurantId)}`).emit(event, payload);
};

// The fields a status change touches — small enough to send on every
// update, and the client merges them into the order it already shows.
export const orderSnapshot = (order) => ({
  _id: String(order._id),
  type: order.type,
  status: order.status,
  reservationDate: order.reservationDate,
  reservationTime: order.reservationTime,
  rescheduledDate: order.rescheduledDate,
  rescheduledTime: order.rescheduledTime,
  rejectionReason: order.rejectionReason,
  reviewEligible: order.reviewEligible,
  totalAmount: order.totalAmount,
  updatedAt: order.updatedAt,
});

// One call for "this order changed": the customer and the restaurant both
// hear about it, whoever made the change.
export const broadcastOrder = (order, event = "order:updated") => {
  const payload = orderSnapshot(order);
  emitToUser(order.user?._id || order.user, event, payload);
  emitToRestaurant(order.restaurant?._id || order.restaurant, event, payload);
};

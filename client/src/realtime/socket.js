import { useEffect, useRef, useSyncExternalStore } from "react";
import { io } from "socket.io-client";

// One shared Socket.io connection for live order tracking and notifications.
// It logs in with the same token as the REST API (kk_token), so the server
// knows which user / restaurant rooms to put it in.

// VITE_API_URL is ".../api" — the socket server lives on the same host
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const SOCKET_URL = API_URL.replace(/\/api\/?$/, "");

let socket = null;
let socketToken = null;
let connected = false;
const listeners = new Set();

const setConnected = (value) => {
  if (connected === value) return;
  connected = value;
  listeners.forEach((fn) => fn());
};

// Returns the live socket for the current login, or null when logged out.
// A different token (re-login as someone else) gets a fresh connection.
export const getSocket = () => {
  const token = localStorage.getItem("kk_token");
  if (!token) {
    disconnectSocket();
    return null;
  }
  if (socket && socketToken === token) return socket;

  disconnectSocket();
  socketToken = token;
  socket = io(SOCKET_URL, {
    auth: { token },
    // Render's free tier can take ~30 s to wake up; keep trying quietly
    reconnectionDelayMax: 10000,
  });
  socket.on("connect", () => setConnected(true));
  socket.on("disconnect", () => setConnected(false));
  socket.on("connect_error", () => setConnected(false));
  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }
  socket = null;
  socketToken = null;
  setConnected(false);
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// true while the live connection is up — drives the "● Live" badges
export const useSocketConnected = () => useSyncExternalStore(subscribe, () => connected);

// Run `handler` whenever the server emits `event`. The latest handler is
// always used, so callers don't need to memoise it.
export const useSocketEvent = (event, handler) => {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });

  useEffect(() => {
    const s = getSocket();
    if (!s) return undefined;
    const fn = (payload) => ref.current(payload);
    s.on(event, fn);
    return () => s.off(event, fn);
  }, [event]);
};

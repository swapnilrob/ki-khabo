import { useSyncExternalStore } from "react";

// PWA install support.
//  - registerServiceWorker(): production builds only (a service worker
//    would get in the way of Vite's hot reload in dev).
//  - Chrome/Edge/Android fire `beforeinstallprompt` once, often before any
//    React component mounts, so it is captured here at start-up.
//  - iOS Safari has no prompt; the button shows "Share → Add to Home Screen".

let deferredPrompt = null;
let installed = false;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

export const isIOS = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !window.MSStream;

export const initInstallPrompt = () => {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // show our own button instead of the mini-infobar
    deferredPrompt = e;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferredPrompt = null;
    notify();
  });
};

export const registerServiceWorker = () => {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("Service worker not registered:", err));
  });
};

// "prompt" (one-click install available) | "ios" (manual steps) | null
const getState = () => {
  if (installed || isStandalone()) return null;
  if (deferredPrompt) return "prompt";
  if (isIOS()) return "ios";
  return null;
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useInstallState = () => useSyncExternalStore(subscribe, getState);

export const promptInstall = async () => {
  if (!deferredPrompt) return false;
  const e = deferredPrompt;
  deferredPrompt = null;
  notify();
  e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
};

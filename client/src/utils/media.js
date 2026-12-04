import api from "../api/axios";

// Pictures are stored by the API and referenced as "/api/images/<id>".
// The client runs on another domain (Vercel vs Render), so those paths need
// the API's origin in front of them. Full https:// links pass through.
const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const API_ORIGIN = API_URL.replace(/\/api\/?$/, "");

export const mediaUrl = (url) => {
  if (!url) return "";
  if (url.startsWith("/api/")) return API_ORIGIN + url;
  return url;
};

const MAX_INPUT_BYTES = 15 * 1024 * 1024; // phones take big photos — we shrink them

// Shrink a picture in the browser before upload: longest side ≤ maxSide,
// re-encoded as JPEG. A 5 MB phone photo usually ends up ~150–300 KB.
export const compressImage = (file, { maxSide = 1280, quality = 0.82 } = {}) =>
  new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith("image/")) return reject(new Error("Please choose a picture file"));
    if (file.size > MAX_INPUT_BYTES) return reject(new Error("That picture is over 15 MB"));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF"; // transparent PNGs get a white background, not black
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that picture — try a JPEG or PNG"));
    };
    img.src = url;
  });

// Sizes per use: avatars small, covers wide
const SIZES = { avatar: 480, restaurant: 1600, dish: 1200, review: 1280, post: 1600 };

// Shrink + upload. Resolves to the stored URL ("/api/images/<id>").
export const uploadImage = async (file, kind) => {
  const dataUrl = await compressImage(file, { maxSide: SIZES[kind] || 1280 });
  const { data } = await api.post("/images", { dataUrl, kind });
  return data.url;
};

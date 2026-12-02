import mongoose from "mongoose";

// Throws a 400 for a malformed ObjectId instead of letting Mongoose raise a
// CastError deep inside a query.
export const assertValidId = (id, res, label = "id") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400);
    throw new Error(`Invalid ${label}`);
  }
};

// Makes user input safe to drop into a RegExp (search boxes).
export const escapeRegex = (s = "") => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Trimmed string or a fallback — guards against numbers/objects in req.body.
export const cleanString = (value, fallback = "") =>
  typeof value === "string" ? value.trim() : fallback;

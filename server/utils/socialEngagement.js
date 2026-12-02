import mongoose from "mongoose";
import Like from "../models/Like.js";
import Comment from "../models/Comment.js";

// Like/comment counts for many targets in two queries (no N+1).
// Returns a Map: targetId (string) → { likeCount, commentCount, likedByMe }.
export const getEngagement = async (targetType, ids = [], viewerId = null) => {
  const map = new Map();
  if (ids.length === 0) return map;

  const objectIds = ids.map((id) => new mongoose.Types.ObjectId(String(id)));
  const match = { targetType, target: { $in: objectIds } };

  const [likeAgg, commentAgg, mine] = await Promise.all([
    Like.aggregate([{ $match: match }, { $group: { _id: "$target", n: { $sum: 1 } } }]),
    Comment.aggregate([{ $match: match }, { $group: { _id: "$target", n: { $sum: 1 } } }]),
    viewerId
      ? Like.find({ ...match, user: viewerId }).select("target").lean()
      : Promise.resolve([]),
  ]);

  for (const id of ids) {
    map.set(String(id), { likeCount: 0, commentCount: 0, likedByMe: false });
  }
  for (const row of likeAgg) map.get(String(row._id)).likeCount = row.n;
  for (const row of commentAgg) map.get(String(row._id)).commentCount = row.n;
  for (const row of mine) map.get(String(row.target)).likedByMe = true;

  return map;
};

// Default for a target with no engagement data
export const EMPTY_ENGAGEMENT = { likeCount: 0, commentCount: 0, likedByMe: false };

// Remove likes/comments when the review or list they belong to is deleted.
export const deleteSocialFor = (targetType, targetId) =>
  Promise.all([
    Like.deleteMany({ targetType, target: targetId }),
    Comment.deleteMany({ targetType, target: targetId }),
  ]);

import asyncHandler from "express-async-handler";
import Follow from "../models/Follow.js";
import User from "../models/User.js";
import notify from "../utils/notify.js";
import { assertValidId, escapeRegex } from "../utils/validate.js";

// Shape a user for public lists — never leak email/phone list-wide
const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  location: u.location,
  avatarUrl: u.avatarUrl || "",
});

// Only regular, active users take part in the social layer
const findSocialUser = (id) => User.findOne({ _id: id, role: "user", isActive: true });

// For a set of user ids, which ones does `viewerId` already follow?
const followingSet = async (viewerId, ids) => {
  if (!viewerId || ids.length === 0) return new Set();
  const rows = await Follow.find({ follower: viewerId, following: { $in: ids } })
    .select("following")
    .lean();
  return new Set(rows.map((r) => r.following.toString()));
};

// @desc   Follow another user
// @route  POST /api/follows/:userId
// @access Private (user)
export const followUser = asyncHandler(async (req, res) => {
  const targetId = req.params.userId;
  assertValidId(targetId, res, "user id");

  if (targetId === req.user._id.toString()) {
    res.status(400);
    throw new Error("You can't follow yourself");
  }

  const target = await findSocialUser(targetId);
  if (!target) {
    res.status(404);
    throw new Error("User not found");
  }

  // Friendly duplicate check (the unique index is the real guarantee)
  const exists = await Follow.findOne({ follower: req.user._id, following: targetId });
  if (exists) {
    res.status(409);
    throw new Error("You already follow this user");
  }

  await Follow.create({ follower: req.user._id, following: targetId });

  notify({
    userId: target._id,
    type: "new_follower",
    title: "New follower",
    message: `${req.user.name} started following you`,
    link: `/users/${req.user._id}`,
  });

  const counts = await Follow.getCounts(targetId);
  res.status(201).json({ success: true, message: "Followed", isFollowing: true, counts });
});

// @desc   Unfollow a user
// @route  DELETE /api/follows/:userId
// @access Private (user)
export const unfollowUser = asyncHandler(async (req, res) => {
  const targetId = req.params.userId;
  assertValidId(targetId, res, "user id");

  const edge = await Follow.findOneAndDelete({
    follower: req.user._id,
    following: targetId,
  });
  if (!edge) {
    res.status(404);
    throw new Error("You don't follow this user");
  }

  const counts = await Follow.getCounts(targetId);
  res.json({ success: true, message: "Unfollowed", isFollowing: false, counts });
});

// Shared by followers/following: list the other side of each edge,
// skipping deleted/deactivated accounts, with the viewer's follow state.
const listEdges = async (req, res, { matchField, userField }) => {
  assertValidId(req.params.userId, res, "user id");

  const edges = await Follow.find({ [matchField]: req.params.userId })
    .sort({ createdAt: -1 })
    .limit(200)
    .populate({ path: userField, select: "name location avatarUrl isActive", match: { isActive: true } });

  const users = edges.map((e) => e[userField]).filter(Boolean);
  const mine = await followingSet(req.user?._id, users.map((u) => u._id));

  return users.map((u) => ({
    ...publicUser(u),
    isFollowing: mine.has(u._id.toString()),
    isMe: req.user ? u._id.equals(req.user._id) : false,
  }));
};

// @desc   Followers of a user (public profile stat)
// @route  GET /api/follows/:userId/followers
// @access Public (optionalAuth adds isFollowing)
export const getFollowers = asyncHandler(async (req, res) => {
  const followers = await listEdges(req, res, { matchField: "following", userField: "follower" });
  res.json({ success: true, count: followers.length, followers });
});

// @desc   Who a user follows
// @route  GET /api/follows/:userId/following
// @access Public (optionalAuth adds isFollowing)
export const getFollowing = asyncHandler(async (req, res) => {
  const following = await listEdges(req, res, { matchField: "follower", userField: "following" });
  res.json({ success: true, count: following.length, following });
});

// @desc   Does the logged-in user follow :userId? (for the follow button state)
// @route  GET /api/follows/:userId/status
// @access Private (user)
export const getFollowStatus = asyncHandler(async (req, res) => {
  assertValidId(req.params.userId, res, "user id");
  const edge = await Follow.findOne({
    follower: req.user._id,
    following: req.params.userId,
  });
  const counts = await Follow.getCounts(req.params.userId);
  res.json({ success: true, isFollowing: !!edge, counts });
});

// @desc   Search users by name (for the follow/discover UI)
// @route  GET /api/follows/search?q=shakib
// @access Private (user)
export const searchUsers = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (q.length < 2) {
    return res.json({ success: true, users: [] });
  }

  const users = await User.find({
    name: new RegExp(escapeRegex(q.slice(0, 50)), "i"),
    role: "user",
    isActive: true,
    _id: { $ne: req.user._id }, // exclude yourself
  })
    .select("name location avatarUrl")
    .limit(10)
    .lean();

  // Follow state in one query instead of one /status call per result
  const mine = await followingSet(req.user._id, users.map((u) => u._id));

  res.json({
    success: true,
    users: users.map((u) => ({ ...publicUser(u), isFollowing: mine.has(u._id.toString()) })),
  });
});

// @desc   People to follow — most-followed users you don't follow yet
// @route  GET /api/follows/suggestions
// @access Private (user)
export const getSuggestions = asyncHandler(async (req, res) => {
  const alreadyFollowing = await Follow.getFollowingIds(req.user._id);
  const exclude = [req.user._id, ...alreadyFollowing];

  const popular = await Follow.aggregate([
    { $match: { following: { $nin: exclude } } },
    { $group: { _id: "$following", followers: { $sum: 1 } } },
    { $sort: { followers: -1 } },
    { $limit: 20 },
  ]);

  const counts = new Map(popular.map((p) => [p._id.toString(), p.followers]));
  let users = await User.find({
    _id: { $in: popular.map((p) => p._id) },
    role: "user",
    isActive: true,
  })
    .select("name location avatarUrl")
    .lean();
  users.sort((a, b) => counts.get(b._id.toString()) - counts.get(a._id.toString()));

  // New platform with few follows yet — top up with the newest members
  if (users.length < 5) {
    const extra = await User.find({
      _id: { $nin: [...exclude, ...users.map((u) => u._id)] },
      role: "user",
      isActive: true,
    })
      .sort({ createdAt: -1 })
      .limit(5 - users.length)
      .select("name location avatarUrl")
      .lean();
    users = users.concat(extra);
  }

  res.json({
    success: true,
    users: users.slice(0, 5).map((u) => ({
      ...publicUser(u),
      followers: counts.get(u._id.toString()) || 0,
      isFollowing: false,
    })),
  });
});

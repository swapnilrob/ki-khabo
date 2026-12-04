import asyncHandler from "express-async-handler";
import Like, { SOCIAL_TARGETS } from "../models/Like.js";
import Comment from "../models/Comment.js";
import Review from "../models/Review.js";
import FoodList from "../models/FoodList.js";
import Post from "../models/Post.js";
import notify from "../utils/notify.js";
import { assertValidId, cleanString } from "../utils/validate.js";

// Resolve :targetType/:targetId to the real document and who owns it.
// Private food lists can only be engaged with by their owner (i.e. nobody
// else even sees them), so treat them as not found for everyone else.
const loadTarget = async (req, res) => {
  const { targetType, targetId } = req.params;
  if (!SOCIAL_TARGETS.includes(targetType)) {
    res.status(400);
    throw new Error(`targetType must be one of: ${SOCIAL_TARGETS.join(", ")}`);
  }
  assertValidId(targetId, res, "target id");

  if (targetType === "review") {
    const review = await Review.findById(targetId).select("user");
    if (!review) {
      res.status(404);
      throw new Error("Review not found");
    }
    return { targetType, targetId, ownerId: review.user, link: `/users/${review.user}`, label: "review" };
  }

  if (targetType === "post") {
    const post = await Post.findById(targetId).select("user");
    if (!post) {
      res.status(404);
      throw new Error("Post not found");
    }
    return { targetType, targetId, ownerId: post.user, link: `/users/${post.user}`, label: "post" };
  }

  const list = await FoodList.findById(targetId).select("owner isPublic title");
  const isOwner = req.user && list?.owner.equals(req.user._id);
  if (!list || (!list.isPublic && !isOwner)) {
    res.status(404);
    throw new Error("List not found");
  }
  return {
    targetType,
    targetId,
    ownerId: list.owner,
    link: `/food-lists/${list._id}`,
    label: `list "${list.title}"`,
  };
};

const likeCount = (t) => Like.countDocuments({ targetType: t.targetType, target: t.targetId });

// @desc   Like a review, post or public food list
// @route  POST /api/social/:targetType/:targetId/like
// @access Private (user)
export const likeTarget = asyncHandler(async (req, res) => {
  const t = await loadTarget(req, res);

  const exists = await Like.exists({ user: req.user._id, targetType: t.targetType, target: t.targetId });
  if (!exists) {
    await Like.create({ user: req.user._id, targetType: t.targetType, target: t.targetId });

    if (!t.ownerId.equals(req.user._id)) {
      notify({
        userId: t.ownerId,
        type: "social_like",
        title: "New like",
        message: `${req.user.name} liked your ${t.label}`,
        link: t.link,
      });
    }
  }

  // Idempotent: liking twice is not an error, it just stays liked
  res.status(exists ? 200 : 201).json({ success: true, liked: true, likeCount: await likeCount(t) });
});

// @desc   Remove your like
// @route  DELETE /api/social/:targetType/:targetId/like
// @access Private (user)
export const unlikeTarget = asyncHandler(async (req, res) => {
  const t = await loadTarget(req, res);
  await Like.deleteOne({ user: req.user._id, targetType: t.targetType, target: t.targetId });
  res.json({ success: true, liked: false, likeCount: await likeCount(t) });
});

const publicComment = (c, viewer, targetOwnerId) => ({
  id: c._id,
  text: c.text,
  user: { id: c.user._id, name: c.user.name, avatarUrl: c.user.avatarUrl || "" },
  createdAt: c.createdAt,
  // The author, or the owner of the review/list, may delete a comment
  canDelete: !!viewer && (c.user._id.equals(viewer._id) || targetOwnerId.equals(viewer._id)),
});

// @desc   Comments on a review, post or public food list (oldest first)
// @route  GET /api/social/:targetType/:targetId/comments
// @access Public (optionalAuth adds canDelete)
export const getComments = asyncHandler(async (req, res) => {
  const t = await loadTarget(req, res);

  const comments = await Comment.find({ targetType: t.targetType, target: t.targetId })
    .sort({ createdAt: 1 })
    .limit(200)
    .populate({ path: "user", select: "name avatarUrl isActive", match: { isActive: true } });

  const visible = comments.filter((c) => c.user).map((c) => publicComment(c, req.user, t.ownerId));
  res.json({ success: true, count: visible.length, comments: visible });
});

// @desc   Comment on a review, post or public food list
// @route  POST /api/social/:targetType/:targetId/comments
// @access Private (user)
export const addComment = asyncHandler(async (req, res) => {
  const text = cleanString(req.body.text);
  if (!text) {
    res.status(400);
    throw new Error("Comment text is required");
  }

  const t = await loadTarget(req, res);
  const comment = await Comment.create({
    user: req.user._id,
    targetType: t.targetType,
    target: t.targetId,
    text,
  });
  await comment.populate("user", "name avatarUrl");

  if (!t.ownerId.equals(req.user._id)) {
    notify({
      userId: t.ownerId,
      type: "social_comment",
      title: "New comment",
      message: `${req.user.name} commented on your ${t.label}: "${text.slice(0, 80)}"`,
      link: t.link,
    });
  }

  res.status(201).json({ success: true, comment: publicComment(comment, req.user, t.ownerId) });
});

// @desc   Delete a comment (author, or owner of the review/list)
// @route  DELETE /api/social/comments/:commentId
// @access Private (user)
export const deleteComment = asyncHandler(async (req, res) => {
  assertValidId(req.params.commentId, res, "comment id");
  const comment = await Comment.findById(req.params.commentId);
  if (!comment) {
    res.status(404);
    throw new Error("Comment not found");
  }

  let allowed = comment.user.equals(req.user._id);
  if (!allowed) {
    const Model = { review: Review, post: Post, food_list: FoodList }[comment.targetType];
    const ownerField = comment.targetType === "food_list" ? "owner" : "user";
    const target = await Model.findById(comment.target).select(ownerField);
    allowed = !!target && target[ownerField].equals(req.user._id);
  }
  if (!allowed) {
    res.status(403);
    throw new Error("You can only delete your own comments");
  }

  await comment.deleteOne();
  res.json({ success: true, message: "Comment deleted" });
});

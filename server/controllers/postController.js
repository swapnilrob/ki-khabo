import asyncHandler from "express-async-handler";
import Post from "../models/Post.js";
import User from "../models/User.js";
import { getEngagement, EMPTY_ENGAGEMENT, deleteSocialFor } from "../utils/socialEngagement.js";
import { checkImageUrl, deleteImages } from "../utils/images.js";
import { assertValidId, cleanString } from "../utils/validate.js";

const MAX_POSTS_PER_DAY = 30;

// The same envelope the feed uses for every activity
export const postItem = (p, eng) => ({
  activityType: "post",
  id: p._id,
  user: { id: p.user._id, name: p.user.name, avatarUrl: p.user.avatarUrl || "" },
  text: p.text,
  imageUrl: p.imageUrl,
  ...(eng || EMPTY_ENGAGEMENT),
  createdAt: p.createdAt,
});

// @desc   Share a post (text, a picture, or both) with your followers
// @route  POST /api/posts   { text, imageUrl }
// @access Private (user)
export const createPost = asyncHandler(async (req, res) => {
  const text = cleanString(req.body.text);
  const imageUrl = await checkImageUrl(req.body.imageUrl, req.user._id, res, { field: "post picture" });
  if (!text && !imageUrl) {
    res.status(400);
    throw new Error("Write something or add a picture");
  }
  if (text.length > 1000) {
    res.status(400);
    throw new Error("A post can be at most 1000 characters");
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if ((await Post.countDocuments({ user: req.user._id, createdAt: { $gte: since } })) >= MAX_POSTS_PER_DAY) {
    res.status(429);
    throw new Error("That's a lot of posts for one day — try again tomorrow");
  }

  const post = await Post.create({ user: req.user._id, text, imageUrl });
  await post.populate("user", "name avatarUrl");
  res.status(201).json({ success: true, post: postItem(post) });
});

// @desc   Delete your own post (its likes, comments and picture go too)
// @route  DELETE /api/posts/:id
// @access Private (user)
export const deletePost = asyncHandler(async (req, res) => {
  assertValidId(req.params.id, res, "post id");
  const post = await Post.findById(req.params.id);
  if (!post) {
    res.status(404);
    throw new Error("Post not found");
  }
  if (!post.user.equals(req.user._id)) {
    res.status(403);
    throw new Error("You can only delete your own posts");
  }
  await post.deleteOne();
  await deleteSocialFor("post", post._id);
  await deleteImages([post.imageUrl]);
  res.json({ success: true, message: "Post deleted" });
});

// @desc   A user's posts, newest first (profile page)
// @route  GET /api/posts/user/:userId
// @access Public (optionalAuth adds likedByMe)
export const getUserPosts = asyncHandler(async (req, res) => {
  assertValidId(req.params.userId, res, "user id");
  const author = await User.findOne({ _id: req.params.userId, role: "user", isActive: true }).select("name avatarUrl");
  if (!author) {
    res.status(404);
    throw new Error("User not found");
  }
  const posts = await Post.find({ user: author._id }).sort({ createdAt: -1 }).limit(50).lean();
  const eng = await getEngagement("post", posts.map((p) => p._id), req.user?._id);
  res.json({
    success: true,
    count: posts.length,
    posts: posts.map((p) => postItem({ ...p, user: author }, eng.get(String(p._id)))),
  });
});

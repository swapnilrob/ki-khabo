import { useState } from "react";
import { deletePost, apiError } from "../../api/community";
import { useAuth } from "../../context/AuthContext";
import { mediaUrl } from "../../utils/media";
import SocialBar from "./SocialBar";
import "./Post.css";

/**
 * Body of a community post: text, picture, like/comment bar and — for the
 * author — a delete button.
 */
export default function PostCard({ post, onDeleted }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mine = user && String(user.id) === String(post.user?.id);

  const remove = async () => {
    if (!window.confirm("Delete this post? Its likes and comments go too.")) return;
    setBusy(true);
    try {
      await deletePost(post.id);
      onDeleted?.(post.id);
    } catch (err) {
      setError(apiError(err, "Could not delete the post"));
      setBusy(false);
    }
  };

  return (
    <div className="kk-post">
      {post.text && <p className="kk-post__text">{post.text}</p>}
      {post.imageUrl && (
        <a href={mediaUrl(post.imageUrl)} target="_blank" rel="noreferrer" className="kk-post__image">
          <img src={mediaUrl(post.imageUrl)} alt={post.text ? post.text.slice(0, 80) : "Post picture"} loading="lazy" />
        </a>
      )}
      <SocialBar targetType="post" targetId={post.id} likeCount={post.likeCount} commentCount={post.commentCount} likedByMe={post.likedByMe} />
      {mine && onDeleted && (
        <button className="kk-btn kk-btn--ghost kk-btn--sm kk-post__delete" onClick={remove} disabled={busy}>
          {busy ? "Deleting…" : "Delete post"}
        </button>
      )}
      {error && <div className="kk-error">{error}</div>}
    </div>
  );
}

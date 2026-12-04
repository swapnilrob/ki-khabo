import { useState } from "react";
import { likeTarget, unlikeTarget, apiError } from "../../api/community";
import { useAuth } from "../../context/AuthContext";
import CommentThread from "./CommentThread";
import "./Social.css";

/**
 * Like + comment bar for a review or food list.
 *
 *   <SocialBar targetType="review" targetId={id}
 *              likeCount={3} commentCount={1} likedByMe={false} />
 */
export default function SocialBar({ targetType, targetId, likeCount = 0, commentCount = 0, likedByMe = false }) {
  const { user } = useAuth();
  const [likes, setLikes] = useState({ count: likeCount, liked: likedByMe });
  const [comments, setComments] = useState(commentCount);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const canLike = user?.role === "user";

  const toggleLike = async () => {
    setBusy(true);
    setError("");
    try {
      const d = likes.liked ? await unlikeTarget(targetType, targetId) : await likeTarget(targetType, targetId);
      setLikes({ count: d.likeCount, liked: d.liked });
    } catch (err) {
      setError(apiError(err, "Could not update like"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="kk-social-bar">
        <button
          className={`kk-social-bar__btn ${likes.liked ? "kk-social-bar__btn--liked" : ""}`}
          onClick={toggleLike}
          disabled={!canLike || busy}
          aria-pressed={likes.liked}
          title={canLike ? (likes.liked ? "Unlike" : "Like") : "Log in as a user to like"}
        >
          <svg viewBox="0 0 20 20" fill={likes.liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5">
            <path d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" />
          </svg>
          {likes.count}
        </button>

        <button className="kk-social-bar__btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M3 5a2 2 0 012-2h10a2 2 0 012 2v7a2 2 0 01-2 2H8l-4 3v-3a2 2 0 01-1-1.7V5z" />
          </svg>
          {comments} {comments === 1 ? "comment" : "comments"}
        </button>

        {error && <span className="kk-social-error">{error}</span>}
      </div>

      {open && <CommentThread targetType={targetType} targetId={targetId} onCountChange={setComments} />}
    </>
  );
}

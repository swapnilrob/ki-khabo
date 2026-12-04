import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getComments, addComment, deleteComment, apiError } from "../../api/community";
import { useAuth } from "../../context/AuthContext";
import Avatar from "./Avatar";
import "./Social.css";

const shortTime = (d) =>
  new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Comments under a review or food list. Mounted only when the user opens
 * the thread, so comments load lazily.
 *
 *   <CommentThread targetType="review" targetId={id} onCountChange={(n) => …} />
 */
export default function CommentThread({ targetType, targetId, onCountChange }) {
  const { user } = useAuth();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getComments(targetType, targetId)
      .then((d) => alive && setComments(d.comments))
      .catch((err) => alive && setError(apiError(err, "Could not load comments")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [targetType, targetId]);

  const post = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError("");
    try {
      const d = await addComment(targetType, targetId, body);
      const next = [...comments, d.comment];
      setComments(next);
      onCountChange?.(next.length);
      setText("");
    } catch (err) {
      setError(apiError(err, "Could not post comment"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    setError("");
    try {
      await deleteComment(id);
      const next = comments.filter((c) => c.id !== id);
      setComments(next);
      onCountChange?.(next.length);
    } catch (err) {
      setError(apiError(err, "Could not delete comment"));
    }
  };

  return (
    <div className="kk-comments">
      {loading && <p className="kk-comments__hint">Loading comments…</p>}
      {!loading && comments.length === 0 && <p className="kk-comments__hint">No comments yet.</p>}

      {comments.map((c) => (
        <div key={c.id} className="kk-comment">
          <Avatar name={c.user.name} src={c.user.avatarUrl} userId={c.user.id} size="sm" />
          <div className="kk-comment__bubble">
            <div className="kk-comment__head">
              <Link to={`/users/${c.user.id}`} className="kk-person__name">{c.user.name}</Link>
              <span className="kk-comment__time">{shortTime(c.createdAt)}</span>
              {c.canDelete && (
                <button className="kk-comment__delete" onClick={() => remove(c.id)} aria-label="Delete comment">
                  Delete
                </button>
              )}
            </div>
            <p className="kk-comment__text">{c.text}</p>
          </div>
        </div>
      ))}

      {user?.role === "user" ? (
        <div className="kk-comments__form">
          <input
            className="kk-input"
            placeholder="Write a comment…"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && post()}
          />
          <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={post} disabled={busy || !text.trim()}>
            {busy ? "…" : "Post"}
          </button>
        </div>
      ) : !user ? (
        <p className="kk-comments__hint"><Link to="/login">Log in</Link> to comment.</p>
      ) : null}

      {error && <span className="kk-social-error">{error}</span>}
    </div>
  );
}

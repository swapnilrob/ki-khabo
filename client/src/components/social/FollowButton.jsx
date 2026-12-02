import { useState } from "react";
import { followUser, unfollowUser, apiError } from "../../api/community";
import "./Social.css";

/**
 * Follow / unfollow a user. The parent supplies the current state (from
 * search results, a profile or a follower list) so no extra request is
 * needed per button.
 *
 *   <FollowButton userId={id} isFollowing={false} onChange={(state) => …} />
 *
 * onChange receives { isFollowing, counts } from the API.
 */
export default function FollowButton({ userId, isFollowing = false, onChange, size = "sm" }) {
  // Local result of the last click; otherwise follow the parent's prop
  const [override, setFollowing] = useState(null);
  const following = override ?? isFollowing;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      const data = following ? await unfollowUser(userId) : await followUser(userId);
      setFollowing(data.isFollowing);
      onChange?.(data);
    } catch (err) {
      setError(apiError(err, "Could not update follow"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="kk-follow">
      <button
        className={`kk-btn ${size === "sm" ? "kk-btn--sm" : ""} ${following ? "kk-btn--outline" : "kk-btn--primary"}`}
        onClick={toggle}
        disabled={busy}
      >
        {busy ? "…" : following ? "Following" : "Follow"}
      </button>
      {error && <span className="kk-social-error">{error}</span>}
    </span>
  );
}

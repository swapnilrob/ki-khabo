import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  getRestaurantFollowStatus,
  followRestaurant,
  unfollowRestaurant,
  apiError,
} from "../../api/community";
import { useAuth } from "../../context/AuthContext";
import "./Social.css";

/**
 * Follow a restaurant to get its new dishes in the community feed.
 * Guests see the follower count and a log-in prompt; owners/admins only
 * see the count.
 */
export default function RestaurantFollowButton({ restaurantId }) {
  const { user } = useAuth();
  const [state, setState] = useState({ isFollowing: false, followers: 0, loaded: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getRestaurantFollowStatus(restaurantId)
      .then((d) => alive && setState({ isFollowing: d.isFollowing, followers: d.followers, loaded: true }))
      .catch(() => alive && setState((s) => ({ ...s, loaded: true })));
    return () => { alive = false; };
  }, [restaurantId]);

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      const d = state.isFollowing
        ? await unfollowRestaurant(restaurantId)
        : await followRestaurant(restaurantId);
      setState({ isFollowing: d.isFollowing, followers: d.followers, loaded: true });
    } catch (err) {
      setError(apiError(err, "Could not update follow"));
    } finally {
      setBusy(false);
    }
  };

  const count = (
    <span className="kk-follow__count">
      {state.followers} follower{state.followers === 1 ? "" : "s"}
    </span>
  );

  if (!user) {
    return (
      <span className="kk-follow">
        <Link to="/login" className="kk-btn kk-btn--outline kk-btn--sm">Log in to follow</Link>
        {count}
      </span>
    );
  }

  if (user.role !== "user") return <span className="kk-follow">{count}</span>;

  return (
    <span className="kk-follow">
      <button
        className={`kk-btn kk-btn--sm ${state.isFollowing ? "kk-btn--outline" : "kk-btn--primary"}`}
        onClick={toggle}
        disabled={busy || !state.loaded}
      >
        {busy ? "…" : state.isFollowing ? "Following" : "Follow restaurant"}
      </button>
      {count}
      {error && <span className="kk-social-error">{error}</span>}
    </span>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getFeed, searchUsers, getFollowSuggestions, apiError } from "../api/community";
import AppLayout from "../components/AppLayout";
import { Card, Badge, SidebarCard } from "../components/ui";
import Avatar from "../components/social/Avatar";
import FollowButton from "../components/social/FollowButton";
import ReviewPost from "../components/social/ReviewPost";
import SocialBar from "../components/social/SocialBar";
import PostCard from "../components/social/PostCard";
import PostComposer from "../components/social/PostComposer";
import { mediaUrl } from "../utils/media";
import "./Feed.css";

const BADGES = {
  post: { label: "Post", variant: "neutral" },
  review: { label: "Review", variant: "default" },
  saved_dish: { label: "Saved", variant: "success" },
  food_list: { label: "List", variant: "info" },
  new_dish: { label: "New dish", variant: "spicy" },
};

const when = (d) =>
  new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

// A person row with a follow button — used in search and suggestions
function PersonRow({ person, onFollowChange }) {
  return (
    <div className="kk-person">
      <Avatar name={person.name} src={person.avatarUrl} userId={person.id} size="sm" />
      <div className="kk-person__info">
        <Link to={`/users/${person.id}`} className="kk-person__name">{person.name}</Link>
        {person.location && <span className="kk-person__meta">{person.location}</span>}
      </div>
      <FollowButton
        userId={person.id}
        isFollowing={person.isFollowing}
        onChange={(d) => onFollowChange(person.id, d.isFollowing)}
      />
    </div>
  );
}

function FeedItem({ item, onDeleted }) {
  const badge = BADGES[item.activityType];
  const isRestaurant = item.activityType === "new_dish";

  return (
    <Card className="kk-feed__item">
      <div className="kk-feed__head">
        {isRestaurant ? (
          <Link to={`/restaurant/${item.restaurant.id}`} className="kk-feed__restaurant-icon" aria-label={item.restaurant.businessName}>
            🍽️
          </Link>
        ) : (
          <Avatar name={item.user.name} src={item.user.avatarUrl} userId={item.user.id} />
        )}
        <div className="kk-feed__meta">
          {isRestaurant ? (
            <Link to={`/restaurant/${item.restaurant.id}`} className="kk-feed__author">{item.restaurant.businessName}</Link>
          ) : (
            <Link to={`/users/${item.user.id}`} className="kk-feed__author">{item.user.name}</Link>
          )}
          <span className="kk-feed__time">{when(item.createdAt)}</span>
        </div>
        <Badge variant={badge.variant}>{badge.label}</Badge>
      </div>

      {item.activityType === "post" && <PostCard post={item} onDeleted={onDeleted} />}

      {item.activityType === "review" && <ReviewPost review={item} />}

      {item.activityType === "saved_dish" && (
        <div className="kk-feed__body">
          <p className="kk-feed__text">
            Saved <strong>{item.dish.name}</strong>
            {item.dish.price != null && <span className="kk-feed__price"> · ৳{item.dish.price}</span>}
            {" "}to <em>{item.collectionName || "Favorites"}</em>
          </p>
          {item.dish.restaurant && (
            <Link to={`/restaurant/${item.dish.restaurant.id}`} className="kk-review-post__link">
              {item.dish.restaurant.businessName} →
            </Link>
          )}
        </div>
      )}

      {item.activityType === "food_list" && (
        <div className="kk-feed__body">
          <p className="kk-feed__text">
            Created the list <Link to={`/food-lists/${item.id}`} className="kk-feed__list-title">{item.title}</Link>
            <span className="kk-feed__muted"> · {item.itemCount} item{item.itemCount === 1 ? "" : "s"}</span>
          </p>
          {item.description && <p className="kk-feed__desc">{item.description}</p>}
          <SocialBar
            targetType="food_list"
            targetId={item.id}
            likeCount={item.likeCount}
            commentCount={item.commentCount}
            likedByMe={item.likedByMe}
          />
        </div>
      )}

      {item.activityType === "new_dish" && (
        <div className="kk-feed__body">
          {item.dish.imageUrl && (
            <img className="kk-feed__dish-img" src={mediaUrl(item.dish.imageUrl)} alt={item.dish.name} loading="lazy" />
          )}
          <p className="kk-feed__text">
            Added <strong>{item.dish.name}</strong> to the menu
            <span className="kk-feed__price"> · ৳{item.dish.price}</span>
            {item.dish.calories > 0 && <span className="kk-feed__muted"> · {item.dish.calories} kcal</span>}
          </p>
          <Link to={`/restaurant/${item.restaurant.id}`} className="kk-review-post__link">View menu →</Link>
        </div>
      )}
    </Card>
  );
}

export default function Feed() {
  const [feed, setFeed] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [followsAnyone, setFollowsAnyone] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  // People search + suggestions
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState([]);

  useEffect(() => {
    let alive = true;
    getFeed()
      .then((d) => {
        if (!alive) return;
        setFeed(d.feed);
        setCursor(d.nextCursor);
        setFollowsAnyone(d.followsAnyone !== false);
        setError("");
      })
      .catch((err) => alive && setError(apiError(err, "Could not load feed.")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [reloadKey]);

  useEffect(() => {
    let alive = true;
    getFollowSuggestions()
      .then((d) => alive && setSuggestions(d.users))
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const d = await getFeed(cursor);
      setFeed((prev) => [...prev, ...d.feed]);
      setCursor(d.nextCursor);
    } catch (err) {
      setError(apiError(err, "Could not load more."));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSearch = async () => {
    if (query.trim().length < 2) return;
    setSearching(true);
    try {
      const d = await searchUsers(query.trim());
      setResults(d.users);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  // Keep search/suggestion rows in sync and refresh the feed
  const onFollowChange = (userId, isFollowing) => {
    const patch = (list) => list?.map((u) => (u.id === userId ? { ...u, isFollowing } : u));
    setResults(patch);
    setSuggestions(patch);
    setReloadKey((k) => k + 1);
  };

  const peopleSearch = (
    <SidebarCard title="Find people" icon="🔍">
      <div className="kk-feed__search">
        <input
          className="kk-input"
          placeholder="Search by name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSearch()}
        />
        <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={handleSearch} disabled={searching}>
          {searching ? "…" : "Search"}
        </button>
      </div>
      {results && results.length === 0 && <p className="kk-feed__hint">No one found.</p>}
      {results?.map((u) => <PersonRow key={u.id} person={u} onFollowChange={onFollowChange} />)}
    </SidebarCard>
  );

  const sidebar = (
    <div className="kk-feed__sidebar">
      {peopleSearch}

      {suggestions.length > 0 && (
        <SidebarCard title="People to follow" icon="✨">
          {suggestions.map((u) => <PersonRow key={u.id} person={u} onFollowChange={onFollowChange} />)}
        </SidebarCard>
      )}

      <SidebarCard title="Community" icon="👥">
        <Link to="/saved-dishes" className="kk-feed__nav">❤️ Saved dishes</Link>
        <Link to="/food-lists" className="kk-feed__nav">📝 Food lists</Link>
        <Link to="/restaurants" className="kk-feed__nav">🍽️ Find restaurants to follow</Link>
      </SidebarCard>
    </div>
  );

  return (
    <AppLayout sidebar={sidebar}>
      <h2 className="kk-page-title">Community Feed</h2>
      <p className="kk-page-subtitle">Posts, reviews, saves and lists from people you follow — plus new dishes from restaurants you follow</p>

      <PostComposer onPosted={(post) => setFeed((prev) => [post, ...prev])} />

      {error && <div className="kk-error">{error}</div>}

      {loading ? (
        <Card className="kk-feed__empty">Loading feed…</Card>
      ) : feed.length === 0 ? (
        <Card className="kk-feed__empty">
          <p>
            {followsAnyone
              ? "Nothing new from the people and restaurants you follow yet."
              : "Your feed is empty. Follow some people or restaurants to see their activity here."}
          </p>
          {suggestions.length > 0 && (
            <div className="kk-feed__empty-people">
              {suggestions.map((u) => <PersonRow key={u.id} person={u} onFollowChange={onFollowChange} />)}
            </div>
          )}
          <Link to="/restaurants" className="kk-btn kk-btn--secondary kk-btn--sm">Browse restaurants</Link>
        </Card>
      ) : (
        <div className="kk-feed__list">
          {feed.map((item) => (
            <FeedItem
              key={`${item.activityType}-${item.id}`}
              item={item}
              onDeleted={(id) => setFeed((prev) => prev.filter((x) => !(x.activityType === "post" && x.id === id)))}
            />
          ))}

          {cursor && (
            <button className="kk-btn kk-btn--outline kk-feed__more" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Loading…" : "Load more"}
            </button>
          )}
        </div>
      )}
    </AppLayout>
  );
}

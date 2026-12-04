import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  getUserProfile,
  getUserFoodLists,
  getFollowers,
  getFollowing,
  getUserPosts,
  apiError,
} from "../api/community";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/AppLayout";
import { Card, CategoryTabs } from "../components/ui";
import Avatar from "../components/social/Avatar";
import FollowButton from "../components/social/FollowButton";
import ReviewPost from "../components/social/ReviewPost";
import FoodListCard from "../components/social/FoodListCard";
import PostCard from "../components/social/PostCard";
import "./UserProfile.css";

const TABS = ["Posts", "Reviews", "Lists", "Followers", "Following"];

function PeopleList({ people, viewerIsUser, emptyText }) {
  if (people.length === 0) return <Card className="kk-profile__empty">{emptyText}</Card>;
  return (
    <Card>
      {people.map((p) => (
        <div key={p.id} className="kk-person">
          <Avatar name={p.name} src={p.avatarUrl} userId={p.id} size="sm" />
          <div className="kk-person__info">
            <Link to={`/users/${p.id}`} className="kk-person__name">{p.name}</Link>
            {p.location && <span className="kk-person__meta">{p.location}</span>}
          </div>
          {viewerIsUser && !p.isMe && <FollowButton userId={p.id} isFollowing={p.isFollowing} />}
        </div>
      ))}
    </Card>
  );
}

export default function UserProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState(TABS[0]);
  const [lists, setLists] = useState(null);
  const [posts, setPosts] = useState(null);
  const [people, setPeople] = useState({ Followers: null, Following: null });

  useEffect(() => {
    let alive = true;
    getUserProfile(id)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError("");
        setTab(TABS[0]);
        setLists(null);
        setPeople({ Followers: null, Following: null });
        setPosts(null);
        getUserPosts(id)
          .then((p) => alive && setPosts(p.posts))
          .catch(() => alive && setPosts([]));
      })
      .catch((err) => alive && setError(apiError(err, "Could not load profile")));
    return () => { alive = false; };
  }, [id]);

  // Load each secondary tab the first time it is opened
  const openTab = (next) => {
    setTab(next);
    if (next === "Lists" && lists === null) {
      getUserFoodLists(id).then((d) => setLists(d.lists)).catch(() => setLists([]));
    }
    if ((next === "Followers" || next === "Following") && people[next] === null) {
      const fetcher = next === "Followers" ? getFollowers : getFollowing;
      fetcher(id)
        .then((d) => setPeople((p) => ({ ...p, [next]: d.followers || d.following || [] })))
        .catch(() => setPeople((p) => ({ ...p, [next]: [] })));
    }
  };

  if (error) {
    return (
      <AppLayout>
        <div className="kk-error">{error}</div>
        <Link to="/feed" className="kk-btn kk-btn--ghost kk-btn--sm">← Back to feed</Link>
      </AppLayout>
    );
  }

  if (!data) {
    return (
      <AppLayout>
        <p className="kk-profile__loading">Loading profile…</p>
      </AppLayout>
    );
  }

  const { profile, reviews } = data;
  const viewerIsUser = user?.role === "user";

  const onFollowChange = (d) =>
    setData((prev) => ({
      ...prev,
      profile: { ...prev.profile, isFollowing: d.isFollowing, followers: d.counts.followers },
    }));

  return (
    <AppLayout>
      <Card className="kk-profile__header">
        <Avatar name={profile.name} src={profile.avatarUrl} size="lg" />
        <div className="kk-profile__info">
          <h2 className="kk-page-title">{profile.name}</h2>
          <p className="kk-page-subtitle">
            {profile.location ? `${profile.location} · ` : ""}
            Member since {new Date(profile.memberSince).toLocaleDateString(undefined, { month: "short", year: "numeric" })}
          </p>
          <div className="kk-profile__stats">
            <span><strong>{profile.followers}</strong> followers</span>
            <span><strong>{profile.following}</strong> following</span>
            <span><strong>{profile.reviewCount}</strong> reviews</span>
            <span><strong>{profile.listCount}</strong> lists</span>
            <span><strong>{profile.postCount ?? 0}</strong> posts</span>
          </div>
        </div>
        <div className="kk-profile__actions">
          {profile.isMe ? (
            <Link to="/app/preferences" className="kk-btn kk-btn--outline kk-btn--sm">Edit profile</Link>
          ) : viewerIsUser ? (
            <FollowButton userId={profile.id} isFollowing={profile.isFollowing} onChange={onFollowChange} size="md" />
          ) : !user ? (
            <Link to="/login" className="kk-btn kk-btn--outline kk-btn--sm">Log in to follow</Link>
          ) : null}
        </div>
      </Card>

      <CategoryTabs items={TABS} active={tab} onChange={openTab} className="kk-profile__tabs" />

      {tab === "Posts" &&
        (posts === null ? (
          <p className="kk-profile__loading">Loading posts…</p>
        ) : posts.length === 0 ? (
          <Card className="kk-profile__empty">{profile.isMe ? "You haven't posted yet — share something on the Community feed." : "No posts yet."}</Card>
        ) : (
          <div className="kk-profile__stack">
            {posts.map((p) => (
              <Card key={p.id} className="kk-profile__review">
                <span className="kk-person__meta">
                  {new Date(p.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <PostCard post={p} onDeleted={(pid) => setPosts((prev) => prev.filter((x) => x.id !== pid))} />
              </Card>
            ))}
          </div>
        ))}

      {tab === "Reviews" &&
        (reviews.length === 0 ? (
          <Card className="kk-profile__empty">No reviews yet.</Card>
        ) : (
          <div className="kk-profile__stack">
            {reviews.map((r) => (
              <Card key={r.id} className="kk-profile__review">
                <span className="kk-person__meta">
                  {new Date(r.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </span>
                <ReviewPost review={r} />
              </Card>
            ))}
          </div>
        ))}

      {tab === "Lists" &&
        (lists === null ? (
          <p className="kk-profile__loading">Loading lists…</p>
        ) : lists.length === 0 ? (
          <Card className="kk-profile__empty">No public lists yet.</Card>
        ) : (
          <div className="kk-profile__grid">
            {lists.map((l) => <FoodListCard key={l.id} list={l} />)}
          </div>
        ))}

      {(tab === "Followers" || tab === "Following") &&
        (people[tab] === null ? (
          <p className="kk-profile__loading">Loading…</p>
        ) : (
          <PeopleList
            people={people[tab]}
            viewerIsUser={viewerIsUser}
            emptyText={tab === "Followers" ? "No followers yet." : "Not following anyone yet."}
          />
        ))}
    </AppLayout>
  );
}

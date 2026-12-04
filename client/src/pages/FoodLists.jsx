import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getPublicFoodLists, getMyFoodLists, createFoodList, deleteFoodList, apiError } from "../api/community";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/AppLayout";
import { Card, CategoryTabs } from "../components/ui";
import FoodListCard from "../components/social/FoodListCard";
import "./FoodLists.css";

const PUBLIC_TAB = "Public lists";
const MINE_TAB = "My lists";

export default function FoodLists() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isUser = user?.role === "user";

  const [tab, setTab] = useState(PUBLIC_TAB);
  const [lists, setLists] = useState([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Create form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [creating, setCreating] = useState(false);

  // Two-step delete (no window.confirm)
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    let alive = true;
    const fetcher = tab === MINE_TAB ? getMyFoodLists() : getPublicFoodLists(appliedSearch || undefined);
    fetcher
      .then((d) => {
        if (!alive) return;
        setLists(d.lists);
        setError("");
      })
      .catch((err) => alive && setError(apiError(err, "Could not load lists")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [tab, appliedSearch]);

  const changeTab = (next) => {
    if (next === tab) return;
    setLoading(true);
    setTab(next);
  };

  const handleSearch = () => {
    const next = search.trim();
    if (next === appliedSearch) return; // same query — nothing to reload
    setLoading(true);
    setAppliedSearch(next);
  };

  const handleCreate = async () => {
    if (!title.trim()) return setError("Give your list a title");
    setCreating(true);
    setError("");
    try {
      const d = await createFoodList({ title: title.trim(), description: description.trim(), isPublic });
      // Straight to the new list so the user can add items
      navigate(`/food-lists/${d.list.id}`);
    } catch (err) {
      setError(apiError(err, "Could not create list"));
      setCreating(false);
    }
  };

  const handleDelete = async (id) => {
    setError("");
    try {
      await deleteFoodList(id);
      setLists((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      setError(apiError(err, "Could not delete list"));
    } finally {
      setConfirmDelete(null);
    }
  };

  const ownerActions = (list) =>
    isUser && list.owner?.id === user.id ? (
      confirmDelete === list.id ? (
        <span className="kk-lists__confirm">
          <button className="kk-btn kk-btn--danger kk-btn--sm" onClick={() => handleDelete(list.id)}>Delete</button>
          <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setConfirmDelete(null)}>Cancel</button>
        </span>
      ) : (
        <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setConfirmDelete(list.id)}>Delete</button>
      )
    ) : null;

  return (
    <AppLayout>
      <h2 className="kk-page-title">Food Lists</h2>
      <p className="kk-page-subtitle">Curated community food guides — like "Best Biriyanis in Dhaka"</p>

      <div className="kk-lists__toolbar">
        <CategoryTabs items={isUser ? [PUBLIC_TAB, MINE_TAB] : [PUBLIC_TAB]} active={tab} onChange={changeTab} />
        {isUser && (
          <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={() => setShowForm((s) => !s)}>
            {showForm ? "Cancel" : "+ New list"}
          </button>
        )}
      </div>

      {error && <div className="kk-error">{error}</div>}

      {showForm && (
        <Card className="kk-lists__form">
          <h3 className="kk-section-title">Create a list</h3>
          <div className="kk-input-group">
            <label htmlFor="kk-list-title">Title</label>
            <input
              id="kk-list-title"
              className="kk-input"
              maxLength={100}
              placeholder="e.g. Top Budget Cafes in Gulshan"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="kk-input-group">
            <label htmlFor="kk-list-desc">Description</label>
            <textarea
              id="kk-list-desc"
              className="kk-input"
              rows={2}
              maxLength={500}
              placeholder="What's this list about?"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <label className="kk-lists__check">
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            Public — anyone can discover this list
          </label>
          <button className="kk-btn kk-btn--primary" onClick={handleCreate} disabled={creating || !title.trim()}>
            {creating ? "Creating…" : "Create list"}
          </button>
        </Card>
      )}

      {tab === PUBLIC_TAB && (
        <div className="kk-lists__search">
          <input
            className="kk-input"
            placeholder="Search lists… (e.g. biriyani)"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
          <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={handleSearch}>Search</button>
        </div>
      )}

      {loading ? (
        <p className="kk-lists__muted">Loading…</p>
      ) : lists.length === 0 ? (
        <Card className="kk-lists__empty">
          {tab === MINE_TAB
            ? "You haven't created any lists yet."
            : appliedSearch
              ? `No public lists match "${appliedSearch}".`
              : "No public lists yet — be the first to create one!"}
        </Card>
      ) : (
        <div className="kk-lists__grid">
          {lists.map((l) => <FoodListCard key={l.id} list={l} actions={ownerActions(l)} />)}
        </div>
      )}
    </AppLayout>
  );
}

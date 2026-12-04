import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getFoodListById,
  updateFoodList,
  deleteFoodList,
  addItemToList,
  removeItemFromList,
  searchRestaurants,
  apiError,
} from "../api/community";
import { fetchRestaurantProfile } from "../api/dishes";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/AppLayout";
import { Card, Badge } from "../components/ui";
import Avatar from "../components/social/Avatar";
import SocialBar from "../components/social/SocialBar";
import "./FoodLists.css";

// Owner-only: search a restaurant, then add it or one of its dishes
function AddItemPanel({ listId, onAdded, onClose }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [selected, setSelected] = useState(null);
  const [menu, setMenu] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true);
    setError("");
    try {
      const d = await searchRestaurants(query.trim());
      setResults(d.restaurants);
    } catch (err) {
      setError(apiError(err, "Search failed"));
    } finally {
      setBusy(false);
    }
  };

  const pick = (r) => {
    setSelected(r);
    setMenu(null);
  };

  const showMenu = async () => {
    setBusy(true);
    setError("");
    try {
      const d = await fetchRestaurantProfile(selected._id);
      setMenu(d.menu || []);
    } catch (err) {
      setError(apiError(err, "Could not load menu"));
    } finally {
      setBusy(false);
    }
  };

  const add = async (payload) => {
    setBusy(true);
    setError("");
    try {
      const d = await addItemToList(listId, { ...payload, note: note.trim() });
      onAdded(d.list);
    } catch (err) {
      setError(apiError(err, "Could not add item"));
      setBusy(false);
    }
  };

  return (
    <Card className="kk-list-detail__add">
      <div className="kk-list-detail__add-head">
        <h3 className="kk-section-title">{selected ? selected.businessName : "Add a restaurant or dish"}</h3>
        <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={selected ? () => setSelected(null) : onClose}>
          {selected ? "← Back" : "Close"}
        </button>
      </div>

      {!selected && (
        <>
          <div className="kk-lists__search">
            <input
              className="kk-input"
              placeholder="Search restaurants by name…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search()}
            />
            <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={search} disabled={busy}>
              {busy ? "…" : "Search"}
            </button>
          </div>
          {results && results.length === 0 && <p className="kk-lists__muted">No restaurants found.</p>}
          {results?.map((r) => (
            <button key={r._id} className="kk-list-detail__pick" onClick={() => pick(r)}>
              <strong>{r.businessName}</strong>
              <span className="kk-lists__muted">
                {r.city}{r.cuisineTypes?.length ? ` · ${r.cuisineTypes.join(", ")}` : ""}
              </span>
            </button>
          ))}
        </>
      )}

      {selected && (
        <>
          <div className="kk-input-group">
            <label htmlFor="kk-item-note">Note (optional)</label>
            <input
              id="kk-item-note"
              className="kk-input"
              maxLength={300}
              placeholder="e.g. Best kacchi in Gulshan"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <div className="kk-list-detail__buttons">
            <button className="kk-btn kk-btn--primary kk-btn--sm" disabled={busy}
              onClick={() => add({ itemType: "restaurant", restaurant: selected._id })}>
              Add this restaurant
            </button>
            {menu === null && (
              <button className="kk-btn kk-btn--outline kk-btn--sm" onClick={showMenu} disabled={busy}>
                Pick a dish instead
              </button>
            )}
          </div>

          {menu && menu.length === 0 && <p className="kk-lists__muted">No dishes on this menu.</p>}
          {menu?.map((d) => (
            <button key={d.id} className="kk-list-detail__pick" disabled={busy}
              onClick={() => add({ itemType: "dish", dish: d.id })}>
              <strong>{d.name}</strong>
              <span className="kk-lists__muted">৳{d.price}{d.nutrition?.calories ? ` · ${d.nutrition.calories} kcal` : ""}</span>
            </button>
          ))}
        </>
      )}

      {error && <div className="kk-error">{error}</div>}
    </Card>
  );
}

export default function FoodListDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", isPublic: true });
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let alive = true;
    getFoodListById(id)
      .then((d) => alive && setList(d.list))
      .catch((err) => alive && setLoadError(apiError(err, "Could not load list")));
    return () => { alive = false; };
  }, [id]);

  if (loadError) {
    return (
      <AppLayout>
        <div className="kk-error">{loadError}</div>
        <Link to="/food-lists" className="kk-btn kk-btn--ghost kk-btn--sm">← Back to lists</Link>
      </AppLayout>
    );
  }

  if (!list) {
    return (
      <AppLayout>
        <p className="kk-lists__muted">Loading…</p>
      </AppLayout>
    );
  }

  const isOwner = user?.role === "user" && list.owner?.id === user.id;

  const startEdit = () => {
    setForm({ title: list.title, description: list.description || "", isPublic: list.isPublic });
    setEditing(true);
  };

  const saveEdit = async () => {
    setError("");
    try {
      const d = await updateFoodList(list.id, form);
      setList(d.list);
      setEditing(false);
    } catch (err) {
      setError(apiError(err, "Could not update list"));
    }
  };

  const removeItem = async (itemId) => {
    setError("");
    try {
      const d = await removeItemFromList(list.id, itemId);
      setList(d.list);
    } catch (err) {
      setError(apiError(err, "Could not remove item"));
    }
  };

  const removeList = async () => {
    try {
      await deleteFoodList(list.id);
      navigate("/food-lists");
    } catch (err) {
      setError(apiError(err, "Could not delete list"));
      setConfirmDelete(false);
    }
  };

  return (
    <AppLayout>
      <Link to="/food-lists" className="kk-btn kk-btn--ghost kk-btn--sm kk-list-detail__back">← All lists</Link>

      {error && <div className="kk-error">{error}</div>}

      {!editing ? (
        <Card className="kk-list-detail__header">
          <div className="kk-list-detail__title-row">
            <h2 className="kk-page-title">{list.title}</h2>
            <Badge variant={list.isPublic ? "success" : "neutral"}>{list.isPublic ? "Public" : "Private"}</Badge>
          </div>
          {list.description && <p className="kk-page-subtitle">{list.description}</p>}
          <div className="kk-list-detail__by">
            <Avatar name={list.owner?.name} userId={list.owner?.id} size="sm" />
            <span>
              By <Link to={`/users/${list.owner?.id}`} className="kk-list-card__owner">{list.owner?.name || "Unknown"}</Link>
              {" · "}{list.itemCount} item{list.itemCount === 1 ? "" : "s"}
            </span>
          </div>

          {isOwner && (
            <div className="kk-list-detail__buttons">
              <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={() => setAdding(true)}>+ Add item</button>
              <button className="kk-btn kk-btn--outline kk-btn--sm" onClick={startEdit}>Edit</button>
              {confirmDelete ? (
                <>
                  <button className="kk-btn kk-btn--danger kk-btn--sm" onClick={removeList}>Delete list</button>
                  <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setConfirmDelete(false)}>Cancel</button>
                </>
              ) : (
                <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setConfirmDelete(true)}>Delete</button>
              )}
            </div>
          )}

          {list.isPublic && (
            <SocialBar
              targetType="food_list"
              targetId={list.id}
              likeCount={list.likeCount}
              commentCount={list.commentCount}
              likedByMe={list.likedByMe}
            />
          )}
        </Card>
      ) : (
        <Card className="kk-list-detail__header">
          <h3 className="kk-section-title">Edit list</h3>
          <div className="kk-input-group">
            <label htmlFor="kk-edit-title">Title</label>
            <input id="kk-edit-title" className="kk-input" maxLength={100} value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div className="kk-input-group">
            <label htmlFor="kk-edit-desc">Description</label>
            <textarea id="kk-edit-desc" className="kk-input" rows={2} maxLength={500} value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <label className="kk-lists__check">
            <input type="checkbox" checked={form.isPublic} onChange={(e) => setForm({ ...form, isPublic: e.target.checked })} />
            Public — anyone can discover this list
          </label>
          <div className="kk-list-detail__buttons">
            <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={saveEdit} disabled={!form.title.trim()}>Save</button>
            <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </Card>
      )}

      {adding && isOwner && (
        <AddItemPanel
          listId={list.id}
          onAdded={(updated) => { setList(updated); setAdding(false); }}
          onClose={() => setAdding(false)}
        />
      )}

      {list.items.length === 0 ? (
        <Card className="kk-lists__empty">
          This list is empty.{isOwner ? " Use “+ Add item” to get started." : ""}
        </Card>
      ) : (
        <div className="kk-list-detail__items">
          {list.items.map((item, i) => {
            const isDish = item.itemType === "dish";
            const restaurantId = isDish ? item.dish.restaurant?.id : item.restaurant.id;
            return (
              <Card key={item.id} compact className="kk-list-detail__item">
                <span className="kk-list-detail__rank">{i + 1}</span>
                <div className="kk-list-detail__item-body">
                  <div className="kk-list-detail__item-title">
                    {restaurantId ? (
                      <Link to={`/restaurant/${restaurantId}`}>{isDish ? item.dish.name : item.restaurant.businessName}</Link>
                    ) : (
                      <span>{item.dish.name}</span>
                    )}
                    <Badge variant={isDish ? "default" : "info"}>{isDish ? "Dish" : "Restaurant"}</Badge>
                  </div>
                  <span className="kk-lists__muted">
                    {isDish
                      ? `৳${item.dish.price}${item.dish.restaurant ? ` · ${item.dish.restaurant.businessName}` : ""}`
                      : `${item.restaurant.city || ""}${item.restaurant.priceRange ? ` · ${item.restaurant.priceRange}` : ""}`}
                  </span>
                  {item.note && <p className="kk-list-detail__note">“{item.note}”</p>}
                </div>
                {isOwner && (
                  <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => removeItem(item.id)} aria-label="Remove item">
                    ✕
                  </button>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}

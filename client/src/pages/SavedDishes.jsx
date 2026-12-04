import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getMySavedDishes, getMyCollections, unsaveDish, apiError } from "../api/community";
import AppLayout from "../components/AppLayout";
import { Card, CategoryTabs } from "../components/ui";
import "./SavedDishes.css";
import { mediaUrl } from "../utils/media";

const ALL = "All";

export default function SavedDishes() {
  const [collections, setCollections] = useState([]);
  const [total, setTotal] = useState(0);
  const [active, setActive] = useState(ALL);
  const [dishes, setDishes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  // Collection names + counts (tab labels). "All" uses the server total so
  // it doesn't change when a single collection is selected.
  useEffect(() => {
    let alive = true;
    getMyCollections()
      .then((d) => {
        if (!alive) return;
        setCollections(d.collections);
        setTotal(d.total ?? d.collections.reduce((s, c) => s + c.count, 0));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    getMySavedDishes(active === ALL ? undefined : active)
      .then((d) => alive && setDishes(d.saved))
      .catch((err) => alive && setError(apiError(err, "Could not load saved dishes")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [active, refreshKey]);

  const tabLabel = (name, count) => `${name} (${count})`;
  const tabs = [tabLabel(ALL, total), ...collections.map((c) => tabLabel(c.collectionName, c.count))];
  const activeLabel = active === ALL
    ? tabs[0]
    : tabLabel(active, collections.find((c) => c.collectionName === active)?.count ?? 0);

  const onTab = (label) => {
    const name = label.replace(/ \(\d+\)$/, "");
    if (name === active) return;
    setLoading(true);
    setActive(name);
  };

  const handleUnsave = async (id) => {
    setError("");
    try {
      await unsaveDish(id);
      setDishes((prev) => prev.filter((d) => d.id !== id));
      // A collection that just became empty disappears — fall back to All
      const current = collections.find((c) => c.collectionName === active);
      if (current && current.count <= 1) setActive(ALL);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError(apiError(err, "Could not remove"));
    }
  };

  return (
    <AppLayout>
      <h2 className="kk-page-title">My Saved Dishes</h2>
      <p className="kk-page-subtitle">Dishes you've bookmarked, organised into collections</p>

      {collections.length > 0 && (
        <CategoryTabs items={tabs} active={activeLabel} onChange={onTab} className="kk-saved__tabs" />
      )}

      {error && <div className="kk-error">{error}</div>}

      {loading ? (
        <p className="kk-saved__muted">Loading…</p>
      ) : dishes.length === 0 ? (
        <Card className="kk-saved__empty">
          <p className="kk-saved__empty-title">No saved dishes yet</p>
          <p>Open a restaurant and tap “♡ Save” on any dish to keep it here.</p>
          <Link to="/restaurants" className="kk-btn kk-btn--primary kk-btn--sm">Browse restaurants</Link>
        </Card>
      ) : (
        <div className="kk-saved__list">
          {dishes.map((s) => (
            <Card key={s.id} compact className="kk-saved__item">
              {s.dish.imageUrl ? (
                <img src={mediaUrl(s.dish.imageUrl)} alt={s.dish.name} className="kk-saved__img" loading="lazy" />
              ) : (
                <div className="kk-saved__img kk-saved__img--placeholder">🍽️</div>
              )}

              <div className="kk-saved__body">
                <div className="kk-saved__title">
                  <strong>{s.dish.name}</strong>
                  {s.dish.price != null && <span className="kk-saved__price">৳{s.dish.price}</span>}
                </div>
                <span className="kk-saved__muted">📁 {s.collectionName}</span>
                {s.dish.restaurant?.id && (
                  <Link to={`/restaurant/${s.dish.restaurant.id}`} className="kk-saved__link">
                    {s.dish.restaurant.businessName || "View restaurant"} →
                  </Link>
                )}
              </div>

              <button
                className="kk-btn kk-btn--ghost kk-btn--sm"
                onClick={() => handleUnsave(s.id)}
                aria-label={`Remove ${s.dish.name} from ${s.collectionName}`}
              >
                ✕
              </button>
            </Card>
          ))}
        </div>
      )}
    </AppLayout>
  );
}

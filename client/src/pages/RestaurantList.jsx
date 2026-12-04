import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchRestaurants } from "../api/dishes";
import AppLayout from "../components/AppLayout";
import { Card, Badge, StarRating } from "../components/ui";
import "./RestaurantList.css";
import RestaurantCover from "../components/RestaurantCover";

export default function RestaurantList() {
  const [restaurants, setRestaurants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchRestaurants()
      .then((res) => setRestaurants(res.restaurants || []))
      .catch((err) => setError(err.response?.data?.message || "Could not load restaurants"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppLayout>
      <h2 className="kk-page-title">Restaurants</h2>
      <p className="kk-page-subtitle">Browse verified restaurants and their full menus with nutrition info.</p>

      {error && <div className="kk-error">{error}</div>}

      {loading && <p className="kk-restaurant-list__loading">Loading restaurants…</p>}

      {!loading && !error && restaurants.length === 0 && (
        <Card className="kk-restaurant-list__empty">No approved restaurants yet.</Card>
      )}

      <div className="kk-restaurant-list">
        {restaurants.map((r) => (
          <Link key={r._id} to={`/restaurant/${r._id}`} className="kk-restaurant-list__link">
            <Card hover className="kk-restaurant-card">
              <RestaurantCover src={r.coverImage} name={r.businessName} />
              <div className="kk-restaurant-card__head">
                <h3 className="kk-restaurant-card__name">{r.businessName}</h3>
                <span className="kk-restaurant-card__price">{r.priceRange}</span>
              </div>

              <p className="kk-restaurant-card__meta">📍 {r.city}</p>

              <div className="kk-restaurant-card__rating">
                {r.averageRating > 0 ? (
                  <StarRating value={r.averageRating} count={r.totalReviews} size="sm" />
                ) : (
                  <span className="kk-restaurant-card__no-rating">No reviews yet</span>
                )}
              </div>

              {r.cuisineTypes?.length > 0 && (
                <div className="kk-restaurant-card__tags">
                  {r.cuisineTypes.map((c) => <Badge key={c} variant="neutral">{c}</Badge>)}
                </div>
              )}

              <span className="kk-restaurant-card__cta">View menu →</span>
            </Card>
          </Link>
        ))}
      </div>
    </AppLayout>
  );
}

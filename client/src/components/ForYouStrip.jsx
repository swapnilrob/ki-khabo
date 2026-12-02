import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchForYou } from "../api/dishes";
import { useAuth } from "../context/AuthContext";
import { Card, Badge } from "./ui";
import DietaryNote from "./DietaryNote";
import "./ForYouStrip.css";

// One small dish tile with its reasons and an add-to-cart control
function PickTile({ dish, cartQty, onAddToCart }) {
  const dishId = dish.id || dish._id;
  return (
    <div className="kk-foryou__tile">
      <div className="kk-foryou__tile-top">
        <span className="kk-foryou__name">{dish.name}</span>
        <span className="kk-foryou__price">৳{dish.price}</span>
      </div>
      <span className="kk-foryou__meta">
        {dish.nutrition?.calories ? `${dish.nutrition.calories} kcal` : "kcal n/a"}
        {dish.averageRating > 0 ? ` · ${dish.averageRating}★` : ""}
      </span>
      <ul className="kk-foryou__reasons">
        {dish.reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
      <DietaryNote dietary={dish.dietary} compact />
      {onAddToCart && (
        <div className="kk-foryou__actions">
          {cartQty > 0 ? (
            <>
              <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => onAddToCart(dishId, -1)} aria-label="Remove one">−</button>
              <span className="kk-foryou__qty">{cartQty}</span>
              <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => onAddToCart(dishId, 1)} aria-label="Add one">+</button>
            </>
          ) : (
            <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={() => onAddToCart(dishId, 1)}>Add to cart</button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * "For you" section on the restaurant page (above the menu):
 *   • Order again — dishes you ordered here before
 *   • Suggested for you — fits your diet + today's calories, well rated, popular
 *   • Ask the AI Assistant about this menu (Premium)
 * Guests see the restaurant's popular picks.
 */
export default function ForYouStrip({ restaurantId, cart = {}, onAddToCart }) {
  const { user } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchForYou(restaurantId)
      .then((d) => alive && setData(d))
      .catch(() => alive && setData(null));
    return () => { alive = false; };
  }, [restaurantId, user?.id]);

  if (!data || (data.orderAgain.length === 0 && data.suggestions.length === 0)) return null;

  const isCustomer = user?.role === "user";
  const aiLink = `/app/ai-assistant?restaurant=${data.restaurant.id}&name=${encodeURIComponent(data.restaurant.businessName)}&q=${encodeURIComponent(data.aiPrompt)}`;

  return (
    <Card className="kk-foryou">
      <div className="kk-foryou__head">
        <div>
          <h3 className="kk-section-title">{data.personalized ? "✨ For you" : "🔥 Popular here"}</h3>
          {data.calories && (
            <p className="kk-foryou__sub">
              {data.calories.remaining} of {data.calories.goal} kcal left today
            </p>
          )}
          {!user && (
            <p className="kk-foryou__sub"><Link to="/login">Log in</Link> for picks based on your orders and diet.</p>
          )}
        </div>

        {isCustomer && (
          user.isPremium ? (
            <Link to={aiLink} className="kk-btn kk-btn--outline kk-btn--sm">🤖 Ask AI what to order</Link>
          ) : (
            <Link to="/app/subscription" className="kk-btn kk-btn--ghost kk-btn--sm">
              🤖 Ask AI what to order <Badge variant="info">Premium</Badge>
            </Link>
          )
        )}
      </div>

      {data.orderAgain.length > 0 && (
        <>
          <h4 className="kk-foryou__label">Order again</h4>
          <div className="kk-foryou__row">
            {data.orderAgain.map((d) => (
              <PickTile key={d.id} dish={d} cartQty={cart[d.id] || 0} onAddToCart={onAddToCart} />
            ))}
          </div>
        </>
      )}

      {data.suggestions.length > 0 && (
        <>
          <h4 className="kk-foryou__label">{data.personalized ? "Suggested for you" : "Top picks"}</h4>
          <div className="kk-foryou__row">
            {data.suggestions.map((d) => (
              <PickTile key={d.id} dish={d} cartQty={cart[d.id] || 0} onAddToCart={onAddToCart} />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

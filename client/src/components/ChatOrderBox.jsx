import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { askOrderChat } from "../api/orderChat";
import { useAuth } from "../context/AuthContext";
import { Card, Badge } from "./ui";
import "./ChatOrderBox.css";

// Chat-to-Order: one box where search, nutrition and AI meet.
//   "something spicy under ৳300 and 600 kcal near Gulshan"
// → a cart of real menu items (one tap to the restaurant's checkout), and
//   the same request as Discover filters via onApplyFilters.

const EXAMPLES = [
  "something spicy under ৳300 and 600 kcal near Gulshan",
  "vegan lunch under 400 tk in Dhanmondi",
  "biryani below ৳450 near Old Dhaka",
];

const km = (d) => (d == null ? "" : ` · ${d < 1 ? `${Math.round(d * 1000)} m` : `${d} km`}`);

// Chips showing how the sentence was understood
const intentChips = (i) =>
  [
    i.spicy && "🌶 Spicy",
    i.maxPrice && `≤ ৳${i.maxPrice}`,
    i.maxCalories && `≤ ${i.maxCalories} kcal`,
    i.area && `📍 ${i.area}`,
    i.cuisine,
    ...(i.keywords || []).map((k) => `“${k}”`),
    ...(i.diet || []),
    i.category,
  ].filter(Boolean);

export default function ChatOrderBox({ onApplyFilters, autoFocus = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const ask = async (message = text) => {
    const m = message.trim();
    if (!m || busy) return;
    setText(m);
    setBusy(true);
    setError("");
    try {
      const res = await askOrderChat(m);
      setResult(res);
      // "show me … restaurants" → also fill in the Discover filters right away
      if (res.intent?.mode === "discover" && onApplyFilters) onApplyFilters(res.discover);
    } catch (err) {
      setResult(null);
      setError(err.response?.data?.message || "Couldn't understand that — try again.");
    } finally {
      setBusy(false);
    }
  };

  // Hand the cart to the restaurant page, which opens it ready to confirm
  const openCart = (restaurantId, items) =>
    navigate(`/restaurant/${restaurantId}`, {
      state: { prefillCart: Object.fromEntries(items.map((i) => [i.dishId, i.quantity || 1])) },
    });

  if (!user || user.role !== "user") {
    return (
      <Card className="kk-chat-order kk-chat-order--locked">
        <span className="kk-chat-order__spark" aria-hidden="true">✨</span>
        <span>
          <strong>Chat to order</strong> — describe what you feel like and we'll build the cart.{" "}
          {!user ? <Link to="/login">Log in</Link> : "Available for food-seeker accounts."}
        </span>
      </Card>
    );
  }

  const r = result;
  const chips = r ? intentChips(r.intent) : [];

  return (
    <Card className="kk-chat-order">
      <div className="kk-chat-order__head">
        <span className="kk-chat-order__spark" aria-hidden="true">✨</span>
        <div>
          <h3 className="kk-chat-order__title">Chat to order</h3>
          <p className="kk-chat-order__sub">Say what you want — budget, calories, area, taste. We'll pick real dishes.</p>
        </div>
      </div>

      <div className="kk-chat-order__row">
        <input
          className="kk-input kk-chat-order__input"
          value={text}
          maxLength={300}
          autoFocus={autoFocus}
          placeholder="e.g. something spicy under ৳300 and 600 kcal near Gulshan"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ask()}
          aria-label="Describe what you want to eat"
        />
        <button className="kk-btn kk-btn--primary" onClick={() => ask()} disabled={busy || !text.trim()}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </div>

      {!r && !busy && (
        <div className="kk-chat-order__examples">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="kk-chat-order__example" onClick={() => ask(ex)}>{ex}</button>
          ))}
        </div>
      )}

      {error && <div className="kk-error">{error}</div>}

      {r && (
        <div className="kk-chat-order__result">
          <div className="kk-chat-order__understood">
            <span className="kk-chat-order__label">Understood</span>
            {chips.length ? chips.map((c) => <Badge key={c} variant="neutral">{c}</Badge>) : <span className="kk-chat-order__muted">anything good</span>}
            <Badge variant={r.source === "ai" ? "info" : "default"}>{r.source === "ai" ? "AI" : "Quick match"}</Badge>
          </div>

          {r.notes.map((n) => <p key={n} className="kk-chat-order__note">ℹ {n}</p>)}
          {r.allergiesExcluded?.length > 0 && (
            <p className="kk-chat-order__note">🛡 Dishes with {r.allergiesExcluded.join(", ")} are left out (your allergies).</p>
          )}

          {r.cart ? (
            <div className="kk-chat-order__cart">
              <div className="kk-chat-order__cart-head">
                <div>
                  <span className="kk-chat-order__label">Your cart</span>
                  <h4 className="kk-chat-order__rest">
                    <Link to={`/restaurant/${r.cart.restaurant._id}`}>{r.cart.restaurant.businessName}</Link>
                  </h4>
                  <span className="kk-chat-order__muted">{r.cart.restaurant.address}{km(r.cart.restaurant.distanceKm)}</span>
                </div>
              </div>

              {r.cart.items.map((i) => (
                <div key={i.dishId} className="kk-chat-order__item">
                  <span>
                    {i.name} {i.spicy && <span title="Spicy">🌶</span>}
                    <small className="kk-chat-order__muted"> · {i.category}</small>
                  </span>
                  <span className="kk-chat-order__nums">{i.calories} kcal · ৳{i.price}</span>
                </div>
              ))}

              <div className="kk-chat-order__total">
                <span>Total</span>
                <span>{r.cart.calories} kcal · ৳{r.cart.total}</span>
              </div>

              <div className="kk-chat-order__actions">
                <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={() => openCart(r.cart.restaurant._id, r.cart.items)}>
                  Review & order →
                </button>
                {onApplyFilters && (
                  <button className="kk-btn kk-btn--outline kk-btn--sm" onClick={() => onApplyFilters(r.discover)}>
                    Show matching restaurants
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="kk-chat-order__empty">
              No dish fits {[r.intent.maxPrice && `৳${r.intent.maxPrice}`, r.intent.maxCalories && `${r.intent.maxCalories} kcal`, ...(r.intent.diet || [])].filter(Boolean).join(" and ") || "that"} right now — try a bigger budget or fewer limits.
            </div>
          )}

          {r.suggestions.length > 0 && (
            <div className="kk-chat-order__more">
              <span className="kk-chat-order__label">Also fits ({r.matchCount} dish{r.matchCount === 1 ? "" : "es"} matched)</span>
              {r.suggestions.map((s) => (
                <div key={s.dishId} className="kk-chat-order__alt">
                  <span>
                    <strong>{s.name}</strong> {s.spicy && <span title="Spicy">🌶</span>}
                    <small className="kk-chat-order__muted"> · {s.restaurant.businessName}{km(s.restaurant.distanceKm)}</small>
                  </span>
                  <span className="kk-chat-order__alt-right">
                    <span className="kk-chat-order__nums">{s.calories} kcal · ৳{s.price}</span>
                    <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => openCart(s.restaurant._id, [s])}>Order</button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

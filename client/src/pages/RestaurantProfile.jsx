import { useEffect, useRef, useState } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { fetchRestaurantProfile } from "../api/dishes";
import AppLayout from "../components/AppLayout";
import { Card, Badge, StarRating, CategoryTabs } from "../components/ui";
import DishCard from "../components/DishCard";
import ReviewList from "../components/ReviewList";
import ReviewForm from "../components/ReviewForm";
import { fetchRestaurantReviews, checkReviewEligibility } from "../api/reviews";
import { placeOrder, reserveTable } from "../api/orders";
import { useAuth } from "../context/AuthContext";
import { getMySavedIds } from "../api/community";
import RestaurantFollowButton from "../components/social/RestaurantFollowButton";
import ForYouStrip from "../components/ForYouStrip";
import "../styles/menu.css"; // dish-card / tag / nutrition classes used by DishCard
import "./RestaurantProfile.css";
import RestaurantCover from "../components/RestaurantCover";

const ALL_TAB = "All";
const label = (cat) => cat.charAt(0).toUpperCase() + cat.slice(1);

export default function RestaurantProfile() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  // Which restaurant id the current data/error belongs to — loading is derived
  // from it, so no synchronous setState is needed inside the effect.
  const [loadedFor, setLoadedFor] = useState(null);
  const loading = loadedFor !== id;
  const [reviews, setReviews] = useState([]);
  const [reviewMeta, setReviewMeta] = useState({ average: 0, count: 0 });
  const [activeTab, setActiveTab] = useState(ALL_TAB);
  // M1-3: everything is shown; the user can choose to narrow the menu
  const [fitsOnly, setFitsOnly] = useState(false);
  const { user } = useAuth();

  // Cart state
  const [cart, setCart] = useState({});
  const [orderMsg, setOrderMsg] = useState({ text: "", type: "" });
  const [busy, setBusy] = useState(false);
  const [showCart, setShowCart] = useState(false);

  // Reserve state
  const [showReserve, setShowReserve] = useState(false);
  const [resDate, setResDate] = useState("");
  const [resTime, setResTime] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [specialReq, setSpecialReq] = useState("");

  // Review eligibility
  const [canReviewRestaurant, setCanReviewRestaurant] = useState(false);
  const [eligibleDishIds, setEligibleDishIds] = useState([]);

  const flash = (text, type = "success") => {
    setOrderMsg({ text, type });
    setTimeout(() => setOrderMsg({ text: "", type: "" }), 4000);
  };

  // Chat-to-Order hands a ready cart over in the navigation state
  // ({ prefillCart: { dishId: qty } }); it's applied once the menu loads.
  const location = useLocation();
  const prefillRef = useRef(null);
  useEffect(() => {
    prefillRef.current = location.state?.prefillCart || null;
  }, [location.key, location.state]);

  const applyPrefill = (res) => {
    const pre = prefillRef.current;
    if (!pre) return;
    prefillRef.current = null;
    // Forget it, so a page refresh doesn't add the same dishes again
    window.history.replaceState({ ...window.history.state, usr: null }, "");
    const onMenu = new Set(Object.values(res.menuByCategory || {}).flat().map((d) => String(d.id || d._id)));
    const next = Object.fromEntries(
      Object.entries(pre).filter(([dishId, qty]) => onMenu.has(dishId) && Number.isInteger(qty) && qty > 0)
    );
    if (Object.keys(next).length === 0) return;
    setCart(next);
    setShowCart(true);
    flash("✨ Cart built by Chat to order — check it and confirm.");
  };

  useEffect(() => {
    let cancelled = false;
    fetchRestaurantProfile(id)
      .then((res) => { if (!cancelled) { setData(res); setError(""); applyPrefill(res); } })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || "Could not load restaurant"); })
      .finally(() => { if (!cancelled) setLoadedFor(id); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per restaurant; applyPrefill reads a ref
  }, [id]);

  useEffect(() => {
    if (!id) return;
    fetchRestaurantReviews(id)
      .then((res) => {
        setReviews(res.reviews || []);
        setReviewMeta({
          average: res.averageRating || 0,
          count: res.totalReviews || res.reviews?.length || 0,
        });
      })
      .catch(() => setReviews([]));
  }, [id]);

  useEffect(() => {
    if (!id || !user || user.role !== "user") return;
    checkReviewEligibility(id)
      .then((res) => {
        setCanReviewRestaurant(res.canReviewRestaurant);
        setEligibleDishIds(res.eligibleDishIds || []);
      })
      .catch(() => {
        setCanReviewRestaurant(false);
        setEligibleDishIds([]);
      });
  }, [id, user]);

  // Saved dishes (M2-4) — dishId → [{ id, collectionName }]
  const [savedByDish, setSavedByDish] = useState({});

  useEffect(() => {
    if (!user || user.role !== "user") return;
    getMySavedIds()
      .then((res) => {
        const map = {};
        for (const s of res.saved) (map[s.dish] ||= []).push(s);
        setSavedByDish(map);
      })
      .catch(() => setSavedByDish({}));
  }, [user]);

  const handleSavedChange = (dishId, entries) =>
    setSavedByDish((prev) => ({ ...prev, [dishId]: entries }));

  const handleNewReview = (newReview) => {
    const enriched = { ...newReview, user: { id: user.id, name: user.name, avatarUrl: user.avatarUrl } };
    setReviews((prev) => [enriched, ...prev]);
    setReviewMeta((prev) => ({
      count: prev.count + 1,
      average: (prev.average * prev.count + newReview.rating) / (prev.count + 1),
    }));
  };

  const handleAddToCart = (dishId, delta) => {
    setCart((prev) => {
      const next = { ...prev };
      const qty = (next[dishId] || 0) + delta;
      if (qty <= 0) delete next[dishId];
      else next[dishId] = qty;
      return next;
    });
  };

  const allDishes = data ? Object.values(data.menuByCategory).flat() : [];
  const cartItems = Object.entries(cart)
    .map(([dishId, qty]) => {
      const dish = allDishes.find((d) => (d.id || d._id) === dishId);
      return dish ? { dishId, name: dish.name, price: dish.price, quantity: qty } : null;
    })
    .filter(Boolean);
  const cartTotal = cartItems.reduce((s, i) => s + i.price * i.quantity, 0);
  const cartCount = cartItems.reduce((s, i) => s + i.quantity, 0);

  const submitOrder = async () => {
    if (cartItems.length === 0) return flash("Add at least one dish", "error");
    setBusy(true);
    try {
      await placeOrder(id, cartItems.map((i) => ({ dishId: i.dishId, quantity: i.quantity })));
      flash("Order placed! The restaurant will confirm shortly.");
      setCart({});
      setShowCart(false);
    } catch (err) {
      flash(err.response?.data?.message || "Could not place order", "error");
    } finally {
      setBusy(false);
    }
  };

  const submitReservation = async () => {
    if (!resDate || !resTime || !partySize) return flash("Fill in all fields", "error");
    setBusy(true);
    try {
      await reserveTable({ restaurantId: id, reservationDate: resDate, reservationTime: resTime, partySize, specialRequests: specialReq });
      flash("Table reserved! Waiting for restaurant confirmation.");
      setResDate(""); setResTime(""); setPartySize(2); setSpecialReq("");
      setShowReserve(false);
    } catch (err) {
      flash(err.response?.data?.message || "Could not reserve", "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <p className="kk-rp__loading">Loading…</p>
      </AppLayout>
    );
  }

  if (error) {
    return (
      <AppLayout>
        <div className="kk-error">{error}</div>
        <Link to="/restaurants" className="kk-btn kk-btn--ghost kk-btn--sm">← Back to restaurants</Link>
      </AppLayout>
    );
  }

  const { restaurant, menuCount, conflictCount = 0 } = data;
  // Optional "fits me" view — nothing is hidden unless the user asks for it
  const menuByCategory = fitsOnly
    ? Object.fromEntries(
        Object.entries(data.menuByCategory)
          .map(([cat, list]) => [cat, list.filter((d) => !d.dietary || d.dietary.fits)])
          .filter(([, list]) => list.length > 0)
      )
    : data.menuByCategory;
  const categories = Object.keys(menuByCategory);
  const shownCount = Object.values(menuByCategory).reduce((n, list) => n + list.length, 0);
  const tabs = [ALL_TAB, ...categories.map(label)];
  const visibleCategories =
    activeTab === ALL_TAB ? categories : categories.filter((c) => label(c) === activeTab);
  const isCustomer = user && user.role === "user";

  return (
    <AppLayout>
      <Link to="/restaurants" className="kk-btn kk-btn--ghost kk-btn--sm kk-rp__back">← All restaurants</Link>

      {/* ── Header ── */}
      {restaurant.coverImage && <RestaurantCover src={restaurant.coverImage} name={restaurant.businessName} variant="banner" />}
      <Card className="kk-rp__header">
        <div className="kk-rp__title-row">
          <h2 className="kk-page-title">{restaurant.businessName}</h2>
          <span className="kk-rp__price">{restaurant.priceRange}</span>
        </div>

        <div className="kk-rp__follow">
          <RestaurantFollowButton restaurantId={restaurant.id} />
        </div>

        <div className="kk-rp__rating">
          {restaurant.averageRating > 0 ? (
            <StarRating value={restaurant.averageRating} count={restaurant.totalReviews} size="md" />
          ) : (
            <span className="kk-rp__muted">No reviews yet</span>
          )}
        </div>

        <ul className="kk-rp__meta">
          <li>📍 {restaurant.address}, {restaurant.city}</li>
          <li>🕐 {restaurant.openingHours || "Hours not listed"}</li>
          <li>📞 {restaurant.phone}</li>
        </ul>

        {restaurant.cuisineTypes?.length > 0 && (
          <div className="kk-rp__tags">
            {restaurant.cuisineTypes.map((c) => <Badge key={c} variant="neutral">{c}</Badge>)}
          </div>
        )}
      </Card>

      {conflictCount > 0 && (
        <div className="kk-rp__notice">
          <span>
            ⚠ {conflictCount} dish{conflictCount > 1 ? "es" : ""} don't match your allergies or diet — they're
            still shown, marked with a warning. <Link to="/app/preferences">Edit preferences</Link>
          </span>
          <label className="kk-rp__fits-toggle">
            <input type="checkbox" checked={fitsOnly} onChange={(e) => { setFitsOnly(e.target.checked); setActiveTab(ALL_TAB); }} />
            Show only dishes that fit me
          </label>
        </div>
      )}

      {/* ── Reserve a Table (before menu, always visible) ── */}
      {isCustomer && (
        <Card className="kk-rp__reserve">
          <div className="kk-rp__reserve-head">
            <h3 className="kk-section-title">📅 Reserve a Table</h3>
            <button className="kk-btn kk-btn--sm kk-btn--secondary" onClick={() => setShowReserve((prev) => !prev)}>
              {showReserve ? "Hide" : "Book Now"}
            </button>
          </div>

          {orderMsg.text && !showCart && (
            <div className={`kk-order-toast kk-order-toast--${orderMsg.type} kk-rp__toast`}>{orderMsg.text}</div>
          )}

          {showReserve && (
            <div className="kk-reserve-form kk-rp__reserve-form">
              <input type="date" value={resDate} onChange={(e) => setResDate(e.target.value)} min={new Date().toISOString().split("T")[0]} />
              <input type="time" value={resTime} onChange={(e) => setResTime(e.target.value)} />
              <input type="number" min="1" max="50" placeholder="Party size" value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} />
              <textarea placeholder="Special requests (optional)" value={specialReq} onChange={(e) => setSpecialReq(e.target.value)} maxLength={500} />
              <button className="kk-btn kk-btn--primary kk-rp__full-btn" onClick={submitReservation} disabled={busy}>
                {busy ? "Reserving…" : "Reserve Table"}
              </button>
            </div>
          )}
        </Card>
      )}

      {/* ── For you: order again + suggestions + AI hand-off ── */}
      <ForYouStrip restaurantId={id} cart={cart} onAddToCart={isCustomer ? handleAddToCart : undefined} />

      {/* ── Menu ── */}
      <h3 className="kk-section-title kk-rp__menu-title">
        Menu <span className="kk-rp__count">{fitsOnly ? `${shownCount} of ${menuCount}` : menuCount} items</span>
      </h3>

      {shownCount === 0 ? (
        <Card className="kk-rp__empty">
          {menuCount === 0 ? "This restaurant hasn't added any dishes yet." : "No dishes here fit your dietary settings."}
        </Card>
      ) : (
        <>
          {categories.length > 1 && (
            <CategoryTabs items={tabs} active={activeTab} onChange={setActiveTab} className="kk-rp__tabs" />
          )}

          {visibleCategories.map((cat) => (
            <section key={cat} className="kk-rp__category">
              <h4 className="kk-rp__category-title">{label(cat)}</h4>
              {menuByCategory[cat].map((dish) => {
                const dishId = dish.id || dish._id;
                return (
                  <DishCard
                    key={dishId}
                    dish={dish}
                    restaurantId={id}
                    cartQty={cart[dishId] || 0}
                    onAddToCart={isCustomer ? handleAddToCart : undefined}
                    canReviewDish={eligibleDishIds.includes(dishId)}
                savedEntries={savedByDish[dishId] || []}
                onSavedChange={user?.role === "user" ? handleSavedChange : undefined}
                  />
                );
              })}
            </section>
          ))}
        </>
      )}

      {/* ── Restaurant Reviews ── */}
      <section className="kk-rp__reviews">
        <ReviewList
          reviews={reviews}
          average={reviewMeta.average}
          count={reviewMeta.count}
          title="Restaurant Reviews"
        />

        {user && canReviewRestaurant ? (
          <div className="kk-rp__review-form">
            <ReviewForm restaurantId={id} targetType="restaurant" onSubmitted={handleNewReview} />
          </div>
        ) : isCustomer ? (
          <p className="kk-rp__hint">
            You need to have a completed order from this restaurant before leaving a review.
          </p>
        ) : !user ? (
          <p className="kk-rp__hint">
            <Link to="/login">Log in</Link> to leave a review.
          </p>
        ) : null}
      </section>

      {/* Bottom spacer so the floating cart doesn't cover content */}
      {cartCount > 0 && <div className="kk-rp__cart-spacer" />}

      {/* ── Floating Cart Bar ── */}
      {isCustomer && cartCount > 0 && (
        <div className="kk-cart-bar">
          <span className="kk-cart-bar__summary">
            🛒 {cartCount} item{cartCount > 1 ? "s" : ""} · ৳{cartTotal}
          </span>
          <button className="kk-cart-bar__btn" onClick={() => setShowCart(true)}>
            View Cart & Order
          </button>
        </div>
      )}

      {/* ── Cart Drawer ── */}
      {showCart && (
        <div className="kk-cart-overlay" onClick={() => setShowCart(false)}>
          <div className="kk-cart-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="kk-cart-drawer__head">
              <h3 className="kk-section-title">🛒 Your Cart</h3>
              <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setShowCart(false)} aria-label="Close cart">✕</button>
            </div>

            {orderMsg.text && (
              <div className={`kk-order-toast kk-order-toast--${orderMsg.type} kk-rp__toast`}>{orderMsg.text}</div>
            )}

            {cartItems.length === 0 ? (
              <p className="kk-rp__muted">Your cart is empty</p>
            ) : (
              <>
                {cartItems.map((item) => (
                  <div key={item.dishId} className="kk-cart-item">
                    <div>
                      <strong className="kk-cart-item__name">{item.name}</strong>
                      <p className="kk-cart-item__each">৳{item.price} each</p>
                    </div>
                    <div className="kk-cart-item__controls">
                      <button className="kk-btn kk-btn--sm kk-btn--secondary kk-cart-item__qty-btn" onClick={() => handleAddToCart(item.dishId, -1)}>−</button>
                      <span className="kk-cart-item__qty">{item.quantity}</span>
                      <button className="kk-btn kk-btn--sm kk-btn--secondary kk-cart-item__qty-btn" onClick={() => handleAddToCart(item.dishId, 1)}>+</button>
                      <span className="kk-cart-item__line">৳{item.price * item.quantity}</span>
                    </div>
                  </div>
                ))}

                <div className="kk-cart-drawer__total">
                  <span>Total</span>
                  <span>৳{cartTotal}</span>
                </div>

                <button className="kk-btn kk-btn--primary kk-rp__full-btn" onClick={submitOrder} disabled={busy}>
                  {busy ? "Placing order…" : `Confirm Order · ৳${cartTotal}`}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}

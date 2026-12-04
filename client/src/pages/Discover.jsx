import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { fetchDiscoverFilters, searchRestaurants } from "../api/discover";
import RestaurantMap from "../components/RestaurantMap";
import ChatOrderBox from "../components/ChatOrderBox";
import RestaurantCover from "../components/RestaurantCover";
import AppLayout from "../components/AppLayout";
import { Card, Badge, StarRating, CategoryTabs } from "../components/ui";
import "./Discover.css";

const PRICES = ["$", "$$", "$$$"];
const VIEWS = ["List", "Map"];
const SORTS = [
  { value: "rating", label: "Top rated" },
  { value: "distance", label: "Nearest first" },
  { value: "name", label: "Name (A–Z)" },
];
const RATINGS = [
  { value: "", label: "Any rating" },
  { value: "4", label: "4★ & up" },
  { value: "3", label: "3★ & up" },
];
const RADII = [
  { value: "", label: "Any distance" },
  { value: "2000", label: "Within 2 km" },
  { value: "5000", label: "Within 5 km" },
  { value: "10000", label: "Within 10 km" },
  { value: "25000", label: "Within 25 km" },
];
// All filters live in the URL (?q=&cuisine=&price=&rating=&city=&radius=
// &sort=&page=&view=) — shareable, and they survive Back from a restaurant.
// Chat-to-Order adds dish filters (?maxPrice=&maxKcal=&spicy=1) and an area
// (?area=Gulshan&lat=&lng=) that stands in for the device location.
const radiusLabel = (v) => RADII.find((r) => r.value === v)?.label || `Within ${Number(v) / 1000} km`;

const km = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

function RestaurantCard({ r, searchTerm, dishFilters }) {
  return (
    <Card hover className="kk-discover__card">
      <Link to={`/restaurant/${r._id}`} className="kk-discover__card-link">
        <RestaurantCover src={r.coverImage} name={r.businessName} />
        <div className="kk-discover__card-head">
          <h3 className="kk-discover__name">{r.businessName}</h3>
          <span className="kk-discover__price">{r.priceRange}</span>
        </div>

        <div className="kk-discover__badges">
          {r.featured && <Badge variant="info">Featured</Badge>}
          {r.trending && <Badge variant="spicy">🔥 Trending</Badge>}
          {r.cuisineTypes?.slice(0, 3).map((c) => <Badge key={c} variant="neutral">{c}</Badge>)}
        </div>

        <div className="kk-discover__rating">
          {r.averageRating > 0 ? (
            <StarRating value={r.averageRating} count={r.totalReviews} size="sm" />
          ) : (
            <span className="kk-discover__muted">No reviews yet</span>
          )}
        </div>

        <p className="kk-discover__meta">
          📍 {r.city}
          {typeof r.distance === "number" && ` · ${km(r.distance)} away`}
          {r.openingHours && ` · 🕐 ${r.openingHours}`}
        </p>

        {(searchTerm || dishFilters) && r.matchedDishes?.length > 0 ? (
          <p className="kk-discover__dishes">
            <span className="kk-discover__dishes-label">{dishFilters ? "Fits" : "Serves"}</span>{" "}
            {r.matchedDishes.map((d) => `${d.name} (৳${d.price}${dishFilters && d.calories ? `, ${d.calories} kcal` : ""})`).join(" · ")}
          </p>
        ) : r.popularDishes?.length > 0 ? (
          <p className="kk-discover__dishes">
            <span className="kk-discover__dishes-label">Popular</span>{" "}
            {r.popularDishes.map((d) => d.name).join(" · ")}
          </p>
        ) : null}
      </Link>

      <div className="kk-discover__card-foot">
        <span className="kk-discover__muted">
          {r.dishCount} dish{r.dishCount === 1 ? "" : "es"}
          {r.ordersThisWeek > 0 && ` · ${r.ordersThisWeek} order${r.ordersThisWeek === 1 ? "" : "s"} this week`}
        </span>
        <Link to={`/restaurant/${r._id}`} className="kk-btn kk-btn--primary kk-btn--sm">View menu</Link>
      </div>
    </Card>
  );
}

export default function Discover() {
  const [params, setParams] = useSearchParams();
  const get = (k, fallback = "") => params.get(k) ?? fallback;

  const q = get("q");
  const view = get("view", "List");
  const { hash } = useLocation();
  const [deviceCoords, setDeviceCoords] = useState(null);
  // An area from Chat-to-Order (?area=&lat=&lng=) works like a location
  const areaName = get("area");
  const areaLat = parseFloat(get("lat"));
  const areaLng = parseFloat(get("lng"));
  const areaCoords = useMemo(
    () => (areaName && Number.isFinite(areaLat) && Number.isFinite(areaLng) ? { lat: areaLat, lng: areaLng } : null),
    [areaName, areaLat, areaLng]
  );
  // A named area (shared link / Chat-to-Order) wins over the device location
  const coords = areaCoords || deviceCoords;
  const dishFilters = !!(get("maxPrice") || get("maxKcal") || get("spicy"));
  // "Nearest first" only means something once we have a location
  const sort = get("sort", "rating") === "distance" && !coords ? "rating" : get("sort", "rating");
  const page = Math.max(1, parseInt(get("page", "1"), 10) || 1);

  // Search box is typed into freely; the URL (and the request) follows after a pause
  const [searchText, setSearchText] = useState(q);
  const [options, setOptions] = useState({ cuisines: [], cities: [] });
  const [locError, setLocError] = useState("");
  const [result, setResult] = useState({ key: null, restaurants: [], total: 0, pages: 1, error: "" });

  // Update one or more URL filters; any filter change goes back to page 1
  const update = (changes, { keepPage = false } = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === "" || v == null) next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete("page");
    setParams(next, { replace: true });
  };

  useEffect(() => {
    fetchDiscoverFilters()
      .then((res) => setOptions({ cuisines: res.cuisines || [], cities: res.cities || [] }))
      .catch(() => {});
  }, []);

  // If location permission was already granted, use it without prompting
  useEffect(() => {
    if (!navigator.geolocation || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((p) => {
        if (p.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (pos) => setDeviceCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => {}
        );
      })
      .catch(() => {});
  }, []);

  // Debounce the search box into the URL
  useEffect(() => {
    if (searchText.trim() === q) return;
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (searchText.trim()) next.set("q", searchText.trim());
      else next.delete("q");
      next.delete("page");
      setParams(next, { replace: true });
    }, 350);
    return () => clearTimeout(t);
  }, [searchText, q, params, setParams]);

  // The request that matches the current filters
  const query = useMemo(() => {
    const p = { sort, page, limit: 12 };
    if (q) p.q = q;
    if (get("cuisine")) p.cuisine = get("cuisine");
    if (get("price")) p.priceRange = get("price");
    if (get("rating")) p.minRating = get("rating");
    if (get("city")) p.city = get("city");
    if (get("maxPrice")) p.maxPrice = get("maxPrice");
    if (get("maxKcal")) p.maxKcal = get("maxKcal");
    if (get("spicy")) p.spicy = "1";
    if (coords) {
      p.lat = coords.lat;
      p.lng = coords.lng;
      if (get("radius")) p.radius = get("radius");
    }
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, coords]);
  const queryKey = JSON.stringify(query);

  useEffect(() => {
    let alive = true;
    searchRestaurants(query)
      .then((res) =>
        alive && setResult({ key: queryKey, restaurants: res.restaurants || [], total: res.total || 0, pages: res.pages || 1, error: "" })
      )
      .catch((err) =>
        alive && setResult({ key: queryKey, restaurants: [], total: 0, pages: 1, error: err.response?.data?.message || "Could not load restaurants" })
      );
    return () => { alive = false; };
  }, [query, queryKey]);

  const loading = result.key !== queryKey;

  const useMyLocation = () => {
    setLocError("");
    if (!navigator.geolocation) return setLocError("Location isn't supported in this browser.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDeviceCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        update({ sort: "distance", area: "", lat: "", lng: "" }); // the device wins over a typed area
      },
      () => setLocError("Couldn't get your location — check the browser's location permission.")
    );
  };

  const turnOffLocation = () => {
    setDeviceCoords(null);
    update({ radius: "", area: "", lat: "", lng: "", sort: sort === "distance" ? "" : sort });
  };

  // Chat-to-Order → Discover: replace the filters with what the AI understood
  const applyChatFilters = (filters = {}) => {
    const next = new URLSearchParams();
    if (view !== "List") next.set("view", view);
    for (const [k, v] of Object.entries(filters)) if (v !== "" && v != null) next.set(k, v);
    setSearchText(filters.q || "");
    setParams(next, { replace: true });
  };

  const activeFilters = [
    q && { key: "q", label: `“${q}”`, clear: () => { setSearchText(""); update({ q: "" }); } },
    get("cuisine") && { key: "cuisine", label: get("cuisine"), clear: () => update({ cuisine: "" }) },
    get("price") && { key: "price", label: get("price"), clear: () => update({ price: "" }) },
    get("rating") && { key: "rating", label: `${get("rating")}★ & up`, clear: () => update({ rating: "" }) },
    get("city") && { key: "city", label: get("city"), clear: () => update({ city: "" }) },
    coords && get("radius") && { key: "radius", label: radiusLabel(get("radius")), clear: () => update({ radius: "" }) },
    get("maxPrice") && { key: "maxPrice", label: `Dish ≤ ৳${get("maxPrice")}`, clear: () => update({ maxPrice: "" }) },
    get("maxKcal") && { key: "maxKcal", label: `Dish ≤ ${get("maxKcal")} kcal`, clear: () => update({ maxKcal: "" }) },
    get("spicy") && { key: "spicy", label: "🌶 Spicy", clear: () => update({ spicy: "" }) },
    areaCoords && { key: "area", label: `📍 Near ${areaName}`, clear: turnOffLocation },
  ].filter(Boolean);

  const clearAll = () => {
    setSearchText("");
    const next = new URLSearchParams();
    if (view !== "List") next.set("view", view);
    setParams(next, { replace: true });
  };

  const togglePrice = (p) => {
    const current = get("price").split(",").filter(Boolean);
    const nextPrices = current.includes(p) ? current.filter((x) => x !== p) : [...current, p];
    update({ price: PRICES.filter((x) => nextPrices.includes(x)).join(",") });
  };
  const selectedPrices = get("price").split(",").filter(Boolean);

  const sidebar = (
    <div className="kk-discover__filters">
      <div className="kk-input-group">
        <label htmlFor="kk-d-cuisine">Cuisine</label>
        <select id="kk-d-cuisine" className="kk-input" value={get("cuisine")} onChange={(e) => update({ cuisine: e.target.value })}>
          <option value="">All cuisines</option>
          {options.cuisines.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="kk-input-group">
        <label>Price</label>
        <div className="kk-discover__prices">
          {PRICES.map((p) => (
            <button
              key={p}
              className={`kk-btn kk-btn--sm ${selectedPrices.includes(p) ? "kk-btn--primary" : "kk-btn--outline"}`}
              onClick={() => togglePrice(p)}
              aria-pressed={selectedPrices.includes(p)}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="kk-input-group">
        <label htmlFor="kk-d-rating">Rating</label>
        <select id="kk-d-rating" className="kk-input" value={get("rating")} onChange={(e) => update({ rating: e.target.value })}>
          {RATINGS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>

      {options.cities.length > 1 && (
        <div className="kk-input-group">
          <label htmlFor="kk-d-city">City / area</label>
          <select id="kk-d-city" className="kk-input" value={get("city")} onChange={(e) => update({ city: e.target.value })}>
            <option value="">Anywhere</option>
            {options.cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      )}

      <div className="kk-input-group">
        <label>Location</label>
        {coords ? (
          <>
            {areaCoords && <span className="kk-discover__muted">Near {areaName}</span>}
            <select className="kk-input" value={get("radius")} onChange={(e) => update({ radius: e.target.value })}>
              {RADII.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              {get("radius") && !RADII.some((r) => r.value === get("radius")) && (
                <option value={get("radius")}>{radiusLabel(get("radius"))}</option>
              )}
            </select>
            <button className="kk-btn kk-btn--ghost kk-btn--sm kk-discover__loc-off" onClick={turnOffLocation}>
              Turn off location
            </button>
          </>
        ) : (
          <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={useMyLocation}>📍 Use my location</button>
        )}
        {locError && <span className="kk-discover__loc-error">{locError}</span>}
      </div>
    </div>
  );

  return (
    <AppLayout sidebar={sidebar}>
      <h2 className="kk-page-title">Discover Restaurants</h2>
      <p className="kk-page-subtitle">Search by restaurant, cuisine or dish — then filter by price, rating and distance.</p>

      <ChatOrderBox onApplyFilters={applyChatFilters} autoFocus={hash === "#ask"} />

      <div className="kk-discover__searchbar">
        <input
          className="kk-input"
          type="search"
          placeholder="Try “biryani”, “Thai” or a restaurant name…"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          aria-label="Search restaurants, cuisines or dishes"
        />
      </div>

      <div className="kk-discover__toolbar">
        <span className="kk-discover__count">
          {loading ? "Searching…" : `${result.total} restaurant${result.total === 1 ? "" : "s"}`}
          {coords && !loading && (areaCoords ? ` · near ${areaName}` : " · sorted with your location")}
        </span>
        <div className="kk-discover__toolbar-right">
          <select className="kk-input kk-discover__sort" value={sort} onChange={(e) => update({ sort: e.target.value })} aria-label="Sort">
            {SORTS.filter((s) => s.value !== "distance" || coords).map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <CategoryTabs items={VIEWS} active={view} onChange={(v) => update({ view: v === "List" ? "" : v }, { keepPage: true })} />
        </div>
      </div>

      {activeFilters.length > 0 && (
        <div className="kk-discover__chips">
          {activeFilters.map((f) => (
            <button key={f.key} className="kk-discover__chip" onClick={f.clear} aria-label={`Remove filter ${f.label}`}>
              {f.label} ✕
            </button>
          ))}
          <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={clearAll}>Clear all</button>
        </div>
      )}

      {result.error && <div className="kk-error">{result.error}</div>}

      {loading ? (
        <div className="kk-discover__grid">
          {[1, 2, 3, 4, 5, 6].map((i) => <Card key={i} className="kk-discover__skeleton" aria-hidden="true" />)}
        </div>
      ) : result.restaurants.length === 0 ? (
        <Card className="kk-discover__empty">
          <p className="kk-discover__empty-title">No restaurants match</p>
          <p>Try a different search, remove a filter{coords && get("radius") ? " or widen the distance" : ""}.</p>
          {activeFilters.length > 0 && (
            <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={clearAll}>Clear all filters</button>
          )}
        </Card>
      ) : view === "Map" ? (
        <RestaurantMap restaurants={result.restaurants} userCoords={coords} />
      ) : (
        <div className="kk-discover__grid">
          {result.restaurants.map((r) => <RestaurantCard key={r._id} r={r} searchTerm={q} dishFilters={dishFilters} />)}
        </div>
      )}

      {!loading && result.pages > 1 && (
        <div className="kk-discover__pager">
          <button className="kk-btn kk-btn--outline kk-btn--sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, { keepPage: true })}>
            ← Prev
          </button>
          <span className="kk-discover__muted">Page {page} of {result.pages}</span>
          <button className="kk-btn kk-btn--outline kk-btn--sm" disabled={page >= result.pages} onClick={() => update({ page: String(page + 1) }, { keepPage: true })}>
            Next →
          </button>
        </div>
      )}
    </AppLayout>
  );
}


import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip,
} from "recharts";
import AppLayout from "../components/AppLayout";
import { Card, Badge, StarRating } from "../components/ui";
import {
  fetchMenuOverview, fetchDishRankings, fetchRatingTrend, fetchReviewSummary,
  fetchOrderOverview, fetchBestSellers, fetchRevenueTrend, fetchRevenueByCategory,
} from "../api/analytics";
import "./OwnerAnalytics.css";

// ─────────────────────────────────────────────────────────────
// Constants & helpers
// ─────────────────────────────────────────────────────────────

const CATEGORIES = ["appetizer", "main", "dessert", "beverage", "side", "combo"];

const PRESETS = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "365d", label: "12 months", days: 365 },
  { key: "all", label: "All time", days: null },
];

const STATUS_VARIANT = {
  pending: "neutral", approved: "info", completed: "success",
  rejected: "danger", cancelled: "neutral", rescheduled: "info",
};

// Recharts takes SVG props, not CSS — tokens still drive every colour
const AXIS_TICK = { fontSize: 11, fill: "var(--kk-text-muted)", fontFamily: "var(--kk-font-mono)" };

const toISODate = (d) => d.toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

const presetRange = (days) => {
  if (!days) return { from: "", to: "" };
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  return { from: toISODate(from), to: toISODate(to) };
};

const taka = (n) => "৳" + Math.round(n || 0).toLocaleString("en-IN");

const formatPeriod = (period, bucket) => {
  if (bucket === "day") {
    return new Date(period + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }
  const [y, m] = period.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
};

const formatDay = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const categoryLabel = (c) => (c === "removed" ? "Removed dishes" : c.charAt(0).toUpperCase() + c.slice(1));

// ─────────────────────────────────────────────────────────────
// Chart tooltips (styled with kk- classes, not inline styles)
// ─────────────────────────────────────────────────────────────

function RevenueTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="kk-chart-tooltip">
      <div className="kk-chart-tooltip__label">{p.label}</div>
      <div className="kk-chart-tooltip__value">{taka(p.revenue)}</div>
      <div className="kk-chart-tooltip__meta">{p.orderCount} order{p.orderCount === 1 ? "" : "s"}</div>
    </div>
  );
}

function RatingTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="kk-chart-tooltip">
      <div className="kk-chart-tooltip__label">{p.label}</div>
      <div className="kk-chart-tooltip__value">{p.avgRating} ★</div>
      <div className="kk-chart-tooltip__meta">{p.reviewCount} review{p.reviewCount === 1 ? "" : "s"}</div>
    </div>
  );
}

function CategoryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="kk-chart-tooltip">
      <div className="kk-chart-tooltip__label">{p.label}</div>
      <div className="kk-chart-tooltip__value">{taka(p.revenue)}</div>
      <div className="kk-chart-tooltip__meta">{p.share}% of revenue · {p.quantity} sold</div>
    </div>
  );
}

function EmptyChart({ children }) {
  return <div className="kk-analytics__empty">{children}</div>;
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────

export default function OwnerAnalytics() {
  const [preset, setPreset] = useState("all");
  const [range, setRange] = useState({ from: "", to: "" });
  const [category, setCategory] = useState("all");

  const [menu, setMenu] = useState(null);       // menu overview + rankings (all time)
  const [stats, setStats] = useState(null);     // everything that follows the date range
  const [trend, setTrend] = useState({ bucket: "month", data: [] });
  const [error, setError] = useState("");

  const rangeInvalid = range.from && range.to && range.from > range.to;

  // Menu data — loaded once
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchMenuOverview(), fetchDishRankings()])
      .then(([ov, rk]) => { if (!cancelled) setMenu({ overview: ov.overview, rankings: rk.rankings }); })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || "Could not load menu analytics"); });
    return () => { cancelled = true; };
  }, []);

  // Range-dependent data
  useEffect(() => {
    if (rangeInvalid) return;
    let cancelled = false;
    Promise.all([
      fetchOrderOverview(range), fetchBestSellers(range), fetchRevenueByCategory(range),
      fetchRatingTrend(range), fetchReviewSummary(range),
    ])
      .then(([oo, bs, rc, rt, rs]) => {
        if (cancelled) return;
        setError("");
        setStats({
          orders: oo.orderOverview,
          bestSellers: bs.bestSellers || [],
          byCategory: (rc.categories || []).map((c) => ({ ...c, label: categoryLabel(c.category) })),
          ratingTrend: (rt.trend || []).map((t) => ({ ...t, label: formatPeriod(t.period, rt.bucket) })),
          reviews: rs.summary,
        });
      })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || "Could not load analytics"); });
    return () => { cancelled = true; };
  }, [range, rangeInvalid]);

  // Revenue trend — follows the range and the category picker
  useEffect(() => {
    if (rangeInvalid) return;
    let cancelled = false;
    fetchRevenueTrend(range, category)
      .then((res) => {
        if (cancelled) return;
        setTrend({
          bucket: res.bucket,
          data: (res.revenueTrend || []).map((t) => ({ ...t, label: formatPeriod(t.period, res.bucket) })),
        });
      })
      .catch((err) => { if (!cancelled) setError(err.response?.data?.message || "Could not load revenue trend"); });
    return () => { cancelled = true; };
  }, [range, category, rangeInvalid]);

  const choosePreset = (p) => {
    setPreset(p.key);
    setRange(presetRange(p.days));
  };

  const changeDate = (field, value) => {
    setPreset("custom");
    setRange((r) => ({ ...r, [field]: value }));
  };

  const rangeText =
    !range.from && !range.to ? "All time"
      : `${range.from ? formatDay(range.from) : "Beginning"} – ${range.to ? formatDay(range.to) : "Today"}`;

  if (!menu || !stats) {
    return (
      <AppLayout>
        {error ? <div className="kk-error">{error}</div> : <p className="kk-analytics__loading">Loading analytics…</p>}
      </AppLayout>
    );
  }

  const ov = menu.overview;
  const rankings = menu.rankings;
  const oo = stats.orders;
  const rs = stats.reviews;

  const tiles = [
    { label: "Orders", value: oo.totalOrders, tone: "blue" },
    { label: "Reservations", value: oo.totalReservations, tone: "blue" },
    { label: "Revenue", value: taka(oo.totalRevenue), tone: "green" },
    { label: "Avg order", value: taka(oo.avgOrderValue), tone: "default" },
    { label: "Reviews", value: rs.totalReviews, tone: "orange" },
    { label: "Avg rating", value: rs.avgRating || "—", tone: "orange" },
    { label: "Dishes", value: ov.totalDishes, tone: "default", note: "menu" },
    { label: "Available", value: ov.available, tone: "green", note: "menu" },
  ];

  return (
    <AppLayout>
      <div className="kk-analytics">
        <Link to="/owner" className="kk-btn kk-btn--ghost kk-btn--sm kk-analytics__back">← Owner dashboard</Link>
        <h2 className="kk-page-title">Restaurant Analytics</h2>
        <p className="kk-page-subtitle">Orders, revenue, ratings and menu performance</p>

        {/* ── Date range ── */}
        <Card compact className="kk-analytics__filters">
          <div className="kk-analytics__presets">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                className={`kk-btn kk-btn--sm ${preset === p.key ? "kk-btn--secondary" : "kk-btn--ghost"}`}
                onClick={() => choosePreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="kk-analytics__dates">
            <div className="kk-input-group">
              <label>From</label>
              <input className="kk-input" type="date" value={range.from} max={range.to || undefined}
                onChange={(e) => changeDate("from", e.target.value)} />
            </div>
            <div className="kk-input-group">
              <label>To</label>
              <input className="kk-input" type="date" value={range.to} min={range.from || undefined}
                onChange={(e) => changeDate("to", e.target.value)} />
            </div>
          </div>
        </Card>

        <p className="kk-analytics__range">Showing: <strong>{rangeText}</strong></p>
        {rangeInvalid && <div className="kk-error">“From” must be on or before “To”.</div>}
        {error && <div className="kk-error">{error}</div>}

        {/* ── Stat tiles ── */}
        <div className="kk-analytics__tiles">
          {tiles.map((t) => (
            <Card compact key={t.label} className="kk-stat-tile">
              <div className={`kk-stat-tile__value kk-stat-tile__value--${t.tone}`}>{t.value}</div>
              <div className="kk-stat-tile__label">{t.label}{t.note && <span> · {t.note}</span>}</div>
            </Card>
          ))}
        </div>

        {/* ── Revenue trend ── */}
        <Card className="kk-analytics__section">
          <div className="kk-analytics__section-head">
            <h3 className="kk-section-title">
              Revenue {trend.bucket === "day" ? "by day" : "by month"}
              {category !== "all" && <Badge variant="default">{categoryLabel(category)}</Badge>}
            </h3>
            <select className="kk-input kk-analytics__select" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">All categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}
            </select>
          </div>
          {trend.data.length === 0 ? (
            <EmptyChart>No revenue in this period.</EmptyChart>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={trend.data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--kk-border-light)" vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--kk-border)" }} />
                <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={72} tickFormatter={taka} />
                <Tooltip content={<RevenueTooltip />} cursor={{ stroke: "var(--kk-border)" }} />
                <Line
                  type="monotone" dataKey="revenue" stroke="var(--kk-orange)" strokeWidth={2}
                  dot={{ r: 4, fill: "var(--kk-orange)", strokeWidth: 0 }}
                  activeDot={{ r: 6, stroke: "var(--kk-white)", strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* ── Revenue by category ── */}
        <Card className="kk-analytics__section">
          <h3 className="kk-section-title">Revenue by menu category</h3>
          {stats.byCategory.length === 0 ? (
            <EmptyChart>No completed or approved orders in this period.</EmptyChart>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={Math.max(140, stats.byCategory.length * 44)}>
                <BarChart data={stats.byCategory} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 8 }}>
                  <CartesianGrid stroke="var(--kk-border-light)" horizontal={false} />
                  <XAxis type="number" tick={AXIS_TICK} tickLine={false} axisLine={false} tickFormatter={taka} />
                  <YAxis type="category" dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} width={110} />
                  <Tooltip content={<CategoryTooltip />} cursor={{ fill: "var(--kk-orange-pale)" }} />
                  <Bar dataKey="revenue" fill="var(--kk-orange)" radius={[0, 4, 4, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>

              <div className="kk-table-wrap kk-analytics__table">
                <table className="kk-table">
                  <thead>
                    <tr><th>Category</th><th>Revenue</th><th>Share</th><th>Items sold</th><th>Orders</th><th></th></tr>
                  </thead>
                  <tbody>
                    {stats.byCategory.map((c) => (
                      <tr key={c.category}>
                        <td className="kk-table__primary">{c.label}</td>
                        <td>{taka(c.revenue)}</td>
                        <td><span className="kk-table__code">{c.share}%</span></td>
                        <td>{c.quantity}</td>
                        <td>{c.orderCount}</td>
                        <td>
                          {CATEGORIES.includes(c.category) && (
                            <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => setCategory(c.category)}>
                              View trend
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>

        {/* ── Best sellers ── */}
        <Card className="kk-analytics__section">
          <h3 className="kk-section-title">Best-selling dishes</h3>
          {stats.bestSellers.length === 0 ? (
            <EmptyChart>No sales in this period.</EmptyChart>
          ) : (
            <div className="kk-table-wrap">
              <table className="kk-table">
                <thead>
                  <tr><th>#</th><th>Dish</th><th>Category</th><th>Sold</th><th>Orders</th><th>Revenue</th></tr>
                </thead>
                <tbody>
                  {stats.bestSellers.map((d, i) => (
                    <tr key={d._id || i}>
                      <td><span className="kk-table__code">{i + 1}</span></td>
                      <td className="kk-table__primary">{d.name}</td>
                      <td>{categoryLabel(d.category || "removed")}</td>
                      <td>{d.totalQuantity}</td>
                      <td>{d.orderCount}</td>
                      <td>{taka(d.totalRevenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* ── Order status ── */}
        {Object.keys(oo.statusBreakdown || {}).length > 0 && (
          <Card className="kk-analytics__section">
            <h3 className="kk-section-title">Order & reservation status</h3>
            <div className="kk-analytics__chips">
              {Object.entries(oo.statusBreakdown).map(([status, count]) => (
                <div key={status} className="kk-analytics__chip">
                  <span className="kk-analytics__chip-value">{count}</span>
                  <Badge variant={STATUS_VARIANT[status] || "neutral"}>{status}</Badge>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* ── Rating trend ── */}
        <Card className="kk-analytics__section">
          <h3 className="kk-section-title">Restaurant rating over time</h3>
          {stats.ratingTrend.length === 0 ? (
            <EmptyChart>No restaurant reviews in this period.</EmptyChart>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={stats.ratingTrend} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="var(--kk-border-light)" vertical={false} />
                <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--kk-border)" }} />
                <YAxis domain={[0, 5]} ticks={[1, 2, 3, 4, 5]} tick={AXIS_TICK} tickLine={false} axisLine={false} width={32} />
                <Tooltip content={<RatingTooltip />} cursor={{ stroke: "var(--kk-border)" }} />
                <Line
                  type="monotone" dataKey="avgRating" stroke="var(--kk-orange)" strokeWidth={2}
                  dot={{ r: 4, fill: "var(--kk-orange)", strokeWidth: 0 }}
                  activeDot={{ r: 6, stroke: "var(--kk-white)", strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* ── Review summary ── */}
        <Card className="kk-analytics__section">
          <h3 className="kk-section-title">Review summary</h3>
          {rs.totalReviews === 0 ? (
            <EmptyChart>No reviews in this period.</EmptyChart>
          ) : (
            <>
              <div className="kk-analytics__review-head">
                <StarRating value={rs.avgRating} size="lg" />
                <span className="kk-analytics__muted">from {rs.totalReviews} reviews</span>
              </div>
              <div className="kk-analytics__review-counts">
                <span>Restaurant: <strong>{rs.restaurantReviews}</strong></span>
                <span>Dish: <strong>{rs.dishReviews}</strong></span>
                <span>Responded: <strong>{rs.responded}</strong></span>
                <span>Awaiting reply: <strong>{rs.awaitingResponse}</strong></span>
                {rs.awaitingResponse > 0 && (
                  <Link to="/owner/reviews" className="kk-btn kk-btn--secondary kk-btn--sm">Reply to reviews</Link>
                )}
              </div>
              {[5, 4, 3, 2, 1].map((star) => {
                const count = rs.starDistribution?.[star] || 0;
                const pct = rs.totalReviews > 0 ? (count / rs.totalReviews) * 100 : 0;
                const tone = star >= 4 ? "high" : star === 3 ? "mid" : "low";
                return (
                  <div key={star} className="kk-analytics__dist-row">
                    <span className="kk-analytics__dist-star">{star}★</span>
                    <div className="kk-analytics__dist-track">
                      {/* width is data, so it is the one inline style here */}
                      <div className={`kk-analytics__dist-fill kk-analytics__dist-fill--${tone}`} style={{ width: pct + "%" }} />
                    </div>
                    <span className="kk-analytics__dist-count">{count}</span>
                  </div>
                );
              })}
            </>
          )}
        </Card>

        {/* ── Menu (all time) ── */}
        <div className="kk-analytics__two-col">
          <Card className="kk-analytics__section">
            <h3 className="kk-section-title">Top rated dishes <span className="kk-analytics__muted">all time</span></h3>
            {rankings.topRated.length === 0 ? (
              <EmptyChart>No dish reviews yet.</EmptyChart>
            ) : (
              rankings.topRated.map((d, i) => (
                <div key={d.id} className="kk-analytics__rank-row">
                  <span className="kk-analytics__rank-num">#{i + 1}</span>
                  <div className="kk-analytics__rank-main">
                    <div className="kk-analytics__rank-name">{d.name}</div>
                    <div className="kk-analytics__rank-meta">{categoryLabel(d.category)} · {taka(d.price)} · {d.calories} kcal</div>
                  </div>
                  <StarRating value={d.averageRating} count={d.totalReviews} size="sm" />
                </div>
              ))
            )}
          </Card>

          <Card className="kk-analytics__section">
            <h3 className="kk-section-title">Needs attention <span className="kk-analytics__muted">lowest rated</span></h3>
            {rankings.lowestRated.length === 0 ? (
              <EmptyChart>No dish reviews yet.</EmptyChart>
            ) : (
              rankings.lowestRated.map((d) => (
                <div key={d.id} className="kk-analytics__rank-row">
                  <div className="kk-analytics__rank-main">
                    <div className="kk-analytics__rank-name">{d.name}</div>
                    <div className="kk-analytics__rank-meta">{categoryLabel(d.category)}</div>
                  </div>
                  <StarRating value={d.averageRating} count={d.totalReviews} size="sm" />
                </div>
              ))
            )}
          </Card>
        </div>

        <div className="kk-analytics__two-col">
          <Card className="kk-analytics__section">
            <h3 className="kk-section-title">Menu by category</h3>
            <div className="kk-analytics__chips">
              {ov.categoryBreakdown.map((c) => (
                <div key={c.category} className="kk-analytics__chip">
                  <span className="kk-analytics__chip-value">{c.count}</span>
                  <span className="kk-analytics__chip-label">{c.category}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="kk-analytics__section">
            <h3 className="kk-section-title">Price distribution</h3>
            <div className="kk-analytics__chips">
              {ov.priceRanges.map((p) => (
                <div key={p.range} className="kk-analytics__chip">
                  <span className="kk-analytics__chip-value">{p.count}</span>
                  <span className="kk-analytics__chip-label">{p.range}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}

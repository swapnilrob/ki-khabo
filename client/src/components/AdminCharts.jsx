import { useEffect, useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import api from "../api/axios";
import { Card } from "./ui";
import "./AdminCharts.css";

// Admin overview charts: daily orders, revenue and new users (Dhaka days)

const RANGES = [7, 30, 90];
const AXIS_TICK = { fontSize: 11, fill: "var(--kk-text-muted)", fontFamily: "var(--kk-font-mono)" };
const taka = (n) => "৳" + Math.round(n || 0).toLocaleString("en-IN");
const dayLabel = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function ChartTooltip({ active, payload, label, money }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="kk-admin-chart__tooltip">
      <div className="kk-admin-chart__tooltip-label">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="kk-admin-chart__tooltip-row">
          <span className={`kk-admin-chart__swatch kk-admin-chart__swatch--${SECONDARY.has(p.dataKey) ? "green" : "orange"}`} aria-hidden="true" />
          {p.name}: <strong>{money ? taka(p.value) : p.value}</strong>
        </div>
      ))}
    </div>
  );
}

// Second series in each chart is drawn in green, the first in orange
const SECONDARY = new Set(["reservations", "subscriptionRevenue", "newOwners"]);

const LEGEND_STYLE = { fontSize: 12, color: "var(--kk-text-secondary)" };

export default function AdminCharts() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState({ key: null, series: [], totals: null, error: "" });

  useEffect(() => {
    let alive = true;
    api
      .get("/admin/stats/timeseries", { params: { days } })
      .then((r) => alive && setData({ key: days, series: r.data.series.map((d) => ({ ...d, label: dayLabel(d.date) })), totals: r.data.totals, error: "" }))
      .catch((err) => alive && setData({ key: days, series: [], totals: null, error: err.response?.data?.message || "Could not load charts" }));
    return () => { alive = false; };
  }, [days]);

  const loading = data.key !== days;
  const t = data.totals;
  // ~8 labels on the x axis whatever the range
  const interval = Math.max(0, Math.ceil(days / 8) - 1);

  return (
    <section className="kk-admin-charts">
      <div className="kk-admin-charts__head">
        <h3 className="kk-section-title">Activity</h3>
        <div className="kk-admin-charts__ranges">
          {RANGES.map((r) => (
            <button key={r} className={`kk-btn kk-btn--sm ${days === r ? "kk-btn--primary" : "kk-btn--secondary"}`} onClick={() => setDays(r)}>
              {r} days
            </button>
          ))}
        </div>
      </div>

      {data.error && <div className="kk-error">{data.error}</div>}

      <div className={`kk-admin-charts__grid ${loading ? "kk-admin-charts__grid--loading" : ""}`}>
        <Card className="kk-admin-chart">
          <div className="kk-admin-chart__head">
            <span className="kk-admin-chart__title">Daily orders</span>
            {t && <span className="kk-admin-chart__total">{t.orders} orders · {t.reservations} reservations</span>}
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <BarChart data={data.series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="var(--kk-border-light)" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--kk-border)" }} interval={interval} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--kk-orange-pale)" }} />
              <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
              <Bar dataKey="orders" name="Food orders" stackId="o" fill="var(--kk-orange)" />
              <Bar dataKey="reservations" name="Reservations" stackId="o" fill="var(--kk-green)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="kk-admin-chart">
          <div className="kk-admin-chart__head">
            <span className="kk-admin-chart__title">Revenue</span>
            {t && <span className="kk-admin-chart__total">{taka(t.revenue)} orders · {taka(t.subscriptionRevenue)} subscriptions</span>}
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={data.series} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <CartesianGrid stroke="var(--kk-border-light)" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--kk-border)" }} interval={interval} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} width={64} tickFormatter={taka} />
              <Tooltip content={<ChartTooltip money />} cursor={{ stroke: "var(--kk-border)" }} />
              <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
              <Line type="monotone" dataKey="revenue" name="Food orders" stroke="var(--kk-orange)" strokeWidth={2} dot={false} activeDot={{ r: 5 }} />
              <Line type="monotone" dataKey="subscriptionRevenue" name="Subscriptions" stroke="var(--kk-green)" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 5 }} />
            </LineChart>
          </ResponsiveContainer>
          <p className="kk-admin-chart__note">Food revenue counts approved and completed orders, by the day they were placed.</p>
        </Card>

        <Card className="kk-admin-chart kk-admin-chart--wide">
          <div className="kk-admin-chart__head">
            <span className="kk-admin-chart__title">New sign-ups</span>
            {t && <span className="kk-admin-chart__total">{t.newUsers} users · {t.newOwners} owners</span>}
          </div>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={data.series} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="var(--kk-border-light)" vertical={false} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: "var(--kk-border)" }} interval={interval} />
              <YAxis tick={AXIS_TICK} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--kk-orange-pale)" }} />
              <Legend wrapperStyle={LEGEND_STYLE} iconType="circle" iconSize={8} />
              <Bar dataKey="newUsers" name="Users" stackId="u" fill="var(--kk-orange)" />
              <Bar dataKey="newOwners" name="Restaurant owners" stackId="u" fill="var(--kk-green)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>
    </section>
  );
}

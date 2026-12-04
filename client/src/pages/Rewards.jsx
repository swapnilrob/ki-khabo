import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AppLayout from "../components/AppLayout";
import { Card } from "../components/ui";
import { getRewards, redeemPoints } from "../api/rewards";
import "./Rewards.css";

const ACTION_LABELS = {
  order_completed: "🛍️ Order completed",
  review_written: "📝 Review written",
  review_removed: "↩️ Review removed",
  subscription_purchased: "⭐ Premium purchased",
  subscription_renewed: "🔄 Premium renewed",
  meal_plan_completed: "📋 Weekly meal plan completed",
  points_redeemed: "🎁 Points redeemed",
};

export default function Rewards() {
  const { user, updateUser } = useAuth();

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [redeemAmount, setRedeemAmount] = useState("");
  const [redeemMsg, setRedeemMsg] = useState("");
  const [redeemErr, setRedeemErr] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    let alive = true;
    getRewards()
      .then((res) => alive && setData(res))
      .catch((err) => alive && setLoadError(err.response?.data?.message || "Could not load rewards"));
    return () => { alive = false; };
  }, [reloadKey]);

  const points = Number.parseInt(redeemAmount, 10) || 0;
  const preview = data ? Math.floor(points / data.pointsPerTaka) : 0;

  const handleRedeem = async () => {
    setRedeemErr("");
    setRedeemMsg("");
    if (points <= 0) return setRedeemErr("Enter a valid number of points");
    if (preview < 1) return setRedeemErr(`You need at least ${data.pointsPerTaka} points for ৳1`);

    setRedeeming(true);
    try {
      const res = await redeemPoints(points);
      setRedeemMsg(res.message);
      setRedeemAmount("");
      if (user) updateUser({ ...user, rewardPoints: res.remainingPoints });
      setReloadKey((k) => k + 1);
    } catch (err) {
      setRedeemErr(err.response?.data?.message || "Redemption failed");
    } finally {
      setRedeeming(false);
    }
  };

  if (loadError) {
    return (
      <AppLayout>
        <div className="kk-error">{loadError}</div>
      </AppLayout>
    );
  }

  if (!data) {
    return (
      <AppLayout>
        <p className="kk-rewards-muted">Loading rewards…</p>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Link to="/app" className="kk-btn kk-btn--ghost kk-btn--sm">← Back to Dashboard</Link>

      <h2 className="kk-page-title">Reward Points</h2>
      <p className="kk-page-subtitle">
        Earn points as a Premium member and turn them into a discount on your next subscription
      </p>

      {!data.isPremium && (
        <div className="kk-rewards-banner">
          ⭐ Points are earned by <strong>Premium members</strong>.{" "}
          <Link to="/app/subscription">Upgrade to Premium</Link> to start earning
          {data.rewardPoints > 0 ? " — you can still redeem the points you already have." : "."}
        </div>
      )}

      {/* Summary */}
      <div className="kk-rewards-summary">
        <Card className="kk-rewards-stat">
          <span className="kk-rewards-stat__value">{data.rewardPoints}</span>
          <span className="kk-rewards-stat__label">Points balance</span>
        </Card>
        <Card className="kk-rewards-stat">
          <span className="kk-rewards-stat__value">৳{data.rewardCredit}</span>
          <span className="kk-rewards-stat__label">Credit for next subscription</span>
        </Card>
        <Card className="kk-rewards-stat">
          <span className="kk-rewards-stat__value">{data.pointsPerTaka}</span>
          <span className="kk-rewards-stat__label">Points per ৳1</span>
        </Card>
      </div>

      {/* How to earn */}
      <Card className="kk-rewards-earn">
        <h3 className="kk-section-title">How to earn points</h3>
        <p className="kk-rewards-muted">Premium members earn points automatically for these actions.</p>
        <div className="kk-rewards-earn__grid">
          {data.earnRules.map((rule) => (
            <div key={rule.action} className="kk-rewards-earn__item">
              <span className="kk-rewards-earn__action">{rule.label}</span>
              <span className="kk-rewards-earn__points">
                {typeof rule.points === "number" ? `+${rule.points} pts` : rule.points}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Redeem */}
      {data.rewardPoints > 0 && (
        <Card className="kk-rewards-redeem">
          <h3 className="kk-section-title">Redeem points</h3>
          <p className="kk-rewards-muted">
            {data.pointsPerTaka} points = ৳1. The credit is taken off your next Premium purchase or renewal
            (you can redeem up to ৳{data.discountValue} right now).
          </p>

          <div className="kk-rewards-redeem__row">
            <input
              className="kk-input"
              type="number"
              min={data.pointsPerTaka}
              step={data.pointsPerTaka}
              placeholder={`Points (max ${data.rewardPoints})`}
              value={redeemAmount}
              onChange={(e) => setRedeemAmount(e.target.value)}
            />
            <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => setRedeemAmount(String(data.discountValue * data.pointsPerTaka))}>
              Max
            </button>
            <button className="kk-btn kk-btn--primary" onClick={handleRedeem} disabled={redeeming || preview < 1}>
              {redeeming ? "Redeeming…" : "Redeem"}
            </button>
          </div>

          {points > 0 && (
            <p className="kk-rewards-muted">
              = ৳{preview} credit
              {preview > 0 && points % data.pointsPerTaka !== 0 &&
                ` (uses ${preview * data.pointsPerTaka} points; the other ${points - preview * data.pointsPerTaka} stay in your balance)`}
            </p>
          )}

          {redeemMsg && <div className="kk-rewards-toast">✓ {redeemMsg}</div>}
          {redeemErr && <div className="kk-error">{redeemErr}</div>}
        </Card>
      )}

      {/* History */}
      <h3 className="kk-section-title kk-rewards-history__title">Points history</h3>
      {data.history.length === 0 ? (
        <Card className="kk-rewards-empty">No points yet — complete an order or write a review to start earning.</Card>
      ) : (
        <Card className="kk-rewards-history">
          {data.history.map((item) => (
            <div key={item._id} className="kk-rewards-history__item">
              <div>
                <strong>{ACTION_LABELS[item.action] || item.action}</strong>
                <p className="kk-rewards-history__meta">
                  {item.description} · {new Date(item.createdAt).toLocaleDateString()}
                </p>
              </div>
              <span className={item.points > 0 ? "kk-rewards-points--positive" : "kk-rewards-points--negative"}>
                {item.points > 0 ? `+${item.points}` : item.points} pts
              </span>
            </div>
          ))}
        </Card>
      )}
    </AppLayout>
  );
}

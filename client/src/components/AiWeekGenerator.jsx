import { useState } from "react";
import { generateMealPlan } from "../api/mealPlanner";
import { useAuth } from "../context/AuthContext";
import { Card, Badge } from "./ui";
import "./AiWeekGenerator.css";

// One button that fills all 7 days of a meal plan with real dishes inside
// the calorie goal, budget and diet. With `planId` it refills that plan;
// without, it creates a new one. Calls onDone(result, summaryText) when saved.

const SLOTS = ["breakfast", "lunch", "dinner", "snack"];

const SOURCE_LABEL = {
  ai: "Planned by AI",
  "ai+optimizer": "AI + optimizer",
  optimizer: "Smart optimizer",
};

const describeGeneration = (res) => {
  const s = res.summary;
  const parts = [
    `${SOURCE_LABEL[s.source] || "Planned"}: 7 days filled`,
    `${s.daysOnTarget}/7 days on target`,
    `avg ${s.avgCalories} kcal${s.avgCost ? ` · ৳${s.avgCost}` : ""} a day`,
  ];
  if (s.daysOnTarget < 7) parts.push("a bigger budget or more meals gets closer to your calories");
  if (res.pointsAwarded) parts.push(`+${res.pointsAwarded} reward points 🎁`);
  return parts.join(" · ");
};

export default function AiWeekGenerator({ planId, defaults = {}, onDone, onCancel }) {
  const { user } = useAuth();
  const [calories, setCalories] = useState(defaults.dailyCalorieTarget || user?.dailyCalorieGoal || 2000);
  const [budget, setBudget] = useState(defaults.budgetPerDay ?? 1000);
  const [slots, setSlots] = useState(SLOTS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const diet = user?.dietaryPreferences || [];
  const allergies = user?.allergies || [];

  const toggleSlot = (slot) =>
    setSlots((prev) => (prev.includes(slot) ? prev.filter((s) => s !== slot) : SLOTS.filter((s) => s === slot || prev.includes(s))));

  const run = async () => {
    if (planId && !window.confirm("Replace every meal in this plan with a new AI week?")) return;
    setBusy(true);
    setError("");
    try {
      const res = await generateMealPlan({
        planId,
        dailyCalorieTarget: Number(calories),
        budgetPerDay: Number(budget) || 0,
        slots,
      });
      onDone?.(res, describeGeneration(res));
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't plan the week — try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="kk-ai-week">
      <div className="kk-ai-week__head">
        <span className="kk-ai-week__spark" aria-hidden="true">✨</span>
        <div>
          <h3 className="kk-ai-week__title">{planId ? "Refill this week with AI" : "Generate my week with AI"}</h3>
          <p className="kk-ai-week__sub">
            All 7 days from real dishes, inside your calories and budget. A full week earns the meal-plan reward points (Premium).
          </p>
        </div>
      </div>

      <div className="kk-ai-week__grid">
        <div className="kk-input-group">
          <label htmlFor="kk-ai-week-kcal">Calories per day</label>
          <input id="kk-ai-week-kcal" className="kk-input" type="number" min="500" max="10000" step="50" value={calories} onChange={(e) => setCalories(e.target.value)} />
        </div>
        <div className="kk-input-group">
          <label htmlFor="kk-ai-week-budget">Budget per day (৳, 0 = no limit)</label>
          <input id="kk-ai-week-budget" className="kk-input" type="number" min="0" step="50" value={budget} onChange={(e) => setBudget(e.target.value)} />
        </div>
      </div>

      <div className="kk-ai-week__slots" role="group" aria-label="Meals to plan">
        {SLOTS.map((s) => (
          <button
            key={s}
            className={`kk-btn kk-btn--sm ${slots.includes(s) ? "kk-btn--primary" : "kk-btn--outline"}`}
            aria-pressed={slots.includes(s)}
            onClick={() => toggleSlot(s)}
          >
            {s}
          </button>
        ))}
      </div>

      <p className="kk-ai-week__diet">
        {diet.length ? <>Diet: {diet.map((d) => <Badge key={d} variant="success">{d}</Badge>)}</> : "No diet set"}
        {allergies.length > 0 && <> · Avoiding: {allergies.map((a) => <Badge key={a} variant="spicy">{a}</Badge>)}</>}
      </p>

      {error && <div className="kk-error">{error}</div>}

      <div className="kk-ai-week__actions">
        <button className="kk-btn kk-btn--primary" onClick={run} disabled={busy || !slots.length}>
          {busy ? "Planning your week…" : planId ? "✨ Refill week" : "✨ Generate week"}
        </button>
        {onCancel && <button className="kk-btn kk-btn--ghost" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
    </Card>
  );
}

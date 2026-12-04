import { Link } from "react-router-dom";
import "./DietaryNote.css";

/**
 * Shows how a dish fits the logged-in user's dietary settings (M1-3).
 * Dishes are never hidden — clashes are flagged here instead.
 *
 *   <DietaryNote dietary={dish.dietary} />            full note
 *   <DietaryNote dietary={dish.dietary} compact />     one-line chips
 *
 * `dietary` comes from the API: { fits, allergens[], missingPreferences[] }
 * or null for guests / users without settings.
 */
export default function DietaryNote({ dietary, compact = false }) {
  if (!dietary) return null;

  if (dietary.fits) {
    return compact ? null : <span className="kk-diet-note kk-diet-note--ok">✓ Fits your dietary settings</span>;
  }

  return (
    <div className={`kk-diet-note__wrap ${compact ? "kk-diet-note__wrap--compact" : ""}`}>
      {dietary.allergens.length > 0 && (
        <span className="kk-diet-note kk-diet-note--danger">
          ⚠ Contains {dietary.allergens.join(", ")} — on your allergy list
        </span>
      )}
      {dietary.missingPreferences.length > 0 && (
        <span className="kk-diet-note kk-diet-note--warn">
          Not marked {dietary.missingPreferences.join(" / ")}
        </span>
      )}
      {!compact && (
        <Link to="/app/preferences" className="kk-diet-note__link">Dietary settings</Link>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchMyMenu, createDish, updateDish, deleteDish } from "../api/dishes";
import AppLayout from "../components/AppLayout";
import { Card, Badge } from "../components/ui";
import ImageUpload from "../components/ImageUpload";
import { mediaUrl } from "../utils/media";
import "./OwnerMenu.css";

const CATEGORIES = ["appetizer", "main", "dessert", "beverage", "side", "combo"];
const DIET_TAGS = [
  "vegan", "vegetarian", "halal", "keto", "gluten-free",
  "dairy-free", "nut-free", "low-carb", "high-protein",
];
const ALLERGENS = ["nuts", "dairy", "shellfish", "eggs", "soy", "gluten", "fish", "sesame"];
const NUTRIENTS = [
  ["calories", "kcal"], ["protein", "g"], ["carbohydrates", "g"], ["fat", "g"],
  ["sugar", "g"], ["sodium", "mg"], ["fiber", "g"],
];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const emptyForm = {
  name: "", description: "", price: "", category: "main", imageUrl: "",
  dietaryTags: [], allergens: [],
  nutrition: { calories: "", protein: "", carbohydrates: "", fat: "", sugar: "", sodium: "", fiber: "" },
};

export default function OwnerMenu() {
  const [dishes, setDishes] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = () =>
    fetchMyMenu()
      .then((res) => setDishes(res.dishes))
      .catch((err) => setError(err.response?.data?.message || "Could not load your menu"))
      .finally(() => setLoading(false));

  useEffect(() => { load(); }, []);

  const change = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const changeNutrition = (e) =>
    setForm({ ...form, nutrition: { ...form.nutrition, [e.target.name]: e.target.value } });

  const toggleInList = (field, value) =>
    setForm((f) => ({
      ...f,
      [field]: f[field].includes(value)
        ? f[field].filter((x) => x !== value)
        : [...f[field], value],
    }));

  const reset = () => {
    setForm(emptyForm);
    setEditingId(null);
    setError("");
  };

  const startEdit = (d) => {
    setEditingId(d.id);
    setError("");
    setMsg("");
    setForm({
      name: d.name,
      description: d.description || "",
      price: d.price,
      category: d.category,
      imageUrl: d.imageUrl || "",
      dietaryTags: d.dietaryTags || [],
      allergens: d.allergens || [],
      nutrition: NUTRIENTS.reduce(
        (acc, [k]) => ({ ...acc, [k]: d.nutrition?.[k] ?? "" }), {}
      ),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // No <form> tag (project rule) — the button calls this directly
  const submit = async () => {
    setError("");
    setMsg("");

    if (!form.name.trim() || form.price === "") {
      setError("Dish name and price are required");
      return;
    }

    setBusy(true);

    // Blank number inputs become 0, not empty strings
    const payload = {
      ...form,
      name: form.name.trim(),
      price: Number(form.price),
      nutrition: NUTRIENTS.reduce(
        (acc, [k]) => ({ ...acc, [k]: Number(form.nutrition[k]) || 0 }), {}
      ),
    };

    try {
      if (editingId) {
        await updateDish(editingId, payload);
        setMsg("Dish updated.");
      } else {
        await createDish(payload);
        setMsg("Dish added.");
      }
      reset();
      load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not save the dish");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d) => {
    if (!window.confirm(`Remove "${d.name}" from your menu?`)) return;
    try {
      await deleteDish(d.id);
      setMsg("Dish removed.");
      if (editingId === d.id) reset();
      load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove the dish");
    }
  };

  const toggleAvailable = async (d) => {
    try {
      await updateDish(d.id, { isAvailable: !d.isAvailable });
      load();
    } catch (err) {
      setError(err.response?.data?.message || "Could not update availability");
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <p className="kk-owner-menu__loading">Loading…</p>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <Link to="/owner" className="kk-btn kk-btn--ghost kk-btn--sm kk-owner-menu__back">← Owner dashboard</Link>
      <h2 className="kk-page-title">Manage Menu</h2>
      <p className="kk-page-subtitle">Add, edit or hide dishes and keep their nutrition info up to date.</p>

      {error && <div className="kk-error">{error}</div>}
      {msg && <div className="kk-owner-menu__toast">{msg}</div>}

      {/* ── Add / edit ── */}
      <Card className="kk-owner-menu__form">
        <h3 className="kk-section-title">{editingId ? "Edit dish" : "Add a new dish"}</h3>

        <div className="kk-input-group">
          <label>Dish name</label>
          <input className="kk-input" name="name" placeholder="e.g. Kacchi Biryani" value={form.name} onChange={change} />
        </div>

        <div className="kk-input-group">
          <label>Dish picture</label>
          <ImageUpload
            kind="dish"
            shape="wide"
            label="Picture"
            emptyText="Add a photo — dishes with pictures get noticed"
            value={form.imageUrl}
            onChange={(url) => setForm((f) => ({ ...f, imageUrl: url }))}
          />
        </div>

        <div className="kk-input-group">
          <label>Description</label>
          <textarea className="kk-input" name="description" rows={2} placeholder="Short description" value={form.description} onChange={change} />
        </div>

        <div className="kk-owner-menu__row">
          <div className="kk-input-group">
            <label>Price (৳)</label>
            <input className="kk-input" name="price" type="number" min="0" step="1" placeholder="0" value={form.price} onChange={change} />
          </div>
          <div className="kk-input-group">
            <label>Category</label>
            <select className="kk-input" name="category" value={form.category} onChange={change}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{cap(c)}</option>)}
            </select>
          </div>
        </div>

        <div className="kk-owner-menu__label">Dietary tags</div>
        <div className="kk-owner-menu__chips">
          {DIET_TAGS.map((t) => (
            <button
              key={t}
              type="button"
              className={`kk-chip ${form.dietaryTags.includes(t) ? "kk-chip--diet" : ""}`}
              onClick={() => toggleInList("dietaryTags", t)}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="kk-owner-menu__label">Allergens</div>
        <div className="kk-owner-menu__chips">
          {ALLERGENS.map((a) => (
            <button
              key={a}
              type="button"
              className={`kk-chip ${form.allergens.includes(a) ? "kk-chip--allergen" : ""}`}
              onClick={() => toggleInList("allergens", a)}
            >
              {a}
            </button>
          ))}
        </div>

        <div className="kk-owner-menu__label">Nutrition (per serving)</div>
        <div className="kk-owner-menu__nutrition">
          {NUTRIENTS.map(([k, unit]) => (
            <div key={k} className="kk-input-group">
              <label>{cap(k)} <span className="kk-owner-menu__unit">{unit}</span></label>
              <input className="kk-input" name={k} type="number" min="0" placeholder="0" value={form.nutrition[k]} onChange={changeNutrition} />
            </div>
          ))}
        </div>

        <div className="kk-owner-menu__actions">
          <button className="kk-btn kk-btn--primary" onClick={submit} disabled={busy}>
            {busy ? "Saving…" : editingId ? "Save changes" : "Add dish"}
          </button>
          {editingId && (
            <button className="kk-btn kk-btn--ghost" onClick={reset}>Cancel</button>
          )}
        </div>
      </Card>

      {/* ── Existing menu ── */}
      <h3 className="kk-section-title">
        Your dishes <span className="kk-owner-menu__count">{dishes.length}</span>
      </h3>

      {dishes.length === 0 && (
        <Card className="kk-owner-menu__empty">No dishes yet. Add your first one above.</Card>
      )}

      <div className="kk-owner-menu__list">
        {dishes.map((d) => (
          <Card key={d.id} className={`kk-owner-dish ${!d.isAvailable ? "kk-owner-dish--hidden" : ""}`}>
            {d.imageUrl ? (
              <img className="kk-owner-dish__img" src={mediaUrl(d.imageUrl)} alt={d.name} loading="lazy" />
            ) : (
              <button className="kk-owner-dish__noimg" onClick={() => startEdit(d)}>📷 Add a picture</button>
            )}
            <div className="kk-owner-dish__top">
              <div>
                <div className="kk-owner-dish__name">
                  {d.name}
                  {!d.isAvailable && <Badge variant="neutral">Hidden</Badge>}
                  {d.nutritionVerified && <Badge variant="info">Verified</Badge>}
                </div>
                <div className="kk-owner-dish__meta">
                  {cap(d.category)} · {d.nutrition?.calories ?? 0} kcal
                </div>
              </div>
              <span className="kk-owner-dish__price">৳{d.price}</span>
            </div>

            {d.description && <p className="kk-owner-dish__desc">{d.description}</p>}

            {(d.dietaryTags?.length > 0 || d.allergens?.length > 0) && (
              <div className="kk-owner-dish__tags">
                {d.dietaryTags?.map((t) => <Badge key={t} variant="success">{t}</Badge>)}
                {d.allergens?.map((a) => <Badge key={a} variant="danger">{a}</Badge>)}
              </div>
            )}

            <div className="kk-owner-dish__actions">
              <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => startEdit(d)}>Edit</button>
              <button className="kk-btn kk-btn--outline kk-btn--sm" onClick={() => toggleAvailable(d)}>
                {d.isAvailable ? "Hide" : "Show"}
              </button>
              <button className="kk-btn kk-btn--danger kk-btn--sm" onClick={() => remove(d)}>Delete</button>
            </div>
          </Card>
        ))}
      </div>
    </AppLayout>
  );
}

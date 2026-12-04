import { useEffect, useRef, useState } from "react";
import { getMyCollections, saveDish, unsaveDish, apiError } from "../../api/community";
import "./Social.css";

/**
 * Save a dish into one or more personal collections.
 *
 *   <SaveDishButton dishId={id} entries={[{ id, collectionName }]}
 *                   onChange={(nextEntries) => …} />
 *
 * `entries` are this dish's existing saves (from GET /saved-dishes/ids),
 * owned by the parent so every card on the page stays in sync.
 */
export default function SaveDishButton({ dishId, entries = [], onChange }) {
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState(["Favorites"]);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const wrapRef = useRef(null);

  const saved = entries.length > 0;
  const savedIn = new Map(entries.map((e) => [e.collectionName, e.id]));

  // Close the popover on an outside click
  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const openPopover = () => {
    setError("");
    setOpen(!open);
    if (open) return;
    getMyCollections()
      .then((d) => {
        const names = d.collections.map((c) => c.collectionName);
        setCollections(names.includes("Favorites") ? names : ["Favorites", ...names]);
      })
      .catch(() => {});
  };

  const toggle = async (name) => {
    setBusy(true);
    setError("");
    try {
      if (savedIn.has(name)) {
        await unsaveDish(savedIn.get(name));
        onChange?.(entries.filter((e) => e.collectionName !== name));
      } else {
        const d = await saveDish(dishId, name);
        onChange?.([...entries, { id: d.saved.id, dish: dishId, collectionName: d.saved.collectionName }]);
        if (!collections.includes(name)) setCollections((c) => [...c, name]);
      }
    } catch (err) {
      setError(apiError(err, "Could not update saved dish"));
    } finally {
      setBusy(false);
    }
  };

  const addNew = async () => {
    const name = newName.trim();
    if (!name) return;
    await toggle(name);
    setNewName("");
  };

  return (
    <div className="kk-save-dish" ref={wrapRef}>
      <button
        className={`kk-btn kk-btn--sm ${saved ? "kk-btn--secondary" : "kk-btn--outline"}`}
        onClick={openPopover}
        aria-expanded={open}
      >
        {saved ? "♥ Saved" : "♡ Save"}
      </button>

      {open && (
        <div className="kk-save-dish__pop" role="dialog" aria-label="Save to collection">
          <p className="kk-save-dish__title">Save to collection</p>
          {collections.map((name) => (
            <button key={name} className="kk-save-dish__option" onClick={() => toggle(name)} disabled={busy}>
              <span className="kk-save-dish__check">{savedIn.has(name) ? "✓" : ""}</span>
              {name}
            </button>
          ))}

          <div className="kk-save-dish__new">
            <input
              className="kk-input"
              placeholder="New collection"
              maxLength={60}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addNew()}
            />
            <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={addNew} disabled={busy || !newName.trim()}>
              Add
            </button>
          </div>
          {error && <p className="kk-social-error">{error}</p>}
        </div>
      )}
    </div>
  );
}

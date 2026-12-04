import { useRef, useState } from "react";
import { uploadImage, mediaUrl } from "../utils/media";
import "./ImageUpload.css";

/**
 * Pick → shrink → upload one picture, with a preview.
 *
 *   <ImageUpload kind="dish" value={url} onChange={setUrl} shape="wide|square|round" />
 *
 * `value` is the stored URL ("" = none). onChange gets the new URL, or ""
 * when the picture is removed. Saving it onto the dish/profile/etc. is up
 * to the parent.
 */
export default function ImageUpload({ kind, value, onChange, shape = "wide", label = "Picture", emptyText = "No picture yet", disabled = false }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // choosing the same file again still fires onChange
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await uploadImage(file, kind));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`kk-image-upload kk-image-upload--${shape}`}>
      <div className="kk-image-upload__preview">
        {value ? <img src={mediaUrl(value)} alt={label} /> : <span className="kk-image-upload__empty">{busy ? "Uploading…" : emptyText}</span>}
        {busy && value && <span className="kk-image-upload__busy">Uploading…</span>}
      </div>
      <div className="kk-image-upload__actions">
        <input ref={input} type="file" accept="image/*" hidden onChange={pick} disabled={disabled || busy} />
        <button type="button" className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => input.current?.click()} disabled={disabled || busy}>
          {busy ? "Uploading…" : value ? "Change" : `Upload ${label.toLowerCase()}`}
        </button>
        {value && !busy && (
          <button type="button" className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => onChange("")} disabled={disabled}>
            Remove
          </button>
        )}
      </div>
      {error && <div className="kk-error kk-image-upload__error">{error}</div>}
    </div>
  );
}

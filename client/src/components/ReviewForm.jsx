import { useRef, useState } from "react";
import StarRating from "./StarRating";
import { createReview } from "../api/reviews";
import { uploadImage, mediaUrl } from "../utils/media";
import "./Reviews.css";

const MAX_PHOTOS = 3;

/**
 * ReviewForm — submit a dish OR restaurant review, with up to 3 photos.
 *
 * Props:
 *   restaurantId  string   required — the venue being reviewed
 *   targetType    string   "dish" | "restaurant"  (default "restaurant")
 *   dishId        string   required when targetType === "dish"
 *   onSubmitted   fn       called with the new review after a successful post
 */
export default function ReviewForm({ restaurantId, targetType = "restaurant", dishId = null, onSubmitted }) {
  const file = useRef(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const addPhotos = async (e) => {
    const files = [...(e.target.files || [])].slice(0, MAX_PHOTOS - photos.length);
    e.target.value = "";
    if (!files.length) return;
    setUploading(true);
    setError("");
    try {
      for (const f of files) {
        const url = await uploadImage(f, "review");
        setPhotos((prev) => (prev.length < MAX_PHOTOS ? [...prev, url] : prev));
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Photo upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async () => {
    setError("");
    // Client-side guard: a rating is mandatory (mirrors the server rule)
    if (rating < 1) {
      setError("Please select a star rating first.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = { restaurant: restaurantId, targetType, rating, comment: comment.trim(), photos };
      if (targetType === "dish") payload.dish = dishId;

      const data = await createReview(payload);
      setRating(0);
      setComment("");
      setPhotos([]);
      onSubmitted?.(data.review);
    } catch (err) {
      // Show the server's real message (e.g. "You can only review a dish you have purchased")
      setError(err.response?.data?.message || "Could not submit your review.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="kk-review-form">
      <h4 className="kk-review-form__title">{targetType === "dish" ? "Rate this dish" : "Rate your experience"}</h4>

      <StarRating value={rating} onChange={setRating} editable size={28} />

      <textarea
        className="kk-input kk-review-form__text"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder={targetType === "dish" ? "How was the taste, portion, and value?" : "Tell others about the ambience and overall experience…"}
        rows={3}
        maxLength={1000}
      />

      <div className="kk-review-form__photos">
        {photos.map((p) => (
          <div key={p} className="kk-review-form__thumb">
            <img src={mediaUrl(p)} alt="Your review photo" />
            <button onClick={() => setPhotos((prev) => prev.filter((x) => x !== p))} aria-label="Remove photo">✕</button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <>
            <input ref={file} type="file" accept="image/*" multiple hidden onChange={addPhotos} />
            <button className="kk-review-form__add" onClick={() => file.current?.click()} disabled={uploading}>
              {uploading ? "Uploading…" : `📷 Add photo${photos.length ? "" : "s"}`}
              <small>{photos.length}/{MAX_PHOTOS}</small>
            </button>
          </>
        )}
      </div>

      {error && <div className="kk-error">{error}</div>}

      <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={handleSubmit} disabled={submitting || uploading}>
        {submitting ? "Submitting…" : "Submit review"}
      </button>
    </div>
  );
}

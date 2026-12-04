import StarRating from "./StarRating";
import Avatar from "./social/Avatar";
import PhotoStrip from "./PhotoStrip";
import "./Reviews.css";

/**
 * ReviewList — displays reviews (with photos) + an aggregate header.
 *
 * Props:
 *   reviews   array    the review objects to render
 *   average   number   optional — aggregate average to show in the header
 *   count     number   optional — how many reviews the average is based on
 *   title     string   optional header label (default "Reviews")
 */
export default function ReviewList({ reviews = [], average, count, title = "Reviews" }) {
  return (
    <div className="kk-review-list">
      <div className="kk-review-list__head">
        <h3 className="kk-section-title">{title}</h3>
        {average != null && (
          <span className="kk-review-list__avg">
            <StarRating value={average} size={18} />
            <strong>{Number(average).toFixed(1)}</strong>
            <span className="kk-review-list__muted">({count ?? reviews.length})</span>
          </span>
        )}
      </div>

      {reviews.length === 0 ? (
        <p className="kk-review-list__muted">No reviews yet. Be the first to review!</p>
      ) : (
        reviews.map((r) => (
          <div key={r.id} className="kk-review-list__item">
            <div className="kk-review-list__meta">
              <Avatar name={r.user?.name || "?"} src={r.user?.avatarUrl} userId={r.user?.id} size="sm" />
              <strong>{r.user?.name || "Anonymous"}</strong>
              <StarRating value={r.rating} size={15} />
              <span className="kk-review-list__date">{new Date(r.createdAt).toLocaleDateString()}</span>
            </div>

            {r.comment && <p className="kk-review-list__comment">{r.comment}</p>}
            <PhotoStrip photos={r.photos} alt={`Photo from ${r.user?.name || "a reviewer"}`} />

            {/* Owner's public reply, if present */}
            {r.ownerResponse && (
              <div className="kk-review-list__reply">
                <span className="kk-review-list__reply-label">Owner's response</span>
                <p>{r.ownerResponse.text}</p>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

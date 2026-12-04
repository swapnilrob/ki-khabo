import { Link } from "react-router-dom";
import { StarRating } from "../ui";
import SocialBar from "./SocialBar";
import PhotoStrip from "../PhotoStrip";
import "./Social.css";

/**
 * Body of a review in the feed / on a profile: stars, dish, text, owner
 * reply, restaurant link and the like/comment bar.
 */
export default function ReviewPost({ review }) {
  return (
    <div className="kk-review-post">
      <div className="kk-review-post__top">
        <StarRating value={review.rating} size="sm" />
        {review.targetType === "dish" && review.dish?.name && (
          <span className="kk-review-post__dish">{review.dish.name}</span>
        )}
        {review.targetType === "restaurant" && <span className="kk-person__meta">ambience &amp; experience</span>}
      </div>

      {review.comment && <p className="kk-review-post__comment">{review.comment}</p>}
      <PhotoStrip photos={review.photos} alt="Review photo" />

      {review.ownerResponse && (
        <div className="kk-review-post__reply">
          <strong>Restaurant replied:</strong> {review.ownerResponse}
        </div>
      )}

      {review.restaurant && (
        <Link to={`/restaurant/${review.restaurant.id}`} className="kk-review-post__link">
          {review.restaurant.businessName}
          {review.restaurant.city ? ` · ${review.restaurant.city}` : ""} →
        </Link>
      )}

      <SocialBar
        targetType="review"
        targetId={review.id}
        likeCount={review.likeCount}
        commentCount={review.commentCount}
        likedByMe={review.likedByMe}
      />
    </div>
  );
}

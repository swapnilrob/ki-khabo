import { mediaUrl } from "../utils/media";
import "./RestaurantCover.css";

// A restaurant's featured picture, or a calm placeholder with its initial so
// cards in a grid keep the same shape. variant: "card" | "banner"
export default function RestaurantCover({ src, name = "", variant = "card" }) {
  return (
    <div className={`kk-rcover kk-rcover--${variant}`}>
      {src ? (
        <img src={mediaUrl(src)} alt={name} loading={variant === "banner" ? "eager" : "lazy"} />
      ) : (
        <span className="kk-rcover__placeholder" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "🍽"}</span>
      )}
    </div>
  );
}

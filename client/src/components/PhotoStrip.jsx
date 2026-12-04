import { mediaUrl } from "../utils/media";
import "./PhotoStrip.css";

// A row of photo thumbnails (review photos). Each opens full size in a new tab.
export default function PhotoStrip({ photos = [], alt = "Photo" }) {
  if (!photos.length) return null;
  return (
    <div className="kk-photo-strip">
      {photos.map((p, i) => (
        <a key={p} href={mediaUrl(p)} target="_blank" rel="noreferrer" className="kk-photo-strip__item">
          <img src={mediaUrl(p)} alt={`${alt} ${i + 1}`} loading="lazy" />
        </a>
      ))}
    </div>
  );
}

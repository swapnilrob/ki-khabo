import { Link } from "react-router-dom";
import { mediaUrl } from "../../utils/media";
import "./Social.css";

/**
 * Profile picture, or the name's initial when there isn't one. Links to the
 * user's profile when `userId` is given.
 *
 *   <Avatar name="Rahim" src={user.avatarUrl} userId="..." size="sm|md|lg" />
 */
export default function Avatar({ name = "?", src, userId, size = "md" }) {
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const cls = `kk-avatar kk-avatar--${size}${src ? " kk-avatar--photo" : ""}`;
  const face = src ? <img src={mediaUrl(src)} alt="" loading="lazy" /> : letter;

  return userId ? (
    <Link to={`/users/${userId}`} className={cls} aria-label={`${name}'s profile`}>
      {face}
    </Link>
  ) : (
    <span className={cls} aria-hidden="true">{face}</span>
  );
}

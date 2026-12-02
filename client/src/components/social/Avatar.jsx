import { Link } from "react-router-dom";
import "./Social.css";

/**
 * Initial-letter avatar. Links to the user's profile when `userId` is given.
 *
 *   <Avatar name="Swapnil" userId="..." size="sm|md|lg" />
 */
export default function Avatar({ name = "?", userId, size = "md" }) {
  const letter = (name || "?").trim().charAt(0).toUpperCase() || "?";
  const cls = `kk-avatar kk-avatar--${size}`;

  return userId ? (
    <Link to={`/users/${userId}`} className={cls} aria-label={`${name}'s profile`}>
      {letter}
    </Link>
  ) : (
    <span className={cls} aria-hidden="true">{letter}</span>
  );
}

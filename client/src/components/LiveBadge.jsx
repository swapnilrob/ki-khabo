import "./LiveBadge.css";

// Small "● Live" pill shown while the Socket.io connection is up
export default function LiveBadge({ on }) {
  return (
    <span className={`kk-live-badge ${on ? "kk-live-badge--on" : ""}`} title={on ? "Updates arrive instantly" : "Reconnecting — refresh to see the latest"}>
      <span className="kk-live-badge__dot" aria-hidden="true" />
      {on ? "Live" : "Offline"}
    </span>
  );
}

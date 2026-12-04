import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { fetchNotifications, markAsRead, markAllAsRead } from "../api/notifications";
import { useSocketEvent } from "../realtime/socket";
import "./NotificationBell.css";

export default function NotificationBell() {
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  // "Now" for the "5m ago" labels, refreshed with every poll (rendering
  // must not call Date.now() directly)
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef(null);
  const navigate = useNavigate();

  const load = () => {
    fetchNotifications()
      .then((res) => { setNotifications(res.notifications || []); setUnread(res.unreadCount || 0); setNow(Date.now()); })
      .catch(() => {});
  };

  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);

  // Live: a new notification arrives over the socket the moment it's created
  useSocketEvent("notification:new", (n) => {
    if (!n?._id) return;
    setNotifications((prev) => (prev.some((x) => x._id === n._id) ? prev : [n, ...prev]));
    setUnread((u) => u + 1);
    setNow(Date.now());
  });

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // A failed "mark as read" must not stop the user from following the link
  const handleClick = async (n) => {
    if (!n.isRead) {
      try { await markAsRead(n._id); } catch { /* ignore — it stays unread */ }
      load();
    }
    setOpen(false);
    if (n.link) navigate(n.link);
  };

  const handleMarkAll = async () => {
    try { await markAllAsRead(); } catch { /* ignore */ }
    load();
  };

  const timeAgo = (date) => {
    const s = Math.max(0, Math.floor((now - new Date(date)) / 1000));
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    return Math.floor(s / 86400) + "d ago";
  };

  return (
    <div className="notif-wrap" ref={ref}>
      <button className="notif-bell" onClick={() => setOpen(!open)} aria-label="Notifications">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && <span className="notif-badge">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="notif-dropdown">
          <div className="notif-header">
            <span className="notif-title">Notifications</span>
            {unread > 0 && (
              <button className="notif-mark-all" onClick={handleMarkAll}>Mark all read</button>
            )}
          </div>

          <div className="notif-list">
            {notifications.length === 0 && (
              <div className="notif-empty">No notifications yet</div>
            )}
            {notifications.map((n) => (
              <div
                key={n._id}
                className={"notif-item" + (n.isRead ? "" : " notif-item--unread")}
                onClick={() => handleClick(n)}
              >
                <div className="notif-item__title">{n.title}</div>
                <div className="notif-item__msg">{n.message}</div>
                <div className="notif-item__time">{timeAgo(n.createdAt)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
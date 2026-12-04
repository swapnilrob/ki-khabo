import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { updateProfile } from "../api/auth";
import { Card } from "./ui";
import ImageUpload from "./ImageUpload";
import "./AccountSections.css";

// Profile picture, password change and account deletion — shared by
// Profile & Preferences (food-seekers) and Account settings (everyone).

export function ProfilePhotoCard() {
  const { user, updateUser } = useAuth();
  const [msg, setMsg] = useState({ text: "", type: "" });

  const save = async (avatarUrl) => {
    setMsg({ text: "", type: "" });
    try {
      const { user: updated } = await updateProfile({ avatarUrl });
      updateUser(updated);
      setMsg({ text: avatarUrl ? "Profile picture updated." : "Profile picture removed.", type: "ok" });
    } catch (err) {
      setMsg({ text: err.response?.data?.message || "Could not save your picture", type: "error" });
    }
  };

  return (
    <Card className="kk-account-card">
      <h3 className="kk-section-title">Profile picture</h3>
      <p className="kk-account-card__hint">Shown on your profile, posts, reviews and comments.</p>
      <ImageUpload kind="avatar" shape="round" label="Photo" emptyText={user?.name?.charAt(0).toUpperCase() || "?"} value={user?.avatarUrl || ""} onChange={save} />
      {msg.text && <div className={msg.type === "error" ? "kk-error" : "kk-account-card__ok"}>{msg.text}</div>}
    </Card>
  );
}

export function ChangePasswordCard() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: "", type: "" });

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setMsg({ text: "", type: "" });
    if (!form.current) return setMsg({ text: "Enter your current password", type: "error" });
    if (form.next.length < 6) return setMsg({ text: "New password must be at least 6 characters", type: "error" });
    if (form.next !== form.confirm) return setMsg({ text: "The new passwords don't match", type: "error" });
    if (form.next === form.current) return setMsg({ text: "Choose a password different from the current one", type: "error" });
    setBusy(true);
    try {
      await changePassword(form.current, form.next);
      setForm({ current: "", next: "", confirm: "" });
      setMsg({ text: "Password changed. Other devices have been signed out.", type: "ok" });
    } catch (err) {
      setMsg({ text: err.response?.data?.message || "Could not change your password", type: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="kk-account-card">
      <h3 className="kk-section-title">Change password</h3>
      <div className="kk-account-card__grid">
        <div className="kk-input-group">
          <label htmlFor="kk-pw-current">Current password</label>
          <input id="kk-pw-current" type="password" className="kk-input" autoComplete="current-password" value={form.current} onChange={set("current")} />
        </div>
        <div className="kk-input-group">
          <label htmlFor="kk-pw-new">New password</label>
          <input id="kk-pw-new" type="password" className="kk-input" autoComplete="new-password" placeholder="At least 6 characters" value={form.next} onChange={set("next")} />
        </div>
        <div className="kk-input-group">
          <label htmlFor="kk-pw-confirm">Confirm new password</label>
          <input id="kk-pw-confirm" type="password" className="kk-input" autoComplete="new-password" value={form.confirm} onChange={set("confirm")} onKeyDown={(e) => e.key === "Enter" && submit()} />
        </div>
      </div>
      {msg.text && <div className={msg.type === "error" ? "kk-error" : "kk-account-card__ok"}>{msg.text}</div>}
      <button className="kk-btn kk-btn--primary kk-btn--sm" onClick={submit} disabled={busy}>
        {busy ? "Saving…" : "Change password"}
      </button>
    </Card>
  );
}

export function DeleteAccountCard() {
  const { user, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (user?.role !== "user") {
    return (
      <Card className="kk-account-card kk-account-card--danger">
        <h3 className="kk-section-title">Delete account</h3>
        <p className="kk-account-card__hint">
          {user?.role === "owner"
            ? "Restaurant accounts are closed by an admin, so orders, reviews and your menu are handled properly. Contact the Ki Khabo team to close yours."
            : "Admin accounts can't be deleted from here."}
        </p>
      </Card>
    );
  }

  const submit = async () => {
    setError("");
    if (confirmText !== "DELETE") return setError('Type DELETE in capitals to confirm');
    if (!password) return setError("Enter your password");
    setBusy(true);
    try {
      await deleteAccount(password);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete your account");
      setBusy(false);
    }
  };

  return (
    <Card className="kk-account-card kk-account-card--danger">
      <h3 className="kk-section-title">Delete account</h3>
      <p className="kk-account-card__hint">
        Permanently deletes your profile, posts, reviews, photos, lists, meal plans, follows and reward points. This can't be undone.
        Orders you've completed stay in the restaurant's records; orders still pending are cancelled.
      </p>
      {!open ? (
        <button className="kk-btn kk-btn--outline kk-btn--sm kk-account-card__danger-btn" onClick={() => setOpen(true)}>
          Delete my account…
        </button>
      ) : (
        <>
          <div className="kk-account-card__grid">
            <div className="kk-input-group">
              <label htmlFor="kk-del-pw">Your password</label>
              <input id="kk-del-pw" type="password" className="kk-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="kk-input-group">
              <label htmlFor="kk-del-confirm">Type DELETE to confirm</label>
              <input id="kk-del-confirm" className="kk-input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </div>
          </div>
          {error && <div className="kk-error">{error}</div>}
          <div className="kk-account-card__actions">
            <button className="kk-btn kk-btn--danger kk-btn--sm" onClick={submit} disabled={busy}>
              {busy ? "Deleting…" : "Permanently delete account"}
            </button>
            <button className="kk-btn kk-btn--ghost kk-btn--sm" onClick={() => { setOpen(false); setError(""); }} disabled={busy}>
              Cancel
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

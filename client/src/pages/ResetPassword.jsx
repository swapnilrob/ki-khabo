import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import Navbar from "../components/Navbar";
import { useAuth } from "../context/AuthContext";
import "../components/AuthStyles.css";

export default function ResetPassword() {
  const { token } = useParams();
  const { resetPassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    if (password.length < 6) return setError("Password must be at least 6 characters");
    if (password !== confirm) return setError("The two passwords don't match");
    setBusy(true);
    try {
      await resetPassword(token, password);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Could not reset your password");
      setBusy(false);
    }
  };

  return (
    <div className="kk-app">
      <Navbar />
      <div className="kk-auth-page">
        <div className="kk-auth-card">
          <h2>Choose a new password</h2>
          <p className="kk-auth-subtitle">You'll be logged in straight away. Other devices will be signed out.</p>

          {error && (
            <div className="kk-error">
              {error}
              {/expired|invalid/i.test(error) && <> — <Link to="/forgot-password">get a new link</Link></>}
            </div>
          )}

          <div className="kk-input-group">
            <label htmlFor="password">New password</label>
            <input id="password" type="password" className="kk-input" autoComplete="new-password" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div className="kk-input-group">
            <label htmlFor="confirm">Confirm new password</label>
            <input id="confirm" type="password" className="kk-input" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} />
          </div>

          <button className="kk-btn kk-btn--primary kk-auth-full" onClick={submit} disabled={busy}>
            {busy ? "Saving…" : "Save new password"}
          </button>

          <div className="kk-auth-footer">
            <Link to="/login">Back to log in</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "../components/Navbar";
import { requestPasswordReset } from "../api/auth";
import "../components/AuthStyles.css";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  const submit = async () => {
    if (!email.trim()) return setError("Please enter your email");
    setBusy(true);
    setError("");
    try {
      const { message } = await requestPasswordReset(email.trim());
      setSent(message);
    } catch (err) {
      setError(err.response?.data?.message || "Could not send the reset link — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="kk-app">
      <Navbar />
      <div className="kk-auth-page">
        <div className="kk-auth-card">
          <h2>Forgot your password?</h2>
          <p className="kk-auth-subtitle">Enter your account email and we'll send you a link to choose a new one.</p>

          {error && <div className="kk-error">{error}</div>}

          {sent ? (
            <div className="kk-auth-success">
              <strong>📧 Check your email</strong>
              <p>{sent}</p>
              <p>The link expires in 30 minutes.</p>
            </div>
          ) : (
            <>
              <div className="kk-input-group">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  className="kk-input"
                  placeholder="you@example.com"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                />
              </div>
              <button className="kk-btn kk-btn--primary kk-auth-full" onClick={submit} disabled={busy}>
                {busy ? "Sending…" : "Send reset link"}
              </button>
            </>
          )}

          <div className="kk-auth-footer">
            Remembered it? <Link to="/login">Back to log in</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

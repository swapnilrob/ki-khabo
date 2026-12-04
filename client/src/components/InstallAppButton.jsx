import { useState } from "react";
import { useInstallState, promptInstall } from "../pwa/install";
import "./InstallAppButton.css";

// "Install app" in the navbar — only shown when the browser can install
// Ki Khabo (or on iPhone/iPad, where it explains the manual steps).
export default function InstallAppButton() {
  const state = useInstallState();
  const [showTip, setShowTip] = useState(false);

  if (!state) return null;

  if (state === "ios") {
    return (
      <div className="kk-install">
        <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={() => setShowTip(!showTip)} aria-expanded={showTip}>
          📲 <span className="kk-install__text">Install app</span>
        </button>
        {showTip && (
          <div className="kk-install__tip" role="dialog">
            Tap <strong>Share</strong> <span aria-hidden="true">⎋</span> then <strong>Add to Home Screen</strong>.
          </div>
        )}
      </div>
    );
  }

  return (
    <button className="kk-btn kk-btn--secondary kk-btn--sm" onClick={promptInstall} title="Install Ki Khabo on this device">
      📲 <span className="kk-install__text">Install app</span>
    </button>
  );
}

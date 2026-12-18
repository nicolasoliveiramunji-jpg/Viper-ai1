"use client";
import { useEffect, useState } from "react";
import AuroraMark from "./AuroraMark";

const KEY = "viper-splash-seen";

/** Splash / loading screen shown once per browser session on first entry. */
export default function Splash() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let timers: ReturnType<typeof setTimeout>[] = [];
    // Palco da live: nada de splash por cima da tela compartilhada.
    if (window.location.pathname === "/live-jubileu") {
      try {
        window.sessionStorage.setItem(KEY, "1");
      } catch {}
      setVisible(false);
      return;
    }
    try {
      if (window.sessionStorage.getItem(KEY)) {
        setVisible(false);
        return;
      }
    } catch {
      // sessionStorage unavailable (e.g. private mode): show splash once, don't crash.
    }
    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      try {
        window.sessionStorage.setItem(KEY, "1");
      } catch {}
      setVisible(false);
      return;
    }
    document.body.style.overflow = "hidden";
    const started = Date.now();
    const DURATION = 1800;
    const tick = () => {
      const p = Math.min(100, Math.round(((Date.now() - started) / DURATION) * 100));
      setProgress(p);
      if (p >= 100) {
        setFading(true);
        timers.push(
          setTimeout(() => {
            try {
              window.sessionStorage.setItem(KEY, "1");
            } catch {}
            document.body.style.overflow = "";
            setVisible(false);
          }, 400)
        );
      } else {
        timers.push(setTimeout(tick, 30));
      }
    };
    timers.push(setTimeout(tick, 30));
    return () => {
      timers.forEach(clearTimeout);
      document.body.style.overflow = "";
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Carregando AURORA AI"
      className="splash"
      style={{ opacity: fading ? 0 : 1 }}
    >
      <div className="splash-inner anim-slide-up">
        <div className="relative grid place-items-center" aria-hidden="true">
          <span className="splash-ring" style={{ width: "5.4rem", height: "5.4rem" }} />
          <span className="splash-ring" style={{ width: "5.4rem", height: "5.4rem", animationDelay: ".8s" }} />
          <span className="splash-ring" style={{ width: "5.4rem", height: "5.4rem", animationDelay: "1.6s" }} />
          <div className="splash-mark">
            <AuroraMark size={40} glow />
          </div>
        </div>
        <div className="splash-word">
          <span className="grad-text">AURORA</span><span className="splash-word-ai">.ai</span>
        </div>
        <p className="splash-slogan fade-up-1">Encontre. Pontue. Venda. Publique.</p>
        <div className="splash-bar fade-up-2" aria-hidden="true">
          <div className="splash-bar-fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="splash-meta fade-up-3">
          <span>Carregando central Aurora</span>
          <span className="mono">{progress}%</span>
        </div>
      </div>
    </div>
  );
}

"use client";
import { useEffect } from "react";
import { applyTheme, resolvedTheme, storedTheme } from "../lib/theme";
/** Aplica as preferências de aparência salvas (reduzir animações / desligar brilhos) em todas as telas. */
export function applyPrefs() {
  try {
    applyTheme(resolvedTheme());
    const root = document.documentElement;
    root.classList.toggle("no-motion", localStorage.getItem("viper_pref_motion") === "reduce");
    root.classList.toggle("no-glow", localStorage.getItem("viper_pref_glow") === "off");
  } catch { /* sem storage */ }
}
export default function PrefsApplier() {
  useEffect(() => {
    applyPrefs();
    // Sem escolha salva, acompanha o tema do aparelho ao vivo.
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const onChange = () => { if (storedTheme() === null) applyTheme(resolvedTheme()); };
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, []);
  return null;
}

"use client";
import { useEffect } from "react";
/** Aplica as preferências de aparência salvas (reduzir animações / desligar brilhos) em todas as telas. */
export function applyPrefs() {
  try {
    const root = document.documentElement;
    root.classList.toggle("no-motion", localStorage.getItem("viper_pref_motion") === "reduce");
    root.classList.toggle("no-glow", localStorage.getItem("viper_pref_glow") === "off");
  } catch { /* sem storage */ }
}
export default function PrefsApplier() { useEffect(() => { applyPrefs(); }, []); return null; }

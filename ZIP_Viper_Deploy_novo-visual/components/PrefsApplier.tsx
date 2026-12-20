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
    // Modo computador (pedido 2026-12-20): no celular, força a largura
    // de desktop (1280) — sidebar, grades multi-coluna e layout de PC,
    // igual "versão para computador" do navegador. Desligado volta ao
    // layout de celular (device-width).
    const desktop = localStorage.getItem("viper_pref_desktop") === "on";
    root.classList.toggle("desktop-mode", desktop);
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) vp.setAttribute("content", desktop ? "width=1280, viewport-fit=cover" : "width=device-width, initial-scale=1, viewport-fit=cover");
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

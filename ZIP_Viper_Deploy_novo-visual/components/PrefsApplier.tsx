"use client";
import { useEffect } from "react";
import { applyTheme, resolvedTheme, storedTheme } from "../lib/theme";

// initial-scale calculado (largura da tela / 1280): sem ele, o
// Chrome do celular ignora a troca da meta depois da hidratação do
// React e a página volta pra largura de celular com a sidebar
// forçada — o bug do print. Com a escala, ele reaplica de verdade.
function vpDesktop() {
  const w = (typeof window !== "undefined" && window.screen?.width) || 390;
  const scale = Math.min(1, Math.max(0.2, w / 1280));
  return `width=1280, initial-scale=${scale.toFixed(3)}, viewport-fit=cover`;
}
const VP_MOBILE = "width=device-width, initial-scale=1, viewport-fit=cover";
/** Troca a meta viewport por um elemento NOVO. Só mudar o content
 *  não basta: depois da hidratação o Chrome ignora a troca e a
 *  página fica na largura de celular (bug do print). Remover e
 *  recriar força o navegador a reaplicar a largura de verdade. */
function forceViewport(content: string, force = false) {
  const old = document.querySelector('meta[name="viewport"]');
  if (!force && old && old.getAttribute("content") === content && (old as HTMLElement).dataset.auroraForced === "1") return;
  const m = document.createElement("meta");
  m.name = "viewport";
  m.content = content;
  m.dataset.auroraForced = "1";
  if (old) old.replaceWith(m); else document.head.appendChild(m);
}

/** Aplica as preferências de aparência salvas (reduzir animações / desligar brilhos) em todas as telas. */
export function applyPrefs(force = false) {
  try {
    applyTheme(resolvedTheme());
    const root = document.documentElement;
    root.classList.toggle("no-motion", localStorage.getItem("viper_pref_motion") === "reduce");
    root.classList.toggle("no-glow", localStorage.getItem("viper_pref_glow") === "off");
    // Modo computador (pedido 2026-12-20): no celular, força a largura
    // de desktop (1280) — sidebar, grades multi-coluna e layout de PC,
    // igual "versão para computador" do navegador. Desligado volta ao
    // layout de celular (device-width).
    // BUG corrigido 2026-12-20 noite ("tudo bugado", título quebrando
    // letra a letra): ao navegar (SPA), o Next reescrevia a meta
    // viewport de volta pra device-width, mas a classe desktop-mode
    // ficava — e o CSS forçava a sidebar visível na largura de
    // celular, espremendo o conteúdo numa coluna estreita. Agora um
    // MutationObserver reaplica a meta sempre que ela for resetada, e
    // o CSS não força mais a sidebar fora da largura de desktop.
    const desktop = localStorage.getItem("viper_pref_desktop") === "on";
    root.classList.toggle("desktop-mode", desktop);
    const wanted = desktop ? vpDesktop() : VP_MOBILE;
    forceViewport(wanted, force);
  } catch { /* sem storage */ }
}
export default function PrefsApplier() {
  useEffect(() => {
    applyPrefs();
    // A hidratação do React pode desfazer a meta nos primeiros
    // instantes; reaplica depois que ela assenta.
    const t1 = setTimeout(() => applyPrefs(true), 350);
    const t2 = setTimeout(() => applyPrefs(true), 1200);
    // Sem escolha salva, acompanha o tema do aparelho ao vivo.
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const onChange = () => { if (storedTheme() === null) applyTheme(resolvedTheme()); };
    mq?.addEventListener?.("change", onChange);
    const onPrefs = () => applyPrefs(true);
    window.addEventListener("viper-prefs-changed", onPrefs);
    // O Next pode resetar a meta viewport ao trocar de rota; se o
    // modo computador estiver ligado, reaplica width=1280 na hora.
    let observer: MutationObserver | null = null;
    try {
      observer = new MutationObserver(() => {
        try {
          if (localStorage.getItem("viper_pref_desktop") !== "on") return;
          const vp = document.querySelector('meta[name="viewport"]');
          const wanted = vpDesktop();
          if (!vp || vp.getAttribute("content") !== wanted) forceViewport(wanted);
        } catch { /* sem storage */ }
      });
      observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
    } catch { /* sem observer */ }
    return () => {
      clearTimeout(t1); clearTimeout(t2);
      mq?.removeEventListener?.("change", onChange);
      window.removeEventListener("viper-prefs-changed", onPrefs);
      observer?.disconnect();
    };
  }, []);
  return null;
}

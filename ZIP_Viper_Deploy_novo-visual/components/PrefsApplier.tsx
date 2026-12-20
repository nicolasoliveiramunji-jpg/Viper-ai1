"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { applyTheme, resolvedTheme, storedTheme } from "../lib/theme";

// Modo computador: largura de desktop forçada no celular.
// 1440 (antes 1280) = zoom um pouco menor, cabe mais conteúdo na
// tela do celular (pedido do dono 2026-12-20 noite).
export const DESKTOP_WIDTH = 1440;
// initial-scale calculado (largura da tela / 1440): sem ele, o
// Chrome do celular ignora a troca da meta depois da hidratação.
function vpDesktop() {
  const w = (typeof window !== "undefined" && window.screen?.width) || 390;
  const scale = Math.min(1, Math.max(0.2, w / DESKTOP_WIDTH));
  return `width=${DESKTOP_WIDTH}, initial-scale=${scale.toFixed(3)}, viewport-fit=cover`;
}
const VP_MOBILE = "width=device-width, initial-scale=1, viewport-fit=cover";

/** Ajusta o content de TODA meta viewport existente, NO LUGAR.
 *  NUNCA remover/substituir a meta: ela é gerenciada pelo React/
 *  Next e removê-la quebra a navegação com "Cannot read properties
 *  of null (reading 'removeChild')" — era o bug real do dono
 *  2026-12-20 noite ("clico em algo e volta pro modo celular"):
 *  o clique derrubava o app (Application error) e ele recarregava
 *  no layout de celular. Mutar só o atributo content não quebra
 *  nada, e o vigia abaixo reaplica se o Next resetar na rota. */
function forceViewport(content: string) {
  const metas = Array.from(document.querySelectorAll('meta[name="viewport"]'));
  if (metas.length === 0) {
    const m = document.createElement("meta");
    m.name = "viewport";
    m.content = content;
    document.head.appendChild(m);
    return;
  }
  metas.forEach((m) => {
    if (m.getAttribute("content") !== content) m.setAttribute("content", content);
  });
}

/** Aplica as preferências de aparência salvas (reduzir animações / desligar brilhos) em todas as telas. */
export function applyPrefs(_force = false) {
  try {
    applyTheme(resolvedTheme());
    const root = document.documentElement;
    root.classList.toggle("no-motion", localStorage.getItem("viper_pref_motion") === "reduce");
    root.classList.toggle("no-glow", localStorage.getItem("viper_pref_glow") === "off");
    // Modo computador: ligado, força largura de desktop no celular
    // em TODA página, até desligar em Configurações → Aparência.
    // Desligado volta ao layout de celular (device-width).
    const desktop = localStorage.getItem("viper_pref_desktop") === "on";
    root.classList.toggle("desktop-mode", desktop);
    forceViewport(desktop ? vpDesktop() : VP_MOBILE);
  } catch { /* sem storage */ }
}

export default function PrefsApplier() {
  const pathname = usePathname();

  // Reaplica a CADA troca de rota: é na navegação que o Next
  // reinsere a meta dele e o modo computador caía pro celular.
  useEffect(() => {
    applyPrefs(true);
    const t1 = setTimeout(() => applyPrefs(true), 120);
    const t2 = setTimeout(() => applyPrefs(true), 450);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [pathname]);

  useEffect(() => {
    applyPrefs();
    const t1 = setTimeout(() => applyPrefs(true), 350);
    const t2 = setTimeout(() => applyPrefs(true), 1200);
    // Sem escolha salva, acompanha o tema do aparelho ao vivo.
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    const onChange = () => { if (storedTheme() === null) applyTheme(resolvedTheme()); };
    mq?.addEventListener?.("change", onChange);
    const onPrefs = () => applyPrefs(true);
    window.addEventListener("viper-prefs-changed", onPrefs);
    window.addEventListener("pageshow", onPrefs);
    // Vigia: se alguma meta viewport estranha aparecer (Next, rota,
    // hidratação), volta pra nossa na hora — ligado OU desligado.
    let observer: MutationObserver | null = null;
    try {
      observer = new MutationObserver(() => {
        try {
          const desktop = localStorage.getItem("viper_pref_desktop") === "on";
          const wanted = desktop ? vpDesktop() : VP_MOBILE;
          const metas = Array.from(document.querySelectorAll('meta[name="viewport"]'));
          if (metas.length === 0 || metas.some((m) => m.getAttribute("content") !== wanted)) {
            forceViewport(wanted);
          }
        } catch { /* sem storage */ }
      });
      observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content"] });
    } catch { /* sem observer */ }
    // Rede de segurança barata: confere a meta 1x por segundo.
    const watchdog = setInterval(() => {
      try {
        const desktop = localStorage.getItem("viper_pref_desktop") === "on";
        const wanted = desktop ? vpDesktop() : VP_MOBILE;
        const metas = Array.from(document.querySelectorAll('meta[name="viewport"]'));
        if (metas.length === 0 || metas.some((m) => m.getAttribute("content") !== wanted)) {
          document.documentElement.classList.toggle("desktop-mode", desktop);
          forceViewport(wanted);
        }
      } catch { /* sem storage */ }
    }, 1000);
    return () => {
      clearTimeout(t1); clearTimeout(t2);
      clearInterval(watchdog);
      mq?.removeEventListener?.("change", onChange);
      window.removeEventListener("viper-prefs-changed", onPrefs);
      window.removeEventListener("pageshow", onPrefs);
      observer?.disconnect();
    };
  }, []);
  return null;
}

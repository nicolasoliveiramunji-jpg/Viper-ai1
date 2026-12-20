// Tema claro/escuro da plataforma (pedido do dono 2026-12-13).
// Persistido em localStorage (viper_theme = "light" | "dark").
// Primeira visita (sem escolha salva): respeita o
// prefers-color-scheme do aparelho; sem preferência do sistema,
// o padrão é o escuro (identidade Aurora: preto + ciano neon).
// O tema vive em <html data-theme="light|dark"> e o globals.css
// remapeia superfícies/textos — sites gerados p/ clientes não mudam.
export type ViperTheme = "light" | "dark";
export const THEME_KEY = "viper_theme";
export const THEME_EVENT = "viper-theme-changed";

export function storedTheme(): ViperTheme | null {
  try {
    const v = window.localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

export function systemTheme(): ViperTheme {
  try {
    return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function resolvedTheme(): ViperTheme {
  return storedTheme() ?? systemTheme();
}

export function applyTheme(theme: ViperTheme) {
  try {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#eef4fb" : "#020617");
  } catch {
    /* sem DOM */
  }
}

/** Escolha explícita do usuário (toggle/Configurações): salva e aplica. */
export function setTheme(theme: ViperTheme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* sem storage: aplica só nesta sessão */
  }
  applyTheme(theme);
  try {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
  } catch {
    /* ignore */
  }
}

/** Volta ao automático (segue o aparelho) e aplica já. */
export function setThemeAuto() {
  try {
    window.localStorage.removeItem(THEME_KEY);
  } catch {
    /* ignore */
  }
  const theme = systemTheme();
  applyTheme(theme);
  try {
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
  } catch {
    /* ignore */
  }
}

/**
 * Script inline do layout: roda antes da pintura para não piscar o
 * tema errado. Mesma regra de resolvedTheme(), sem depender de bundle.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";}document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="light"?"#eef4fb":"#020617");if(localStorage.getItem("viper_pref_desktop")==="on"){document.documentElement.classList.add("desktop-mode");var vs=document.querySelectorAll('meta[name="viewport"]');for(var i=0;i<vs.length;i++)vs[i].setAttribute("content","width=1440, initial-scale="+Math.min(1,Math.max(0.2,(window.screen.width||390)/1440)).toFixed(3)+", viewport-fit=cover");}}catch(e){document.documentElement.dataset.theme="dark";}})();`;

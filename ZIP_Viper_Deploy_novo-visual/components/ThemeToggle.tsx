"use client";
import { useEffect, useState } from "react";
import {
  THEME_EVENT,
  resolvedTheme,
  setTheme,
  setThemeAuto,
  storedTheme,
  type ViperTheme,
} from "../lib/theme";

function SunIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  );
}

/** Estado do tema sincronizado entre TopBar e Configurações. */
function useThemeState() {
  const [theme, setThemeState] = useState<ViperTheme>("dark");
  const [isAuto, setIsAuto] = useState(true);
  useEffect(() => {
    const sync = () => {
      setThemeState(resolvedTheme());
      setIsAuto(storedTheme() === null);
    };
    sync();
    window.addEventListener(THEME_EVENT, sync);
    window.addEventListener("storage", sync);
    const mq = window.matchMedia?.("(prefers-color-scheme: light)");
    mq?.addEventListener?.("change", sync);
    return () => {
      window.removeEventListener(THEME_EVENT, sync);
      window.removeEventListener("storage", sync);
      mq?.removeEventListener?.("change", sync);
    };
  }, []);
  return { theme, isAuto };
}

/**
 * Alternador claro/escuro. Na TopBar fica no lugar onde era o botão
 * "Música" (pedido do dono): pílula sol/lua, ícone do tema para o
 * qual vai ao tocar, com tooltip e rótulo acessível. Em
 * Configurações > Aparência, variant="segmented" mostra
 * Claro / Escuro / Automático.
 */
export default function ThemeToggle({ variant = "icon" }: { variant?: "icon" | "segmented" }) {
  const { theme, isAuto } = useThemeState();
  const next: ViperTheme = theme === "dark" ? "light" : "dark";

  if (variant === "segmented") {
    const options: { id: ViperTheme | "auto"; label: string; icon: React.ReactNode }[] = [
      { id: "light", label: "Claro", icon: <SunIcon /> },
      { id: "dark", label: "Escuro", icon: <MoonIcon /> },
      { id: "auto", label: "Automático", icon: null },
    ];
    return (
      <div className="seg max-w-full overflow-x-auto" role="group" aria-label="Tema da plataforma">
        {options.map((o) => {
          const active = o.id === "auto" ? isAuto : !isAuto && theme === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={active}
              title={o.id === "auto" ? "Segue o tema do aparelho" : `Tema ${o.label.toLowerCase()}`}
              onClick={() => (o.id === "auto" ? setThemeAuto() : setTheme(o.id))}
              className="inline-flex items-center gap-1.5 min-h-[44px]"
            >
              {o.icon}
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={next === "light" ? "Ativar modo claro" : "Ativar modo escuro"}
      aria-pressed={theme === "light"}
      title={next === "light" ? "Modo claro" : "Modo escuro"}
      className="theme-toggle topbar-icon-btn min-h-[44px] max-sm:min-h-[40px] max-sm:min-w-[40px] max-sm:justify-center px-2.5 shrink-0"
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {next === "light" ? <SunIcon /> : <MoonIcon />}
      </span>
      <span className="music-label">{next === "light" ? "Claro" : "Escuro"}</span>
    </button>
  );
}

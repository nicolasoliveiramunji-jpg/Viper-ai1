"use client";
import { useEffect, useState } from "react";

// Botão "Instalar app" da AURORA AI — usa o evento REAL do navegador
// (beforeinstallprompt). Nada aqui inventa o prompt do navegador:
//  - se o navegador oferecer a instalação, o botão chama prompt() de verdade;
//  - se não oferecer (ex.: iOS Safari, ou app já instalado), o botão abre
//    as instruções manuais de instalação;
//  - se o app já estiver instalado (standalone), o botão some.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/**
 * Só celular/tablet (pedido do dono 2026-12-13: "tira a opção de
 * instalar a IA pra PC, deixa só no celular" — app de PC fica pra
 * depois). Desktop (tela larga + ponteiro fino/mouse) não vê botão
 * nem seção. Manifest/service worker intactos: instalação no
 * celular continua funcionando.
 */
export function useIsMobileTouch(): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const check = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const touch = navigator.maxTouchPoints > 0;
      const narrow = window.innerWidth <= 1024;
      const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
      setMobile((coarse && narrow) || (touch && mobileUa) || (narrow && touch));
    };
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  return mobile;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export default function InstallApp({ variant = "topbar" }: { variant?: "topbar" | "section" } = {}) {
  const [installed, setInstalled] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const isMobileTouch = useIsMobileTouch();

  useEffect(() => {
    if (typeof window === "undefined") return;
    setInstalled(isStandalone());
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // PC/desktop: sem opção de instalar (só celular/tablet).
  if (!isMobileTouch) return null;

  // Na TopBar o botão some quando o app já está instalado. Na seção das
  // Configurações ele vira um selo "já instalado", para o usuário ver o
  // estado atual em vez de um espaço vazio.
  if (installed) {
    if (variant === "section") {
      return (
        <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-500/10 via-blue-600/10 to-purple-500/10 px-4 py-3 fade-up">
          <p className="font-bold text-cyan-300 flex items-center gap-2"><span className="icon-chip w-6 h-6 rounded-md text-xs" aria-hidden="true">✓</span>App já instalado neste aparelho</p>
          <p className="text-sm text-zinc-400 mt-1">A AURORA AI abre em tela cheia, sem a barra do navegador, como um app normal.</p>
        </div>
      );
    }
    return null;
  }

  async function install() {
    if (!deferred) {
      setHelpOpen(true);
      return;
    }
    setBusy(true);
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === "accepted") setDeferred(null);
    } catch {
      // Prompt recusado ou indisponível: mostra as instruções manuais.
      setHelpOpen(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        disabled={busy}
        aria-label="Instalar a AURORA AI no celular"
        className={
          variant === "section"
            ? "btn btn-shine w-full justify-center py-3 text-base inline-flex items-center gap-2"
            : "btn-ghost py-2 text-sm inline-flex items-center gap-1.5 shrink-0 max-sm:w-10 max-sm:min-h-[40px] max-sm:!px-0 max-sm:justify-center"
        }
        title="Instalar a AURORA AI no celular"
      >
        <span aria-hidden="true">↓</span>
        {variant === "section" ? (
          <span>{busy ? "Abrindo…" : "Instalar app no celular"}</span>
        ) : (
          /* MOBILE ONLY: abaixo de sm o botão vira só o ícone ↓ (sem o texto
             "Instalar") para a TopBar caber em 360px. Desktop intacto. */
          <span className="hidden sm:inline">Instalar app</span>
        )}
      </button>

      {variant === "section" && (
        <p className="text-sm text-zinc-400 mt-2">
          Sem instalação automática? <b className="text-zinc-200">Android (Chrome):</b> menu ⋮ → “Instalar app” ou “Adicionar à tela inicial”.{" "}
          <b className="text-zinc-200">iPhone (Safari):</b> Compartilhar → “Adicionar à Tela de Início”.
        </p>
      )}

      {helpOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Como instalar a AURORA AI">
          <button type="button" aria-label="Fechar" onClick={() => setHelpOpen(false)} className="absolute inset-0 bg-black/80" />
          <div className="card card-premium hero-band relative w-full max-w-md p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto" style={{ animation: "modal-in .28s cubic-bezier(.22,1,.36,1) both" }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">AURORA AI no celular</p>
                <h2 className="text-lg font-bold text-white mt-1">Instalar o app</h2>
              </div>
              <button type="button" onClick={() => setHelpOpen(false)} aria-label="Fechar" className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/5 hover:text-white text-xl leading-none">✕</button>
            </div>
            <div className="mt-3 space-y-3 text-sm text-zinc-300">
              <p>
                <b className="text-white">Android (Chrome):</b> toque no menu <b className="text-white">⋮</b> do navegador e depois em{" "}
                <b className="text-white">“Instalar app”</b> ou <b className="text-white">“Adicionar à tela inicial”</b>.
              </p>
              <p>
                <b className="text-white">iPhone (Safari):</b> toque em <b className="text-white">Compartilhar</b> e depois em{" "}
                <b className="text-white">“Adicionar à Tela de Início”</b>.
              </p>
              <p className="text-xs text-zinc-500">
                Depois de instalado, a AURORA AI abre em tela cheia, sem a barra do navegador, como um app normal.
              </p>
            </div>
            <button type="button" onClick={() => setHelpOpen(false)} className="btn w-full mt-4">Entendi</button>
          </div>
        </div>
      )}
    </>
  );
}

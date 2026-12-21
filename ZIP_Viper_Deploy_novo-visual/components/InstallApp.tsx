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
 * Celular, tablet E PC (pedido do dono 2026-12-21: app pra PC também).
 * No desktop o Chrome/Brave/Edge oferece instalar pela barra de
 * endereço ou pelo menu; o botão aqui chama o prompt real quando
 * disponível e senão mostra as instruções do PC e do celular.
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

const INSTALLED_KEY = "aurora-pwa-installed";

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
  if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
  return (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function rememberInstalled() {
  try { localStorage.setItem(INSTALLED_KEY, "1"); } catch { /* sem storage */ }
}
function wasInstalledHere(): boolean {
  try { return localStorage.getItem(INSTALLED_KEY) === "1"; } catch { return false; }
}

/**
 * O app já está instalado neste aparelho? Três sinais, nesta ordem:
 * 1) rodando em standalone (abriu pelo ícone) — certeza;
 * 2) getInstalledRelatedApps (Chrome Android lê o related_applications
 *    do manifest) — detecta mesmo abrindo pelo navegador;
 * 3) marca local de uma instalação feita por aqui.
 * Sem isso o botão "Instalar" voltava no navegador e cada toque
 * criava OUTRO ícone/app duplicado na tela inicial.
 */
async function detectInstalled(): Promise<boolean> {
  if (isStandalone()) { rememberInstalled(); return true; }
  const nav = navigator as Navigator & {
    getInstalledRelatedApps?: () => Promise<Array<{ platform?: string; url?: string }>>;
  };
  if (typeof nav.getInstalledRelatedApps === "function") {
    try {
      const apps = await nav.getInstalledRelatedApps();
      if (apps && apps.length > 0) { rememberInstalled(); return true; }
      // API respondeu e não achou nada: desinstalou — limpa a marca.
      try { localStorage.removeItem(INSTALLED_KEY); } catch { /* ok */ }
      return false;
    } catch { /* cai para a marca local */ }
  }
  return wasInstalledHere();
}

export default function InstallApp({ variant = "topbar" }: { variant?: "topbar" | "section" } = {}) {
  const [installed, setInstalled] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let alive = true;
    detectInstalled().then((yes) => { if (alive) setInstalled(yes); });
    const onBip = (e: Event) => {
      e.preventDefault();
      // Já instalado: nem guarda o prompt — nada de instalar de novo.
      detectInstalled().then((yes) => {
        if (!alive) return;
        if (yes) { setInstalled(true); setDeferred(null); }
        else setDeferred(e as BeforeInstallPromptEvent);
      });
    };
    const onInstalled = () => {
      rememberInstalled();
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      alive = false;
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Na TopBar o botão some quando o app já está instalado. Na seção das
  // Configurações ele vira um selo "já instalado", para o usuário ver o
  // estado atual em vez de um espaço vazio.
  if (installed) {
    if (variant === "section") {
      return (
        <div className="rounded-2xl border border-cyan-500/40 bg-gradient-to-r from-cyan-500/10 via-blue-600/10 to-purple-500/10 px-4 py-3 fade-up">
          <p className="font-bold text-cyan-300 flex items-center gap-2"><span className="icon-chip w-6 h-6 rounded-md text-xs" aria-hidden="true">✓</span>App já instalado neste aparelho</p>
          <p className="text-sm text-zinc-400 mt-1">A AURORA AI abre em tela cheia, sem a barra do navegador, como um app normal. Atualizações entram sozinhas neste mesmo app — não precisa instalar de novo.</p>
          <button type="button" className="text-xs text-zinc-500 underline mt-2" onClick={() => { try { localStorage.removeItem(INSTALLED_KEY); } catch { /* ok */ } setInstalled(false); }}>Desinstalei e quero instalar de novo</button>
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
        aria-label="Instalar a AURORA AI neste aparelho"
        className={
          variant === "section"
            ? "btn btn-shine w-full justify-center py-3 text-base inline-flex items-center gap-2"
            : "btn-ghost py-2 text-sm inline-flex items-center gap-1.5 shrink-0 max-sm:w-10 max-sm:min-h-[40px] max-sm:!px-0 max-sm:justify-center"
        }
        title="Instalar a AURORA AI neste aparelho"
      >
        <span aria-hidden="true">↓</span>
        {variant === "section" ? (
          <span>{busy ? "Abrindo…" : "Instalar app neste aparelho"}</span>
        ) : (
          /* MOBILE ONLY: abaixo de sm o botão vira só o ícone ↓ (sem o texto
             "Instalar") para a TopBar caber em 360px. Desktop intacto. */
          <span className="hidden sm:inline">Instalar app</span>
        )}
      </button>

      {variant === "section" && (
        <p className="text-sm text-zinc-400 mt-2">
          Sem instalação automática? <b className="text-zinc-200">PC (Chrome/Brave/Edge):</b> ícone de instalar na barra de endereço, ou menu ⋮ → “Salvar e compartilhar” → “Instalar página como app”.{" "}
          <b className="text-zinc-200">Android (Chrome):</b> menu ⋮ → “Instalar app”.{" "}
          <b className="text-zinc-200">iPhone (Safari):</b> Compartilhar → “Adicionar à Tela de Início”.
        </p>
      )}

      {helpOpen && (
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Como instalar a AURORA AI">
          <button type="button" aria-label="Fechar" onClick={() => setHelpOpen(false)} className="absolute inset-0 bg-black/80" />
          <div className="card card-premium hero-band relative w-full max-w-md p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto" style={{ animation: "modal-in .28s cubic-bezier(.22,1,.36,1) both" }}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">AURORA AI no PC e no celular</p>
                <h2 className="text-lg font-bold text-white mt-1">Instalar o app</h2>
              </div>
              <button type="button" onClick={() => setHelpOpen(false)} aria-label="Fechar" className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/5 hover:text-white text-xl leading-none">✕</button>
            </div>
            <div className="mt-3 space-y-3 text-sm text-zinc-300">
              <p>
                <b className="text-white">PC (Chrome, Brave ou Edge):</b> clique no ícone de instalar na barra de endereço. Se ele não aparecer, abra o menu <b className="text-white">⋮</b> → <b className="text-white">“Salvar e compartilhar”</b> → <b className="text-white">“Instalar página como app”</b> (no Edge: menu <b className="text-white">…</b> → “Aplicativos” → “Instalar este site como um aplicativo”). O app ganha ícone na área de trabalho e abre em janela própria, sem o navegador.
              </p>
              <p>
                <b className="text-white">Android (Chrome):</b> toque no menu <b className="text-white">⋮</b> do navegador e depois em{" "}
                <b className="text-white">“Instalar app”</b>. Não use “Adicionar à tela inicial”: isso cria um atalho duplicado. Se “Instalar app” não aparecer, o app já está instalado — abra pelo ícone dele.
              </p>
              <p>
                <b className="text-white">iPhone (Safari):</b> toque em <b className="text-white">Compartilhar</b> e depois em{" "}
                <b className="text-white">“Adicionar à Tela de Início”</b>.
              </p>
              <p className="text-xs text-zinc-500">
                Depois de instalado, a AURORA AI abre em janela própria no PC (ou tela cheia no celular), sem a barra do navegador, como um app normal.
              </p>
            </div>
            <button type="button" onClick={() => setHelpOpen(false)} className="btn w-full mt-4">Entendi</button>
          </div>
        </div>
      )}
    </>
  );
}

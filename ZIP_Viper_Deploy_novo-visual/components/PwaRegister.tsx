"use client";
import { useEffect } from "react";

// Atualização AUTOMÁTICA e silenciosa da Viper AI (PWA).
// NÃO há mais botão nem aviso de atualização na interface: quando o
// navegador baixa um service worker novo, ele assume sozinho
// (skipWaiting + claim no sw.js) e a página recarrega UMA vez sozinha
// para a versão nova. A recarga tem trava contra loop e espera o usuário
// terminar de digitar, se ele estiver no meio de algo.
const RELOAD_KEY = "viper-sw-auto-reload-at";
const RELOAD_MIN_GAP_MS = 2 * 60 * 1000; // no máximo 1 recarga a cada 2 min
const MAX_DEFER_MS = 60 * 1000; // espera no máximo 60 s por campo editável

function isTyping(): boolean {
  const el = document.activeElement as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

export default function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let cancelled = false;
    let deferredTimer: number | undefined;
    let interval: number | undefined;
    let onVisibility: (() => void) | null = null;
    let onFocus: (() => void) | null = null;

    const doReload = () => {
      if (cancelled) return;
      try {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {
        // sessionStorage indisponível: segue sem a trava de tempo.
      }
      window.location.reload();
    };

    const scheduleReload = () => {
      if (cancelled) return;
      // Trava contra loop de recarregamento: se já houve uma recarga
      // automática recente nesta aba, não recarrega de novo.
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last < RELOAD_MIN_GAP_MS) return;
      } catch {
        // sessionStorage indisponível: segue sem a trava de tempo.
      }
      // Se a aba está oculta, espera ela voltar a ficar visível.
      if (document.hidden) {
        const onVisible = () => {
          if (!document.hidden) {
            document.removeEventListener("visibilitychange", onVisible);
            scheduleReload();
          }
        };
        document.addEventListener("visibilitychange", onVisible);
        return;
      }
      // Se o usuário está digitando num campo, espera ele terminar (blur)
      // — no máximo MAX_DEFER_MS — para não recarregar no meio de uma ação.
      if (isTyping()) {
        const el = document.activeElement as HTMLElement;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          el.removeEventListener("blur", finish);
          window.clearTimeout(deferredTimer);
          doReload();
        };
        el.addEventListener("blur", finish);
        deferredTimer = window.setTimeout(finish, MAX_DEFER_MS);
        return;
      }
      doReload();
    };

    const onControllerChange = () => {
      // Um service worker novo assumiu o controle: recarrega uma vez
      // para a versão nova. A trava em sessionStorage impede loop.
      scheduleReload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        // Checa por versão nova quando o app volta ao foco / fica visível
        // e de tempos em tempos, para atualizar sozinho sem o usuário
        // precisar fechar e abrir o app.
        const checkUpdate = () => reg.update().catch(() => {});
        onVisibility = () => {
          if (!document.hidden) checkUpdate();
        };
        onFocus = () => checkUpdate();
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("focus", onFocus);
        interval = window.setInterval(checkUpdate, 30 * 60 * 1000);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.clearTimeout(deferredTimer);
      window.clearInterval(interval);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (onVisibility) document.removeEventListener("visibilitychange", onVisibility);
      if (onFocus) window.removeEventListener("focus", onFocus);
    };
  }, []);

  return null;
}

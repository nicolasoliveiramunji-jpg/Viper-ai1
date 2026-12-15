"use client";
import { useEffect } from "react";

// Atualização AUTOMÁTICA e silenciosa da AURORA AI (PWA).
// NÃO há mais botão nem aviso de atualização na interface: quando o
// navegador baixa um service worker novo, ele assume sozinho
// (skipWaiting + claim no sw.js) e a página recarrega UMA vez sozinha
// para a versão nova. A recarga tem trava contra loop e espera o usuário
// terminar de digitar, se ele estiver no meio de algo.
const RELOAD_KEY = "viper-sw-auto-reload-at";
const RELOAD_MIN_GAP_MS = 2 * 60 * 1000; // no máximo 1 recarga a cada 2 min
const MAX_DEFER_MS = 60 * 1000; // espera no máximo 60 s por campo editável
const IDLE_AFTER_TOUCH_MS = 3000; // recarga só após 3 s sem tocar em nada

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
    // CORRIGIDO (2026-12-09): a trava de recarga só verificava digitação
    // e aba oculta — um toque comum não impedia o reload automático se
    // uma atualização do service worker caísse no meio do uso ("toda
    // hora que eu vou clicar em algo trava"). Agora a recarga espera
    // 3 s sem nenhuma interação (toque/clique) antes de acontecer.
    let lastInteractionAt = 0;
    const markInteraction = () => { lastInteractionAt = Date.now(); };
    window.addEventListener("pointerdown", markInteraction, { passive: true });
    window.addEventListener("touchstart", markInteraction, { passive: true });

    const doReload = () => {
      if (cancelled) return;
      try {
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {
        // sessionStorage indisponível: segue sem a trava de tempo.
      }
      window.location.reload();
    };

    const scheduleReload = (startedAt: number = Date.now()) => {
      if (cancelled) return;
      // Trava contra loop de recarregamento: se já houve uma recarga
      // automática recente nesta aba, não recarrega de novo.
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last < RELOAD_MIN_GAP_MS) return;
      } catch {
        // sessionStorage indisponível: segue sem a trava de tempo.
      }
      // NUNCA recarrega no meio de uma interação: se o usuário tocou ou
      // clicou há menos de 3 s, espera o resto do intervalo — no máximo
      // 60 s no total, para a atualização não ficar presa para sempre
      // se ele ficar tocando sem parar.
      const idleFor = Date.now() - lastInteractionAt;
      if (idleFor < IDLE_AFTER_TOUCH_MS) {
        if (Date.now() - startedAt >= MAX_DEFER_MS) { doReload(); return; }
        deferredTimer = window.setTimeout(() => scheduleReload(startedAt), IDLE_AFTER_TOUCH_MS - idleFor);
        return;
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

    // Só recarrega em ATUALIZAÇÃO (já havia um SW controlando a página).
    // Na primeira instalação o claim() também dispara controllerchange,
    // mas recarregar aí é inútil e passa sensação de "instalou de novo".
    const hadController = Boolean(navigator.serviceWorker.controller);
    const onControllerChange = () => {
      if (!hadController) return;
      scheduleReload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      // Escopo fixo "/" e updateViaCache "none": o navegador sempre busca
      // o sw.js fresco e registra UMA vez no mesmo escopo — atualização
      // troca o SW do MESMO app, nunca cria outro.
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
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
      window.removeEventListener("pointerdown", markInteraction);
      window.removeEventListener("touchstart", markInteraction);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      if (onVisibility) document.removeEventListener("visibilitychange", onVisibility);
      if (onFocus) window.removeEventListener("focus", onFocus);
    };
  }, []);

  return null;
}

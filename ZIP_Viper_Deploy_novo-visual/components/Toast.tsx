// Notificação elegante (toast) para ações do Painel do Dono e de
// configurações: aprovação, recusa, bloqueio e alteração de plano.
// Some sozinha depois de alguns segundos; também pode ser fechada.
//
// Todos os avisos flutuantes (toast de qualquer página + lembrete de
// missões) renderizam dentro de UMA pilha fixa no <body> (.toast-stack
// no globals.css): empilham em coluna com respiro, nunca um por cima
// do outro com texto ilegível, e sempre acima da nav inferior mobile.
"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ToastKind = "success" | "error" | "info";

export interface ToastData {
  id: number;
  kind: ToastKind;
  message: string;
}

const STACK_ID = "aurora-notice-stack";
let stackUsers = 0;

/**
 * Contêiner compartilhado dos avisos flutuantes. Criado sob demanda no
 * body (fora de qualquer página/modal, então nenhum overflow/transform
 * de ancestral corta ou desloca o aviso) e removido quando o último
 * aviso sai. Retorna null no primeiro render; o portal monta no efeito.
 */
export function useNoticeStack(active: boolean): HTMLElement | null {
  const [stack, setStack] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!active) { setStack(null); return; }
    let el = document.getElementById(STACK_ID);
    if (!el) {
      el = document.createElement("div");
      el.id = STACK_ID;
      el.className = "toast-stack";
      document.body.appendChild(el);
    }
    stackUsers += 1;
    setStack(el);
    return () => {
      stackUsers -= 1;
      setStack(null);
      if (stackUsers <= 0) { stackUsers = 0; el?.remove(); }
    };
  }, [active]);
  return stack;
}

export default function Toast({ toast, onClose }: { toast: ToastData | null; onClose: () => void }) {
  const stack = useNoticeStack(!!toast);
  // onClose pode ser inline (identidade nova a cada render da página):
  // guardar em ref para o timer depender só do toast, senão qualquer
  // re-render reinicia a contagem e o aviso nunca some.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => closeRef.current(), toast.kind === "error" ? 8000 : 6000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast || !stack) return null;
  const icon = toast.kind === "success" ? "✓" : toast.kind === "error" ? "!" : "i";
  return createPortal(
    <div
      // key por id: quando a fila avança, o próximo aviso remonta e a
      // animação de entrada roda de novo (sem key ela não repetia).
      key={toast.id}
      role={toast.kind === "error" ? "alert" : "status"}
      aria-live={toast.kind === "error" ? "assertive" : "polite"}
      className={`toast toast-${toast.kind} toast-pop`}
    >
      <span aria-hidden className="toast-icon">{icon}</span>
      <p className="toast-msg">{toast.message}</p>
      <button type="button" onClick={onClose} aria-label="Fechar notificação" className="toast-close grid min-h-[44px] min-w-[44px] -mr-2 place-items-center rounded-xl">×</button>
    </div>,
    stack,
  );
}

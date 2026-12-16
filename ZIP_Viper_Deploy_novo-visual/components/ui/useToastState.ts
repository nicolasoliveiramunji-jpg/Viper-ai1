"use client";
import { useCallback, useRef, useState } from "react";
import type { ToastData, ToastKind } from "../Toast";

/** Teto da fila: aviso demais enfileirado vira spam ilegível. */
const MAX_QUEUED = 4;

/**
 * Estado do Toast com FILA: const t = useToastState(); t.show("ok");
 * <Toast toast={t.toast} onClose={t.close} />
 *
 * Antes era um slot único: dois show() seguidos (ex.: salvar vários
 * leads) faziam o segundo apagar o primeiro na hora — ou os textos se
 * sobrepunham na tela. Agora um aviso espera o outro sair (timer ou
 * botão ×), duplicado idêntico não entra duas vezes e a fila tem teto
 * (descarta o pendente mais antigo, nunca o que está na tela).
 */
export function useToastState() {
  const [queue, setQueue] = useState<ToastData[]>([]);
  const nextId = useRef(0);

  const show = useCallback((message: string, kind: ToastKind = "success") => {
    const text = message.trim();
    if (!text) return;
    nextId.current += 1;
    const item: ToastData = { id: Date.now() * 1000 + nextId.current, kind, message: text };
    setQueue((q) => {
      if (q.some((t) => t.kind === kind && t.message === text)) return q;
      if (q.length >= MAX_QUEUED) return [q[0], ...q.slice(2), item];
      return [...q, item];
    });
  }, []);

  const close = useCallback(() => setQueue((q) => q.slice(1)), []);

  return { toast: queue[0] ?? null, show, close };
}

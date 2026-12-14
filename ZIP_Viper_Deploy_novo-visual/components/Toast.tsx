// Notificação elegante (toast) para ações do Painel do Dono e de
// configurações: aprovação, recusa, bloqueio e alteração de plano.
// Some sozinha depois de alguns segundos; também pode ser fechada.
"use client";
import { useEffect } from "react";

export type ToastKind = "success" | "error" | "info";

export interface ToastData {
  id: number;
  kind: ToastKind;
  message: string;
}

export default function Toast({ toast, onClose }: { toast: ToastData | null; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onClose, 6000);
    return () => clearTimeout(t);
  }, [toast, onClose]);

  if (!toast) return null;
  const icon = toast.kind === "success" ? "✓" : toast.kind === "error" ? "!" : "i";
  return (
    <div
      role="status"
      className={`toast toast-${toast.kind} toast-pop`}
    >
      <span aria-hidden className="toast-icon">{icon}</span>
      <p className="toast-msg">{toast.message}</p>
      <button onClick={onClose} aria-label="Fechar notificação" className="toast-close grid min-h-[44px] min-w-[44px] -mr-2 place-items-center rounded-xl">×</button>
    </div>
  );
}

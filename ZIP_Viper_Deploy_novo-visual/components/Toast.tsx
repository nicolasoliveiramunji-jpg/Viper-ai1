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
  const style =
    toast.kind === "success"
      ? { borderColor: "rgba(43,240,154,.5)", background: "rgba(43,240,154,.12)" }
      : toast.kind === "error"
        ? { borderColor: "rgba(255,80,80,.5)", background: "rgba(255,80,80,.1)" }
        : { borderColor: "rgba(255,255,255,.2)", background: "rgba(255,255,255,.06)" };
  const icon = toast.kind === "success" ? "✓" : toast.kind === "error" ? "!" : "i";
  return (
    <div
      role="status"
      className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[120] w-[min(30rem,calc(100vw-2rem))]"
      style={{ border: `1px solid ${style.borderColor}`, background: style.background, borderRadius: 14, backdropFilter: "blur(12px)", padding: ".8rem 1rem", display: "flex", gap: ".65rem", alignItems: "flex-start", boxShadow: "0 18px 40px -12px rgba(0,0,0,.8)" }}
    >
      <span aria-hidden style={{ width: "1.4rem", height: "1.4rem", borderRadius: 999, background: toast.kind === "success" ? "#2bf09a" : toast.kind === "error" ? "#ff5a5a" : "#8a9a91", color: "#02140b", display: "grid", placeItems: "center", fontSize: ".8rem", fontWeight: 800, flexShrink: 0 }}>{icon}</span>
      <p style={{ fontSize: ".88rem", lineHeight: 1.45, color: "#fff", flex: 1 }}>{toast.message}</p>
      <button onClick={onClose} aria-label="Fechar notificação" style={{ background: "none", border: "none", color: "#8a9a91", fontSize: "1rem", cursor: "pointer", padding: 0, lineHeight: 1 }}>×</button>
    </div>
  );
}

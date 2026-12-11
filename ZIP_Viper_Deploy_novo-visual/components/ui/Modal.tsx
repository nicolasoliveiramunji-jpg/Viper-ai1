"use client";
import { useEffect, type ReactNode } from "react";

/** Janela modal premium: fecha com Esc, com o botão ✕ ou clicando fora.
 *  Trava o scroll do fundo enquanto aberta. Só apresentação — o conteúdo
 *  e as ações continuam por conta de quem usa o modal. */
export default function Modal({ title, onClose, children, wide = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Fechar" className="lead-modal-backdrop absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
      <div className={`lead-modal-panel anim-pop relative w-full ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/10 bg-[#0a100c] shadow-[0_32px_80px_-20px_rgba(0,0,0,.95),0_0_48px_-16px_rgba(43,240,154,.35)]`}>
        <div className="h-[2px] bg-gradient-to-r from-emerald-400/70 via-emerald-400/25 to-transparent" aria-hidden="true" />
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-white/5 bg-[#0a100c]/95 backdrop-blur">
          <h2 className="font-bold text-base leading-snug break-words min-w-0">{title}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="w-9 h-9 shrink-0 grid place-items-center rounded-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 text-lg leading-none transition active:scale-95">✕</button>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </div>
    </div>
  );
}

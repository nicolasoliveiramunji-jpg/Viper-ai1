"use client";
// Confirmação padrão de exclusão (auditoria funcional 2026-12-14,
// F-11): apagar cardápio/grupo/meta não executa mais no primeiro
// clique. Reusa o Modal premium; a ação só roda no botão de confirmar.
import Modal from "./Modal";

export default function ConfirmModal({
  title,
  message,
  confirmLabel = "Apagar",
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-zinc-300 leading-relaxed">{message}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-danger flex-1 sm:flex-none px-5 py-3 text-sm font-bold"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? "Apagando…" : confirmLabel}
        </button>
        <button type="button" className="btn-ghost flex-1 sm:flex-none px-5 py-3 text-sm" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </Modal>
  );
}

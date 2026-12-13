"use client";
import { useCallback, useState } from "react";
import type { ToastData, ToastKind } from "../Toast";
/** Estado simples para o componente Toast: const t = useToastState(); t.show("ok"); <Toast toast={t.toast} onClose={t.close} /> */
export function useToastState() {
  const [toast, setToast] = useState<ToastData | null>(null);
  const show = useCallback((message: string, kind: ToastKind = "success") => setToast({ id: Date.now(), kind, message }), []);
  const close = useCallback(() => setToast(null), []);
  return { toast, show, close };
}

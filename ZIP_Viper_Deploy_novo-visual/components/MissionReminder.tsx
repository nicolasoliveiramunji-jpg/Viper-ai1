"use client";
// Lembrete de missões: com o app aberto, confere a cada 3h (e ao abrir).
// Se faltar missão e já passaram 3h do último lembrete, mostra banner
// e, se a pessoa autorizou, notificação do navegador. Missões feitas
// = silêncio total. Opt-in fica no card de missões em Configurações.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { authedFetch } from "../lib/authed-fetch";
import { useNoticeStack } from "./Toast";

const KEY = "aurora-mission-reminder-at";
const THREE_HOURS = 3 * 60 * 60 * 1000;

export default function MissionReminder() {
  const [missing, setMissing] = useState(0);
  const [show, setShow] = useState(false);
  const checking = useRef(false);
  // Mesma pilha dos toasts: lembrete e toast empilham, nunca sobrepõem.
  const stack = useNoticeStack(show && missing > 0);

  const check = useCallback(async () => {
    if (checking.current || document.visibilityState === "hidden") return;
    checking.current = true;
    try {
      const res = await authedFetch("/api/missions", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (!data) return;
      const left = (data.missions?.length ?? 0) - (data.doneCount ?? 0);
      setMissing(Math.max(0, left));
      if (left <= 0) { setShow(false); return; }
      const last = Number(localStorage.getItem(KEY) ?? 0);
      if (Date.now() - last < THREE_HOURS) return;
      localStorage.setItem(KEY, String(Date.now()));
      setShow(true);
      if ("Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("AURORA AI — missões do dia 🎯", {
            body: `Faltam ${left} ${left === 1 ? "missão" : "missões"} pra fechar o dia. Bora trabalhar!`,
            icon: "/icon.png",
          });
        } catch { /* banner já avisa */ }
      }
    } catch { /* sem rede/sessão: tenta no próximo ciclo */ }
    finally { checking.current = false; }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void check(), 4000);
    const timer = setInterval(() => void check(), THREE_HOURS);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [check]);

  if (!show || missing <= 0 || !stack) return null;
  return createPortal(
    <div className="notice-card card p-4 animate-rise" role="status">
      <div className="flex items-start gap-3">
        <span className="text-2xl" aria-hidden="true">🎯</span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-sm">Faltam {missing} {missing === 1 ? "missão" : "missões"} hoje</p>
          <p className="text-xs text-zinc-400 mt-0.5">Fecha o dia pra manter o streak 🔥</p>
          <div className="flex gap-2 mt-3">
            <Link href="/config?aba=missoes" onClick={() => setShow(false)} className="btn !py-2 text-sm flex-1 text-center">Ver missões</Link>
            <button type="button" onClick={() => setShow(false)} className="btn-ghost !py-2 text-sm">Depois</button>
          </div>
        </div>
        <button type="button" aria-label="Fechar lembrete" onClick={() => setShow(false)} className="grid min-h-[44px] min-w-[44px] -mr-2 -mt-2 shrink-0 place-items-center rounded-xl text-zinc-400 hover:text-white">✕</button>
      </div>
    </div>,
    stack,
  );
}

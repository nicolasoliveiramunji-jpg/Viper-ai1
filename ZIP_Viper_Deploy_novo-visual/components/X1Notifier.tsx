"use client";
// Aviso GLOBAL do AURORA X1: desafiado em qualquer tela do app vê o
// banner na hora (poll leve a cada 20s + ao voltar pra aba), aceita ou
// recusa sem precisar ir até /x1. Também alimenta o badge do menu e,
// com permissão da pessoa, dispara notificação do navegador + som.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import { authedFetch } from "../lib/authed-fetch";
import { setX1Badge, x1SoundEnabled, X1_CHANGED_EVENT } from "../lib/x1-badge";
import { sound } from "../lib/sound";

interface Pending {
  id: string; createdAt: string; durationMinutes: number | null;
  challenger: { id: string; name: string; avatarUrl: string | null };
}
interface Verifying {
  id: string; duelId: string; contestDeadlineAt: string; flags: string[];
  clientName: string; amountCents: number;
  seller: { id: string; name: string; avatarUrl: string | null };
}

const SEEN_KEY = "aurora-x1-seen";
const POLL_MS = 20000;

function modeLabel(min: number | null): string {
  if (min === 1440) return "prazo de 24h depois do aceite";
  if (min === 10080) return "prazo de 7 dias depois do aceite";
  return "sem prazo, primeira venda ganha";
}

export default function X1Notifier() {
  const pathname = usePathname();
  const router = useRouter();
  const [pending, setPending] = useState<Pending[]>([]);
  const [verifying, setVerifying] = useState<Verifying[]>([]);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [accepted, setAccepted] = useState<string | null>(null);
  const [perm, setPerm] = useState<string>("default");
  const checking = useRef(false);
  const firstLoad = useRef(true);

  const alertNew = useCallback((fresh: Pending[]) => {
    if (!fresh.length) return;
    if (x1SoundEnabled()) { try { sound.playChallenge(); } catch { /* sem áudio */ } }
    if ("Notification" in window && Notification.permission === "granted") {
      for (const p of fresh.slice(0, 3)) {
        try {
          const n = new Notification("⚔️ Desafio X1 na AURORA!", {
            body: `${p.challenger.name} te desafiou: quem vender primeiro ganha.`,
            icon: "/icon.png", tag: `x1-${p.id}`,
          });
          n.onclick = () => { window.focus(); router.push("/x1"); n.close(); };
        } catch { /* banner já avisa */ }
      }
    }
    try { navigator.vibrate?.(200); } catch { /* sem vibração */ }
  }, [router]);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const res = await authedFetch("/api/duels?light=1", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      const list: Pending[] = Array.isArray(data?.pending) ? data.pending : [];
      const verList: Verifying[] = Array.isArray(data?.verifying) ? data.verifying : [];
      setPending(list);
      setVerifying(verList);
      setX1Badge(list.length + verList.length);
      // Novo desafio (nunca visto neste aparelho) = alerta. Na primeira
      // carga também alerta: é assim que a pessoa descobre ao abrir o app.
      let seen: string[] = [];
      try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"); } catch { seen = []; }
      const fresh = list.filter((p) => !seen.includes(p.id));
      const freshVer = verList.filter((v) => !seen.includes(`claim-${v.id}`));
      if (fresh.length) alertNew(fresh);
      if (freshVer.length && x1SoundEnabled()) { try { sound.playChallenge(); } catch { /* sem áudio */ } }
      if (fresh.length || freshVer.length) {
        try {
          localStorage.setItem(SEEN_KEY, JSON.stringify(
            [...seen, ...fresh.map((p) => p.id), ...freshVer.map((v) => `claim-${v.id}`)].slice(-50)));
        } catch { /* ignora */ }
      }
      firstLoad.current = false;
    } catch { /* sem rede/sessão: próximo ciclo */ }
    finally { checking.current = false; }
  }, [alertNew]);

  useEffect(() => {
    if ("Notification" in window) setPerm(Notification.permission);
    const first = setTimeout(() => void check(), 1500);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    const onChanged = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener(X1_CHANGED_EVENT, onChanged);
    return () => {
      clearTimeout(first); clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener(X1_CHANGED_EVENT, onChanged);
    };
  }, [check]);

  async function act(p: Pending, action: "accept" | "decline") {
    if (busy) return;
    setBusy(p.id);
    try {
      const res = await authedFetch("/api/duels", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duelId: p.id, action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Não foi possível responder.");
      setPending((prev) => prev.filter((x) => x.id !== p.id));
      setX1Badge(Math.max(0, pending.length - 1));
      if (action === "accept") setAccepted(p.challenger.name);
      void check();
    } catch { void check(); }
    finally { setBusy(""); }
  }

  async function askPermission() {
    if (!("Notification" in window)) return;
    try { setPerm(await Notification.requestPermission()); } catch { /* negado */ }
  }

  // Na própria página do X1 o card de aceite já aparece; banner duplicaria.
  const visible = pathname === "/x1" ? [] : pending.filter((p) => !dismissed.has(p.id));
  const current = visible[0];
  const verVisible = pathname === "/x1" ? [] : verifying.filter((v) => !dismissed.has(`claim-${v.id}`));
  const verCurrent = verVisible[0];

  if (accepted && pathname !== "/x1") {
    return (
      <div className="fixed left-3 right-3 top-[4.5rem] md:left-auto md:right-6 md:top-20 z-40 card p-4 max-w-sm ml-auto animate-rise border-purple-400/40" role="status">
        <p className="font-black text-sm">⚔️ X1 valendo contra {accepted}!</p>
        <p className="text-xs text-zinc-400 mt-1">Quem registrar a primeira venda na Central ganha. Corre 💸</p>
        <div className="flex gap-2 mt-3">
          <Link href="/central" onClick={() => setAccepted(null)} className="btn !py-2 text-sm flex-1 text-center">Registrar venda</Link>
          <Link href="/x1" onClick={() => setAccepted(null)} className="btn-ghost !py-2 text-sm flex-1 text-center">Ver X1</Link>
          <button type="button" aria-label="Fechar" onClick={() => setAccepted(null)} className="btn-ghost !py-2 text-sm">✕</button>
        </div>
      </div>
    );
  }

  if (!current && verCurrent) {
    return (
      <div className="fixed left-3 right-3 top-[4.5rem] md:left-auto md:right-6 md:top-20 z-40 card p-4 max-w-sm ml-auto animate-rise border-amber-400/40" role="alert">
        <div className="flex items-start gap-3">
          <Avatar name={verCurrent.seller.name} src={verCurrent.seller.avatarUrl} size={44} />
          <div className="min-w-0 flex-1">
            <p className="font-black text-sm">🛡️ {verCurrent.seller.name} registrou uma venda no X1</p>
            <p className="text-xs text-zinc-400 mt-0.5">
              {verCurrent.clientName} · {(verCurrent.amountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} ·
              em verificação anti-cheat. Achou fake? Contesta antes de confirmar.
            </p>
            <div className="flex gap-2 mt-3">
              <Link href="/x1" className="btn !py-2.5 text-sm flex-1 text-center">🛡️ Ver verificação</Link>
              <button type="button" onClick={() => setDismissed((x) => new Set(x).add(`claim-${verCurrent.id}`))}
                className="btn-ghost !py-2.5 text-sm flex-1">Depois</button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (!current) return null;
  return (
    <div className="fixed left-3 right-3 top-[4.5rem] md:left-auto md:right-6 md:top-20 z-40 card p-4 max-w-sm ml-auto animate-rise border-purple-400/40 shadow-[0_0_40px_-10px_rgba(168,85,247,.55)]" role="alert">
      <div className="flex items-start gap-3">
        <Avatar name={current.challenger.name} src={current.challenger.avatarUrl} size={44} />
        <div className="min-w-0 flex-1">
          <p className="font-black text-sm">⚔️ {current.challenger.name} te desafiou pro X1!</p>
          <p className="text-xs text-zinc-400 mt-0.5">
            Quem registrar a primeira venda ganha · {modeLabel(current.durationMinutes)}
            {visible.length > 1 ? ` · +${visible.length - 1} desafio(s)` : ""}
          </p>
          <div className="flex gap-2 mt-3">
            <button type="button" disabled={busy === current.id} onClick={() => void act(current, "accept")} className="btn !py-2.5 text-sm flex-1 disabled:opacity-60">
              {busy === current.id ? "…" : "⚔️ Aceitar"}
            </button>
            <button type="button" disabled={busy === current.id} onClick={() => void act(current, "decline")} className="btn-ghost !py-2.5 text-sm flex-1 disabled:opacity-60">Recusar</button>
          </div>
          {perm === "default" && (
            <button type="button" onClick={() => void askPermission()} className="text-xs font-bold text-cyan-200 mt-2.5 underline underline-offset-2">
              🔔 Me avisar no aparelho quando desafiarem
            </button>
          )}
        </div>
        <button type="button" aria-label="Fechar aviso (o desafio continua no X1)" onClick={() => setDismissed((s) => new Set(s).add(current.id))} className="text-zinc-400 hover:text-white px-1 shrink-0">✕</button>
      </div>
    </div>
  );
}

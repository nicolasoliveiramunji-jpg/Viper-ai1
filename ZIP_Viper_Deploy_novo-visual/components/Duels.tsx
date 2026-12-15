"use client";
// AURORA X1 — duelo entre membros (página própria /x1).
// Quem registrar a primeira venda depois do aceite ganha. Sem aposta.
import { useCallback, useEffect, useRef, useState } from "react";
import Avatar from "./Avatar";
import { authedFetch } from "../lib/authed-fetch";

interface Person { id: string; name: string; avatarUrl: string | null }
interface Duel {
  id: string; status: string; createdAt: string; acceptedAt: string | null;
  finishedAt: string | null; winnerId: string | null;
  challenger: Person; challenged: Person; iChallenged: boolean; iWon: boolean;
}
export interface Opponent { id: string; name: string; avatarUrl: string | null; isYou: boolean }

function elapsed(from: string | null, to: string | null, now: number): string {
  if (!from) return "—";
  const ms = Math.max(0, (to ? new Date(to).getTime() : now) - new Date(from).getTime());
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}min` : `${m}min ${String(sec).padStart(2, "0")}s`;
}

export default function Duels({ opponents: opponentsProp }: { opponents?: Opponent[] } = {}) {
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [opponents, setOpponents] = useState<Opponent[]>(opponentsProp ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [pick, setPick] = useState("");
  const [now, setNow] = useState(Date.now());
  const celebrated = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/duels", { cache: "no-store" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar os duelos.");
      setDuels(payload.duels ?? []); if (Array.isArray(payload.opponents)) setOpponents(payload.opponents); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os duelos."); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  // Status ao vivo: relógio do duelo + confere vencedor a cada 30s.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => void load(), 30000);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [load]);

  async function act(body: Record<string, string>, key: string) {
    if (busy) return;
    setBusy(key);
    try {
      const res = await authedFetch("/api/duels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível salvar.");
      setDuels(payload.duels ?? []); if (Array.isArray(payload.opponents)) setOpponents(payload.opponents); setError(""); setPick("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(""); }
  }

  const open = duels?.find((d) => d.status === "pending" || d.status === "active");
  const history = (duels ?? []).filter((d) => !["pending", "active"].includes(d.status));
  const lastWin = history.find((d) => d.status === "finished" && d.iWon);
  const showCelebration = lastWin && !celebrated.current.has(lastWin.id) &&
    Date.now() - new Date(lastWin.finishedAt ?? 0).getTime() < 24 * 3600 * 1000;

  const vs = (d: Duel) => (
    <div className="flex items-center justify-center gap-3 sm:gap-5 py-2">
      {[d.challenger, d.challenged].map((p, i) => (
        <div key={p.id} className="flex items-center gap-3 sm:gap-5">
          {i === 1 && <span className="font-black text-purple-300 text-lg">X1</span>}
          <div className="text-center min-w-0">
            <div className="flex justify-center"><Avatar name={p.name} src={p.avatarUrl} size={52} /></div>
            <div className="font-bold text-sm truncate max-w-[110px] mt-1">{p.name}</div>
            {d.winnerId === p.id && <div className="text-xs font-black text-amber-300">🏆 VENCEU</div>}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <section aria-label="AURORA X1" className="space-y-3">
      <h2 className="section-title text-lg">⚔️ AURORA X1</h2>
      <p className="text-xs text-zinc-500 -mt-1">Desafia um membro: quem registrar a primeira venda depois do aceite, ganha. Sem aposta, só honra 😤</p>
      {error && <div className="card p-3 text-sm text-red-300" role="alert">{error}</div>}

      {showCelebration && (
        <div className="card p-5 text-center animate-rise border-amber-400/40">
          <div className="text-4xl" aria-hidden="true">🏆🎉💸</div>
          <p className="font-black text-xl mt-2">VOCÊ VENCEU O X1!</p>
          <p className="text-sm text-zinc-400 mt-1">Primeira venda registrada em {elapsed(lastWin.acceptedAt, lastWin.finishedAt, now)}. Os guri tão voando 🚀</p>
          <button type="button" className="btn-ghost !py-2 text-sm mt-3" onClick={() => { celebrated.current.add(lastWin.id); setNow(Date.now()); }}>Fechar</button>
        </div>
      )}

      {!duels && !error && <div className="card p-5 text-sm text-zinc-400">Carregando duelos…</div>}

      {duels && open && (
        <div className="card p-4 animate-rise">
          {vs(open)}
          {open.status === "pending" && open.iChallenged && (
            <>
              <p className="text-center text-sm text-zinc-300">Desafio enviado pra <strong>{open.challenged.name}</strong>. Esperando aceitar…</p>
              <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "cancel" }, open.id)} className="btn-ghost !py-2 text-sm w-full mt-3 disabled:opacity-60">Cancelar desafio</button>
            </>
          )}
          {open.status === "pending" && !open.iChallenged && (
            <>
              <p className="text-center text-sm text-zinc-300"><strong>{open.challenger.name}</strong> te desafiou pro X1! Aceita?</p>
              <div className="flex gap-2 mt-3">
                <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "accept" }, open.id)} className="btn !py-2.5 text-sm flex-1 disabled:opacity-60">⚔️ Aceitar X1</button>
                <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "decline" }, open.id)} className="btn-ghost !py-2.5 text-sm flex-1 disabled:opacity-60">Recusar</button>
              </div>
            </>
          )}
          {open.status === "active" && (
            <div className="text-center">
              <p className="font-black text-2xl tabular-nums">⏱️ {elapsed(open.acceptedAt, null, now)}</p>
              <p className="text-sm text-zinc-400 mt-1">Valendo! Quem registrar a primeira venda na Central ganha o X1 💸</p>
            </div>
          )}
        </div>
      )}

      {duels && !open && (
        <div className="card p-4">
          <label className="text-sm font-bold" htmlFor="x1-opponent">Desafiar um membro</label>
          <div className="flex flex-col sm:flex-row gap-2 mt-2">
            <select id="x1-opponent" value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1 min-h-[44px]">
              <option value="">Escolhe o oponente…</option>
              {opponents.filter((o) => !o.isYou).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button type="button" disabled={!pick || busy === "create"} onClick={() => void act({ opponentId: pick }, "create")} className="btn !py-2.5 text-sm disabled:opacity-60">
              {busy === "create" ? "Desafiando…" : "⚔️ Desafiar pro X1"}
            </button>
          </div>
          {opponents.filter((o) => !o.isYou).length === 0 && <p className="text-xs text-zinc-500 mt-2">Ainda não tem outro membro ativo pra desafiar. Chama a tropa pra AURORA!</p>}
        </div>
      )}

      {history.length > 0 && (
        <div className="card divide-y divide-white/5 overflow-hidden">
          <p className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-500">Histórico de X1</p>
          {history.slice(0, 10).map((d) => {
            const rival = d.iChallenged ? d.challenged : d.challenger;
            const label = d.status === "finished" ? (d.iWon ? "🏆 Você venceu" : "💀 Você perdeu")
              : d.status === "declined" ? "Recusado" : "Cancelado";
            return (
              <div key={d.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar name={rival.name} src={rival.avatarUrl} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">vs {rival.name}</div>
                  <div className="text-xs text-zinc-500">{new Date(d.createdAt).toLocaleDateString("pt-BR")}{d.status === "finished" ? ` · decidiu em ${elapsed(d.acceptedAt, d.finishedAt, now)}` : ""}</div>
                </div>
                <span className="text-sm font-bold shrink-0">{label}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

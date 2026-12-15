"use client";
// AURORA X1 — duelo entre membros (página própria /x1).
// Quem registrar a primeira venda depois do aceite ganha, mas a
// venda entra em VERIFICAÇÃO anti-cheat antes de declarar vencedor:
// janela de contestação de 2h, flags suspeitas seguram até o dono
// revisar, vendedor anexa prova (nota + lead/site), oponente
// contesta, dono aprova/rejeita. Sem aposta, sem XP.
// Desafio recebido avisa em qualquer tela (X1Notifier + badge).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "./Avatar";
import { authedFetch } from "../lib/authed-fetch";
import { notifyX1Changed, setX1Badge, setX1SoundEnabled, x1SoundEnabled } from "../lib/x1-badge";

interface Person { id: string; name: string; avatarUrl: string | null }
interface Claim {
  id: string; status: string; sellerId: string; iAmSeller: boolean;
  clientName: string; amountCents: number; saleCreatedAt: string;
  flags: string[]; proofNote: string | null;
  linkedLeadId: string | null; linkedSiteId: string | null;
  contestReason: string | null; contestDeadlineAt: string;
  decidedAt: string | null; reviewNote: string | null;
}
interface Duel {
  id: string; status: string; createdAt: string; acceptedAt: string | null;
  finishedAt: string | null; winnerId: string | null;
  durationMinutes: number | null; deadlineAt: string | null;
  challenger: Person; challenged: Person; iChallenged: boolean; iWon: boolean;
  claim: Claim | null;
}
interface ReviewItem extends Claim {
  duelId: string; sellerName: string; opponentName: string;
  linkedLeadName: string | null; linkedSiteUrl: string | null;
}
export interface Opponent { id: string; name: string; avatarUrl: string | null; isYou: boolean }

const MODES: { value: string; label: string; hint: string }[] = [
  { value: "", label: "♾️ Livre", hint: "sem prazo" },
  { value: "1440", label: "⚡ 24h", hint: "decide hoje/amanhã" },
  { value: "10080", label: "📅 7 dias", hint: "semana inteira" },
];

const FLAG_LABEL: Record<string, string> = {
  "valor-muito-baixo": "⚠️ Valor muito baixo (menos de R$ 10)",
  "venda-instantanea": "⚠️ Venda registrada menos de 5min após o aceite",
  "cliente-repetido": "⚠️ Cliente já usado em venda anterior",
  "data-retroativa": "⚠️ Data da venda anterior ao aceite",
  "sem-vinculo": "ℹ️ Sem lead/site vinculado ainda",
};
const HARD_FLAGS = ["valor-muito-baixo", "venda-instantanea", "cliente-repetido", "data-retroativa"];

function elapsedMs(from: string | null, to: string | null, now: number): number {
  if (!from) return 0;
  return Math.max(0, (to ? new Date(to).getTime() : now) - new Date(from).getTime());
}
function fmtMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}min` : `${m}min ${String(sec).padStart(2, "0")}s`;
}
function modeLabel(min: number | null): string {
  return min === 1440 ? "modo 24h" : min === 10080 ? "modo 7 dias" : "modo livre";
}
const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function Duels({ opponents: opponentsProp }: { opponents?: Opponent[] } = {}) {
  const [duels, setDuels] = useState<Duel[] | null>(null);
  const [opponents, setOpponents] = useState<Opponent[]>(opponentsProp ?? []);
  const [reviewQueue, setReviewQueue] = useState<ReviewItem[]>([]);
  const [proofOptions, setProofOptions] = useState<{ leads: { id: string; name: string }[]; sites: { id: string; url: string }[] }>({ leads: [], sites: [] });
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [pick, setPick] = useState("");
  const [mode, setMode] = useState("");
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState("");
  const [perm, setPerm] = useState<string>("default");
  const [soundOn, setSoundOn] = useState(true);
  const [proofNote, setProofNote] = useState("");
  const [proofLead, setProofLead] = useState("");
  const [proofSite, setProofSite] = useState("");
  const [contestReason, setContestReason] = useState("");
  const celebrated = useRef<Set<string>>(new Set());

  const applyPayload = useCallback((payload: any) => {
    setDuels(payload.duels ?? []);
    if (Array.isArray(payload.opponents)) setOpponents(payload.opponents);
    if (Array.isArray(payload.reviewQueue)) setReviewQueue(payload.reviewQueue);
    if (payload.proofOptions) setProofOptions(payload.proofOptions);
    if (typeof payload.isOwner === "boolean") setIsOwner(payload.isOwner);
    if (typeof payload.pendingCount === "number") setX1Badge(payload.pendingCount);
    if (payload.warning) setNotice(payload.warning);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/duels", { cache: "no-store" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar os duelos.");
      applyPayload(payload); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os duelos."); }
  }, [applyPayload]);

  useEffect(() => {
    void load();
    setSoundOn(x1SoundEnabled());
    if ("Notification" in window) setPerm(Notification.permission);
  }, [load]);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => void load(), 20000);
    return () => { clearInterval(tick); clearInterval(poll); };
  }, [load]);

  async function act(body: Record<string, unknown>, key: string, okMsg?: string) {
    if (busy) return;
    setBusy(key); setNotice("");
    try {
      const res = await authedFetch("/api/duels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível salvar.");
      applyPayload(payload); setError(""); setPick("");
      if (okMsg) setNotice(okMsg);
      notifyX1Changed();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(""); }
  }

  function challengeBody(opponentId: string) {
    return mode ? { opponentId, durationMinutes: Number(mode) } : { opponentId };
  }

  async function copyShare(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* sem clipboard */ }
      ta.remove();
    }
    setCopied(key);
    setTimeout(() => setCopied(""), 2500);
  }
  const shareText = (rivalName?: string) =>
    `⚔️ Te desafio pro AURORA X1${rivalName ? `, ${rivalName}` : ""}! Quem registrar a primeira venda ganha (${modeLabel(mode ? Number(mode) : null)}). Aceita lá: ${window.location.origin}/x1`;

  const open = duels?.find((d) => ["pending", "active", "verifying"].includes(d.status));
  const history = useMemo(
    () => (duels ?? []).filter((d) => !["pending", "active", "verifying"].includes(d.status)),
    [duels],
  );
  const finished = history.filter((d) => d.status === "finished");
  const lastWin = history.find((d) => d.status === "finished" && d.iWon);
  const showCelebration = lastWin && !celebrated.current.has(lastWin.id) &&
    Date.now() - new Date(lastWin.finishedAt ?? 0).getTime() < 24 * 3600 * 1000;

  const stats = useMemo(() => {
    const wins = finished.filter((d) => d.iWon).length;
    const draws = finished.filter((d) => !d.winnerId).length;
    const losses = finished.length - wins - draws;
    const winTimes = finished.filter((d) => d.iWon)
      .map((d) => elapsedMs(d.acceptedAt, d.finishedAt, now)).filter((ms) => ms > 0);
    const fastest = winTimes.length ? Math.min(...winTimes) : null;
    let streak = 0; let streakKind: "win" | "loss" | null = null;
    for (const d of finished) {
      const kind = d.iWon ? "win" : d.winnerId ? "loss" : null;
      if (!kind) break;
      if (!streakKind) { streakKind = kind; streak = 1; }
      else if (kind === streakKind) streak += 1;
      else break;
    }
    const winRate = wins + losses > 0 ? Math.round((wins / (wins + losses)) * 100) : null;
    return { wins, losses, draws, total: finished.length, fastest, streak, streakKind, winRate };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duels]);

  const rivalCard = useMemo(() => {
    const byRival = new Map<string, { person: Person; wins: number; losses: number; draws: number; games: number }>();
    for (const d of finished) {
      const rival = d.iChallenged ? d.challenged : d.challenger;
      const row = byRival.get(rival.id) ?? { person: rival, wins: 0, losses: 0, draws: 0, games: 0 };
      row.games += 1;
      if (d.iWon) row.wins += 1; else if (d.winnerId) row.losses += 1; else row.draws += 1;
      byRival.set(rival.id, row);
    }
    return Array.from(byRival.values()).sort((a, b) => b.games - a.games)[0] ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duels]);

  const vs = (d: Duel) => (
    <div className="flex items-center justify-center gap-3 sm:gap-5 py-2">
      {[d.challenger, d.challenged].map((p, i) => (
        <div key={p.id} className="flex items-center gap-3 sm:gap-5">
          {i === 1 && (
            <span className="font-black text-lg bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent anim-pop">X1</span>
          )}
          <div className="text-center min-w-0">
            <div className="flex justify-center"><Avatar name={p.name} src={p.avatarUrl} size={52} /></div>
            <div className="font-bold text-sm truncate max-w-[110px] mt-1">{p.name}</div>
            {d.winnerId === p.id && <div className="text-xs font-black text-amber-300">🏆 VENCEU</div>}
          </div>
        </div>
      ))}
    </div>
  );

  const flagsList = (flags: string[]) => flags.length > 0 && (
    <ul className="text-left space-y-1 mt-2">
      {flags.map((f) => (
        <li key={f} className={`text-xs font-bold ${HARD_FLAGS.includes(f) ? "text-amber-300" : "text-zinc-500"}`}>
          {FLAG_LABEL[f] ?? f}
        </li>
      ))}
    </ul>
  );

  const deadlineLeft = open?.status === "active" && open.deadlineAt
    ? new Date(open.deadlineAt).getTime() - now : null;
  const deadlinePct = open?.status === "active" && open.deadlineAt && open.acceptedAt
    ? Math.min(100, Math.max(0,
        ((now - new Date(open.acceptedAt).getTime()) /
          (new Date(open.deadlineAt).getTime() - new Date(open.acceptedAt).getTime())) * 100))
    : null;
  const claim = open?.status === "verifying" ? open.claim : null;
  const contestLeft = claim ? new Date(claim.contestDeadlineAt).getTime() - now : null;
  const claimHard = claim?.flags.some((f) => HARD_FLAGS.includes(f)) ?? false;

  return (
    <section aria-label="AURORA X1" className="space-y-3">
      <h2 className="section-title text-lg">⚔️ Seu X1</h2>
      {error && <div className="card p-3 text-sm text-red-300" role="alert">{error}</div>}
      {notice && <div className="card p-3 text-sm text-amber-200" role="status">{notice}</div>}

      {showCelebration && (
        <div className="card p-5 text-center animate-rise border-amber-400/40">
          <div className="text-4xl" aria-hidden="true">🏆🎉💸</div>
          <p className="font-black text-xl mt-2">VOCÊ VENCEU O X1!</p>
          <p className="text-sm text-zinc-400 mt-1">Venda verificada e aprovada em {fmtMs(elapsedMs(lastWin.acceptedAt, lastWin.finishedAt, now))}. Os guri tão voando 🚀</p>
          <div className="flex flex-wrap gap-2 justify-center mt-3">
            {!open && (
              <button type="button" disabled={busy === "rematch"} className="btn !py-2 text-sm disabled:opacity-60"
                onClick={() => void act(challengeBody((lastWin.iChallenged ? lastWin.challenged : lastWin.challenger).id), "rematch")}>
                🔁 Revanche
              </button>
            )}
            <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => void copyShare(`🏆 Ganhei o AURORA X1 em ${fmtMs(elapsedMs(lastWin.acceptedAt, lastWin.finishedAt, now))}! Quem é o próximo? ${window.location.origin}/x1`, "win")}>
              {copied === "win" ? "✓ Copiado" : "📋 Copiar vitória"}
            </button>
            <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => { celebrated.current.add(lastWin.id); setNow(Date.now()); }}>Fechar</button>
          </div>
        </div>
      )}

      {!duels && !error && (
        <div className="card p-5 space-y-2" aria-label="Carregando duelos">
          <div className="h-4 w-2/3 rounded bg-white/10 animate-pulse" />
          <div className="h-4 w-1/2 rounded bg-white/10 animate-pulse" />
          <div className="h-10 rounded-xl bg-white/5 animate-pulse" />
        </div>
      )}

      {duels && stats.total > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 stagger">
            {[
              { label: "Vitórias", value: `🏆 ${stats.wins}` },
              { label: "Derrotas", value: `💀 ${stats.losses}` },
              { label: "Vitória mais rápida", value: stats.fastest ? `⚡ ${fmtMs(stats.fastest)}` : "—" },
              {
                label: stats.streakKind === "loss" ? "Sequência" : "Sequência de vitórias",
                value: stats.streak > 0
                  ? `${stats.streakKind === "win" ? "🔥" : "🧊"} ${stats.streak}`
                  : "—",
              },
            ].map((c) => (
              <div key={c.label} className="card p-3 text-center">
                <div className="font-black text-lg leading-tight">{c.value}</div>
                <div className="text-[11px] text-zinc-500 mt-0.5">{c.label}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-zinc-500">
            {stats.total} X1(s) decididos
            {stats.winRate !== null ? ` · ${stats.winRate}% de vitórias` : ""}
            {stats.draws > 0 ? ` · 🤝 ${stats.draws} empate(s)` : ""}
          </p>
        </>
      )}

      {duels && rivalCard && rivalCard.games >= 2 && (
        <div className="card p-4 flex items-center gap-3">
          <Avatar name={rivalCard.person.name} src={rivalCard.person.avatarUrl} size={44} />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm truncate">😤 Rivalidade: {rivalCard.person.name}</p>
            <p className="text-xs text-zinc-400">
              {rivalCard.games} X1s · você {rivalCard.wins} × {rivalCard.losses} {rivalCard.person.name.split(" ")[0]}
              {rivalCard.draws ? ` · ${rivalCard.draws} empate(s)` : ""}
            </p>
          </div>
          {!open && (
            <button type="button" disabled={busy === "rival"} className="btn !py-2 text-sm shrink-0 disabled:opacity-60"
              onClick={() => void act(challengeBody(rivalCard.person.id), "rival")}>
              🔁 Revanche
            </button>
          )}
        </div>
      )}

      {duels && open && (
        <div className="card p-4 animate-rise">
          {vs(open)}
          <p className="text-center text-xs text-zinc-500">{modeLabel(open.durationMinutes)}</p>
          {open.status === "pending" && open.iChallenged && (
            <>
              <p className="text-center text-sm text-zinc-300 mt-1">Desafio enviado pra <strong>{open.challenged.name}</strong>. Esperando aceitar… (ele recebe o aviso em qualquer tela)</p>
              <div className="flex gap-2 mt-3">
                <button type="button" className="btn-ghost !py-2 text-sm flex-1" onClick={() => void copyShare(shareText(open.challenged.name), "pending")}>
                  {copied === "pending" ? "✓ Copiado" : "📋 Copiar desafio"}
                </button>
                <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "cancel" }, open.id)} className="btn-ghost !py-2 text-sm flex-1 disabled:opacity-60">Cancelar desafio</button>
              </div>
            </>
          )}
          {open.status === "pending" && !open.iChallenged && (
            <>
              <p className="text-center text-sm text-zinc-300 mt-1"><strong>{open.challenger.name}</strong> te desafiou pro X1! Aceita?</p>
              <div className="flex gap-2 mt-3">
                <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "accept" }, open.id)} className="btn !py-2.5 text-sm flex-1 disabled:opacity-60">⚔️ Aceitar X1</button>
                <button type="button" disabled={busy === open.id} onClick={() => void act({ duelId: open.id, action: "decline" }, open.id)} className="btn-ghost !py-2.5 text-sm flex-1 disabled:opacity-60">Recusar</button>
              </div>
            </>
          )}
          {open.status === "active" && (
            <div className="text-center mt-1">
              <p className="font-black text-2xl tabular-nums">⏱️ {fmtMs(elapsedMs(open.acceptedAt, null, now))}</p>
              {deadlineLeft !== null && (
                <>
                  <p className={`text-sm font-bold mt-1 ${deadlineLeft < 3600000 ? "text-red-300" : "text-amber-200"}`}>
                    {deadlineLeft > 0 ? `⏳ Faltam ${fmtMs(deadlineLeft)} pro prazo` : "⏳ Prazo vencendo…"}
                  </p>
                  {deadlinePct !== null && (
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden mt-2" role="progressbar"
                      aria-valuenow={Math.round(deadlinePct)} aria-valuemin={0} aria-valuemax={100} aria-label="Tempo do prazo usado">
                      <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all duration-1000"
                        style={{ width: `${deadlinePct}%` }} />
                    </div>
                  )}
                </>
              )}
              <p className="text-sm text-zinc-400 mt-2">Valendo! Quem registrar a primeira venda na Central ganha o X1 💸 A venda passa por verificação anti-cheat antes de declarar o vencedor 🛡️</p>
              <Link href="/central" className="btn inline-block !py-2.5 text-sm mt-3">💸 Registrar venda na Central</Link>
            </div>
          )}
          {open.status === "verifying" && claim && (
            <div className="mt-2">
              <p className="text-center font-black text-lg">🛡️ Venda em verificação</p>
              <p className="text-center text-sm text-zinc-300 mt-1">
                {claim.iAmSeller ? "Você registrou" : "O rival registrou"} a venda pra{" "}
                <strong>{claim.clientName}</strong> de <strong>{brl(claim.amountCents)}</strong>.
                O vencedor só é declarado depois da verificação.
              </p>
              {flagsList(claim.flags)}
              {claim.status === "contested" ? (
                <p className="text-sm text-amber-200 mt-2">
                  🚨 Contestada{claim.contestReason ? `: “${claim.contestReason}”` : ""}. Aguardando revisão do dono.
                </p>
              ) : claimHard ? (
                <p className="text-sm text-amber-200 mt-2">⚠️ Venda com sinal suspeito: aguardando revisão do dono pra aprovar.</p>
              ) : (
                <p className="text-sm text-zinc-400 mt-2">
                  {contestLeft !== null && contestLeft > 0
                    ? `⏳ Janela de contestação: faltam ${fmtMs(contestLeft)}. Sem contestação, a vitória é confirmada sozinha.`
                    : "⏳ Confirmando a vitória…"}
                </p>
              )}
              {claim.proofNote && (
                <p className="text-sm text-zinc-300 mt-2">🧾 Prova: “{claim.proofNote}”</p>
              )}

              {claim.iAmSeller && (
                <div className="mt-3 space-y-2">
                  <label className="text-sm font-bold block" htmlFor="x1-proof">🧾 Anexar prova da venda</label>
                  <textarea id="x1-proof" value={proofNote} onChange={(e) => setProofNote(e.target.value)}
                    rows={2} maxLength={500}
                    placeholder="Ex.: fechei pelo WhatsApp, Pix recebido, site já entregue…"
                    className="w-full" />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select aria-label="Vincular lead" value={proofLead} onChange={(e) => setProofLead(e.target.value)} className="flex-1 min-h-[44px]">
                      <option value="">Vincular lead (opcional)</option>
                      {proofOptions.leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                    <select aria-label="Vincular site" value={proofSite} onChange={(e) => setProofSite(e.target.value)} className="flex-1 min-h-[44px]">
                      <option value="">Vincular site (opcional)</option>
                      {proofOptions.sites.map((s) => <option key={s.id} value={s.id}>{s.url}</option>)}
                    </select>
                  </div>
                  <button type="button" disabled={busy === "proof"}
                    className="btn !py-2.5 text-sm w-full disabled:opacity-60"
                    onClick={() => void act(
                      { action: "proof", claimId: claim.id, proofNote, leadId: proofLead || undefined, siteId: proofSite || undefined },
                      "proof", "🧾 Prova salva! Isso ajuda na verificação.")}>
                    {busy === "proof" ? "Salvando…" : "🧾 Salvar prova"}
                  </button>
                </div>
              )}

              {!claim.iAmSeller && claim.status === "pending" && (
                <div className="mt-3 space-y-2">
                  <label className="text-sm font-bold block" htmlFor="x1-contest">🚨 Achou a venda fake?</label>
                  <input id="x1-contest" value={contestReason} onChange={(e) => setContestReason(e.target.value)}
                    maxLength={500} placeholder="Motivo da contestação…" className="w-full min-h-[44px]" />
                  <button type="button" disabled={busy === "contest" || contestReason.trim().length < 3}
                    className="btn-ghost !py-2.5 text-sm w-full disabled:opacity-60"
                    onClick={() => void act(
                      { action: "contest", claimId: claim.id, reason: contestReason },
                      "contest", "🚨 Contestação enviada! O dono vai revisar.")}>
                    {busy === "contest" ? "Contestando…" : "🚨 Contestar essa venda"}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {isOwner && reviewQueue.length > 0 && (
        <div className="card p-4 border-amber-400/40">
          <h3 className="font-black">👑 Revisão do dono ({reviewQueue.length})</h3>
          <p className="text-xs text-zinc-500 mt-1">Vendas de X1 contestadas ou com sinal suspeito. Aprova quem vendeu de verdade; rejeita e o duelo reabre.</p>
          <div className="space-y-3 mt-3">
            {reviewQueue.map((r) => (
              <article key={r.id} className="rounded-2xl border border-white/10 p-3">
                <p className="text-sm">
                  <strong>{r.sellerName}</strong> × {r.opponentName} — venda pra{" "}
                  <strong>{r.clientName}</strong> de <strong>{brl(r.amountCents)}</strong>
                  {r.status === "contested" ? " · 🚨 contestada" : ""}
                </p>
                {flagsList(r.flags)}
                {r.contestReason && <p className="text-xs text-amber-200 mt-1.5">Contestação: “{r.contestReason}”</p>}
                {r.proofNote && <p className="text-xs text-zinc-300 mt-1">🧾 Prova: “{r.proofNote}”</p>}
                {r.linkedLeadName && <p className="text-xs text-zinc-400 mt-1">🎯 Lead vinculado: {r.linkedLeadName}</p>}
                {r.linkedSiteUrl && <p className="text-xs text-zinc-400 mt-1 break-all">🌐 Site vinculado: {r.linkedSiteUrl}</p>}
                <div className="flex gap-2 mt-3">
                  <button type="button" disabled={busy === `rev-${r.id}`}
                    className="btn !py-2 text-sm flex-1 disabled:opacity-60"
                    onClick={() => void act({ action: "review", claimId: r.id, decision: "approve" }, `rev-${r.id}`, "🏆 Venda aprovada, vencedor declarado!")}>
                    ✅ Aprovar venda
                  </button>
                  <button type="button" disabled={busy === `rev-${r.id}`}
                    className="btn-ghost !py-2 text-sm flex-1 disabled:opacity-60"
                    onClick={() => void act({ action: "review", claimId: r.id, decision: "reject" }, `rev-${r.id}`, "🚫 Venda rejeitada, duelo reaberto.")}>
                    🚫 Rejeitar
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {duels && !open && (
        <div className="card p-4">
          <label className="text-sm font-bold" htmlFor="x1-opponent">⚔️ Desafiar um membro</label>
          <div className="flex flex-col sm:flex-row gap-2 mt-2">
            <select id="x1-opponent" value={pick} onChange={(e) => setPick(e.target.value)} className="flex-1 min-h-[44px]">
              <option value="">Escolhe o oponente…</option>
              {opponents.filter((o) => !o.isYou).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button type="button" disabled={!pick || busy === "create"} onClick={() => void act(challengeBody(pick), "create")} className="btn !py-2.5 text-sm disabled:opacity-60">
              {busy === "create" ? "Desafiando…" : "⚔️ Desafiar pro X1"}
            </button>
          </div>
          <div className="flex gap-2 mt-3" role="group" aria-label="Modo de tempo do X1">
            {MODES.map((m) => (
              <button key={m.value || "livre"} type="button" onClick={() => setMode(m.value)}
                aria-pressed={mode === m.value}
                className={`flex-1 rounded-xl border px-2 py-2 text-sm transition active:scale-[.98] ${mode === m.value ? "border-purple-400/60 bg-purple-500/15 text-purple-100 font-black" : "border-white/10 text-zinc-400 hover:bg-white/5"}`}>
                {m.label}
                <span className="block text-[11px] font-normal text-zinc-500">{m.hint}</span>
              </button>
            ))}
          </div>
          <button type="button" className="btn-ghost !py-2 text-sm w-full mt-3"
            onClick={() => void copyShare(shareText(opponents.find((o) => o.id === pick)?.name), "share")}>
            {copied === "share" ? "✓ Desafio copiado" : "📋 Copiar texto do desafio"}
          </button>
          {opponents.filter((o) => !o.isYou).length === 0 && <p className="text-xs text-zinc-500 mt-2">Ainda não tem outro membro ativo pra desafiar. Chama a tropa pra AURORA!</p>}
        </div>
      )}

      <div className="card p-4">
        <p className="text-sm font-bold">🔔 Avisos de desafio</p>
        <p className="text-xs text-zinc-500 mt-1">Com o app aberto, o aviso aparece em qualquer tela e o menu mostra o contador. Ativa a notificação do aparelho pra não perder nenhum X1.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          {perm === "granted" ? (
            <span className="text-sm font-bold text-emerald-300">✓ Notificação do aparelho ativa</span>
          ) : perm === "denied" ? (
            <span className="text-sm text-zinc-400">Notificação bloqueada no navegador — libera nas configurações do site.</span>
          ) : (
            <button type="button" className="btn !py-2 text-sm" onClick={async () => {
              if ("Notification" in window) {
                try { setPerm(await Notification.requestPermission()); } catch { /* negado */ }
              }
            }}>🔔 Ativar notificação</button>
          )}
          <button type="button" aria-pressed={soundOn} className="btn-ghost !py-2 text-sm"
            onClick={() => { const next = !soundOn; setSoundOn(next); setX1SoundEnabled(next); }}>
            {soundOn ? "🔊 Som do desafio: ligado" : "🔇 Som do desafio: desligado"}
          </button>
        </div>
      </div>

      {history.length > 0 && (
        <div className="card divide-y divide-white/5 overflow-hidden">
          <p className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-zinc-500">Histórico de X1</p>
          {history.slice(0, 15).map((d) => {
            const rival = d.iChallenged ? d.challenged : d.challenger;
            const label = d.status === "finished"
              ? (d.iWon ? "🏆 Você venceu" : d.winnerId ? "💀 Você perdeu" : "🤝 Empate")
              : d.status === "declined" ? "Recusado" : "Cancelado";
            const border = d.status === "finished" && d.iWon
              ? "border-l-4 border-l-amber-400"
              : d.status === "finished" && d.winnerId
                ? "border-l-4 border-l-red-400/60"
                : "border-l-4 border-l-transparent";
            return (
              <div key={d.id} className={`flex items-center gap-3 px-4 py-3 ${border}`}>
                <Avatar name={rival.name} src={rival.avatarUrl} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">vs {rival.name}</div>
                  <div className="text-xs text-zinc-500">
                    {new Date(d.createdAt).toLocaleDateString("pt-BR")} · {modeLabel(d.durationMinutes)}
                    {d.status === "finished" && d.winnerId ? ` · decidiu em ${fmtMs(elapsedMs(d.acceptedAt, d.finishedAt, now))}` : ""}
                    {d.claim?.status === "approved" ? " · 🛡️ venda verificada" : ""}
                    {d.claim?.status === "rejected" ? " · 🚫 venda rejeitada na verificação" : ""}
                  </div>
                </div>
                <span className="text-sm font-bold shrink-0">{label}</span>
                {!open && d.status === "finished" && (
                  <button type="button" disabled={busy === `re-${d.id}`} aria-label={`Revanche contra ${rival.name}`}
                    className="btn-ghost !py-1.5 !px-2.5 text-xs shrink-0 disabled:opacity-60"
                    onClick={() => void act(challengeBody(rival.id), `re-${d.id}`)}>
                    🔁
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

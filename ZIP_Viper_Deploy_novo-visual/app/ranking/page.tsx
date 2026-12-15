"use client";
// AURORA Ranking — missões diárias + ranking simples.
// Sem XP/nível: conta missões feitas e vendas. Automáticas são
// conferidas no servidor; manuais são check honesto do usuário.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Avatar from "../../components/Avatar";
import PageHeader from "../../components/ui/PageHeader";
import { MISSIONS, MISSION_BY_ID } from "../../lib/missions";
import { authedFetch } from "../../lib/authed-fetch";
import Duels from "../../components/Duels";

interface MissionState { id: string; count: number; target: number; done: boolean; kind: "auto" | "manual" }
interface RankRow { id: string; name: string; avatarUrl: string | null; isOwner: boolean; isYou: boolean; missionsDone: number; missionsToday: number; sales: number; sites: number; position: number }
interface Payload { day: string; missions: MissionState[]; totalDone: number; streak: number; doneCount: number; tierLabel?: string; ranking: RankRow[]; myPosition: number | null }

const MEDALS = ["🥇", "🥈", "🥉"];

export default function RankingPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [tab, setTab] = useState<"geral" | "hoje">("geral");

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/ranking", { cache: "no-store" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar o ranking.");
      setData(payload); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar o ranking."); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function check(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      const res = await authedFetch("/api/ranking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mission: id }) });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível salvar.");
      setData(payload);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(""); }
  }

  const ranking = data ? [...data.ranking].sort((a, b) =>
    tab === "hoje"
      ? b.missionsToday - a.missionsToday || b.sales - a.sales || a.name.localeCompare(b.name)
      : a.position - b.position) : [];
  const podium = ranking.slice(0, 3);
  const rest = ranking.slice(3);
  const me = data?.ranking.find((r) => r.isYou);
  const pctDay = data ? Math.round((data.doneCount / MISSIONS.length) * 100) : 0;

  return (
    <div className="page-enter space-y-5">
      <PageHeader eyebrow="AURORA Ranking" title="Missões do dia 🏆"
        description="Trabalha, marca missão feita e sobe no ranking. Reseta todo dia à meia-noite (horário de Brasília)." />

      {error && <div className="card p-4 text-sm text-red-300" role="alert">{error} <button type="button" className="underline font-bold" onClick={() => void load()}>Tentar de novo</button></div>}
      {!data && !error && <div className="card p-6 text-zinc-400 text-sm">Carregando missões…</div>}

      {data && (
        <>
          <section className="grid grid-cols-3 gap-2 sm:gap-3" aria-label="Seu progresso">
            <div className="card p-3 sm:p-4 text-center animate-rise">
              <div className="text-2xl sm:text-3xl font-black">{data.doneCount}/{MISSIONS.length}</div>
              <div className="text-[11px] sm:text-xs text-zinc-400 mt-1">missões hoje</div>
            </div>
            <div className="card p-3 sm:p-4 text-center animate-rise">
              <div className="text-2xl sm:text-3xl font-black">🔥 {data.streak}</div>
              <div className="text-[11px] sm:text-xs text-zinc-400 mt-1">{data.streak === 1 ? "dia seguido" : "dias seguidos"}</div>
            </div>
            <div className="card p-3 sm:p-4 text-center animate-rise">
              <div className="text-2xl sm:text-3xl font-black">{data.myPosition ? `${data.myPosition}º` : "—"}</div>
              <div className="text-[11px] sm:text-xs text-zinc-400 mt-1">sua posição</div>
            </div>
          </section>

          <div className="h-3 rounded-full bg-white/5 overflow-hidden" role="progressbar" aria-valuenow={pctDay} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do dia">
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all duration-700" style={{ width: `${pctDay}%` }} />
          </div>
          {data.tierLabel && <p className="text-center text-xs text-zinc-500">Suas metas de hoje: <strong className="text-zinc-300">{data.tierLabel}</strong> — sobem conforme tu faz missão.</p>}
          <ReminderOptIn />
          {data.doneCount === MISSIONS.length
            ? <p className="text-center font-bold text-cyan-200">Dia completo! Todas as missões feitas 🎉 Amanhã tem mais.</p>
            : <p className="text-center text-sm text-zinc-400">Faltam {MISSIONS.length - data.doneCount} missões pra fechar o dia. Bora trabalhar 💪</p>}

          <section className="grid sm:grid-cols-2 gap-3" aria-label="Missões diárias">
            {data.missions.map((m, i) => {
              const def = MISSION_BY_ID[m.id];
              if (!def) return null;
              const pct = Math.min(100, Math.round((m.count / m.target) * 100));
              return (
                <article key={m.id} className={`card p-4 animate-rise ${m.done ? "opacity-90" : ""}`} style={{ animationDelay: `${i * 50}ms` }}>
                  <div className="flex items-start gap-3">
                    <span className="text-2xl" aria-hidden="true">{m.done ? "✅" : def.icon}</span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold leading-snug">{def.title}</h2>
                      <p className="text-xs text-zinc-400 mt-0.5">{def.desc}</p>
                    </div>
                    <span className="text-sm font-black shrink-0">{m.count}/{m.target}</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/5 overflow-hidden mt-3">
                    <div className={`h-full rounded-full transition-all duration-500 ${m.done ? "bg-emerald-400" : "bg-gradient-to-r from-cyan-400 to-purple-500"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="flex gap-2 mt-3">
                    {m.done ? (
                      <span className="text-sm font-bold text-emerald-300 py-2">Feita hoje ✓</span>
                    ) : (
                      <>
                        <Link href={def.href} className="btn-ghost !py-2 text-sm flex-1 text-center">{def.cta}</Link>
                        {m.kind === "manual" && (
                          <button type="button" disabled={busy === m.id} onClick={() => void check(m.id)}
                            className="btn !py-2 text-sm flex-1 disabled:opacity-60">
                            {busy === m.id ? "Salvando…" : m.target > 1 ? "Marcar +1" : "Marcar feita"}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {m.kind === "manual" && !m.done && <p className="text-[11px] text-zinc-500 mt-2">Check manual: marca só o que tu fez de verdade.</p>}
                </article>
              );
            })}
          </section>

          <section aria-label="Ranking">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <h2 className="section-title text-lg">🏆 Ranking</h2>
              <div className="flex rounded-xl border border-white/10 overflow-hidden" role="tablist" aria-label="Período do ranking">
                {(["geral", "hoje"] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                    className={`px-4 py-2 text-sm font-bold transition ${tab === t ? "bg-gradient-to-r from-cyan-400/25 to-purple-500/25 text-cyan-100" : "text-zinc-400"}`}>
                    {t === "geral" ? "Geral" : "Hoje"}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-zinc-500 mb-3">Quem fez mais missões fica na frente. Empate: quem vendeu mais.</p>

            {ranking.length === 0 ? (
              <div className="card p-6 text-center text-zinc-400 text-sm">Ninguém no ranking ainda. Faz a primeira missão e estreia no topo 🚀</div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end mb-3">
                  {[podium[1], podium[0], podium[2]].map((r, i) => r ? (
                    <div key={r.id} className={`card p-3 text-center animate-rise ${i === 1 ? "py-5 border-cyan-400/40" : ""} ${r.isYou ? "ring-1 ring-cyan-400/60" : ""}`}>
                      <div className="text-2xl" aria-hidden="true">{MEDALS[tab === "geral" ? r.position - 1 : ranking.indexOf(r)]}</div>
                      <div className="flex justify-center my-2"><Avatar name={r.name} src={r.avatarUrl} size={i === 1 ? 56 : 44} /></div>
                      <div className="font-bold text-sm truncate">{r.name}{r.isYou ? " (você)" : ""}</div>
                      <div className="text-xs text-zinc-400 mt-1">{tab === "hoje" ? r.missionsToday : r.missionsDone} missões · {r.sales} vendas</div>
                    </div>
                  ) : <div key={i} />)}
                </div>

                <div className="card divide-y divide-white/5 overflow-hidden">
                  {rest.map((r, i) => (
                    <div key={r.id} className={`flex items-center gap-3 px-4 py-3 ${r.isYou ? "bg-cyan-400/10" : ""}`}>
                      <span className="w-8 text-center font-black text-zinc-400">{tab === "hoje" ? i + 4 : r.position}º</span>
                      <Avatar name={r.name} src={r.avatarUrl} size={36} />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-sm truncate">{r.name}{r.isYou ? " (você)" : ""}{r.isOwner ? " 👑" : ""}</div>
                        <div className="text-xs text-zinc-500">{r.sites} sites publicados</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-black">{tab === "hoje" ? r.missionsToday : r.missionsDone} missões</div>
                        <div className="text-xs text-zinc-500">{r.sales} vendas</div>
                      </div>
                    </div>
                  ))}
                  {rest.length === 0 && <p className="px-4 py-3 text-sm text-zinc-500 text-center">Só o pódio por enquanto — chama a tropa pra competir.</p>}
                </div>

                {me && tab === "geral" && me.position > 3 && (
                  <p className="text-center text-sm mt-3 text-zinc-300">Você tá em <strong>{me.position}º</strong> com {me.missionsDone} missões e {me.sales} vendas. Bora subir 🚀</p>
                )}
              </>
            )}
          </section>

          <Duels opponents={data.ranking} />
        </>
      )}
    </div>
  );
}

function ReminderOptIn() {
  const [perm, setPerm] = useState<string>("default");
  useEffect(() => { if ("Notification" in window) setPerm(Notification.permission); }, []);
  if (perm === "granted") return <p className="text-center text-xs text-zinc-500">🔔 Lembrete de missões a cada 3h ligado (só se faltar missão).</p>;
  if (perm === "denied" || perm === "unsupported") return null;
  return (
    <p className="text-center">
      <button type="button" className="btn-ghost !py-2 text-sm" onClick={async () => {
        if (!("Notification" in window)) { setPerm("unsupported"); return; }
        setPerm(await Notification.requestPermission());
      }}>🔔 Me lembrar das missões a cada 3h</button>
    </p>
  );
}

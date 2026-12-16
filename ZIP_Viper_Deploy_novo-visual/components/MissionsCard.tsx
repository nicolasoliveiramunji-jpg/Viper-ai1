"use client";
// Missões Diárias — dentro de Configurações (aba Missões), fora da
// Central/home (decisão do dono). Lembrete de 3h segue no AppShell.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MISSIONS, MISSION_BY_ID } from "../lib/missions";
import { authedFetch } from "../lib/authed-fetch";

interface MissionState { id: string; count: number; target: number; done: boolean; kind: "auto" | "manual" }
interface Payload { day: string; missions: MissionState[]; streak: number; doneCount: number; tierLabel?: string }

export default function MissionsCard({ embedded = false }: { embedded?: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/missions", { cache: "no-store" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar as missões.");
      setData(payload); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as missões."); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function check(id: string) {
    if (busy) return;
    setBusy(id);
    try {
      const res = await authedFetch("/api/missions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mission: id }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível salvar.");
      setData(payload); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(""); }
  }

  const pct = data ? Math.round((data.doneCount / MISSIONS.length) * 100) : 0;

  return (
    <section id="missoes" className={embedded ? "fade-up scroll-mt-24" : "card card-premium p-5 md:p-6 fade-up scroll-mt-24"} aria-label="Missões do dia">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">🎯 Missões do dia</h2>
          <p className="hint mt-0.5">
            {data
              ? data.doneCount === MISSIONS.length
                ? "Dia completo! Todas as missões feitas 🎉 Amanhã tem mais."
                : `Faltam ${MISSIONS.length - data.doneCount} pra fechar o dia. Bora trabalhar 💪`
              : "Trabalha, marca missão feita e mantém o ritmo."}
          </p>
        </div>
        {data && (
          <div className="flex items-center gap-2 text-sm font-black">
            <span className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">{data.doneCount}/{MISSIONS.length} hoje</span>
            <span className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">🔥 {data.streak} {data.streak === 1 ? "dia" : "dias"}</span>
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-300 mt-3" role="alert">
          {error}{" "}
          <button type="button" className="underline font-bold" onClick={() => void load()}>Tentar de novo</button>
        </p>
      )}
      {!data && !error && <p className="text-sm text-zinc-400 mt-3">Carregando missões…</p>}

      {data && (
        <>
          <div className="h-3 rounded-full bg-white/5 overflow-hidden mt-4" role="progressbar"
            aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso das missões do dia">
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all duration-700" style={{ width: `${pct}%` }} />
          </div>
          {data.tierLabel && (
            <p className="text-xs text-zinc-500 mt-2">Suas metas de hoje: <strong className="text-zinc-300">{data.tierLabel}</strong> — sobem conforme tu faz missão. Reseta à meia-noite (Brasília).</p>
          )}

          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 mt-4">
            {data.missions.map((m, i) => {
              const def = MISSION_BY_ID[m.id];
              if (!def) return null;
              const mpct = Math.min(100, Math.round((m.count / m.target) * 100));
              return (
                <article key={m.id} className="rounded-2xl border border-white/10 bg-black/30 p-4 animate-rise" style={{ animationDelay: `${i * 50}ms` }}>
                  <div className="flex items-start gap-3">
                    <span className="text-2xl" aria-hidden="true">{m.done ? "✅" : def.icon}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold leading-snug text-sm">{def.title}</h3>
                      <p className="text-xs text-zinc-400 mt-0.5">{def.desc}</p>
                    </div>
                    <span className="text-sm font-black shrink-0">{m.count}/{m.target}</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/5 overflow-hidden mt-3">
                    <div className={`h-full rounded-full transition-all duration-500 ${m.done ? "bg-emerald-400" : "bg-gradient-to-r from-cyan-400 to-purple-500"}`} style={{ width: `${mpct}%` }} />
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
                  {m.kind === "manual" && !m.done && (
                    <p className="text-[11px] text-zinc-500 mt-2">Check manual: marca só o que tu fez de verdade.</p>
                  )}
                </article>
              );
            })}
          </div>

          <ReminderOptIn />
        </>
      )}
    </section>
  );
}

function ReminderOptIn() {
  const [perm, setPerm] = useState<string>("default");
  useEffect(() => { if ("Notification" in window) setPerm(Notification.permission); }, []);
  if (perm === "granted") return <p className="text-center text-xs text-zinc-500 mt-4">🔔 Lembrete de missões a cada 3h ligado (só se faltar missão).</p>;
  if (perm === "denied" || perm === "unsupported") return null;
  return (
    <p className="text-center mt-4">
      <button type="button" className="btn-ghost !py-2 text-sm" onClick={async () => {
        if (!("Notification" in window)) { setPerm("unsupported"); return; }
        setPerm(await Notification.requestPermission());
      }}>🔔 Me lembrar das missões a cada 3h</button>
    </p>
  );
}

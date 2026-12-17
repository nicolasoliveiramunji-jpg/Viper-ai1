"use client";
// AURORA Analytics — visitas e cliques no WhatsApp dos sites e
// cardápios publicados pelo usuário (GET /api/stats/summary, só dados
// da própria conta). Contagem sem dados pessoais: agregados diários,
// sem IP/UA/cookie. Os números começam do zero na ativação — nada de
// visita antiga é inventado ou recuperado.
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import StatCard from "../../components/ui/StatCard";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { getSupabase } from "../../lib/supabase";
import type { SiteStatsSummary } from "../../lib/stats";

const fmt = (n: number) => n.toLocaleString("pt-BR");
const fmtPct = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

const eyeIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>
);
const chatIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
);
const chartIcon = (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="M8 17v-6M13 17V7M18 17v-9"/></svg>
);

export default function AnalyticsPage() {
  const [days, setDays] = useState<7 | 30>(7);
  const [data, setData] = useState<SiteStatsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (d: 7 | 30) => {
    setLoading(true);
    setError(null);
    try {
      const sb = getSupabase();
      const { data: session } = sb ? await sb.auth.getSession() : { data: { session: null } };
      const token = session?.session?.access_token;
      if (!token) {
        setError("Faça login para ver as estatísticas dos seus sites.");
        setData(null);
        return;
      }
      const res = await fetch(`/api/stats/summary?days=${d}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(typeof json?.error === "string" ? json.error : "Não foi possível carregar as estatísticas agora.");
      setData(json as SiteStatsSummary);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar as estatísticas agora.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(days); }, [days, load]);

  const maxBar = Math.max(1, ...(data?.series.map(s => Math.max(s.views, s.whatsappClicks)) ?? [1]));
  const hasPages = (data?.rows.length ?? 0) > 0;
  const hasTraffic = (data?.totals.views ?? 0) > 0 || (data?.totals.whatsappClicks ?? 0) > 0;

  return (
    <div className="space-y-5 page-enter">
      <PageHeader
        eyebrow="Receita · Estatísticas"
        title="AURORA Analytics"
        description="Visitas e cliques no WhatsApp dos seus sites e cardápios publicados. Contagem leve, sem dados pessoais: só totais por dia, sem IP, sem cookie e sem rastrear ninguém."
        actions={
          <div className="flex items-center gap-2" role="group" aria-label="Período">
            {([7, 30] as const).map(d => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={days === d ? "btn !py-2 text-sm" : "btn-ghost !py-2 text-sm"}
              >
                {d} dias
              </button>
            ))}
          </div>
        }
      />

      {loading && !data ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => void load(days)} />
      ) : data ? (
        <>
          {data.tableMissing && (
            <p role="status" className="text-sm text-amber-200 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-3 leading-relaxed">
              A contagem ainda não foi ativada no banco de dados (migration das estatísticas pendente). Seus sites e botões de WhatsApp funcionam normalmente — os números começam a aparecer aqui assim que a ativação for concluída.
            </p>
          )}

          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-label="Totais do período">
            <StatCard label={`Visitas (${days} dias)`} value={data.totals.views} format={fmt} icon={eyeIcon} accent
              detail="Aberturas dos seus sites e cardápios" />
            <StatCard label="Cliques no WhatsApp" value={data.totals.whatsappClicks} format={fmt} icon={chatIcon}
              detail="Toques nos botões de WhatsApp" />
            <StatCard label="Conversão" value={data.totals.conversion} format={fmtPct} icon={chartIcon}
              detail="Visitas que viraram clique no WhatsApp" />
            <StatCard label="Páginas publicadas" value={data.totals.pages} format={fmt}
              detail="Sites e cardápios na sua conta" />
          </section>

          {!hasPages ? (
            <EmptyState
              title="Nenhum site ou cardápio publicado ainda"
              description="Publique um site no AURORA Studio ou um cardápio no AURORA Digital e as visitas e cliques no WhatsApp aparecem aqui."
              action={<Link href="/studio" className="btn">Abrir o AURORA Studio</Link>}
            />
          ) : (
            <>
              <section className="card p-5 sm:p-6" aria-label={`Visitas por dia nos últimos ${days} dias`}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <h2 className="section-title">Por dia</h2>
                  <div className="flex items-center gap-4 text-xs text-zinc-400">
                    <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-cyan-400" aria-hidden="true" />Visitas</span>
                    <span className="flex items-center gap-1.5"><span className="inline-block w-2.5 h-2.5 rounded-sm bg-purple-400" aria-hidden="true" />WhatsApp</span>
                  </div>
                </div>
                {hasTraffic ? (
                  <div className="flex items-end gap-1 sm:gap-1.5 h-36" role="img"
                    aria-label={data.series.map(s => `${s.label}: ${s.views} visitas, ${s.whatsappClicks} cliques`).join("; ")}>
                    {data.series.map(s => (
                      <div key={s.date} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1.5"
                        title={`${s.label} — ${fmt(s.views)} visitas · ${fmt(s.whatsappClicks)} cliques no WhatsApp`}>
                        <div className="w-full flex items-end justify-center gap-[2px] flex-1">
                          <div className="w-[42%] max-w-3 rounded-t bg-gradient-to-t from-cyan-500/60 to-cyan-300"
                            style={{ height: `${Math.max(s.views ? 4 : 0, (s.views / maxBar) * 100)}%` }} />
                          <div className="w-[42%] max-w-3 rounded-t bg-gradient-to-t from-purple-500/60 to-purple-300"
                            style={{ height: `${Math.max(s.whatsappClicks ? 4 : 0, (s.whatsappClicks / maxBar) * 100)}%` }} />
                        </div>
                        {(days === 7 || s.date.endsWith("01") || s === data.series[data.series.length - 1]) && (
                          <span className="text-[10px] text-zinc-500 leading-none">{s.label}</span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-400 leading-relaxed">
                    Nenhuma visita registrada no período ainda. A contagem vale a partir da ativação das estatísticas — visitas antigas não entram. Compartilhe o link do seu site ou cardápio e volte aqui.
                  </p>
                )}
              </section>

              <section className="card p-5 sm:p-6" aria-label="Estatísticas por página">
                <h2 className="section-title mb-4">Por site / cardápio</h2>
                <ul className="divide-y divide-white/5">
                  {data.rows.map(row => (
                    <li key={row.path} className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 basis-48">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-bold truncate">{row.title}</span>
                          <span className="chip shrink-0 !min-h-0 !py-0.5 !px-2 !text-[11px] cursor-default">{row.kind === "menu" ? "Cardápio" : "Site"}</span>
                        </div>
                        {row.url && (
                          <a href={row.url} target="_blank" rel="noreferrer"
                            className="text-xs text-cyan-300/80 hover:text-cyan-200 break-all">
                            {row.url.replace(/^https?:\/\//, "")}
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-5 text-right shrink-0">
                        <div>
                          <div className="font-display font-bold text-cyan-300">{fmt(row.views)}</div>
                          <div className="text-[11px] text-zinc-500">visitas</div>
                        </div>
                        <div>
                          <div className="font-display font-bold text-purple-300">{fmt(row.whatsappClicks)}</div>
                          <div className="text-[11px] text-zinc-500">WhatsApp</div>
                        </div>
                        <div>
                          <div className="font-display font-bold">{fmtPct(row.conversion)}</div>
                          <div className="text-[11px] text-zinc-500">conversão</div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <p className="text-xs text-zinc-500 leading-relaxed px-1">
                Como conta: cada abertura da página conta 1 visita (atualizar a página em seguida não conta de novo, e robôs de prévia de link ficam de fora). Clique no WhatsApp conta quando a pessoa toca no botão. Os números começam da ativação das estatísticas — o que aconteceu antes não é recuperado. Nada pessoal é guardado: sem IP, sem cookie, sem identificar visitante.
              </p>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

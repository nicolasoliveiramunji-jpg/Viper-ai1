"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import SalesChart from "../../components/ui/SalesChart";
import StatCard from "../../components/ui/StatCard";
import AnimatedNumber from "../../components/ui/AnimatedNumber";
import { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { listSales } from "../../lib/data";
import { brl, fmtDateBr, salesSeries, totals, type Sale, type SalesPeriod } from "../../lib/stats";

const PERIODS: { id: SalesPeriod; tab: string; name: string; title: string; unit: string; avgLabel: string; prevLabel: string }[] = [
  { id: "dia", tab: "1D", name: "Dia", title: "Faturamento por dia · últimos 14 dias", unit: "nos últimos 14 dias", avgLabel: "Média por dia", prevLabel: "vs. 14 dias anteriores" },
  { id: "semana", tab: "1S", name: "Semana", title: "Faturamento por semana · últimas 12 semanas", unit: "nas últimas 12 semanas", avgLabel: "Média por semana", prevLabel: "vs. 12 semanas anteriores" },
  { id: "mes", tab: "1M", name: "Mês", title: "Faturamento por mês · últimos 12 meses", unit: "nos últimos 12 meses", avgLabel: "Média por mês", prevLabel: "vs. 12 meses anteriores" },
  { id: "ano", tab: "1A", name: "Ano", title: "Faturamento por ano · últimos 5 anos", unit: "nos últimos 5 anos", avgLabel: "Média por ano", prevLabel: "vs. 5 anos anteriores" },
];

export default function Sales() {
  const { data: sales, loading, error, reload } = useLoad<Sale[]>(listSales, []);
  const [period, setPeriod] = useState<SalesPeriod>("dia");
  const t = totals(sales);
  const meta = PERIODS.find(p => p.id === period) ?? PERIODS[0];
  const series = useMemo(() => salesSeries(sales, period), [sales, period]);
  // % honesto: sem período anterior com venda, não inventa porcentagem.
  const pct = series.prevTotal > 0 ? ((series.total - series.prevTotal) / series.prevTotal) * 100 : null;
  const pctBadge = pct === null
    ? { cls: "sales-pct-flat", text: series.total > 0 ? "▲ primeiras vendas do período" : "— sem vendas no período" }
    : pct > 0.05
      ? { cls: "sales-pct-up", text: `▲ +${pct.toFixed(1).replace(".", ",")}%` }
      : pct < -0.05
        ? { cls: "sales-pct-down", text: `▼ ${pct.toFixed(1).replace(".", ",")}%` }
        : { cls: "sales-pct-flat", text: "— 0,0%" };
  const recent = [...sales].reverse().slice(0, 10);
  return (
    <div className="space-y-5 page-enter">
      <PageHeader eyebrow="AURORA Sales · Consulta" title="AURORA Sales" description={<>Consulte as vendas e o faturamento. Para registrar uma nova venda, use a <b className="text-zinc-200">Central de Vendas</b>.</>} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="animate-rise hover-lift [&>div]:h-full" style={{ animationDelay: "0ms" }}>
          <StatCard label="Hoje" value={t.hoje} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise hover-lift [&>div]:h-full" style={{ animationDelay: "70ms" }}>
          <StatCard label="Últimos 7 dias" value={t.semana} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise hover-lift [&>div]:h-full" style={{ animationDelay: "140ms" }}>
          <StatCard label="Este mês" value={t.mes} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise hover-lift [&>div]:h-full" style={{ animationDelay: "210ms" }}>
          <StatCard label="Total" value={t.total} format={n => brl(Math.round(n * 100) / 100)} accent detail={sales.length ? `Ticket médio ${brl(t.total / sales.length)}` : "Nenhuma venda ainda"} />
        </div>
      </div>

      {error && sales.length > 0 && (
        <p role="status" className="text-sm text-amber-200 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2">
          Não consegui atualizar agora — mostrando as vendas já carregadas. <button type="button" className="font-bold underline" onClick={reload}>Tentar de novo</button>
        </p>
      )}
      {loading && !sales.length ? <SkeletonList rows={3} /> : error && !sales.length ? <ErrorBox message={error} onRetry={reload} /> : (<>
        {/* Terminal de faturamento: gráfico torto que sobe e desce */}
        <section className="card sales-terminal p-4 sm:p-5 fade-up-1" aria-label="Gráfico de faturamento">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">Receita · {meta.name}</p>
              <h2 className="section-title mt-0.5">{meta.title}</h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2">
                <span className="font-display text-2xl sm:text-3xl font-bold grad-text leading-none">
                  <AnimatedNumber value={series.total} format={n => brl(Math.round(n * 100) / 100)} />
                </span>
                <span className={`badge ${pctBadge.cls}`} title={meta.prevLabel}>{pctBadge.text}</span>
                <span className="text-[11px] text-zinc-500 font-semibold">{meta.prevLabel}</span>
              </div>
            </div>
            <span className="badge badge-gray shrink-0">Somente consulta</span>
          </div>

          <div className="seg flex w-full mt-4" role="tablist" aria-label="Período do gráfico">
            {PERIODS.map(p => (
              <button key={p.id} role="tab" aria-selected={period === p.id} aria-pressed={period === p.id}
                className="flex-1" onClick={() => setPeriod(p.id)}>
                {p.tab} <span className="hidden min-[400px]:inline font-semibold opacity-80">{p.name}</span>
              </button>
            ))}
          </div>

          <div className="mt-3">
            <SalesChart data={series.buckets} periodKey={period} unitLabel={meta.unit} />
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3 mt-3">
            <div className="rounded-2xl border border-white/10 bg-white/[.03] px-3 py-2.5 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">Total</p>
              <p className="font-display font-bold text-cyan-300 truncate mt-0.5">{brl(series.total)}</p>
              <p className="text-[11px] text-zinc-500">{series.count} venda{series.count === 1 ? "" : "s"}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[.03] px-3 py-2.5 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">{meta.avgLabel}</p>
              <p className="font-display font-bold text-sky-300 truncate mt-0.5">{brl(series.average)}</p>
              <p className="text-[11px] text-zinc-500">no período</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[.03] px-3 py-2.5 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">Melhor {meta.name.toLowerCase()}</p>
              <p className="font-display font-bold text-fuchsia-300 truncate mt-0.5">{series.peak ? brl(series.peak.value) : brl(0)}</p>
              <p className="text-[11px] text-zinc-500 truncate">{series.peak ? series.peak.fullLabel : "nenhuma venda ainda"}</p>
            </div>
          </div>
        </section>

        {sales.length === 0 ? (
          <section className="card card-premium p-6 text-center fade-up-2">
            <h2 className="section-title">Nenhuma venda registrada ainda</h2>
            <p className="text-sm text-zinc-400 mt-2 max-w-md mx-auto">As vendas registradas na Central de Vendas aparecem aqui — e a linha do gráfico começa a subir e descer de verdade.</p>
            <Link href="/central" className="btn mt-4 inline-flex">Ir para a Central de Vendas</Link>
          </section>
        ) : (
          <section className="card overflow-hidden fade-up-2" aria-label="Vendas recentes">
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
              <h2 className="section-title">Vendas recentes</h2>
              <span className="badge badge-green shrink-0">{sales.length} venda{sales.length > 1 ? "s" : ""}</span>
            </div>
            <div className="divider mx-4 sm:mx-5" aria-hidden="true" />
            <div className="divide-y divide-white/5">{recent.map((s, i) => (
              <div key={s.id ?? i} className="list-row flex items-center gap-3 px-4 sm:px-5 py-3.5 animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <span className="avatar avatar-sm shrink-0 ring-1 ring-cyan-400/25" aria-hidden="true">{(s.client || "?").trim().charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{s.client}</b>
                  <span className="block text-xs text-zinc-500 mt-0.5">{fmtDateBr(s.date)}</span>
                </span>
                <b className="mono text-cyan-400 shrink-0 text-[15px]">{brl(s.amount)}</b>
              </div>
            ))}</div>
            {sales.length > recent.length && (
              <p className="px-4 sm:px-5 py-3 text-xs text-zinc-500">Mostrando as {recent.length} mais recentes de {sales.length} vendas.</p>
            )}
          </section>
        )}
      </>)}
    </div>
  );
}

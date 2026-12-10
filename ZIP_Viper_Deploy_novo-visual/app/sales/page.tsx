"use client";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import RevenueChart from "../../components/ui/RevenueChart";
import StatCard from "../../components/ui/StatCard";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { listSales } from "../../lib/data";
import { brl, dailyRevenue, fmtDateBr, totals, type Sale } from "../../lib/stats";

export default function Sales() {
  const { data: sales, loading, error, reload } = useLoad<Sale[]>(listSales, []);
  const t = totals(sales);
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Receita · Consulta" title="Sales" description={<>Só consulta. Para registrar uma venda, use a <b className="text-zinc-200">Central de Vendas</b>.</>} />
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
      {loading && !sales.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : sales.length === 0 ? <EmptyState title="Nenhuma venda registrada ainda" description="As vendas registradas na Central de Vendas aparecem aqui." action={<Link href="/central" className="btn">Ir para a Central de Vendas</Link>} /> : (<>
        <div className="card p-5 fade-up-1">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="min-w-0">
              <p className="eyebrow">Receita</p>
              <h2 className="section-title mt-0.5">Faturamento — últimos 14 dias</h2>
            </div>
            <span className="badge badge-gray shrink-0">Somente consulta</span>
          </div>
          <RevenueChart data={dailyRevenue(sales, 14)} />
        </div>
        <div className="card overflow-hidden fade-up-2">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3">
            <h2 className="section-title">Vendas</h2>
            <span className="badge badge-green shrink-0">{sales.length} venda{sales.length > 1 ? "s" : ""}</span>
          </div>
          <div className="divider mx-4 sm:mx-5" aria-hidden="true" />
          <div className="divide-y divide-white/5">{[...sales].reverse().map((s, i) => (
            <div key={s.id ?? i} className="list-row flex items-center gap-3 !px-4 sm:!px-5 !py-3.5 animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <span className="avatar avatar-sm grid shrink-0 place-items-center rounded-full bg-emerald-400/10 text-sm font-bold text-emerald-300 !ring-1 ring-emerald-400/25" aria-hidden="true">{(s.client || "?").trim().charAt(0).toUpperCase()}</span>
              <span className="min-w-0 flex-1">
                <b className="block truncate">{s.client}</b>
                <span className="block text-xs text-zinc-500 mt-0.5">{s.method} · {fmtDateBr(s.date)}</span>
              </span>
              <b className="mono text-emerald-400 shrink-0 text-[15px]">{brl(s.amount)}</b>
            </div>
          ))}</div>
        </div>
      </>)}
    </div>
  );
}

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
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "0ms" }}>
        <StatCard label="Hoje" value={t.hoje} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "70ms" }}>
        <StatCard label="Últimos 7 dias" value={t.semana} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "140ms" }}>
        <StatCard label="Este mês" value={t.mes} format={n => brl(Math.round(n * 100) / 100)} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "210ms" }}>
        <StatCard label="Total" value={t.total} format={n => brl(Math.round(n * 100) / 100)} accent detail={sales.length ? `Ticket médio ${brl(t.total / sales.length)}` : "Nenhuma venda ainda"} />
        </div>
      </div>
      {loading && !sales.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : sales.length === 0 ? <EmptyState title="Nenhuma venda registrada ainda" description="As vendas registradas na Central de Vendas aparecem aqui." action={<Link href="/central" className="btn">Ir para a Central de Vendas</Link>} /> : (<>
        <div className="card p-5 fade-up-1">
          <h2 className="section-title mb-3">Faturamento — últimos 14 dias</h2>
          <RevenueChart data={dailyRevenue(sales, 14)} />
        </div>
        <div className="card divide-y divide-white/5 fade-up-2">{[...sales].reverse().map((s, i) => <div key={s.id ?? i} className="p-4 flex justify-between gap-3 transition hover:bg-white/[.03] animate-rise" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}><span className="min-w-0"><b className="break-words">{s.client}</b><span className="block text-xs text-zinc-500">{s.method} · {fmtDateBr(s.date)}</span></span><b className="mono text-emerald-400 shrink-0">{brl(s.amount)}</b></div>)}</div>
      </>)}
    </div>
  );
}

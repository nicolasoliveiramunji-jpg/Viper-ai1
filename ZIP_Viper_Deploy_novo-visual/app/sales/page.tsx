"use client";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { listSales } from "../../lib/data";
import { brl, fmtDateBr, totals, type Sale } from "../../lib/stats";

export default function Sales() {
  const { data: sales, loading, error, reload } = useLoad<Sale[]>(listSales, []);
  const t = totals(sales);
  return (
    <div className="space-y-5">
      <PageHeader title="Sales" description={<>Só consulta. Para registrar uma venda, use a <b className="text-zinc-200">Central de Vendas</b>.</>} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[["Hoje", t.hoje], ["Últimos 7 dias", t.semana], ["Este mês", t.mes], ["Total", t.total]].map(([l, v]) => <div key={l as string} className="card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg md:text-xl font-bold text-emerald-400 mt-1 leading-tight break-words">{brl(v as number)}</div></div>)}</div>
      {loading && !sales.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : sales.length === 0 ? <EmptyState title="Nenhuma venda registrada ainda" description="As vendas registradas na Central de Vendas aparecem aqui." action={<Link href="/central" className="btn">Ir para a Central de Vendas</Link>} /> :
        <div className="card divide-y divide-white/5">{[...sales].reverse().map((s, i) => <div key={s.id ?? i} className="p-4 flex justify-between gap-3"><span className="min-w-0"><b className="break-words">{s.client}</b><span className="block text-xs text-zinc-500">{s.method} · {fmtDateBr(s.date)}</span></span><b className="mono text-emerald-400 shrink-0">{brl(s.amount)}</b></div>)}</div>}
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { load } from "../../lib/store";
import { brl, totals, Sale } from "../../lib/stats";
export default function Sales() {
  const [sales, setSales] = useState<Sale[]>([]);
  useEffect(() => setSales(load<Sale[]>("viper_sales", [])), []);
  const t = totals(sales);
  return (
    <div className="space-y-5"><div><h1>Sales</h1><p className="text-sm text-zinc-400 mt-2">Só consulta. Para registrar uma venda, use a <b className="text-zinc-200">Central de Vendas</b>.</p></div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[["Hoje", t.hoje], ["Últimos 7 dias", t.semana], ["Este mês", t.mes], ["Total", t.total]].map(([l, v]) => <div key={l as string} className="card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg md:text-xl font-bold text-emerald-400 mt-1 leading-tight break-words">{brl(v as number)}</div></div>)}</div>
      {sales.length === 0 ? <div className="card p-6 text-zinc-400">Nenhuma venda registrada ainda.</div> :
        <div className="card divide-y divide-white/5">{[...sales].reverse().map((s, i) => <div key={i} className="p-4 flex justify-between gap-3"><span><b>{s.client}</b><span className="block text-xs text-zinc-500">{s.method} · {s.date.split("-").reverse().join("/")}</span></span><b className="mono text-emerald-400">{brl(s.amount)}</b></div>)}</div>}
    </div>
  );
}

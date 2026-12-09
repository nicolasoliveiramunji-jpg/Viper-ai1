"use client";
import { useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { useLoad } from "../../lib/use-load";
import { addSale, listSales } from "../../lib/data";
import { playSale } from "../../lib/sound";
import { brl, fmtDateBr, totals, type Sale } from "../../lib/stats";

export default function Central() {
  const { data: sales, reload } = useLoad<Sale[]>(listSales, []);
  const [client, setClient] = useState(""); const [amount, setAmount] = useState(""); const [method, setMethod] = useState("Pix"); const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const t = useToastState();
  const tot = totals(sales);
  async function register() {
    const v = parseFloat(amount.replace(",", "."));
    if (!client.trim() || !(v > 0)) { setErr("Preencha o cliente e um valor maior que zero."); return; }
    setBusy(true); setErr("");
    try { await addSale({ client: client.trim(), amount: v, method, date }); playSale(); setClient(""); setAmount(""); t.show("Venda registrada."); await reload(); }
    catch { setErr("Não foi possível registrar a venda. Tente de novo."); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Receita · Registrar venda" title="Central de Vendas" description="O único lugar para registrar vendas na Viper AI." />
      <div className="grid md:grid-cols-[minmax(0,26rem)_1fr] gap-4">
        <div className="card card-premium glow p-5 space-y-3">
          <h2 className="section-title">Registrar venda</h2>
          <label>Cliente<input value={client} onChange={e => setClient(e.target.value)} placeholder="Nome do cliente" /></label>
          <label>Valor (R$)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0,00" /></label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label id="method-label">Pagamento</label>
              <div className="seg mt-1.5 flex-wrap" role="group" aria-labelledby="method-label">
                {["Pix", "Cartão", "Dinheiro", "Boleto"].map(m => (
                  <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}>{m}</button>
                ))}
              </div>
            </div>
            <label>Data<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
          </div>
          {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
          <button className="btn btn-shine w-full" onClick={register} disabled={busy}>{busy ? "Registrando…" : "Registrar venda"}</button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 content-start">{[["Hoje", tot.hoje], ["Últimos 7 dias", tot.semana], ["Este mês", tot.mes], ["Total", tot.total]].map(([l, v]) => <div key={l as string} className="card stat-card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg md:text-xl font-bold text-emerald-400 mt-1 leading-tight break-words">{brl(v as number)}</div></div>)}
            <div className="card stat-card p-3 sm:p-4 min-w-0 col-span-2"><div className="text-xs text-zinc-400">Ticket médio</div><div className="mono text-lg md:text-xl font-bold text-emerald-400 mt-1 leading-tight break-words">{sales.length ? brl(tot.total / sales.length) : "—"}</div><div className="text-[11px] text-zinc-500 mt-1">{sales.length ? `${sales.length} venda${sales.length > 1 ? "s" : ""} registrada${sales.length > 1 ? "s" : ""}` : "Nenhuma venda registrada ainda"}</div></div>
          </div>
          <div className="card p-4"><h2 className="section-title mb-2">Últimas vendas</h2>
            {sales.length === 0 ? <p className="text-sm text-zinc-400">Nenhuma venda registrada ainda.</p> : <ul className="divide-y divide-white/5">{[...sales].reverse().slice(0, 5).map((s, i) => <li key={s.id ?? i} className="py-2.5 flex justify-between gap-3 text-sm"><span className="min-w-0 break-words">{s.client}<span className="block text-xs text-zinc-500">{s.method} · {fmtDateBr(s.date)}</span></span><b className="mono text-emerald-400 shrink-0">{brl(s.amount)}</b></li>)}</ul>}</div>
        </div>
      </div>
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { load, save } from "../../lib/store";
import { brl, totals, Sale } from "../../lib/stats";
export default function Central() {
  const [client, setClient] = useState(""); const [amount, setAmount] = useState(""); const [method, setMethod] = useState("Pix"); const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [sales, setSales] = useState<Sale[]>([]); const [msg, setMsg] = useState("");
  useEffect(() => setSales(load<Sale[]>("viper_sales", [])), []);
  const t = totals(sales);
  function register() {
    const v = parseFloat(amount);
    if (!client || !(v > 0)) { setMsg("Preencha o cliente e um valor maior que zero."); return; }
    const next = [...sales, { client, amount: v, method, date }];
    setSales(next); save("viper_sales", next); setClient(""); setAmount(""); setMsg("Venda registrada.");
  }
  return (
    <div className="space-y-5"><div><h1>Central de Vendas</h1><p className="text-sm text-zinc-400 mt-2">O único lugar para registrar vendas na Viper AI.</p></div>
      <div className="grid md:grid-cols-[minmax(0,26rem)_1fr] gap-4">
        <div className="card glow p-5 space-y-3">
          <label>Cliente<input value={client} onChange={e => setClient(e.target.value)} placeholder="Nome do cliente" /></label>
          <label>Valor (R$)<input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0,00" /></label>
          <div className="grid grid-cols-2 gap-3"><label>Pagamento<select value={method} onChange={e => setMethod(e.target.value)}><option>Pix</option><option>Cartão</option><option>Dinheiro</option><option>Boleto</option></select></label><label>Data<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label></div>
          <button className="btn w-full" onClick={register}>Registrar venda</button>
          {msg && <p role="status" className="text-sm text-emerald-300">{msg}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3 content-start">{[["Hoje", t.hoje], ["Últimos 7 dias", t.semana], ["Este mês", t.mes], ["Total", t.total]].map(([l, v]) => <div key={l as string} className="card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg md:text-xl font-bold text-emerald-400 mt-1 leading-tight break-words">{brl(v as number)}</div></div>)}</div>
      </div>
    </div>
  );
}

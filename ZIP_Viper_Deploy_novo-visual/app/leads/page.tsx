"use client";
import { useEffect, useState } from "react";
import { load } from "../../lib/store";
export default function Leads() {
  const [leads, setLeads] = useState<any[]>([]);
  useEffect(() => setLeads(load<any[]>("viper_leads", [])), []);
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">VIPER Leads</h1>
      <p className="text-sm text-zinc-400">Leads salvos no Hunter. Ordene pelo Lead Score na tabela do Hunter. Registrar venda NÃO fica aqui — só na Central de Vendas.</p>
      {leads.length === 0 ? <div className="card p-6 text-zinc-400">Nenhum lead salvo ainda. Vá ao VIPER Hunter e salve um lead.</div> :
        <div className="space-y-2">{leads.map((l, i) => <div key={i} className="card p-4 flex justify-between"><span><b>{l.name}</b> — {l.niche} • {l.city}</span><span className="text-emerald-400 text-sm mono">{l.score != null ? `${l.score} · ` : ""}{l.stage}</span></div>)}</div>}
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { load } from "../../lib/store";
export default function Leads() {
  const [leads, setLeads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLeads(load<any[]>("viper_leads", []));
    const t = setTimeout(() => setLoading(false), 300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">VIPER Leads</h1>
      <p className="text-sm text-zinc-400">Leads salvos no Hunter. Ordene pelo Lead Score na tabela do Hunter. Registrar venda NÃO fica aqui — só na Central de Vendas.</p>
      {loading ? (
        <div className="space-y-2" aria-label="Carregando leads">
          {[0, 1, 2].map((i) => <div key={i} className="card p-4"><div className="skeleton h-5 w-2/3" /></div>)}
        </div>
      ) : leads.length === 0 ? <div className="card p-6 text-zinc-400">Nenhum lead salvo ainda. Vá ao VIPER Hunter e salve um lead.</div> :
        <div className="space-y-2">{leads.map((l, i) => <div key={i} className="card p-4 flex justify-between gap-3"><span className="min-w-0 truncate"><b>{l.name}</b> — {l.niche} • {l.city}</span><span className="text-emerald-400 text-sm mono shrink-0">{l.score != null ? `${l.score} · ` : ""}{l.stage}</span></div>)}</div>}
    </div>
  );
}

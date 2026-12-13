"use client";
import { useEffect, useState } from "react";
import { load, save } from "../../lib/store";
const STAGES: [string, string][] = [["Novo lead", "#6f7f77"], ["Contato feito", "#4cc9f0"], ["Proposta enviada", "#a78bfa"], ["Negociação", "#ffc24d"], ["Aguardando resposta", "#fb923c"], ["Cliente conquistado", "#2bf09a"], ["Perdido", "#ff4d5e"]];
export default function Crm() {
  const [leads, setLeads] = useState<any[]>([]);
  useEffect(() => setLeads(load<any[]>("viper_leads", [])), []);
  const names = STAGES.map(s => s[0]);
  function move(i: number, dir: number) { const next = [...leads]; const cur = names.indexOf(next[i].stage ?? "Novo lead"); next[i] = { ...next[i], stage: names[Math.max(0, Math.min(names.length - 1, cur + dir))] }; setLeads(next); save("viper_leads", next); }
  return (
    <div className="space-y-5"><div><h1>CRM</h1><p className="text-sm text-zinc-400 mt-2">Funil de 7 etapas. Avance ou volte o lead com as setas. Registrar venda fica só na Central de Vendas.</p></div>
      {leads.length === 0 && <div className="card p-6 text-zinc-400">Seu funil está vazio. Salve leads no Hunter para eles aparecerem aqui.</div>}
      <div className="flex gap-3 overflow-x-auto pb-3 snap-x -mx-4 px-4 sm:mx-0 sm:px-0">{STAGES.map(([s, c]) => {
        const col = leads.map((l, gi) => ({ l, gi })).filter(({ l }) => (l.stage ?? "Novo lead") === s);
        return (
          <div key={s} className="card p-3 min-w-[210px] w-[210px] snap-start" style={{ borderTop: `2px solid ${c}` }}>
            <div className="flex justify-between items-center mb-3"><span className="font-bold text-sm">{s}</span><span className="mono text-xs rounded-full px-2 py-0.5" style={{ background: c + "26", color: c }}>{col.length}</span></div>
            <div className="space-y-2 min-h-[80px]">{col.map(({ l, gi }) => (
              <div key={gi} className="rounded-xl bg-black/40 border border-white/5 p-3 text-sm">
                <b className="block leading-snug">{l.name}</b>
                <span className="text-xs text-zinc-500">{l.city}{l.score != null ? <> · <span className="mono text-emerald-300">{l.score}</span></> : null}</span>
                <div className="flex gap-1.5 mt-2"><button aria-label="Voltar etapa" className="chip !py-0.5" onClick={() => move(gi, -1)}>←</button><button aria-label="Avançar etapa" className="chip !py-0.5" onClick={() => move(gi, 1)}>→</button></div>
              </div>))}</div>
          </div>);
      })}</div>
    </div>
  );
}

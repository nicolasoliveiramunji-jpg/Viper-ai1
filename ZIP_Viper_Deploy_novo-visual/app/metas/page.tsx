"use client";
import { useEffect, useState } from "react";
import { load, save } from "../../lib/store";
import { brl, totals, Sale } from "../../lib/stats";
type Goal = { name: string; value: number; period: string; deadline?: string };
export default function Metas() {
  const [goals, setGoals] = useState<Goal[]>([]); const [sales, setSales] = useState<Sale[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [value, setValue] = useState(""); const [period, setPeriod] = useState("Dia"); const [deadline, setDeadline] = useState("");
  useEffect(() => { setSales(load<Sale[]>("viper_sales", [])); setGoals(load<Goal[]>("viper_goals", [
    { name: "Meta do Dia", value: 500, period: "Dia" }, { name: "Meta Semanal", value: 3000, period: "Semana" }, { name: "Meta Mensal", value: 12000, period: "Mês" },
  ])); }, []);
  const t = totals(sales); const done = (p: string) => p === "Dia" ? t.hoje : p === "Semana" ? t.semana : t.mes;
  function add() { const v = parseFloat(value); if (!name || !(v > 0)) return; const next = [...goals, { name, value: v, period, deadline }]; setGoals(next); save("viper_goals", next); setOpen(false); setName(""); setValue(""); }
  return (
    <div className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1>Metas</h1><p className="text-sm text-zinc-400 mt-2">O progresso sai das vendas registradas na Central de Vendas.</p></div><button className="btn" onClick={() => setOpen(!open)}>{open ? "Fechar" : "+ Adicionar meta"}</button></div>
      {open && (
        <div className="card glow p-5 grid sm:grid-cols-2 gap-3 animate-rise" id="painel-adicionar-meta">
          <label>Nome<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Vender 5 sites" /></label>
          <label>Valor (R$)<input type="number" min="0" value={value} onChange={e => setValue(e.target.value)} placeholder="5000" /></label>
          <label>Período<select value={period} onChange={e => setPeriod(e.target.value)}><option>Dia</option><option>Semana</option><option>Mês</option></select></label>
          <label>Prazo (opcional)<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
          <button className="btn sm:col-span-2" onClick={add}>Salvar meta</button>
        </div>)}
      <div className="grid md:grid-cols-2 gap-3">{goals.map((g, i) => { const d = done(g.period); const pct = Math.min(100, Math.round((d / g.value) * 100)); return (
        <div key={i} className="card p-5"><div className="flex justify-between gap-2"><b>{g.name}</b><span className="mono text-sm text-zinc-300">{brl(g.value)}</span></div>
          <div className="text-xs text-zinc-500 mt-1">{g.period}{g.deadline ? ` · até ${g.deadline.split("-").reverse().join("/")}` : ""}</div>
          <div className="h-2 rounded-full bg-white/10 mt-4 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all" style={{ width: `${pct}%` }} /></div>
          <div className="flex justify-between text-sm mt-2"><span className="text-zinc-400">Faturado {brl(d)}</span><b className="mono text-emerald-400">{pct}%</b></div></div>); })}</div>
    </div>
  );
}

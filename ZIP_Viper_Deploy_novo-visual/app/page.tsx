"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Radar from "../components/Radar";
import { load } from "../lib/store";
export default function Home() {
  const [s, setS] = useState({ found: 0, leads: 0, sales: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const sales = load<any[]>("viper_sales", []);
    setS({ found: load<number>("viper_found", 0), leads: load<any[]>("viper_leads", []).length, sales: sales.length, total: sales.reduce((a, x) => a + (x.amount || 0), 0) });
    const t = setTimeout(() => setLoading(false), 350);
    return () => clearTimeout(t);
  }, []);
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  const steps: [string, string, boolean][] = [["Buscar empresas no Hunter", "/hunter", s.found > 0], ["Salvar o primeiro lead", "/leads", s.leads > 0], ["Registrar a primeira venda", "/central", s.sales > 0]];
  if (loading) {
    return (
      <div className="space-y-5" aria-label="Carregando central de comando">
        <div className="card p-6 md:p-8 space-y-3"><div className="skeleton h-6 w-40" /><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-4 w-full max-w-md" /><div className="skeleton h-10 w-48" /></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 space-y-2"><div className="skeleton h-3 w-24" /><div className="skeleton h-7 w-16" /></div>)}</div>
        <div className="grid md:grid-cols-[1.2fr_1fr] gap-3"><div className="card p-5 space-y-2"><div className="skeleton h-5 w-40" /><div className="skeleton h-9 w-full" /><div className="skeleton h-9 w-full" /></div><div className="card p-5 space-y-2"><div className="skeleton h-5 w-24" /><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /></div></div>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <section className="card glow p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-center overflow-hidden fade-up">
        <div>
          <p className="text-sm text-zinc-400 capitalize">{today}</p>
          <h1 className="mt-2">Central de comando</h1>
          <p className="text-zinc-300 mt-3 max-w-md leading-relaxed">Ache negócios sem site profissional, ordene pelos que mais valem o contato e transforme em venda.</p>
          <div className="flex flex-wrap gap-3 mt-6">
            <Link href="/hunter" className="btn">Iniciar prospecção</Link>
            <Link href="/central" className="btn-ghost">Registrar venda</Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[280px] grid place-items-center"><Radar size={260} blips={[{ id: "a", score: 92 }, { id: "b", score: 71 }, { id: "c", score: 48 }, { id: "d", score: 85 }, { id: "e", score: 30 }]} /></div>
      </section>
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 fade-up-1">
        {([["Empresas encontradas", String(s.found)], ["Leads salvos", String(s.leads)], ["Vendas registradas", String(s.sales)], ["Faturamento", `R$ ${s.total.toFixed(2).replace(".", ",")}`]]).map(([l, v]) => (
          <div key={l} className="card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg sm:text-xl md:text-2xl font-bold text-emerald-400 mt-1 leading-tight break-words">{v}</div></div>
        ))}
      </section>
      <section className="grid md:grid-cols-[1.2fr_1fr] gap-3 fade-up-2">
        <div className="card p-5">
          <h2 className="font-bold mb-3">Primeiros passos</h2>
          <ul className="space-y-2">{steps.map(([t, h, done]) => (
            <li key={t}><Link href={h} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/5">
              <span className={`grid place-items-center w-6 h-6 rounded-full text-xs ${done ? "bg-emerald-400 text-black" : "border border-zinc-600 text-transparent"}`}>✓</span>
              <span className={done ? "text-zinc-500 line-through" : ""}>{t}</span></Link></li>))}
          </ul>
        </div>
        <div className="card p-5 space-y-2 text-sm">
          <h2 className="font-bold mb-1">Atalhos</h2>
          {[["Hunter", "/hunter", "Buscar empresas sem site"], ["CRM", "/crm", "Funil de 7 etapas"], ["Studio", "/studio", "Criar sites com IA"], ["Sales", "/sales", "Consultar faturamento"]].map(([t, h, d]) => (
            <Link key={h} href={h} className="flex justify-between gap-3 rounded-xl px-3 py-2 hover:bg-white/5"><b className="shrink-0">{t}</b><span className="text-zinc-400 text-right min-w-0">{d}</span></Link>))}
        </div>
      </section>
      <p className="text-xs text-zinc-500">Os números vêm do que você fez neste navegador. Nada aqui é inventado.</p>
    </div>
  );
}

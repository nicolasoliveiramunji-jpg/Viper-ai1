"use client";
import Link from "next/link";
import Radar from "../components/Radar";
import PageHeader from "../components/ui/PageHeader";
import RevenueChart from "../components/ui/RevenueChart";
import EmptyState, { ErrorBox } from "../components/ui/EmptyState";
import { useLoad } from "../lib/use-load";
import { buildActivity, dataSource, listLeads, listSales, listSearches, totalFound, type Activity, type LeadRec, type SearchRec } from "../lib/data";
import { brl, dailyRevenue, timeAgo, totals, type Sale } from "../lib/stats";

type Home = { sales: Sale[]; leads: LeadRec[]; searches: SearchRec[]; source: "supabase" | "local" };
const KIND_LABEL: Record<Activity["kind"], string> = { sale: "Venda", lead: "Lead", search: "Busca" };
const KIND_CLASS: Record<Activity["kind"], string> = { sale: "badge-green", lead: "badge-amber", search: "badge-gray" };

export default function Home() {
  const { data, loading, error, reload } = useLoad<Home | null>(async () => {
    const [sales, leads, searches, source] = await Promise.all([listSales(), listLeads(), listSearches(), dataSource()]);
    return { sales, leads, searches, source };
  }, null);
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  if (loading && !data) {
    return (
      <div className="space-y-5" aria-label="Carregando central de comando">
        <div className="card p-6 md:p-8 space-y-3"><div className="skeleton h-6 w-40" /><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-4 w-full max-w-md" /><div className="skeleton h-12 w-56" /></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 space-y-2"><div className="skeleton h-3 w-24" /><div className="skeleton h-7 w-16" /></div>)}</div>
        <div className="grid md:grid-cols-[1.4fr_1fr] gap-3"><div className="card p-5"><div className="skeleton h-48 w-full" /></div><div className="card p-5 space-y-2"><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /></div></div>
      </div>
    );
  }
  if (error || !data) return <><PageHeader title="Central de comando" /><ErrorBox message={error ?? "Erro ao carregar."} onRetry={reload} /></>;

  const { sales, leads, searches, source } = data;
  const t = totals(sales), found = totalFound(searches);
  const activity = buildActivity(sales, leads, searches);
  const steps: [string, string, boolean][] = [["Buscar empresas no Hunter", "/hunter", found > 0], ["Salvar o primeiro lead", "/leads", leads.length > 0], ["Registrar a primeira venda", "/central", sales.length > 0]];
  const blips = leads.filter(l => typeof l.score === "number").slice(0, 24).map(l => ({ id: l.id, score: l.score as number }));

  return (
    <div className="space-y-5">
      <section className="card glow p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-center overflow-hidden fade-up">
        <div>
          <p className="text-sm text-zinc-400 capitalize">{today}</p>
          <h1 className="mt-2">Central de comando</h1>
          <p className="text-zinc-300 mt-3 max-w-md leading-relaxed">Ache negócios sem site profissional, ordene pelos que mais valem o contato e transforme em venda.</p>
          <div className="flex flex-wrap gap-3 mt-6">
            <Link href="/central" className="btn text-base !px-7 !py-3.5 w-full sm:w-auto text-center shadow-[0_0_34px_-6px_rgba(43,240,154,.7)]">Registrar venda</Link>
            <Link href="/hunter" className="btn-ghost w-full sm:w-auto text-center !py-3.5">Iniciar prospecção</Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[260px] grid place-items-center"><Radar size={240} blips={blips} /><p className="hint mt-1 text-center">{blips.length ? `${blips.length} lead${blips.length > 1 ? "s" : ""} no radar` : "Salve leads para vê-los no radar"}</p></div>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 fade-up-1" aria-label="Resumo">
        {([["Empresas encontradas", String(found)], ["Leads salvos", String(leads.length)], ["Vendas registradas", String(sales.length)], ["Faturamento total", brl(t.total)]]).map(([l, v]) => (
          <div key={l} className="card p-3 sm:p-4 min-w-0"><div className="text-xs text-zinc-400">{l}</div><div className="mono text-lg sm:text-xl md:text-2xl font-bold text-emerald-400 mt-1 leading-tight break-words">{v}</div></div>
        ))}
      </section>

      <section className="grid lg:grid-cols-[1.5fr_1fr] gap-3 fade-up-2">
        <div className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3"><div><h2 className="section-title">Faturamento</h2><p className="hint mt-0.5">Últimos 14 dias, a partir das vendas registradas.</p></div>
            <div className="flex gap-3 text-right text-xs text-zinc-400"><span>Hoje<b className="block mono text-sm text-emerald-300">{brl(t.hoje)}</b></span><span>7 dias<b className="block mono text-sm text-emerald-300">{brl(t.semana)}</b></span><span>Mês<b className="block mono text-sm text-emerald-300">{brl(t.mes)}</b></span></div></div>
          <RevenueChart data={dailyRevenue(sales, 14)} />
        </div>
        <div className="card p-5">
          <h2 className="section-title mb-3">Atividade recente</h2>
          {activity.length === 0 ? <EmptyState title="Nada por aqui ainda" description="Suas buscas, leads e vendas aparecem aqui assim que você começar." /> : (
            <ul className="space-y-3">{activity.map(a => (
              <li key={a.id} className="flex items-start gap-3"><span className={`badge ${KIND_CLASS[a.kind]} mt-0.5`}>{KIND_LABEL[a.kind]}</span>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold leading-snug break-words">{a.title}</div><div className="text-xs text-zinc-500 break-words">{a.detail} · {timeAgo(a.at)}</div></div></li>))}
            </ul>)}
        </div>
      </section>

      <section className="grid md:grid-cols-[1.2fr_1fr] gap-3 fade-up-3">
        <div className="card p-5">
          <h2 className="section-title mb-3">Primeiros passos</h2>
          <ul className="space-y-2">{steps.map(([s, h, done]) => (
            <li key={s}><Link href={h} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-white/5 transition">
              <span className={`grid place-items-center w-6 h-6 rounded-full text-xs ${done ? "bg-emerald-400 text-black" : "border border-zinc-600 text-transparent"}`}>✓</span>
              <span className={done ? "text-zinc-500 line-through" : ""}>{s}</span></Link></li>))}
          </ul>
        </div>
        <div className="card p-5 space-y-1 text-sm">
          <h2 className="section-title mb-2">Atalhos</h2>
          {[["Hunter", "/hunter", "Buscar empresas sem site"], ["CRM", "/crm", "Funil de 7 etapas"], ["Studio", "/studio", "Criar sites com IA"], ["Metas", "/metas", "Acompanhar objetivos"]].map(([s, h, d]) => (
            <Link key={h} href={h} className="flex justify-between gap-3 rounded-xl px-3 py-2 hover:bg-white/5 transition"><b className="shrink-0">{s}</b><span className="text-zinc-400 text-right min-w-0">{d}</span></Link>))}
        </div>
      </section>
      <p className="hint">{source === "supabase" ? "Os números vêm da sua conta (banco de dados Supabase). Nada aqui é inventado." : "Modo demonstração: os números vêm do que você fez neste navegador. Entre com uma conta para salvar no banco."}</p>
    </div>
  );
}

"use client";
import Link from "next/link";
import Radar from "../components/Radar";
import PageHeader from "../components/ui/PageHeader";
import RevenueChart from "../components/ui/RevenueChart";
import EmptyState, { ErrorBox } from "../components/ui/EmptyState";
import StatCard from "../components/ui/StatCard";
import ScoreRing from "../components/ui/ScoreRing";
import { useLoad } from "../lib/use-load";
import { buildActivity, dataSource, listLeads, listSales, listSearches, totalFound, type Activity, type LeadRec, type SearchRec } from "../lib/data";
import { brl, dailyRevenue, timeAgo, totals, type Sale } from "../lib/stats";
import { waDigits } from "../lib/score";

type Home = { sales: Sale[]; leads: LeadRec[]; searches: SearchRec[]; source: "supabase" | "local" };
const KIND_LABEL: Record<Activity["kind"], string> = { sale: "Venda", lead: "Lead", search: "Busca" };
const KIND_CLASS: Record<Activity["kind"], string> = { sale: "badge-green", lead: "badge-amber", search: "badge-gray" };

export default function Home() {
  // CORRIGIDO (2026-12-09): se o banco demorar demais (timeout de 8 s),
  // a Home mostra o painel com zeros + aviso de erro com "Tentar de
  // novo", em vez de ficar nos esqueletos para sempre.
  const { data, loading, error, reload } = useLoad<Home | null>(async () => {
    const [sales, leads, searches, source] = await Promise.all([listSales(), listLeads(), listSearches(), dataSource()]);
    return { sales, leads, searches, source };
  }, null, { fallbackOnError: { sales: [], leads: [], searches: [], source: "supabase" } });
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  if (loading && !data) {
    return (
      <div className="space-y-5" aria-label="Carregando central de comando">
        <div className="card card-premium hero-band p-6 md:p-8 space-y-3"><div className="skeleton h-5 w-44" /><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-4 w-full max-w-md" /><div className="skeleton h-4 w-2/3 max-w-sm" /><div className="flex flex-wrap gap-3 pt-1"><div className="skeleton h-12 w-52 max-w-full" /><div className="skeleton h-12 w-40 max-w-full" /></div></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 space-y-2"><div className="skeleton h-3 w-24" /><div className="skeleton h-7 w-16" /><div className="skeleton h-3 w-28" /></div>)}</div>
        <div className="grid md:grid-cols-[1.4fr_1fr] gap-3"><div className="card p-5"><div className="skeleton h-48 w-full" /></div><div className="card p-5 space-y-2"><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /></div></div>
      </div>
    );
  }
  if (!data) return <><PageHeader title="Central de comando" /><ErrorBox message={error ?? "Erro ao carregar."} onRetry={reload} /></>;

  const { sales, leads, searches, source } = data;
  const t = totals(sales), found = totalFound(searches);
  const activity = buildActivity(sales, leads, searches);
  const steps: [string, string, boolean][] = [["Buscar empresas no Hunter", "/hunter", found > 0], ["Salvar o primeiro lead", "/leads", leads.length > 0], ["Registrar a primeira venda", "/central", sales.length > 0]];
  const blips = leads.filter(l => typeof l.score === "number").slice(0, 24).map(l => ({ id: l.id, score: l.score as number }));
  const topLeads = [...leads].filter(l => typeof l.score === "number").sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3);

  return (
    <div className="space-y-5">
      {error && (
        <div className="state-box state-error !py-3" role="alert">
          <p className="text-sm text-zinc-300">{error}</p>
          <button type="button" className="btn-ghost !py-2" onClick={reload}>Tentar de novo</button>
        </div>
      )}
      <section className="card card-premium hero-band glow p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 md:gap-10 items-center overflow-hidden fade-up" aria-label="Central de comando">
        <div className="min-w-0">
          <p className="eyebrow">Viper AI · Sua operação</p>
          <p className="text-sm text-zinc-400 capitalize mt-3">{today}</p>
          <h1 className="mt-2"><span className="grad-text">Central de comando</span></h1>
          <p className="text-zinc-300 mt-3 max-w-md leading-relaxed">Ache negócios sem site profissional, ordene pelos que mais valem o contato e transforme em venda.</p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 mt-6">
            <Link href="/hunter" className="btn btn-shine anim-glow text-base !px-7 !py-3.5 w-full sm:w-auto text-center shadow-[0_0_34px_-6px_rgba(43,240,154,.7)]">Iniciar prospecção</Link>
            <Link href="/central" className="btn-ghost w-full sm:w-auto text-center !py-3.5">Registrar venda</Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[240px] md:max-w-[260px] grid place-items-center float-slow"><Radar size={240} blips={blips} /><p className="hint mt-1 text-center">{blips.length ? `${blips.length} lead${blips.length > 1 ? "s" : ""} no radar` : "Salve leads para vê-los no radar"}</p></div>
      </section>

      <section className="grid grid-cols-2 items-stretch md:grid-cols-4 gap-3 fade-up-1" aria-label="Resumo">
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "0ms" }}>
        <StatCard label="Empresas encontradas" value={found} detail="Somando todas as buscas do Hunter" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/></svg>} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "70ms" }}>
        <StatCard label="Leads salvos" value={leads.length} detail="Prontos para o contato" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "140ms" }}>
        <StatCard label="Vendas registradas" value={sales.length} detail="Na Central de Vendas" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>} />
        </div>
        <div className="animate-rise [&>div]:h-full" style={{ animationDelay: "210ms" }}>
        <StatCard label="Faturamento total" value={t.total} format={n => brl(Math.round(n * 100) / 100)} detail={sales.length ? `Ticket médio ${brl(t.total / sales.length)}` : "Registre a primeira venda"} accent icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15.5 9.5c0-1.5-1.5-2.5-3.5-2.5s-3.5 1-3.5 2.5 1.4 2.2 3.5 2.5 3.5 1 3.5 2.5-1.5 2.5-3.5 2.5-3.5-1-3.5-2.5"/></svg>} />
        </div>
      </section>

      {topLeads.length > 0 && (
        <section className="card p-5 md:p-6 fade-up-2" aria-label="Oportunidades em destaque">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="section-title">Oportunidades em destaque</h2>
              <p className="hint mt-0.5">Seus leads salvos com o maior Lead Score — comece por eles.</p>
            </div>
            <Link href="/crm" className="btn-ghost !py-2 text-sm">Abrir funil no CRM →</Link>
          </div>
          <div className="divider my-4" aria-hidden="true" />
          <div className="grid md:grid-cols-3 gap-3">
            {topLeads.map((l, i) => { const wa = waDigits(l.whatsapp ?? l.phone); return (
              <article key={l.id} className="rounded-2xl border border-white/10 bg-black/30 p-4 flex gap-3 items-start animate-rise hover-lift" style={{ animationDelay: `${i * 60}ms` }}>
                <ScoreRing score={l.score as number} size={58} />
                <div className="min-w-0 flex-1">
                  <b className="block break-words leading-snug text-sm">{l.name}</b>
                  <span className="block text-xs text-zinc-400 break-words mt-0.5">{[l.niche, l.city].filter(Boolean).join(" · ")}</span>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    <Link href="/crm" className="contact-btn contact-tel !py-1 !px-2.5 !text-xs">Ver no CRM</Link>
                  </div>
                </div>
              </article>); })}
          </div>
        </section>
      )}

      <section className="grid lg:grid-cols-[1.5fr_1fr] gap-3 fade-up-2">
        <div className="card p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4"><div><h2 className="section-title">Faturamento</h2><p className="hint mt-0.5">Últimos 14 dias, a partir das vendas registradas.</p></div>
            <div className="flex flex-wrap gap-2 text-xs text-zinc-400"><span className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">Hoje<b className="block mono text-sm text-emerald-300 mt-0.5">{brl(t.hoje)}</b></span><span className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">7 dias<b className="block mono text-sm text-emerald-300 mt-0.5">{brl(t.semana)}</b></span><span className="rounded-xl border border-white/10 bg-black/30 px-3 py-2">Mês<b className="block mono text-sm text-emerald-300 mt-0.5">{brl(t.mes)}</b></span></div></div>
          <RevenueChart data={dailyRevenue(sales, 14)} />
        </div>
        <div className="card p-5 md:p-6">
          <div className="flex items-center gap-2"><span className="pulse-dot" aria-hidden="true" /><h2 className="section-title">Atividade recente</h2><span className="text-[11px] text-zinc-500 ml-auto">tempo real</span></div>
          <div className="divider my-3" aria-hidden="true" />
          {activity.length === 0 ? <EmptyState title="Nada por aqui ainda" description="Suas buscas, leads e vendas aparecem aqui assim que você começar." /> : (
            <ul className="space-y-1">{activity.map(a => (
              <li key={a.id} className="list-row"><span className={`badge ${KIND_CLASS[a.kind]} mt-0.5 shrink-0`}>{KIND_LABEL[a.kind]}</span>
                <div className="min-w-0 flex-1"><div className="text-sm font-semibold leading-snug break-words">{a.title}</div><div className="text-xs text-zinc-500 break-words mt-0.5">{a.detail} · {timeAgo(a.at)}</div></div></li>))}
            </ul>)}
        </div>
      </section>

      <section className="grid md:grid-cols-[1.2fr_1fr] gap-3 fade-up-3">
        <div className="card p-5 md:p-6 hover-lift">
          <h2 className="section-title">Primeiros passos</h2>
          <div className="divider my-3" aria-hidden="true" />
          <ul className="space-y-1">{steps.map(([s, h, done]) => (
            <li key={s}><Link href={h} className="list-row">
              <span className={`grid place-items-center w-6 h-6 shrink-0 rounded-full text-xs ${done ? "bg-emerald-400 text-black" : "border border-zinc-600 text-transparent"}`} aria-hidden="true">✓</span>
              <span className={done ? "text-zinc-500 line-through" : ""}>{s}</span></Link></li>))}
          </ul>
        </div>
        <div className="card p-5 md:p-6 text-sm hover-lift">
          <h2 className="section-title">Atalhos</h2>
          <div className="divider my-3" aria-hidden="true" />
          <div className="space-y-1">
          {[["Hunter", "/hunter", "Buscar empresas sem site"], ["CRM", "/crm", "Funil de 7 etapas"], ["Studio", "/studio", "Criar sites com IA"], ["Metas", "/metas", "Acompanhar objetivos"]].map(([s, h, d]) => (
            <Link key={h} href={h} className="list-row justify-between"><b className="shrink-0">{s}</b><span className="text-zinc-400 text-right min-w-0">{d}</span><span className="text-zinc-600 shrink-0" aria-hidden="true">→</span></Link>))}
          </div>
        </div>
      </section>
      <p className="hint">{source === "supabase" ? "Os números vêm da sua conta (banco de dados Supabase). Nada aqui é inventado." : "Modo demonstração: os números vêm do que você fez neste navegador. Entre com uma conta para salvar no banco."}</p>
    </div>
  );
}

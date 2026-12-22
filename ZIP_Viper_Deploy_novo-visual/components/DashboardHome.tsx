// Central de comando (dashboard de quem já entrou). A rota "/" mostra
// a landing pública para quem está deslogado e este painel para quem
// está logado — ver app/page.tsx e components/Landing.tsx.
"use client";
import Link from "next/link";
import PageHeader from "./ui/PageHeader";
import { ErrorBox } from "./ui/EmptyState";
import StatCard from "./ui/StatCard";
import { useLoad } from "../lib/use-load";
import { countSites, dataSource, listLeads, listSales, listSearches, totalFoundUnique, type LeadRec, type SearchRec } from "../lib/data";
import { useOwnProfile } from "../lib/profile";
import { PLANS } from "../lib/plans";
import { brl, dailyRevenue, totals, type Sale } from "../lib/stats";

type Home = { sales: Sale[]; leads: LeadRec[]; searches: SearchRec[]; sites: number; source: "supabase" | "local" };

export default function DashboardHome() {
  // CORRIGIDO (2026-12-09): se o banco demorar demais (timeout de 8 s),
  // a Home mostra o painel com zeros + aviso de erro com "Tentar de
  // novo", em vez de ficar nos esqueletos para sempre.
  const { data, loading, error, reload } = useLoad<Home | null>(async () => {
    const [sales, leads, searches, sites, source] = await Promise.all([listSales(), listLeads(), listSearches(), countSites(), dataSource()]);
    return { sales, leads, searches, sites, source };
  }, null, { fallbackOnError: { sales: [], leads: [], searches: [], sites: 0, source: "supabase" } });
  const { profile } = useOwnProfile();
  const planLabel = profile?.plan ? (PLANS.find(p => p.id === profile.plan)?.name ?? profile.plan) : null;
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  if (loading && !data) {
    return (
      <div className="space-y-5" aria-label="Carregando central de comando">
        <div className="card card-premium hero-band p-6 md:p-8 space-y-3"><div className="skeleton h-5 w-44" /><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-4 w-full max-w-md" /><div className="skeleton h-4 w-2/3 max-w-sm" /><div className="flex flex-col gap-3.5 pt-1 sm:flex-row sm:flex-wrap sm:gap-3"><div className="skeleton h-[52px] w-full sm:w-52" /><div className="skeleton h-[52px] w-full sm:w-40" /></div></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 space-y-2"><div className="skeleton h-3 w-24" /><div className="skeleton h-7 w-16" /><div className="skeleton h-3 w-28" /></div>)}</div>
        <div className="card p-5 space-y-2"><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /></div>
      </div>
    );
  }
  if (!data) return <><PageHeader eyebrow="Início · Visão geral" title="Central de comando" description="Veja o resumo da sua operação e o próximo passo para vender." /><ErrorBox message={error ?? "Erro ao carregar."} onRetry={reload} /></>;

  const { sales, leads, searches, sites } = data;
  const t = totals(sales), found = totalFoundUnique(searches);
  // Performance real: taxa de fechamento = conquistados / finalizados.
  const won = leads.filter(l => l.stage === "Cliente conquistado").length;
  const lost = leads.filter(l => l.stage === "Perdido").length;
  const closed = won + lost;
  const closeRate = closed ? Math.round((won / closed) * 100) : null;
  const series = dailyRevenue(sales, 14);
  const peak = Math.max(...series.map(d => d.value), 1);
  const pts = series.map((d, i) => `${(i / (series.length - 1)) * 100},${36 - (d.value / peak) * 32}`).join(" ");
  // Follow-ups: leads com próximo contato hoje ou atrasado (só a data, sem hora).
  const todayStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const dueDate = (v?: string) => (v ?? "").slice(0, 10);
  const daysLate = (due: string) => Math.floor((Date.parse(todayStr) - Date.parse(due)) / 86400000);
  const followUps = [...leads].filter(l => { const d = dueDate(l.next_contact_at); return d !== "" && d <= todayStr; })
    .sort((a, b) => dueDate(a.next_contact_at).localeCompare(dueDate(b.next_contact_at)));

  return (
    <div className="space-y-7 md:space-y-10">
      {error && (
        <div className="state-box state-error flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 text-left anim-slide-up" role="alert">
          <p className="text-sm text-zinc-300">{error}</p>
          <button type="button" className="btn-ghost shrink-0 px-4 text-sm" onClick={reload}>Tentar de novo</button>
        </div>
      )}
      <header className="aurora-hero fade-up anim-wipe">
        <p className="eyebrow">Início · Visão geral</p>
        <h1 className="mt-2.5">Encontre. Crie. <span className="grad-text">Venda.</span></h1>
        <p className="hint mt-2 capitalize" style={{ color: "#c7d2fe" }}>{today}{profile ? ` · Olá, ${profile.name ?? "bem-vindo(a)"}` : ""}{planLabel ? ` · Plano ${planLabel}` : ""}</p>
        <nav className="flow-steps mt-6 anim-stagger" aria-label="Fluxo de venda">
          <Link href="/hunter" className="flow-step">
            <span className="flow-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2"/></svg>
              <span className="flow-num">1</span>
            </span>
            <span className="flow-copy"><b>Encontra</b><span>Empresas sem site no Hunter, com telefone e score.</span></span>
          </Link>
          <Link href="/studio" className="flow-step">
            <span className="flow-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9h17"/><circle cx="6.6" cy="6.7" r=".9" fill="currentColor" stroke="none"/><circle cx="9.6" cy="6.7" r=".9" fill="currentColor" stroke="none"/><path d="m14.8 12.2.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z"/></svg>
              <span className="flow-num">2</span>
            </span>
            <span className="flow-copy"><b>Cria</b><span>Site pronto com IA no Studio, em minutos.</span></span>
          </Link>
          <Link href="/central" className="flow-step">
            <span className="flow-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5Z"/><path d="m8.8 12.3 2.1 2.1 4.3-4.6"/></svg>
              <span className="flow-num">3</span>
            </span>
            <span className="flow-copy"><b>Vende</b><span>Aborda no WhatsApp e registra a venda na Central.</span></span>
          </Link>
        </nav>
      </header>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 stagger" aria-label="Resumo">
        <div className="[&>div]:h-full"><StatCard label="Faturamento total" value={t.total} format={n => brl(Math.round(n * 100) / 100)} detail={sales.length ? `Ticket médio ${brl(t.total / sales.length)}` : "Registre a primeira venda"} accent icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15.5 9.5c0-1.5-1.5-2.5-3.5-2.5s-3.5 1-3.5 2.5 1.4 2.2 3.5 2.5 3.5 1 3.5 2.5-1.5 2.5-3.5 2.5-3.5-1-3.5-2.5"/></svg>} /></div>
        <div className="[&>div]:h-full"><StatCard label="Faturamento do mês" value={t.mes} format={n => brl(Math.round(n * 100) / 100)} detail={`${sales.length} venda${sales.length === 1 ? "" : "s"} registrada${sales.length === 1 ? "" : "s"}`} icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>} /></div>
        <div className="[&>div]:h-full"><StatCard label="Leads salvos" value={leads.length} detail={`${found} empresas encontradas`} icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>} /></div>
        <div className="[&>div]:h-full"><StatCard label="Sites publicados" value={sites} detail={closeRate === null ? "Nenhum lead finalizado ainda" : `Performance ${closeRate}% (${won}/${closed})`} icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>} /></div>
      </section>

      <div className="grid gap-6 items-stretch">
        <div className="flex flex-col gap-6 md:gap-7 min-w-0">
  <div className="card p-6 md:p-9 fade-up-2 min-w-0" aria-label="Faturamento dos últimos 14 dias">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="section-title">Faturamento</h2>
            <span className="hint">últimos 14 dias · {brl(series.reduce((a, d) => a + d.value, 0))}</span>
          </div>
          <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-7 h-44 w-full md:h-60" role="img" aria-label="Gráfico de faturamento por dia">
            <defs><linearGradient id="dashArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a855f7" stopOpacity=".55"/><stop offset="100%" stopColor="#22d3ee" stopOpacity=".04"/></linearGradient></defs>
            <polygon points={`0,40 ${pts} 100,40`} fill="url(#dashArea)" />
            <polyline points={pts} fill="none" stroke="#c084fc" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <div className="mt-1 flex justify-between text-[11px] text-zinc-500"><span>{series[0]?.label}</span><span>{series[6]?.label}</span><span>{series[13]?.label}</span></div>
          {sales.length === 0 && <p className="hint mt-3">Sem vendas registradas ainda — o gráfico enche com as suas vendas reais da Central.</p>}
        </div>
          <section className="grid grid-cols-3 gap-3 md:gap-6 stagger" aria-label="Mais números da sua conta">
            {([
              ["Clientes conquistados", String(won)],
              ["Leads em andamento", String(leads.length - closed)],
              ["Follow-ups pendentes", String(followUps.length)],
            ] as [string, string][]).map(([label, value]) => (
              <div key={label} className="card p-4 md:p-6 min-w-0">
                <div className="text-[11px] md:text-xs text-zinc-400 leading-snug">{label}</div>
                <div className="font-display text-xl md:text-2xl font-bold text-cyan-300 mt-2 leading-none">{value}</div>
              </div>
            ))}
          </section>
        </div>
      </div>

<Link href="/central" className="card fade-up-2 flex min-h-[72px] items-center justify-between gap-4 px-6 md:px-8 py-5" aria-label="Central de Vendas — registrar venda">
        <span className="min-w-0">
          <span className="block text-sm font-semibold leading-snug">Central de Vendas</span>
          <span className="block text-xs text-zinc-500 mt-0.5">Registrar venda e ver o faturado</span>
        </span>
        <span className="btn inline-flex shrink-0 items-center px-4 !py-2 text-sm">Registrar venda</span>
      </Link>

      {followUps.length > 0 && (
        <section className="card p-6 md:p-9 fade-up-2" aria-label="Follow-ups de hoje">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="section-title">Follow-ups de hoje</h2>
              <p className="hint mt-0.5">Leads com próximo contato hoje ou atrasado — toque para abrir o lead.</p>
            </div>
            <span className="badge badge-amber">{followUps.length} pendente{followUps.length > 1 ? "s" : ""}</span>
          </div>
          <div className="divider my-4" aria-hidden="true" />
          <ul className="space-y-1 stagger">
            {followUps.map(l => { const due = dueDate(l.next_contact_at); const late = daysLate(due); return (
              <li key={l.id}>
                <Link href={`/leads?lead=${l.id}`} className="list-row min-h-[52px]">
                  <span className={`badge shrink-0 ${late > 0 ? "badge-amber" : "badge-green"}`}>{late > 0 ? `Atrasado ${late} dia${late > 1 ? "s" : ""}` : "Hoje"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold leading-snug break-words">{l.name}</span>
                    <span className="block text-xs text-zinc-500 break-words mt-0.5">{[l.niche, l.city].filter(Boolean).join(" · ")}{due ? ` · contato em ${due.split("-").reverse().join("/")}` : ""}</span>
                  </span>
                  <span className="text-zinc-600 shrink-0" aria-hidden="true">→</span>
                </Link>
              </li>); })}
          </ul>
        </section>
      )}
    </div>
  );
}

// Central de comando (dashboard de quem já entrou). A rota "/" mostra
// a landing pública para quem está deslogado e este painel para quem
// está logado — ver app/page.tsx e components/Landing.tsx.
"use client";
import Link from "next/link";
import Radar from "./Radar";
import PageHeader from "./ui/PageHeader";
import { ErrorBox } from "./ui/EmptyState";
import StatCard from "./ui/StatCard";
import ScoreRing from "./ui/ScoreRing";
import { useLoad } from "../lib/use-load";
import { countSites, dataSource, listLeads, listSales, listSearches, totalFoundUnique, type LeadRec, type SearchRec } from "../lib/data";
import { useOwnProfile } from "../lib/profile";
import { PLANS } from "../lib/plans";
import { brl, totals, type Sale } from "../lib/stats";
import { waDigits } from "../lib/score";
import { isBrazilianMobile } from "../lib/osm-search";

// Só número de celular brasileiro vira link de WhatsApp: um fixo
// (em l.phone ou guardado errado em l.whatsapp) nunca gera wa.me.
const mobileWa = (p?: string | null) => (p && isBrazilianMobile(p) ? waDigits(p) : "");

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
        <div className="card card-premium hero-band p-6 md:p-8 space-y-3"><div className="skeleton h-5 w-44" /><div className="skeleton h-9 w-72 max-w-full" /><div className="skeleton h-4 w-full max-w-md" /><div className="skeleton h-4 w-2/3 max-w-sm" /><div className="flex flex-wrap gap-3 pt-1"><div className="skeleton h-12 w-52 max-w-full" /><div className="skeleton h-12 w-40 max-w-full" /></div></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 space-y-2"><div className="skeleton h-3 w-24" /><div className="skeleton h-7 w-16" /><div className="skeleton h-3 w-28" /></div>)}</div>
        <div className="grid md:grid-cols-[1.4fr_1fr] gap-3"><div className="card p-5"><div className="skeleton h-48 w-full" /></div><div className="card p-5 space-y-2"><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /><div className="skeleton h-8 w-full" /></div></div>
      </div>
    );
  }
  if (!data) return <><PageHeader eyebrow="Início · Visão geral" title="Central de comando" description="Veja o resumo da sua operação e o próximo passo para vender." /><ErrorBox message={error ?? "Erro ao carregar."} onRetry={reload} /></>;

  const { sales, leads, searches, sites, source } = data;
  const t = totals(sales), found = totalFoundUnique(searches);
  // Performance real: taxa de fechamento = conquistados / finalizados.
  const won = leads.filter(l => l.stage === "Cliente conquistado").length;
  const lost = leads.filter(l => l.stage === "Perdido").length;
  const closed = won + lost;
  const closeRate = closed ? Math.round((won / closed) * 100) : null;
  const blips = leads.filter(l => typeof l.score === "number").slice(0, 24).map(l => ({ id: l.id, score: l.score as number }));
  const topLeads = [...leads].filter(l => typeof l.score === "number").sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 3);
  // Follow-ups: leads com próximo contato hoje ou atrasado (só a data, sem hora).
  const todayStr = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
  const dueDate = (v?: string) => (v ?? "").slice(0, 10);
  const daysLate = (due: string) => Math.floor((Date.parse(todayStr) - Date.parse(due)) / 86400000);
  const followUps = [...leads].filter(l => { const d = dueDate(l.next_contact_at); return d !== "" && d <= todayStr; })
    .sort((a, b) => dueDate(a.next_contact_at).localeCompare(dueDate(b.next_contact_at)));

  return (
    <div className="space-y-5">
      {error && (
        <div className="state-box state-error flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 text-left anim-slide-up" role="alert">
          <p className="text-sm text-zinc-300">{error}</p>
          <button type="button" className="btn-ghost shrink-0 px-4 text-sm" onClick={reload}>Tentar de novo</button>
        </div>
      )}
      <section className="card card-premium hero-band glow p-6 md:p-8 grid md:grid-cols-[1fr_auto] gap-6 md:gap-10 items-center overflow-hidden fade-up" aria-label="Central de comando">
        <div className="min-w-0">
          <p className="eyebrow">Início · Visão geral da operação</p>
          {profile && <p className="text-base font-bold text-zinc-100 mt-3">Olá, {profile.name ?? "bem-vindo(a)"}{planLabel ? <span className="font-normal text-zinc-400"> · Plano {planLabel}</span> : ""}</p>}
          <p className="text-sm text-zinc-400 capitalize mt-3">{today}</p>
          <h1 className="mt-2"><span className="grad-text">Central de comando</span></h1>
          <p className="text-zinc-300 mt-3 max-w-md leading-relaxed">Aqui você acompanha empresas encontradas, leads, sites publicados e faturamento — e começa a próxima prospecção.</p>
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 mt-6">
            <Link href="/hunter" className="btn btn-shine anim-glow text-base px-7 py-3.5 w-full sm:w-auto">Iniciar prospecção</Link>
            <Link href="/central" className="btn-ghost w-full sm:w-auto text-center py-3.5">Registrar venda</Link>
          </div>
        </div>
        <div className="mx-auto w-full max-w-[240px] md:max-w-[260px] grid place-items-center float-slow"><Radar size={240} blips={blips} /><p className="hint mt-1 text-center">{blips.length ? `${blips.length} lead${blips.length > 1 ? "s" : ""} no radar` : "Salve leads para vê-los no radar"}</p></div>
      </section>

      <section className="grid grid-cols-2 items-stretch lg:grid-cols-3 xl:grid-cols-6 gap-3 stagger" aria-label="Resumo">
        <div className="[&>div]:h-full">
        <StatCard label="Empresas encontradas" value={found} detail="Buscas únicas no Hunter" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/></svg>} />
        </div>
        <div className="[&>div]:h-full">
        <StatCard label="Leads salvos" value={leads.length} detail="Prontos para o contato" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>} />
        </div>
        <div className="[&>div]:h-full">
        <StatCard label="Sites publicados" value={sites} detail="Sites online de verdade" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>} />
        </div>
        <div className="[&>div]:h-full">
        <StatCard label="Performance" value={closeRate ?? 0} format={n => closeRate === null ? "—" : `${Math.round(n)}%`} detail={closed ? `${won} de ${closed} leads finalizados` : "Nenhum lead finalizado ainda"} icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>} />
        </div>
        <div className="[&>div]:h-full">
        <StatCard label="Vendas registradas" value={sales.length} detail="Na Central de Vendas" icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>} />
        </div>
        <div className="[&>div]:h-full">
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
            <Link href="/crm" className="btn-ghost px-4 text-sm">Abrir funil no CRM →</Link>
          </div>
          <div className="divider my-4" aria-hidden="true" />
          <div className="grid md:grid-cols-3 gap-3 stagger">
            {topLeads.map((l) => { const wa = mobileWa(l.whatsapp); return (
              <article key={l.id} className="rounded-2xl border border-white/10 bg-black/30 p-4 flex gap-3 items-start hover-lift transition-colors hover:border-cyan-400/35">
                <ScoreRing score={l.score as number} size={58} />
                <div className="min-w-0 flex-1">
                  <b className="block break-words leading-snug text-sm">{l.name}</b>
                  <span className="block text-xs text-zinc-400 break-words mt-0.5">{[l.niche, l.city].filter(Boolean).join(" · ")}</span>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {wa && <a className="contact-btn contact-wpp min-h-[40px] px-3 text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    <Link href="/crm" className="contact-btn contact-tel min-h-[40px] px-3 text-xs">Ver no CRM</Link>
                  </div>
                </div>
              </article>); })}
          </div>
        </section>
      )}

      {followUps.length > 0 && (
        <section className="card p-5 md:p-6 fade-up-2" aria-label="Follow-ups de hoje">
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

      <p className="hint">{source === "supabase" ? "Os números vêm da sua conta (banco de dados Supabase). Nada aqui é inventado." : "Modo demonstração: os números vêm do que você fez neste navegador. Entre com uma conta para salvar no banco."}</p>
    </div>
  );
}

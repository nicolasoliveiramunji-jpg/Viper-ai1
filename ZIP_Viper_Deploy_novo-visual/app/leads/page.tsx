"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing from "../../components/ui/ScoreRing";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { STAGES, listLeads, type LeadRec } from "../../lib/data";
import { waDigits } from "../../lib/score";

export default function Leads() {
  const { data: leads, loading, error, reload } = useLoad<LeadRec[]>(listLeads, []);
  const [q, setQ] = useState(""); const [stage, setStage] = useState("");
  const rows = useMemo(() => leads.filter(l => (!stage || l.stage === stage) && (!q.trim() || (l.name + " " + l.niche + " " + l.city).toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), [leads, q, stage]);
  return (
    <div className="space-y-5">
      <PageHeader title="VIPER Leads" description="Todos os leads salvos no Hunter, do maior para o menor Lead Score. Para mudar a etapa, use o CRM. Registrar venda fica só na Central de Vendas." />
      {loading && !leads.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Nenhum lead salvo ainda" description="Faça uma busca no Hunter e salve as empresas com melhor Lead Score." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (<>
        <div className="card p-4 grid sm:grid-cols-[1fr_14rem] gap-3">
          <label>Buscar lead<input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, nicho ou cidade" /></label>
          <label>Etapa<select value={stage} onChange={e => setStage(e.target.value)}><option value="">Todas</option>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select></label>
        </div>
        <p className="hint">{rows.length} de {leads.length} leads</p>
        {rows.length === 0 ? <EmptyState title="Nenhum lead encontrado" description="Tente outro nome ou etapa." /> : (
          <div className="grid md:grid-cols-2 gap-3">{rows.map(l => { const wa = waDigits(l.whatsapp ?? l.phone); return (
            <article key={l.id} className="card p-4 flex gap-4 items-center">
              {typeof l.score === "number" ? <ScoreRing score={l.score} size={60} /> : <div className="w-[60px] shrink-0" />}
              <div className="min-w-0 flex-1"><b className="block break-words leading-snug">{l.name}</b><span className="text-sm text-zinc-400 break-words">{[l.niche, l.city].filter(Boolean).join(" · ")}</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5 items-center"><span className="badge badge-gray">{l.stage}</span>{wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}{l.phone && <a className="contact-btn contact-tel !py-1 !px-2.5 !text-xs" href={`tel:+${waDigits(l.phone)}`}>Ligar</a>}</div></div>
            </article>); })}</div>)}
      </>)}
    </div>
  );
}

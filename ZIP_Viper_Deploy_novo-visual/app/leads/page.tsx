"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing from "../../components/ui/ScoreRing";
import AnimatedNumber from "../../components/ui/AnimatedNumber";
import Modal from "../../components/ui/Modal";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { STAGES, listLeads, type LeadRec } from "../../lib/data";
import { leadScore, waDigits } from "../../lib/score";
import { timeAgo } from "../../lib/stats";

const CLASSES = [
  ["", "Todos"],
  ["excelente", "Excelente (80+)"],
  ["boa", "Boa (60–79)"],
  ["moderada", "Moderada (40–59)"],
  ["frio", "Frio (abaixo de 40)"],
] as const;

function scoreClass(score?: number): string {
  if (typeof score !== "number") return "";
  if (score >= 80) return "excelente";
  if (score >= 60) return "boa";
  if (score >= 40) return "moderada";
  return "frio";
}

export default function Leads() {
  const { data: leads, loading, error, reload } = useLoad<LeadRec[]>(listLeads, []);
  const [q, setQ] = useState(""); const [stage, setStage] = useState("");
  const [cls, setCls] = useState<string>("");
  const [selected, setSelected] = useState<LeadRec | null>(null);
  const rows = useMemo(() => leads.filter(l => (!stage || l.stage === stage) && (!cls || scoreClass(l.score) === cls) && (!q.trim() || (l.name + " " + l.niche + " " + l.city).toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), [leads, q, stage, cls]);
  const counts = useMemo(() => ({
    excelente: leads.filter(l => scoreClass(l.score) === "excelente").length,
    boa: leads.filter(l => scoreClass(l.score) === "boa").length,
    total: leads.length,
  }), [leads]);

  const detail = selected ? leadScore({
    id: selected.id, name: selected.name, niche: selected.niche, city: selected.city, state: selected.state,
    phone: selected.phone, whatsapp: selected.whatsapp, instagram: selected.instagram,
    rating: selected.rating ?? 0, reviews: selected.reviews ?? 0,
    hasSite: selected.hasSite ?? false, hasWhatsappButton: !!selected.whatsapp,
  }) : null;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="VIPER Leads · Base de contatos" title="VIPER Leads" description="Todos os leads salvos no Hunter, do maior para o menor Lead Score. Para mudar a etapa, use o CRM. Registrar venda fica só na Central de Vendas." />
      {loading && !leads.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Nenhum lead salvo ainda" description="Faça uma busca no Hunter e salve as empresas com melhor Lead Score." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (<>
        <div className="grid grid-cols-3 gap-3">
          {[["Leads salvos", counts.total], ["Excelentes (80+)", counts.excelente], ["Boas (60–79)", counts.boa]].map(([l, v], i) => (
            <div key={l as string} className="card stat-card p-3 sm:p-4 min-w-0 animate-rise hover-lift" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="text-xs text-zinc-400 truncate">{l}</div>
              <div className="mono text-xl md:text-2xl font-bold text-emerald-400 mt-1"><AnimatedNumber value={v as number} /></div>
            </div>
          ))}
        </div>
        <div className="card p-4 space-y-3 fade-up">
          <div className="grid sm:grid-cols-[1fr_14rem] gap-3">
            <label>Buscar lead<input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, nicho ou cidade" /></label>
            <label>Etapa<select value={stage} onChange={e => setStage(e.target.value)}><option value="">Todas</option>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select></label>
          </div>
          <div className="seg" style={{ flexWrap: "wrap" }} role="group" aria-label="Filtrar por classe de score">
            {CLASSES.map(([k, l]) => <button key={k} type="button" aria-pressed={cls === k} onClick={() => setCls(k)}>{l}</button>)}
          </div>
        </div>
        <p className="hint">{rows.length} de {leads.length} leads · toque num lead para ver o detalhe</p>
        {rows.length === 0 ? <EmptyState title="Nenhum lead encontrado" description="Tente outro nome, etapa ou classe de score." /> : (
          <div className="grid md:grid-cols-2 gap-3">{rows.map((l, i) => { const wa = waDigits(l.whatsapp ?? l.phone); return (
            <article key={l.id} className="card p-4 flex gap-4 items-center cursor-pointer animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }} role="button" tabIndex={0}
              onClick={() => setSelected(l)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(l); } }}
              aria-label={`Ver detalhe de ${l.name}`}>
              {typeof l.score === "number" ? <ScoreRing score={l.score} size={60} /> : <div className="w-[60px] shrink-0" />}
              <div className="min-w-0 flex-1"><b className="block break-words leading-snug">{l.name}</b><span className="text-sm text-zinc-400 break-words">{[l.niche, l.city].filter(Boolean).join(" · ")}</span>
                <div className="mt-1.5 flex flex-wrap gap-1.5 items-center"><span className="badge badge-gray">{l.stage}</span>{wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>WhatsApp</a>}{l.phone && <a className="contact-btn contact-tel !py-1 !px-2.5 !text-xs" href={`tel:+${waDigits(l.phone)}`} onClick={e => e.stopPropagation()}>Ligar</a>}</div></div>
              <span className="text-zinc-500 text-lg shrink-0" aria-hidden="true">›</span>
            </article>); })}</div>)}
      </>)}
      {selected && detail && (
        <Modal title={selected.name} onClose={() => setSelected(null)} wide>
          <div className="space-y-5 fade-up">
            <div className="flex gap-4 items-center">
              <ScoreRing score={detail.score} size={84} />
              <div className="min-w-0">
                <span className={`badge ${detail.score >= 80 ? "badge-green" : detail.score >= 60 ? "badge-amber" : "badge-gray"}`}>{detail.label}</span>
                <p className="text-sm text-zinc-400 mt-2 break-words">{[selected.niche, selected.city, selected.state].filter(Boolean).join(" · ")}</p>
                <p className="text-xs text-zinc-500 mt-1">Etapa: <b className="text-zinc-300">{selected.stage}</b>{selected.createdAt ? ` · salvo ${timeAgo(selected.createdAt)}` : ""}</p>
              </div>
            </div>
            <div>
              <h3 className="section-title mb-2">Por que esse score?</h3>
              <ul className="space-y-1.5">
                {detail.reasons.map((r, i) => <li key={i} className="flex gap-2 text-sm text-zinc-300"><span className="text-emerald-400 shrink-0">✓</span><span>{r}</span></li>)}
              </ul>
            </div>
            <div className="grid sm:grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Telefone</div><b className="break-words">{selected.phone ?? "—"}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">WhatsApp</div><b className="break-words">{selected.whatsapp ?? "—"}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Instagram</div><b className="break-words">{selected.instagram ?? "—"}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Avaliação</div><b>{typeof selected.rating === "number" ? `★ ${selected.rating.toFixed(1)} (${selected.reviews ?? 0} avaliações)` : "—"}</b></div>
              <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Site próprio</div><b>{selected.hasSite ? "Sim" : "Não identificado"}</b></div>
            </div>
            <div className="flex flex-wrap gap-2">
              {waDigits(selected.whatsapp ?? selected.phone) && <a className="contact-btn contact-wpp" href={`https://wa.me/${waDigits(selected.whatsapp ?? selected.phone)}`} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
              {selected.phone && <a className="contact-btn contact-tel" href={`tel:+${waDigits(selected.phone)}`}>Ligar</a>}
              <Link href="/crm" className="btn-ghost">Abrir no CRM →</Link>
            </div>
            <p className="hint">Para mudar a etapa deste lead, use o CRM. Registrar venda fica só na Central de Vendas.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

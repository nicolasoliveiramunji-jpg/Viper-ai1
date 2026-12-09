"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing, { scoreColor } from "../../components/ui/ScoreRing";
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

/** Rótulo do score salvo — mesmas faixas do leadScore, sem recalcular nada. */
function scoreLabel(score?: number): string {
  if (typeof score !== "number") return "";
  if (score >= 80) return "Oportunidade excelente";
  if (score >= 60) return "Boa oportunidade";
  if (score >= 40) return "Oportunidade moderada";
  if (score >= 20) return "Lead frio";
  return "Baixa prioridade";
}

/** Só dígitos, sem o DDI 55 — para comparar telefone e WhatsApp. */
function normPhone(p?: string): string {
  const d = (p ?? "").replace(/\D/g, "");
  return d.startsWith("55") && d.length > 11 ? d.slice(2) : d;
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
    comSite: leads.filter(l => l.hasSite).length,
    total: leads.length,
  }), [leads]);
  const filtersActive = q.trim() !== "" || stage !== "" || cls !== "";
  function clearFilters() { setQ(""); setStage(""); setCls(""); }

  /**
   * CORRIGIDO (2026-12-09): o detalhe recalculava o score com leadScore()
   * passando hasWhatsappButton: !!selected.whatsapp — isso é "tem número de
   * WhatsApp", não "tem botão de WhatsApp no site" — e perdia o +15, além de
   * cair mais quando o site era criado (hasSite virava true). O cartão
   * mostrava 95 e o detalhe 80, depois 45. Agora o anel e o rótulo usam o
   * score SALVO na descoberta (igual ao cartão, congelado) e os motivos são
   * os salvos junto com o lead. Para leads antigos sem motivos salvos, os
   * motivos vêm do cálculo no estado da descoberta (sem site, sem botão de
   * WhatsApp) — só os motivos; o anel continua sendo o score salvo.
   */
  const detail = selected ? (() => {
    const fb = leadScore({
      id: selected.id, name: selected.name, niche: selected.niche, city: selected.city, state: selected.state,
      phone: selected.phone, whatsapp: selected.whatsapp, instagram: selected.instagram,
      rating: selected.rating ?? 0, reviews: selected.reviews ?? 0,
      hasSite: false, hasWhatsappButton: false,
    });
    const score = typeof selected.score === "number" ? selected.score : fb.score;
    return { score, label: scoreLabel(score), reasons: selected.scoreReasons?.length ? selected.scoreReasons : fb.reasons };
  })() : null;

  // Telefone e WhatsApp iguais? Mostra uma caixa só ("WhatsApp / Telefone").
  const sameNumber = selected ? (() => {
    const p = normPhone(selected.phone), w = normPhone(selected.whatsapp);
    return p !== "" && p === w;
  })() : false;

  const stats: { label: string; value: number; sub: string; accent: string }[] = [
    { label: "Leads salvos", value: counts.total, sub: "na sua base", accent: "#2bf09a" },
    { label: "Com site", value: counts.comSite, sub: "já têm site criado", accent: "#2bf09a" },
    { label: "Excelentes", value: counts.excelente, sub: "score 80 ou mais", accent: "#2bf09a" },
  ];

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="VIPER Leads · Base de contatos" title="VIPER Leads" description="Seus leads do Hunter, do maior para o menor score. Toque num lead para ver o detalhe e criar o site dele." />
      {loading && !leads.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Nenhum lead salvo ainda" description="Faça uma busca no Hunter e salve as empresas com melhor Lead Score." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (<>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {stats.map((s, i) => (
            <div key={s.label} className="card stat-card p-3 sm:p-4 min-w-0 animate-rise hover-lift" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 shrink-0 rounded-full" style={{ background: s.accent, boxShadow: `0 0 8px ${s.accent}` }} aria-hidden="true" />
                <span className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate">{s.label}</span>
              </div>
              <div className="mono text-2xl md:text-3xl font-bold text-white mt-1.5 leading-none"><AnimatedNumber value={s.value} /></div>
              <div className="text-[11px] text-zinc-500 mt-1.5 truncate">{s.sub}</div>
            </div>
          ))}
        </div>
        <div className="card p-4 space-y-3 fade-up">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.14em] text-zinc-500">Filtros</span>
            {filtersActive && <button type="button" onClick={clearFilters} className="text-xs font-bold text-emerald-300 hover:text-emerald-200 transition">Limpar filtros ✕</button>}
          </div>
          <label>Buscar lead<input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, nicho ou cidade" /></label>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <label>Etapa<select value={stage} onChange={e => setStage(e.target.value)}><option value="">Todas</option>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select></label>
            <label>Score<select value={cls} onChange={e => setCls(e.target.value)}>{CLASSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
        </div>
        <p className="hint">{rows.length} de {leads.length} leads</p>
        {rows.length === 0 ? <EmptyState title="Nenhum lead encontrado" description="Tente outro nome, etapa ou classe de score." /> : (
          <div className="grid md:grid-cols-2 gap-3">{rows.map((l, i) => {
            const wa = waDigits(l.whatsapp ?? l.phone);
            const col = typeof l.score === "number" ? scoreColor(l.score) : "#6f7f77";
            return (
            <article key={l.id} className="card p-4 cursor-pointer animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms`, borderLeft: `3px solid ${col}` }} role="button" tabIndex={0}
              onClick={() => setSelected(l)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(l); } }}
              aria-label={`Ver detalhe de ${l.name}`}>
              <div className="flex gap-3 sm:gap-4 items-start">
                {typeof l.score === "number" ? <ScoreRing score={l.score} size={68} /> : <div className="w-[68px] shrink-0" />}
                <div className="min-w-0 flex-1">
                  <b className="block break-words leading-snug text-[15px]">{l.name}</b>
                  <span className="text-[13px] text-zinc-400 break-words leading-snug block mt-0.5">
                    {[l.niche, l.city].filter(Boolean).join(" · ")}
                    {typeof l.rating === "number" && <span className="text-amber-300"> · ★ {l.rating.toFixed(1)}{l.reviews ? ` (${l.reviews})` : ""}</span>}
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                    <span className="badge badge-gray">{l.stage}</span>
                    {l.hasSite && <span className="badge badge-green">✓ Site criado</span>}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 items-center">
                    {wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>WhatsApp</a>}
                    {l.phone && <a className="contact-btn contact-tel !py-1 !px-2.5 !text-xs" href={`tel:+${waDigits(l.phone)}`} onClick={e => e.stopPropagation()}>Ligar</a>}
                    <Link href={`/studio?lead=${l.id}`} onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 active:scale-95">✦ Criar site</Link>
                  </div>
                </div>
              </div>
            </article>); })}</div>)}
      </>)}
      {selected && detail && (
        <Modal title={selected.name} onClose={() => setSelected(null)} wide>
          <div className="space-y-5 fade-up">
            <div className="rounded-2xl border border-white/10 p-4 sm:p-5 -mx-1" style={{ background: `linear-gradient(120deg, ${scoreColor(detail.score)}22, rgba(0,0,0,0) 65%)` }}>
              <div className="flex gap-4 items-center">
                <ScoreRing score={detail.score} size={92} />
                <div className="min-w-0">
                  <span className={`badge ${detail.score >= 80 ? "badge-green" : detail.score >= 60 ? "badge-amber" : "badge-gray"}`}>{detail.label}</span>
                  {selected.hasSite && <span className="badge badge-green ml-1.5">✓ Site criado</span>}
                  <p className="text-sm text-zinc-300 mt-2 break-words leading-snug">{[selected.niche, selected.city, selected.state].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-zinc-500 mt-1">Etapa: <b className="text-zinc-300">{selected.stage}</b>{selected.createdAt ? ` · salvo ${timeAgo(selected.createdAt)}` : ""}</p>
                </div>
              </div>
            </div>
            <div>
              <h3 className="section-title mb-2">O que fazer</h3>
              <div className="space-y-2">
                <Link href={`/studio?lead=${selected.id}`} className="btn btn-shine w-full text-center block">✦ Criar site deste lead →</Link>
                <p className="hint text-center">Os dados do lead já vão preenchidos no Studio — é só revisar e baixar.</p>
                <div className="flex flex-wrap gap-2">
                  {waDigits(selected.whatsapp ?? selected.phone) && <a className="contact-btn contact-wpp flex-1 text-center" href={`https://wa.me/${waDigits(selected.whatsapp ?? selected.phone)}`} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
                  {selected.phone && <a className="contact-btn contact-tel flex-1 text-center" href={`tel:+${waDigits(selected.phone)}`}>Ligar</a>}
                </div>
                <Link href="/crm" className="btn-ghost w-full text-center block">Abrir no CRM →</Link>
              </div>
            </div>
            <div>
              <h3 className="section-title mb-2">Por que esse score?</h3>
              <ul className="space-y-1.5">
                {detail.reasons.map((r, i) => <li key={i} className="flex gap-2 text-sm text-zinc-300"><span className="text-emerald-400 shrink-0">✓</span><span>{r}</span></li>)}
              </ul>
            </div>
            <div>
              <h3 className="section-title mb-2">Dados do lead</h3>
              <div className="grid sm:grid-cols-2 gap-2 text-sm">
                {sameNumber ? (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">WhatsApp / Telefone</div><b className="break-words">{selected.whatsapp ?? selected.phone ?? "—"}</b></div>
                ) : (<>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Telefone</div><b className="break-words">{selected.phone ?? "—"}</b></div>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">WhatsApp</div><b className="break-words">{selected.whatsapp ?? "—"}</b></div>
                </>)}
                <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Instagram</div><b className="break-words">{selected.instagram ?? "—"}</b></div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Avaliação</div><b>{typeof selected.rating === "number" ? `★ ${selected.rating.toFixed(1)} (${selected.reviews ?? 0} avaliações)` : "—"}</b></div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-3"><div className="text-xs text-zinc-500">Site próprio</div>
                  {selected.hasSite
                    ? <span className="badge badge-green mt-1">✓ Sim — site gerado</span>
                    : <><b>Não identificado</b><span className="block text-[11px] text-zinc-500 font-normal mt-0.5">Crie o site a partir deste lead.</span></>}
                </div>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

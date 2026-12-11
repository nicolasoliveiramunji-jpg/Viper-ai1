"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing, { scoreColor } from "../../components/ui/ScoreRing";
import AnimatedNumber from "../../components/ui/AnimatedNumber";
import Modal from "../../components/ui/Modal";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { STAGES, listLeads, listSitesByLead, updateLeadNextContact, updateLeadNotes, type LeadRec, type SiteRec } from "../../lib/data";
import { ALL_NICHES } from "../../lib/niches";
import { leadScore, waDigits } from "../../lib/score";
import { isBrazilianMobile } from "../../lib/osm-search";
import { timeAgo } from "../../lib/stats";
import { getSupabase } from "../../lib/supabase";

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

/**
 * wa.me SÓ para celular brasileiro (l.whatsapp verificado como móvel):
 * um telefone fixo NUNCA vira link de WhatsApp — o botão nem aparece.
 * O número de telefone comum continua só no botão "Ligar" (tel:).
 */
function mobileWa(p?: string): string {
  return isBrazilianMobile(p) ? waDigits(p) : "";
}

export default function Leads() {
  const { data: leads, loading, error, reload } = useLoad<LeadRec[]>(listLeads, []);
  const [q, setQ] = useState(""); const [stage, setStage] = useState("");
  const [cls, setCls] = useState<string>("");
  // Filtros por lista (picklists): nicho da lista fixa, cidade das cidades que já existem na base.
  const [nicheFilter, setNicheFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const cities = useMemo(() => Array.from(new Set(leads.map(l => l.city).filter(Boolean))).sort((a, b) => a.localeCompare(b, "pt-BR")), [leads]);
  const [selected, setSelected] = useState<LeadRec | null>(null);
  // Detalhe: anotações, próximo contato, verificação e site publicado.
  const [notesDraft, setNotesDraft] = useState("");
  const [contactDraft, setContactDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [notesMsg, setNotesMsg] = useState<string | null>(null);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [sites, setSites] = useState<SiteRec[]>([]);
  type VerifyState = { status: "idle" | "loading" | "done" | "error"; whatsappButton?: boolean; instagram?: string | null; verifiedAt?: string; error?: string };
  const [verify, setVerify] = useState<VerifyState>({ status: "idle" });
  // Aviso quando /leads?lead=<id> aponta para um lead que não existe.
  const [leadNotice, setLeadNotice] = useState<string | null>(null);
  const rows = useMemo(() => leads.filter(l => (!stage || l.stage === stage) && (!cls || scoreClass(l.score) === cls)
    && (!nicheFilter || (nicheFilter === "__other__" ? !ALL_NICHES.includes(l.niche) : l.niche === nicheFilter))
    && (!cityFilter || l.city === cityFilter)
    && (!q.trim() || l.name.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)), [leads, q, stage, cls, nicheFilter, cityFilter]);
  const counts = useMemo(() => ({
    excelente: leads.filter(l => scoreClass(l.score) === "excelente").length,
    comSite: leads.filter(l => l.hasSite).length,
    online: leads.filter(l => l.has_published_site).length,
    total: leads.length,
  }), [leads]);
  const filtersActive = q.trim() !== "" || stage !== "" || cls !== "" || nicheFilter !== "" || cityFilter !== "";
  function clearFilters() { setQ(""); setStage(""); setCls(""); setNicheFilter(""); setCityFilter(""); }

  // Abre o lead direto quando a Central de comando linka /leads?lead=<id>.
  // Guarda o ÚLTIMO id aberto (não um booleano): se o id mudar, o efeito
  // roda de novo; se o id não existir depois de carregar, avisa em vez
  // de falhar em silêncio — e tira o parâmetro da URL.
  const lastOpenedLeadId = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    const id = new URLSearchParams(window.location.search).get("lead");
    if (!id || id === lastOpenedLeadId.current) return;
    lastOpenedLeadId.current = id;
    const found = leads.find(l => l.id === id);
    if (found) { setSelected(found); return; }
    setLeadNotice("Lead não encontrado");
    window.history.replaceState(null, "", window.location.pathname);
  }, [leads, loading]);

  // Quando o detalhe abre (ou troca de lead): carrega rascunhos, zera a
  // verificação e busca os sites publicados do lead.
  useEffect(() => {
    if (!selected) return;
    setNotesDraft(selected.notes ?? "");
    setContactDraft((selected.next_contact_at ?? "").slice(0, 10));
    setNotesMsg(null); setContactMsg(null);
    setVerify({ status: "idle" });
    setSites([]);
    let alive = true;
    listSitesByLead(selected.id).then(s => { if (alive) setSites(s); }).catch(() => {});
    return () => { alive = false; };
  }, [selected?.id]);

  async function saveNotes() {
    if (!selected) return;
    setSavingNotes(true); setNotesMsg(null);
    try {
      await updateLeadNotes(selected.id, notesDraft);
      setSelected({ ...selected, notes: notesDraft });
      setNotesMsg("Anotação salva ✓");
      reload();
    } catch (e) { setNotesMsg(e instanceof Error ? e.message : "Não foi possível salvar a anotação."); }
    finally { setSavingNotes(false); }
  }
  async function saveContact() {
    if (!selected) return;
    setSavingContact(true); setContactMsg(null);
    try {
      await updateLeadNextContact(selected.id, contactDraft || null);
      setSelected({ ...selected, next_contact_at: contactDraft || undefined });
      setContactMsg(contactDraft ? "Lembrete salvo ✓" : "Lembrete removido ✓");
      reload();
    } catch (e) { setContactMsg(e instanceof Error ? e.message : "Não foi possível salvar o lembrete."); }
    finally { setSavingContact(false); }
  }
  async function verifySite() {
    if (!selected) return;
    // Só o site PRÓPRIO do lead é verificável: um lead cujo hasSite é
    // true só porque o Studio gerou um site não tem website para abrir.
    if (!selected.website) { setVerify({ status: "error", error: "Este lead não tem site cadastrado para verificar." }); return; }
    setVerify({ status: "loading" });
    try {
      let token: string | null = null;
      try {
        const sb = getSupabase();
        if (sb) {
          const { data } = await sb.auth.getSession();
          token = data.session?.access_token ?? null;
        }
      } catch { /* sem sessão legível: a rota devolve 401 com mensagem amigável */ }
      const res = await fetch("/api/leads/verify", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ leadId: selected.id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui verificar o site agora.");
      // O score fica CONGELADO na descoberta: a verificação nunca
      // reescreve score nem scoreReasons. Só o Instagram descoberto é
      // guardado no lead — e só quando ele ainda não tinha nenhum.
      if (typeof data.instagram === "string" && data.instagram && !selected.instagram) {
        setSelected({ ...selected, instagram: data.instagram });
      }
      setVerify({ status: "done", whatsappButton: data.whatsappButton, instagram: data.instagram ?? null, verifiedAt: data.verifiedAt });
    } catch (e) { setVerify({ status: "error", error: e instanceof Error ? e.message : "Não consegui verificar o site agora. Tente de novo." }); }
  }

  /**
   * CORRIGIDO (2026-12-09): o detalhe recalculava o score com leadScore()
   * passando hasWhatsappButton: !!selected.whatsapp — isso é "tem número de
   * WhatsApp", não "tem botão de WhatsApp no site" — e perdia o +15, além de
   * cair mais quando o site era criado (hasSite virava true). O cartão
   * mostrava 95 e o detalhe 80, depois 45. Agora o anel e o rótulo usam o
   * score SALVO na descoberta (igual ao cartão, congelado) e os motivos são
   * os salvos junto com o lead.
   * CORRIGIDO (2026-12-10): para leads antigos SEM motivos salvos, o
   * fallback reconstruía os motivos com hasSite:false e botão de WhatsApp
   * desconhecido — a lista reconstruída não somava o score do anel
   * (faltavam 15 ou 35 pontos) e nada avisava isso. Agora, sem motivos
   * salvos, o detalhe mostra uma linha honesta ("motivos da descoberta
   * não foram registrados") em vez de uma lista reconstruída que não
   * fecha com o Total. O score do anel continua sendo o salvo; só quando
   * nem o score foi salvo é que o leadScore calcula um número para o anel.
   */
  const detail = selected ? (() => {
    const score = typeof selected.score === "number" ? selected.score : leadScore({
      id: selected.id, name: selected.name, niche: selected.niche, city: selected.city, state: selected.state,
      phone: selected.phone, whatsapp: selected.whatsapp, instagram: selected.instagram,
      rating: selected.rating ?? undefined, reviews: selected.reviews ?? undefined,
      hasSite: selected.hasSite ?? false, hasWhatsappButton: undefined,
    }).score;
    const hasStoredReasons = !!selected.scoreReasons?.length;
    return {
      score, label: scoreLabel(score),
      reasons: hasStoredReasons ? selected.scoreReasons! : ["Motivos da descoberta não foram registrados"],
      hasStoredReasons,
    };
  })() : null;

  // Telefone e WhatsApp iguais? Mostra uma caixa só ("WhatsApp / Telefone").
  const sameNumber = selected ? (() => {
    const p = normPhone(selected.phone), w = normPhone(selected.whatsapp);
    return p !== "" && p === w;
  })() : false;

  const stats: { label: string; value: number; sub: string; accent: string }[] = [
    { label: "Leads salvos", value: counts.total, sub: "na sua base", accent: "#2bf09a" },
    { label: "Com site", value: counts.comSite, sub: "site gerado no Studio", accent: "#2bf09a" },
    { label: "Online", value: counts.online, sub: "site publicado de verdade", accent: "#2bf09a" },
    { label: "Excelentes", value: counts.excelente, sub: "score 80 ou mais", accent: "#2bf09a" },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader eyebrow="VIPER Leads · Base de contatos" title="VIPER Leads" description="Seus leads do Hunter, do maior para o menor score. Toque num lead para ver o detalhe e criar o site dele." />
      {leadNotice && (
        <div className="state-box state-error !py-3 flex items-center justify-between gap-3" role="alert">
          <p className="text-sm text-zinc-300">{leadNotice}</p>
          <button type="button" className="btn-ghost !py-1.5 text-sm shrink-0" onClick={() => setLeadNotice(null)}>Fechar</button>
        </div>
      )}
      {loading && !leads.length ? <div className="fade-up"><SkeletonList rows={3} /></div> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Nenhum lead salvo ainda" description="Faça uma busca no Hunter e salve as empresas com melhor Lead Score." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (<>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          {stats.map((s, i) => (
            <div key={s.label} className="card stat-card p-3 sm:p-4 min-w-0 animate-rise hover-lift" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-2 shrink-0 rounded-full" style={{ background: s.accent, boxShadow: `0 0 8px ${s.accent}` }} aria-hidden="true" />
                <span className="text-[11px] sm:text-xs font-semibold text-zinc-300 truncate">{s.label}</span>
              </div>
              <div className="mono text-2xl md:text-3xl font-bold text-white mt-1.5 leading-none tracking-tight"><AnimatedNumber value={s.value} /></div>
              <div className="text-[11px] text-zinc-500 mt-1.5 truncate leading-snug">{s.sub}</div>
            </div>
          ))}
        </div>
        <div className="card card-premium p-4 sm:p-5 space-y-3.5 fade-up">
          <div className="flex items-center justify-between gap-2">
            <span className="eyebrow">Filtros</span>
            {filtersActive && <button type="button" onClick={clearFilters} className="rounded-full bg-white/5 px-2.5 py-1 text-xs font-bold text-emerald-300 transition hover:bg-white/10 hover:text-emerald-200 active:scale-95">Limpar filtros ✕</button>}
          </div>
          <label>Buscar lead<input type="text" value={q} onChange={e => setQ(e.target.value)} placeholder="Nome do lead" /></label>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <label>Etapa<select value={stage} onChange={e => setStage(e.target.value)}><option value="">Todas</option>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select></label>
            <label>Score<select value={cls} onChange={e => setCls(e.target.value)}>{CLASSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <label>Nicho<select value={nicheFilter} onChange={e => setNicheFilter(e.target.value)}><option value="">Todos</option>{ALL_NICHES.map(n => <option key={n} value={n}>{n}</option>)}<option value="__other__">Outro / não sei</option></select></label>
            <label>Cidade<select value={cityFilter} onChange={e => setCityFilter(e.target.value)}><option value="">Todas</option>{cities.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
        </div>
        <p className="hint px-1 tabular-nums">{rows.length} de {leads.length} leads</p>
        {rows.length === 0 ? <EmptyState title="Nenhum lead encontrado" description="Tente outro nome, etapa ou classe de score." /> : (
          <div className="grid md:grid-cols-2 gap-3 sm:gap-4">{rows.map((l, i) => {
            const wa = mobileWa(l.whatsapp);
            const col = typeof l.score === "number" ? scoreColor(l.score) : "#6f7f77";
            return (
            <article key={l.id} className="card p-4 sm:p-5 cursor-pointer animate-rise hover-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60" style={{ animationDelay: `${Math.min(i, 8) * 40}ms`, borderLeft: `3px solid ${col}` }} role="button" tabIndex={0}
              onClick={() => setSelected(l)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(l); } }}
              aria-label={`Ver detalhe de ${l.name}`}>
              <div className="flex gap-3 sm:gap-4 items-start">
                {typeof l.score === "number" ? <ScoreRing score={l.score} size={68} /> : <div className="w-[68px] shrink-0" />}
                <div className="min-w-0 flex-1">
                  <b className="block break-words leading-snug text-[15px] sm:text-base tracking-tight">{l.name}</b>
                  <span className="text-[13px] text-zinc-400 break-words leading-snug block mt-0.5">
                    {[l.niche, l.city].filter(Boolean).join(" · ")}
                    {typeof l.rating === "number" && <span className="text-amber-300"> · ★ {l.rating.toFixed(1)}{l.reviews ? ` (${l.reviews})` : ""}</span>}
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                    <span className="badge badge-gray">{l.stage}</span>
                    {l.has_published_site ? <span className="badge badge-green">✓ Site online</span> : l.hasSite ? <span className="badge badge-green">✓ Site criado</span> : null}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5 items-center">
                    {wa && <a className="contact-btn contact-wpp !py-1.5 !px-2.5 !text-xs whitespace-nowrap" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>WhatsApp</a>}
                    {l.phone && <a className="contact-btn contact-tel !py-1.5 !px-2.5 !text-xs whitespace-nowrap" href={`tel:+${waDigits(l.phone)}`} onClick={e => e.stopPropagation()}>Ligar</a>}
                    <Link href={`/studio?lead=${l.id}`} onClick={e => e.stopPropagation()} className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 whitespace-nowrap transition hover:bg-emerald-500/20 hover:border-emerald-400/70 active:scale-95">✦ Criar site</Link>
                  </div>
                </div>
              </div>
            </article>); })}</div>)}
      </>)}
      {selected && detail && (
        <Modal title={selected.name} onClose={() => setSelected(null)} wide>
          <div className="space-y-6 fade-up">
            <div className="rounded-2xl border border-white/10 p-4 sm:p-5 -mx-1 overflow-hidden" style={{ background: `linear-gradient(120deg, ${scoreColor(detail.score)}22, rgba(0,0,0,0) 65%)`, boxShadow: `0 0 48px -16px ${scoreColor(detail.score)}66` }}>
              <div className="flex gap-4 items-center">
                <ScoreRing score={detail.score} size={92} />
                <div className="min-w-0">
                  <span className={`badge ${detail.score >= 80 ? "badge-green" : detail.score >= 60 ? "badge-amber" : "badge-gray"}`}>{detail.label}</span>
                  {selected.has_published_site || sites.length > 0 ? <span className="badge badge-green ml-1.5">✓ Site online</span> : selected.hasSite ? <span className="badge badge-green ml-1.5">✓ Site criado</span> : null}
                  <p className="text-sm text-zinc-300 mt-2 break-words leading-snug">{[selected.niche, selected.city, selected.state].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-zinc-500 mt-1">Etapa: <b className="text-zinc-300">{selected.stage}</b>{selected.createdAt ? ` · salvo ${timeAgo(selected.createdAt)}` : ""}</p>
                </div>
              </div>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">O que fazer</h3>
              <div className="space-y-2.5">
                <Link href={`/studio?lead=${selected.id}`} className="btn btn-shine w-full text-center block !py-3">✦ Criar site deste lead →</Link>
                <p className="hint text-center">Os dados do lead já vão preenchidos no Studio — é só revisar e baixar.</p>
                <div className="flex flex-wrap gap-2">
                  {mobileWa(selected.whatsapp) && <a className="contact-btn contact-wpp flex-1 text-center !py-2.5 whitespace-nowrap" href={`https://wa.me/${mobileWa(selected.whatsapp)}`} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
                  {selected.phone && <a className="contact-btn contact-tel flex-1 text-center !py-2.5 whitespace-nowrap" href={`tel:+${waDigits(selected.phone)}`}>Ligar</a>}
                </div>
                <Link href="/crm" className="btn-ghost w-full text-center block !py-2.5">Abrir no CRM →</Link>
              </div>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">Por que esse score?</h3>
              <ul className="space-y-1">
                {detail.hasStoredReasons && <li className="list-row flex !items-start !gap-2.5 rounded-xl !px-2.5 !py-2 text-sm text-zinc-300 leading-relaxed transition hover:bg-white/5"><span className="text-zinc-500 shrink-0">•</span><span><b className="text-zinc-100">35 · Base</b> — todo lead começa com 35 pontos</span></li>}
                {detail.reasons.map((r, i) => <li key={i} className="list-row flex !items-start !gap-2.5 rounded-xl !px-2.5 !py-2 text-sm text-zinc-300 leading-relaxed transition hover:bg-white/5"><span className={detail.hasStoredReasons ? "text-emerald-400 shrink-0" : "text-zinc-500 shrink-0"}>{detail.hasStoredReasons ? "✓" : "•"}</span><span>{r}</span></li>)}
                <li className="list-row flex items-center justify-between !gap-2.5 rounded-xl border-t border-white/10 !px-2.5 !py-2 text-sm leading-relaxed"><span className="font-bold text-zinc-100">Total</span><b className="mono text-base text-emerald-400">{detail.score}</b></li>
              </ul>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">Dados do lead</h3>
              <div className="grid sm:grid-cols-2 gap-2.5 text-sm">
                {sameNumber ? (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">WhatsApp / Telefone</div><b className="mt-1 block break-words leading-snug">{selected.whatsapp ?? selected.phone ?? "—"}</b></div>
                ) : (<>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Telefone</div><b className="mt-1 block break-words leading-snug">{selected.phone ?? "—"}</b></div>
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">WhatsApp</div><b className="mt-1 block break-words leading-snug">{selected.whatsapp ?? "—"}</b></div>
                </>)}
                <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Instagram</div><b className="mt-1 block break-words leading-snug">{selected.instagram ?? "—"}</b></div>
                <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Avaliação</div><b className="mt-1 block leading-snug">{typeof selected.rating === "number" ? `★ ${selected.rating.toFixed(1)}${typeof selected.reviews === "number" ? ` (${selected.reviews} avaliações)` : ""}` : "—"}</b></div>
                {selected.website ? (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Site</div>
                    <a className="mt-1 block break-words font-bold leading-snug text-emerald-300 hover:text-emerald-200" href={selected.website.startsWith("http") ? selected.website : `https://${selected.website}`} target="_blank" rel="noopener noreferrer">{selected.website} ↗</a>
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 transition hover:border-white/20"><div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Site próprio</div>
                    {selected.hasSite
                      ? <span className="badge badge-green mt-1.5">✓ Sim — site gerado</span>
                      : <><b className="mt-1 block leading-snug">Não identificado</b><span className="block text-[11px] text-zinc-500 font-normal mt-1 leading-relaxed">Crie o site a partir deste lead.</span></>}
                  </div>
                )}
              </div>
              <div className="mt-3">
                <button type="button" className="btn-ghost !py-2.5 text-sm" onClick={verifySite} disabled={verify.status === "loading" || !selected.website}>{verify.status === "loading" ? "Verificando…" : "Verificar site do lead (WhatsApp + Instagram)"}</button>
                <p className="hint mt-1.5">{selected.website ? "Abre o site do lead e procura botão de WhatsApp e Instagram" : "Sem site cadastrado para verificar."}</p>
                {verify.status === "done" && (
                  <div className="mt-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 text-sm space-y-1">
                    <p className="font-bold text-emerald-300">✓ Verificado{verify.verifiedAt ? ` · ${new Date(verify.verifiedAt).toLocaleDateString("pt-BR")}` : ""}</p>
                    <p className="text-zinc-300">Botão de WhatsApp no site: <b className="text-zinc-100">{verify.whatsappButton === true ? "sim" : verify.whatsappButton === false ? "não" : "não foi possível confirmar"}</b></p>
                    <p className="text-zinc-300">Instagram: <b className="text-zinc-100">{verify.instagram ?? "não encontrado"}</b></p>
                  </div>
                )}
                {verify.status === "error" && <p className="mt-2.5 text-sm text-red-300">{verify.error}</p>}
              </div>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">Anotações</h3>
              <textarea value={notesDraft} onChange={e => setNotesDraft(e.target.value)} placeholder="Ex.: liguei dia 10, pediu orçamento do site…" rows={3} />
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button type="button" className="btn !py-2 !px-4 text-sm" onClick={saveNotes} disabled={savingNotes}>{savingNotes ? "Salvando…" : "Salvar anotação"}</button>
                {notesMsg && <span className="text-xs text-zinc-400">{notesMsg}</span>}
              </div>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">Próximo contato</h3>
              <label className="block"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Data do follow-up</span>
                <input type="date" value={contactDraft} onChange={e => setContactDraft(e.target.value)} />
              </label>
              <p className="hint mt-1.5">Quando a data chegar, o lead aparece em “Follow-ups de hoje” na Central de comando.</p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button type="button" className="btn !py-2 !px-4 text-sm" onClick={saveContact} disabled={savingContact}>{savingContact ? "Salvando…" : "Salvar lembrete"}</button>
                {contactDraft && <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => setContactDraft("")}>Limpar data</button>}
                {contactMsg && <span className="text-xs text-zinc-400">{contactMsg}</span>}
              </div>
            </div>
            <div className="divider h-px bg-white/[0.07]" aria-hidden="true" />
            <div>
              <h3 className="section-title mb-3">Site publicado</h3>
              {sites.length > 0 ? (
                <div className="space-y-2">
                  {sites.map(s => (
                    <a key={s.id} href={s.url.startsWith("http") ? s.url : `https://${s.url}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-3 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/20">
                      <span className="shrink-0">Ver site online ↗</span>
                      <span className="text-xs font-normal text-zinc-400 truncate min-w-0">{s.url}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="hint">Nenhum site publicado para este lead ainda — o site aparece aqui quando for publicado de verdade.</p>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

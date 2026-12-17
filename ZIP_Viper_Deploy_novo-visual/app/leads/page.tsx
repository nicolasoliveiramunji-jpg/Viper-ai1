"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing, { ScoreBadge, scoreColor } from "../../components/ui/ScoreRing";
import AnimatedNumber from "../../components/ui/AnimatedNumber";
import Modal from "../../components/ui/Modal";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import {
  STAGES,
  deleteLeads,
  listLeads,
  listSites,
  listSitesByLead,
  setLeadStage,
  setLeadsStage,
  updateLeadNextContact,
  updateLeadNotes,
  type LeadRec,
  type SiteRec,
} from "../../lib/data";
import { ALL_NICHES } from "../../lib/niches";
import { leadScore, waDigits } from "../../lib/score";
import { isBrazilianMobile } from "../../lib/osm-search";
import { timeAgo } from "../../lib/stats";
import { getSupabase } from "../../lib/supabase";
import { copyText } from "../../lib/clipboard";

type SortKey = "score" | "recent" | "name" | "followup" | "rating";
type Density = "cards" | "compact";
type SiteFilter = "" | "com" | "sem";
type WhatsappFilter = "" | "com" | "sem";
type ContactFilter = "" | "phone" | "instagram" | "none";
type VerifyState = {
  status: "idle" | "loading" | "done" | "error";
  whatsappButton?: boolean;
  instagram?: string | null;
  verifiedAt?: string;
  error?: string;
};

const SCORE_FILTERS = [
  ["", "Todos os scores"],
  ["excelente", "Excelente (80+)"],
  ["boa", "Boa (60–79)"],
  ["moderada", "Moderada (40–59)"],
  ["fria", "Fria (abaixo de 40)"],
] as const;

function scoreBand(score?: number): string {
  if (typeof score !== "number") return "";
  if (score >= 80) return "excelente";
  if (score >= 60) return "boa";
  if (score >= 40) return "moderada";
  return "fria";
}

/** Rótulo do score salvo — mesmas faixas do leadScore, sem recalcular nada. */
function scoreLabel(score?: number): string {
  if (typeof score !== "number") return "Score não registrado";
  if (score >= 80) return "Oportunidade excelente";
  if (score >= 60) return "Boa oportunidade";
  if (score >= 40) return "Oportunidade moderada";
  if (score >= 20) return "Lead frio";
  return "Baixa prioridade";
}

function normalize(value?: string | null): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Só dígitos, sem o DDI 55 — para comparar telefone e WhatsApp. */
function normPhone(p?: string): string {
  const d = (p ?? "").replace(/\D/g, "");
  return d.startsWith("55") && d.length > 11 ? d.slice(2) : d;
}

/**
 * wa.me SÓ para celular brasileiro validado. Um telefone fixo nunca vira
 * link de WhatsApp; ele continua disponível apenas para ligação/cópia.
 */
function mobileWa(p?: string): string {
  return isBrazilianMobile(p) ? waDigits(p) : "";
}

/** WhatsApp do lead: campo whatsapp OU telefone celular (Hunter salva no phone). */
function leadWa(lead: { whatsapp?: string; phone?: string }): string {
  const direct = mobileWa(lead.whatsapp) || mobileWa(lead.phone);
  if (direct) return direct;
  // Campo whatsapp preenchido ou telefone internacional (+DDI): abre no zap.
  // Fixo brasileiro continua sem botão (não é WhatsApp).
  const raw = (lead.whatsapp || lead.phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (lead.whatsapp && digits.length >= 10) return waDigits(lead.whatsapp);
  if (raw.startsWith("+") && digits.length >= 11 && digits.length <= 15 && !digits.startsWith("55")) return digits;
  return "";
}

function externalUrl(raw?: string): string {
  const value = raw?.trim();
  if (!value) return "";
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function instagramUrl(raw?: string): string {
  const value = raw?.trim();
  if (!value || /\s/.test(value)) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const handle = value.replace(/^@/, "").replace(/^instagram\.com\//i, "").replace(/\/$/, "");
  return handle ? `https://instagram.com/${handle}` : "";
}

function localDateKey(date = new Date()): string {
  const copy = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return copy.toISOString().slice(0, 10);
}

function followUpInfo(lead: LeadRec): { label: string; tone: "red" | "amber" | "gray"; due: boolean } | null {
  const raw = lead.next_contact_at?.slice(0, 10);
  if (!raw) return null;
  const today = localDateKey();
  const formatted = raw.split("-").reverse().join("/");
  if (raw < today) return { label: `Follow-up atrasado · ${formatted}`, tone: "red", due: true };
  if (raw === today) return { label: "Follow-up hoje", tone: "amber", due: true };
  return { label: `Follow-up ${formatted}`, tone: "gray", due: false };
}

function hasAnySite(lead: LeadRec, publishedUrl?: string): boolean {
  return Boolean(lead.website || lead.hasSite || lead.has_published_site || publishedUrl);
}

function stageColor(stage: string): string {
  return STAGES.find(([name]) => name === stage)?.[1] ?? "#7186a3";
}

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function nextAction(lead: LeadRec, publishedUrl?: string): string {
  const fu = followUpInfo(lead);
  if (fu?.due) return "⏰ Follow-up vencido/hoje: chama agora no WhatsApp ou ligação.";
  if (lead.stage === "Cliente conquistado") return "🏆 Cliente conquistado: mantém contato e pede indicação.";
  if (lead.stage === "Perdido") return "💤 Lead perdido: só volta se ele te procurar.";
  if (!hasAnySite(lead, publishedUrl)) return "🎯 Sem site: gera a prévia no Studio e manda pra ele ver.";
  if (lead.stage === "Novo lead") return "👋 Primeiro contato: apresenta a prévia e pergunta o que achou.";
  if (lead.stage === "Proposta enviada" || lead.stage === "Aguardando resposta") return "📩 Proposta na mesa: cobra a resposta com educação.";
  if (lead.stage === "Negociação") return "🤝 Negociando: fecha preço e prazo hoje.";
  return "➡️ Avança a etapa conforme a conversa andar.";
}

export default function Leads() {
  const { data: leads, setData: setLeads, loading, error, reload } = useLoad<LeadRec[]>(listLeads, []);
  const toast = useToastState();

  const [q, setQ] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [scoreFilter, setScoreFilter] = useState("");
  const [nicheFilter, setNicheFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [siteFilter, setSiteFilter] = useState<SiteFilter>("");
  const [whatsappFilter, setWhatsappFilter] = useState<WhatsappFilter>("");
  const [followUpOnly, setFollowUpOnly] = useState(false);
  const [contactFilter, setContactFilter] = useState<ContactFilter>("");
  const [sort, setSort] = useState<SortKey>("score");
  const [density, setDensity] = useState<Density>(() => {
    try { return localStorage.getItem("aurora_leads_density") === "compact" ? "compact" : "cards"; } catch { return "cards"; }
  });
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [contactDraft, setContactDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [notesMsg, setNotesMsg] = useState<string | null>(null);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [verify, setVerify] = useState<VerifyState>({ status: "idle" });
  const [leadNotice, setLeadNotice] = useState<string | null>(null);

  const [allSites, setAllSites] = useState<SiteRec[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [bulkStage, setBulkStage] = useState(STAGES[0][0]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ ids: string[]; label: string } | null>(null);

  const selected = useMemo(
    () => leads.find((lead) => lead.id === selectedId) ?? null,
    [leads, selectedId],
  );

  const publishedByLead = useMemo(() => {
    const map = new Map<string, SiteRec[]>();
    for (const site of allSites) {
      if (!site.leadId || !site.url) continue;
      const current = map.get(site.leadId) ?? [];
      current.push(site);
      map.set(site.leadId, current);
    }
    for (const sites of Array.from(map.values())) {
      sites.sort((a: SiteRec, b: SiteRec) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    }
    return map;
  }, [allSites]);

  const cities = useMemo(
    () => Array.from(new Set(leads.map((lead) => lead.city).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "pt-BR")),
    [leads],
  );

  const counts = useMemo(() => ({
    total: leads.length,
    comSite: leads.filter((lead) => hasAnySite(lead, publishedByLead.get(lead.id)?.[0]?.url)).length,
    excelente: leads.filter((lead) => scoreBand(lead.score) === "excelente").length,
    followUps: leads.filter((lead) => followUpInfo(lead)?.due).length,
    semSite: leads.filter((lead) => !hasAnySite(lead, publishedByLead.get(lead.id)?.[0]?.url)).length,
    comWhatsapp: leads.filter((lead) => Boolean(leadWa(lead))).length,
    comTelefone: leads.filter((lead) => Boolean(lead.phone?.trim() || lead.whatsapp?.trim())).length,
    comInstagram: leads.filter((lead) => Boolean(lead.instagram?.trim())).length,
    semContato: leads.filter((lead) => !lead.phone?.trim() && !lead.whatsapp?.trim() && !lead.instagram?.trim()).length,
    clientes: leads.filter((lead) => lead.stage === "Cliente conquistado").length,
  }), [leads, publishedByLead]);

  const rows = useMemo(() => {
    const query = normalize(q);
    const filtered = leads.filter((lead) => {
      const publishedUrl = publishedByLead.get(lead.id)?.[0]?.url;
      const hasWhatsapp = Boolean(leadWa(lead));
      const hasPhoneLead = Boolean(lead.phone?.trim() || lead.whatsapp?.trim());
      const hasIg = Boolean(lead.instagram?.trim());
      const searchable = normalize([
        lead.name, lead.niche, lead.city, lead.state, lead.country,
        lead.phone, lead.whatsapp, lead.instagram, lead.website, lead.stage,
      ].filter(Boolean).join(" "));

      return (!stageFilter || lead.stage === stageFilter)
        && (!scoreFilter || scoreBand(lead.score) === scoreFilter)
        && (!nicheFilter || (nicheFilter === "__other__" ? !ALL_NICHES.includes(lead.niche) : lead.niche === nicheFilter))
        && (!cityFilter || lead.city === cityFilter)
        && (!siteFilter || (siteFilter === "com" ? hasAnySite(lead, publishedUrl) : !hasAnySite(lead, publishedUrl)))
        && (!whatsappFilter || (whatsappFilter === "com" ? hasWhatsapp : !hasWhatsapp))
        && (!followUpOnly || Boolean(followUpInfo(lead)?.due))
        && (!contactFilter || (contactFilter === "phone" ? hasPhoneLead : contactFilter === "instagram" ? hasIg : !hasPhoneLead && !hasIg))
        && (!query || searchable.includes(query));
    });

    return filtered.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name, "pt-BR");
      if (sort === "rating") return (b.rating ?? -1) - (a.rating ?? -1) || (b.score ?? -1) - (a.score ?? -1);
      if (sort === "followup") {
        const da = a.next_contact_at?.slice(0, 10) ?? "9999-12-31";
        const db = b.next_contact_at?.slice(0, 10) ?? "9999-12-31";
        return da.localeCompare(db) || (b.score ?? -1) - (a.score ?? -1);
      }
      if (sort === "recent") {
        const byDate = String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
        return byDate || (b.score ?? -1) - (a.score ?? -1);
      }
      return (b.score ?? -1) - (a.score ?? -1)
        || String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""))
        || a.name.localeCompare(b.name, "pt-BR");
    });
  }, [leads, publishedByLead, q, stageFilter, scoreFilter, nicheFilter, cityFilter, siteFilter, whatsappFilter, followUpOnly, contactFilter, sort]);

  const activeFilterCount = [stageFilter, scoreFilter, nicheFilter, cityFilter, siteFilter, whatsappFilter, contactFilter]
    .filter(Boolean).length + (followUpOnly ? 1 : 0);
  const filtersActive = Boolean(q.trim()) || activeFilterCount > 0;
  const visibleChecked = rows.filter((lead) => checked.has(lead.id)).length;
  const allVisibleChecked = rows.length > 0 && visibleChecked === rows.length;

  function clearFilters() {
    setQ("");
    setStageFilter("");
    setScoreFilter("");
    setNicheFilter("");
    setCityFilter("");
    setSiteFilter("");
    setWhatsappFilter("");
    setFollowUpOnly(false);
    setContactFilter("");
  }

  function patchLead(id: string, patch: Partial<LeadRec>) {
    setLeads((current) => current.map((lead) => lead.id === id ? { ...lead, ...patch } : lead));
  }

  function patchMany(ids: string[], patch: Partial<LeadRec>) {
    const selectedIds = new Set(ids);
    setLeads((current) => current.map((lead) => selectedIds.has(lead.id) ? { ...lead, ...patch } : lead));
  }

  // Sites publicados de toda a base: alimentam badge, ação "Abrir site" e CSV.
  useEffect(() => {
    let alive = true;
    listSites().then((sites) => { if (alive) setAllSites(sites); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Mantém a seleção coerente se a base for recarregada ou um lead sumir.
  useEffect(() => {
    setChecked((current) => {
      const valid = new Set(leads.map((lead) => lead.id));
      const next = new Set(Array.from(current).filter((id) => valid.has(id)));
      return next.size === current.size ? current : next;
    });
    if (selectedId && !loading && !leads.some((lead) => lead.id === selectedId)) {
      setSelectedId(null);
    }
  }, [leads, loading, selectedId]);

  // Abre o lead direto quando outra tela linka /leads?lead=<id>.
  const lastOpenedLeadId = useRef<string | null>(null);
  useEffect(() => {
    if (loading) return;
    const id = new URLSearchParams(window.location.search).get("lead");
    if (!id || id === lastOpenedLeadId.current) return;
    lastOpenedLeadId.current = id;
    if (leads.some((lead) => lead.id === id)) {
      setSelectedId(id);
      return;
    }
    setLeadNotice("Lead não encontrado");
    window.history.replaceState(null, "", window.location.pathname);
  }, [leads, loading]);

  // Ao abrir/trocar o detalhe: rascunhos, verificação salva e sites do lead.
  useEffect(() => {
    if (!selected) return;
    setNotesDraft(selected.notes ?? "");
    setContactDraft((selected.next_contact_at ?? "").slice(0, 10));
    setNotesMsg(null);
    setContactMsg(null);
    setVerify(
      typeof selected.whatsappButton === "boolean" || selected.verifiedAt
        ? {
            status: "done",
            whatsappButton: selected.whatsappButton,
            instagram: selected.instagram ?? null,
            verifiedAt: selected.verifiedAt,
          }
        : { status: "idle" },
    );

    let alive = true;
    listSitesByLead(selected.id).then((sites) => {
      if (!alive) return;
      setAllSites((current) => [
        ...current.filter((site) => site.leadId !== selected.id),
        ...sites,
      ]);
    }).catch(() => {});
    return () => { alive = false; };
    // Os rascunhos pertencem à abertura do lead; updates locais não devem
    // apagar o que o usuário está digitando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  async function copyPhone(lead: LeadRec) {
    const number = lead.whatsapp || lead.phone;
    if (!number) return;
    const label = leadWa(lead) ? "WhatsApp" : "Telefone";
    const ok = await copyText(number);
    toast.show(ok ? `${label} de ${lead.name} copiado: ${number}` : `Não consegui copiar — o número é ${number}`, ok ? "success" : "error");
  }

  async function changeStage(lead: LeadRec, stage: string) {
    if (lead.stage === stage || busyAction) return;
    const previous = lead.stage;
    setBusyAction(`stage:${lead.id}`);
    patchLead(lead.id, { stage });
    try {
      await setLeadStage(lead.id, stage);
      toast.show(`${lead.name} → ${stage}`);
    } catch (e) {
      patchLead(lead.id, { stage: previous });
      toast.show(e instanceof Error ? e.message : "Não foi possível mudar a etapa.", "error");
    } finally {
      setBusyAction(null);
    }
  }

  async function applyBulkStage() {
    const ids = Array.from(checked);
    if (!ids.length || busyAction) return;
    const previous = new Map(leads.filter((lead) => checked.has(lead.id)).map((lead) => [lead.id, lead.stage]));
    setBusyAction("bulk-stage");
    patchMany(ids, { stage: bulkStage });
    try {
      await setLeadsStage(ids, bulkStage);
      toast.show(`${ids.length} ${ids.length === 1 ? "lead movido" : "leads movidos"} para ${bulkStage}.`);
    } catch (e) {
      setLeads((current) => current.map((lead) => previous.has(lead.id) ? { ...lead, stage: previous.get(lead.id)! } : lead));
      toast.show(e instanceof Error ? e.message : "Não foi possível mover os leads.", "error");
    } finally {
      setBusyAction(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || busyAction) return;
    const ids = deleteTarget.ids;
    const removed = leads.filter((lead) => ids.includes(lead.id));
    setBusyAction("delete");
    setLeads((current) => current.filter((lead) => !ids.includes(lead.id)));
    setChecked((current) => new Set(Array.from(current).filter((id) => !ids.includes(id))));
    if (selectedId && ids.includes(selectedId)) setSelectedId(null);
    try {
      await deleteLeads(ids);
      setDeleteTarget(null);
      toast.show(ids.length === 1 ? "Lead excluído." : `${ids.length} leads excluídos.`);
    } catch (e) {
      setLeads((current) => [...removed, ...current]);
      toast.show(e instanceof Error ? e.message : "Não foi possível excluir.", "error");
    } finally {
      setBusyAction(null);
    }
  }

  function exportCsv() {
    if (!rows.length) {
      toast.show("Nenhum lead na lista atual para exportar.", "error");
      return;
    }
    const headers = [
      "Nome", "Nicho", "Cidade", "Estado", "País", "Telefone", "WhatsApp",
      "Instagram", "Score", "Classificação", "Etapa", "Site atual",
      "Site publicado", "Tem site gerado", "Anotações", "Próximo contato", "Salvo em",
    ];
    const lines = rows.map((lead) => [
      lead.name,
      lead.niche,
      lead.city,
      lead.state ?? "",
      lead.country ?? "Brasil",
      lead.phone ?? "",
      lead.whatsapp ?? "",
      lead.instagram ?? "",
      typeof lead.score === "number" ? lead.score : "",
      scoreLabel(lead.score),
      lead.stage,
      lead.website ? externalUrl(lead.website) : "",
      publishedByLead.get(lead.id)?.[0]?.url ?? "",
      lead.hasSite || lead.has_published_site ? "Sim" : "Não",
      lead.notes ?? "",
      lead.next_contact_at?.slice(0, 10) ?? "",
      lead.createdAt ?? "",
    ].map(csvCell).join(";"));
    const blob = new Blob(["\uFEFF" + [headers.map(csvCell).join(";"), ...lines].join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `aurora-leads-${localDateKey()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    toast.show(`CSV exportado com ${rows.length} ${rows.length === 1 ? "lead" : "leads"}.`);
  }

  function exportSelectedCsv() {
    const sel = leads.filter((l) => checked.has(l.id));
    if (!sel.length) { toast.show("Seleciona pelo menos um lead.", "error"); return; }
    const lines = sel.map((l) => [l.name, l.niche, l.city, l.phone ?? "", l.whatsapp ?? "", l.score ?? "", l.stage].map(csvCell).join(";"));
    const blob = new Blob(["\uFEFF" + [["Nome","Nicho","Cidade","Telefone","WhatsApp","Score","Etapa"].map(csvCell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `aurora-leads-selecionados-${localDateKey()}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast.show(`CSV com ${sel.length} selecionado(s) exportado.`);
  }

  async function copySelectedPhones() {
    const nums = leads.filter((l) => checked.has(l.id)).map((l) => l.whatsapp || l.phone).filter(Boolean);
    if (!nums.length) { toast.show("Nenhum telefone nos selecionados.", "error"); return; }
    const ok = await copyText(nums.join("\n"));
    toast.show(ok ? `${nums.length} telefone(s) copiado(s).` : "Não consegui copiar agora.", ok ? "success" : "error");
  }

  async function saveNotes() {
    if (!selected) return;
    setSavingNotes(true);
    setNotesMsg(null);
    try {
      await updateLeadNotes(selected.id, notesDraft);
      patchLead(selected.id, { notes: notesDraft });
      setNotesMsg("Anotação salva ✓");
    } catch (e) {
      setNotesMsg(e instanceof Error ? e.message : "Não foi possível salvar a anotação.");
    } finally {
      setSavingNotes(false);
    }
  }

  async function saveContact() {
    if (!selected) return;
    setSavingContact(true);
    setContactMsg(null);
    try {
      await updateLeadNextContact(selected.id, contactDraft || null);
      patchLead(selected.id, { next_contact_at: contactDraft || undefined });
      setContactMsg(contactDraft ? "Lembrete salvo ✓" : "Lembrete removido ✓");
    } catch (e) {
      setContactMsg(e instanceof Error ? e.message : "Não foi possível salvar o lembrete.");
    } finally {
      setSavingContact(false);
    }
  }

  async function verifySite() {
    if (!selected) return;
    if (!selected.website) {
      setVerify({ status: "error", error: "Este lead não tem site cadastrado para verificar." });
      return;
    }
    setVerify({ status: "loading" });
    try {
      let token: string | null = null;
      try {
        const sb = getSupabase();
        if (sb) {
          const { data } = await sb.auth.getSession();
          token = data.session?.access_token ?? null;
        }
      } catch {
        // Sem sessão legível: a rota devolve 401 com mensagem amigável.
      }
      const res = await fetch("/api/leads/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ leadId: selected.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui verificar o site agora.");
      }
      // Score congelado: a verificação nunca reescreve score/reasons.
      patchLead(selected.id, {
        instagram: selected.instagram || (typeof data.instagram === "string" && data.instagram ? data.instagram : selected.instagram),
        whatsappButton: typeof data.whatsappButton === "boolean" ? data.whatsappButton : selected.whatsappButton,
        verifiedAt: typeof data.verifiedAt === "string" ? data.verifiedAt : selected.verifiedAt,
      });
      setVerify({
        status: "done",
        whatsappButton: data.whatsappButton,
        instagram: data.instagram ?? null,
        verifiedAt: data.verifiedAt,
      });
    } catch (e) {
      setVerify({ status: "error", error: e instanceof Error ? e.message : "Não consegui verificar o site agora. Tente de novo." });
    }
  }

  /**
   * O detalhe usa o score SALVO na descoberta e os motivos salvos junto.
   * Sem motivos registrados, mostra uma linha honesta em vez de reconstruir
   * uma lista que não fecha com o total. leadScore só entra quando nem o
   * score foi salvo.
   */
  const detail = selected ? (() => {
    const score = typeof selected.score === "number" ? selected.score : leadScore({
      id: selected.id, name: selected.name, niche: selected.niche, city: selected.city, state: selected.state,
      phone: selected.phone, whatsapp: selected.whatsapp, instagram: selected.instagram,
      rating: selected.rating ?? undefined, reviews: selected.reviews ?? undefined,
      hasSite: selected.hasSite ?? false, hasWhatsappButton: selected.whatsappButton,
    }).score;
    const hasStoredReasons = Boolean(selected.scoreReasons?.length);
    return {
      score,
      label: scoreLabel(score),
      reasons: hasStoredReasons ? selected.scoreReasons! : ["Motivos da descoberta não foram registrados"],
      hasStoredReasons,
    };
  })() : null;

  const sameNumber = selected ? (() => {
    const phone = normPhone(selected.phone);
    const whatsapp = normPhone(selected.whatsapp);
    return phone !== "" && phone === whatsapp;
  })() : false;

  const stats = [
    { label: "Leads salvos", value: counts.total, sub: "na sua base", accent: "#22d3ee", action: clearFilters },
    { label: "Sem site", value: counts.semSite, sub: "oportunidade pra vender site", accent: "#a855f7", action: () => { clearFilters(); setSiteFilter("sem"); } },
    { label: "Excelentes", value: counts.excelente, sub: "score 80 ou mais", accent: "#22d3ee", action: () => { clearFilters(); setScoreFilter("excelente"); } },
    { label: "Follow-ups", value: counts.followUps, sub: "hoje ou atrasados", accent: "#fb923c", action: () => { clearFilters(); setFollowUpOnly(true); } },
    { label: "Com WhatsApp", value: counts.comWhatsapp, sub: "chama direto no zap", accent: "#34d399", action: () => { clearFilters(); setWhatsappFilter("com"); } },
    { label: "Clientes", value: counts.clientes, sub: "conquistados 🎉", accent: "#4cc9f0", action: () => { clearFilters(); setStageFilter("Cliente conquistado"); } },
  ];

  const stageCounts = STAGES.map(([stage, color]) => ({
    stage, color, count: leads.filter((l) => l.stage === stage).length,
  }));

  const quickFilters = [
    { label: "Todos", active: !filtersActive, action: clearFilters },
    { label: `Excelentes (${counts.excelente})`, active: scoreFilter === "excelente" && activeFilterCount === 1, action: () => { clearFilters(); setScoreFilter("excelente"); } },
    { label: `Sem site (${counts.semSite})`, active: siteFilter === "sem" && activeFilterCount === 1, action: () => { clearFilters(); setSiteFilter("sem"); } },
    { label: `Com WhatsApp (${counts.comWhatsapp})`, active: whatsappFilter === "com" && activeFilterCount === 1, action: () => { clearFilters(); setWhatsappFilter("com"); } },
    { label: `Follow-up hoje (${counts.followUps})`, active: followUpOnly && activeFilterCount === 1, action: () => { clearFilters(); setFollowUpOnly(true); } },
  ];

  function toggleChecked(id: string) {
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleVisible() {
    setChecked((current) => {
      const next = new Set(current);
      if (allVisibleChecked) rows.forEach((lead) => next.delete(lead.id));
      else rows.forEach((lead) => next.add(lead.id));
      return next;
    });
  }

  const selectedSites = selected ? publishedByLead.get(selected.id) ?? [] : [];
  const selectedPublishedUrl = selectedSites[0]?.url ?? "";

  return (
    <div className="space-y-4 sm:space-y-6 page-enter">
      <PageHeader
        eyebrow="AURORA Leads · Base de contatos"
        title="AURORA Leads"
        description="1) Veja o resumo · 2) Filtre quem atacar · 3) Chame no WhatsApp e avance a etapa. Toque num card pra abrir todas as opções."
        actions={leads.length > 0 ? (
          <>
            <button type="button" onClick={exportCsv} disabled={!rows.length} className="btn-ghost min-h-[44px] px-3.5 text-sm">
              ↓ Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => { setSelectMode((value) => !value); setChecked(new Set()); }}
              aria-pressed={selectMode}
              className={`${selectMode ? "btn" : "btn-ghost"} min-h-[44px] px-3.5 text-sm`}
            >
              {selectMode ? "Sair da seleção" : "Selecionar"}
            </button>
          </>
        ) : undefined}
      />

      {leadNotice && (
        <div className="state-box state-error flex-row flex-wrap items-center justify-between gap-3 px-4 py-3 text-left anim-slide-up" role="alert">
          <p className="text-sm text-zinc-300">{leadNotice}</p>
          <button type="button" className="btn-ghost px-4 text-sm shrink-0" onClick={() => setLeadNotice(null)}>Fechar</button>
        </div>
      )}

      {loading && !leads.length ? (
        <div className="fade-up"><SkeletonList rows={4} /></div>
      ) : error ? (
        <ErrorBox message={error} onRetry={reload} />
      ) : leads.length === 0 ? (
        <EmptyState
          title="Nenhum lead salvo ainda"
          description="Faça uma busca no Hunter e salve as empresas com melhor Lead Score."
          action={<Link href="/hunter" className="btn min-h-[44px] inline-flex items-center">Ir para o Hunter</Link>}
        />
      ) : (
        <>
          <div>
            <h2 className="section-title">1 · Resumo da base</h2>
            <p className="hint mt-0.5">Toca num número pra filtrar a lista na hora. Contato: {counts.comTelefone} com telefone · {counts.comInstagram} com Instagram · {counts.semContato} sem contato.</p>
          </div>
          <section aria-label="Resumo dos leads" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
            {stats.map((stat, index) => (
              <button
                key={stat.label}
                type="button"
                onClick={stat.action}
                className="card stat-card min-w-0 p-3.5 sm:p-4 text-left animate-rise hover-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60"
                style={{ animationDelay: `${index * 55}ms` }}
                aria-label={`Filtrar: ${stat.label}`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: stat.accent, boxShadow: `0 0 9px ${stat.accent}` }} aria-hidden="true" />
                  <span className="truncate text-[11px] font-bold uppercase tracking-[0.08em] text-zinc-400">{stat.label}</span>
                </span>
                <span className="mono mt-2 block text-[28px] font-bold leading-none tracking-tight text-white sm:text-3xl">
                  <AnimatedNumber value={stat.value} />
                </span>
                <span className="mt-1.5 block text-[11px] leading-snug text-zinc-500">{stat.sub}</span>
              </button>
            ))}
          </section>

          <details className="card p-3.5 sm:p-4 fade-up" aria-label="Funil por etapa">
            <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="section-title">🪜 Funil por etapa{stageFilter ? ` · ${stageFilter}` : ""}</span>
              <span className="text-sm font-bold text-[#a5f3fc]">Abrir</span>
            </summary>
            {stageFilter && <button type="button" onClick={() => setStageFilter("")} className="mt-1 text-xs font-bold text-cyan-300 min-h-[36px] px-2">Ver todas as etapas ✕</button>}
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {stageCounts.map(({ stage, color, count }) => (
                <button key={stage} type="button" aria-pressed={stageFilter === stage}
                  onClick={() => setStageFilter(stageFilter === stage ? "" : stage)}
                  className="chip min-h-[48px] shrink-0 flex-col !items-start gap-0 px-3.5 py-1.5 text-left">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide">
                    <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />{stage}
                  </span>
                  <span className="mono text-lg font-bold leading-tight text-white">{count}</span>
                </button>
              ))}
            </div>
          </details>

          <div>
            <h2 className="section-title">2 · Buscar e filtrar</h2>
            <p className="hint mt-0.5">Busca pelo nome ou toca num filtro de contato. O resto fica em Filtros avançados.</p>
          </div>
          <section className="card card-premium p-3.5 sm:p-5 fade-up" aria-label="Busca e filtros">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Buscar lead</span>
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Buscar por nome, nicho, cidade ou telefone…"
                  className="mt-0 min-h-[48px] rounded-xl px-4 pr-11 text-[15px]"
                />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Limpar busca"
                    className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-zinc-400 hover:text-white">✕</button>
                )}
              </label>
              <div className="flex gap-2.5">
                <label className="min-w-0 flex-1 sm:w-48 sm:flex-none">
                  <span className="sr-only">Ordenar leads</span>
                  <select
                    value={sort}
                    onChange={(e) => setSort(e.target.value as SortKey)}
                    className="mt-0 min-h-[48px] rounded-xl cursor-pointer"
                    aria-label="Ordenar leads"
                  >
                    <option value="score">Maior score</option>
                    <option value="recent">Mais recentes</option>
                    <option value="name">Nome A–Z</option>
                    <option value="followup">Follow-up mais perto</option>
                    <option value="rating">Melhor avaliação</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => setFiltersOpen((value) => !value)}
                  aria-expanded={filtersOpen}
                  className="btn-ghost min-h-[48px] shrink-0 rounded-xl px-3.5 text-sm"
                >
                  ⚙️ Filtros avançados{activeFilterCount ? ` (${activeFilterCount})` : ""} {filtersOpen ? "▴" : "▾"}
                </button>
              </div>
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Filtros rápidos">
              {quickFilters.map((filter) => (
                <button
                  key={filter.label}
                  type="button"
                  onClick={filter.action}
                  aria-pressed={filter.active}
                  className="chip min-h-[44px] shrink-0 px-3.5 font-bold"
                >
                  {filter.label}
                </button>
              ))}
              {filtersActive && (
                <button type="button" onClick={clearFilters} className="chip min-h-[44px] shrink-0 px-3.5 font-bold text-red-200">
                  Limpar tudo ✕
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por contato">
              {([
                ["", `Todos (${counts.total})`],
                ["phone", `☎ Com telefone (${counts.comTelefone})`],
                ["instagram", `📷 Com Instagram (${counts.comInstagram})`],
                ["none", `Sem contato (${counts.semContato})`],
              ] as [ContactFilter, string][]).map(([value, label]) => (
                <button key={value || "all"} type="button" className="chip min-h-[48px] flex-1 justify-center whitespace-nowrap px-3.5 font-bold sm:flex-none" aria-pressed={contactFilter === value} onClick={() => setContactFilter(value)}>
                  {label}
                </button>
              ))}
            </div>

            <div className={`${filtersOpen ? "grid" : "hidden"} mt-3 grid-cols-2 gap-2.5 border-t border-white/[0.07] pt-3.5 md:grid-cols-3 xl:grid-cols-6`}>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Nicho</span>
                <select value={nicheFilter} onChange={(e) => setNicheFilter(e.target.value)} className="mt-0 min-h-[46px] cursor-pointer">
                  <option value="">Todos</option>
                  {ALL_NICHES.map((niche) => <option key={niche} value={niche}>{niche}</option>)}
                  <option value="__other__">Outro / não sei</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Cidade</span>
                <select value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} className="mt-0 min-h-[46px] cursor-pointer">
                  <option value="">Todas</option>
                  {cities.map((city) => <option key={city} value={city}>{city}</option>)}
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Score</span>
                <select value={scoreFilter} onChange={(e) => setScoreFilter(e.target.value)} className="mt-0 min-h-[46px] cursor-pointer">
                  {SCORE_FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Etapa</span>
                <select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)} className="mt-0 min-h-[46px] cursor-pointer">
                  <option value="">Todas</option>
                  {STAGES.map(([stage]) => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">Site</span>
                <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value as SiteFilter)} className="mt-0 min-h-[46px] cursor-pointer">
                  <option value="">Todos</option>
                  <option value="com">Com site</option>
                  <option value="sem">Sem site</option>
                </select>
              </label>
              <label>
                <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">WhatsApp</span>
                <select value={whatsappFilter} onChange={(e) => setWhatsappFilter(e.target.value as WhatsappFilter)} className="mt-0 min-h-[46px] cursor-pointer">
                  <option value="">Todos</option>
                  <option value="com">Com WhatsApp</option>
                  <option value="sem">Sem WhatsApp</option>
                </select>
              </label>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-sm text-zinc-400 tabular-nums"><span className="font-bold text-white">3 · Leads</span> · 
              <b className="text-white">{rows.length}</b> de {leads.length} leads
              {filtersActive ? " · filtros ativos" : ""}
            </p>
            <div className="flex items-center gap-1.5" role="group" aria-label="Modo de visualização">
              {([["cards", "🃏 Cards"], ["compact", "☰ Compacto"]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={density === key}
                  onClick={() => { setDensity(key); try { localStorage.setItem("aurora_leads_density", key); } catch {} }}
                  className="chip min-h-[40px] px-3 text-xs font-bold">{label}</button>
              ))}
            </div>
          </div>

          {selectMode && (
            <section
              className="aurora-solid sticky top-[4.35rem] z-30 rounded-2xl border border-cyan-400/35 p-3 shadow-pop anim-slide-up"
              aria-label="Ações em massa"
            >
              <div className="flex flex-wrap items-center gap-2">
                <b className="mr-1 text-sm text-white tabular-nums">{checked.size} selecionado{checked.size === 1 ? "" : "s"}</b>
                <button type="button" onClick={toggleVisible} disabled={!rows.length} className="btn-ghost min-h-[44px] px-3 text-sm">
                  {allVisibleChecked ? "Desmarcar visíveis" : "Selecionar visíveis"}
                </button>
                <button type="button" onClick={() => setChecked(new Set())} disabled={!checked.size} className="btn-ghost min-h-[44px] px-3 text-sm">
                  Limpar
                </button>
                <label className="min-w-[170px] flex-1 sm:max-w-56">
                  <span className="sr-only">Etapa para os selecionados</span>
                  <select value={bulkStage} onChange={(e) => setBulkStage(e.target.value)} className="mt-0 min-h-[44px] cursor-pointer" aria-label="Etapa para os selecionados">
                    {STAGES.map(([stage]) => <option key={stage} value={stage}>{stage}</option>)}
                  </select>
                </label>
                <button type="button" onClick={applyBulkStage} disabled={!checked.size || busyAction !== null} className="btn min-h-[44px] px-3.5 text-sm">
                  {busyAction === "bulk-stage" ? "Movendo…" : "Mudar etapa"}
                </button>
                <button type="button" onClick={exportSelectedCsv} disabled={!checked.size} className="btn-ghost min-h-[44px] px-3 text-sm">↓ CSV selecionados</button>
                <button type="button" onClick={() => void copySelectedPhones()} disabled={!checked.size} className="btn-ghost min-h-[44px] px-3 text-sm">Copiar telefones</button>
                <button
                  type="button"
                  disabled={!checked.size || busyAction !== null}
                  onClick={() => setDeleteTarget({
                    ids: Array.from(checked),
                    label: `${checked.size} ${checked.size === 1 ? "lead selecionado" : "leads selecionados"}`,
                  })}
                  className="btn-danger min-h-[44px] px-3.5 text-sm"
                >
                  Excluir selecionados
                </button>
              </div>
            </section>
          )}

          {rows.length === 0 ? (
            <EmptyState
              title="Nenhum lead com esses filtros 😕"
              description="Tenta limpar a busca, tirar um filtro ou buscar empresas novas no Hunter."
              action={(
                <span className="flex flex-wrap justify-center gap-2">
                  {filtersActive && <button type="button" onClick={clearFilters} className="btn min-h-[44px]">Limpar filtros</button>}
                  <Link href="/hunter" className="btn-ghost inline-flex min-h-[44px] items-center px-4">Buscar no Hunter</Link>
                </span>
              )}
            />
          ) : (
            <section className={`grid gap-5 sm:gap-6 ${density === "compact" ? "lg:grid-cols-3" : "lg:grid-cols-2"}`} aria-label="Lista de leads">
              {rows.map((lead, index) => {
                const wa = leadWa(lead);
                const publishedUrl = publishedByLead.get(lead.id)?.[0]?.url ?? "";
                const followUp = followUpInfo(lead);
                const contact = lead.whatsapp || lead.phone;
                const color = typeof lead.score === "number" ? scoreColor(lead.score) : "#7186a3";
                const location = [lead.niche, [lead.city, lead.state].filter(Boolean).join("/"), lead.country && normalize(lead.country) !== "brasil" ? lead.country : ""]
                  .filter(Boolean).join(" · ");

                return (
                  <article
                    key={lead.id}
                    className={`card relative overflow-hidden animate-rise hover-lift ${density === "compact" ? "p-4" : "p-5 sm:p-6"} ${checked.has(lead.id) ? "border-cyan-400/60 shadow-[0_0_32px_-12px_rgba(34,211,238,.65)]" : ""}`}
                    style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                  >
                    <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: color }} aria-hidden="true" />
                    <div className="flex items-start gap-3 sm:gap-4">
                      {selectMode && (
                        <label className="grid min-h-[44px] min-w-[36px] cursor-pointer place-items-center" aria-label={`Selecionar ${lead.name}`}>
                          <input
                            type="checkbox"
                            checked={checked.has(lead.id)}
                            onChange={() => toggleChecked(lead.id)}
                            className="h-5 w-5 accent-cyan-400"
                          />
                        </label>
                      )}

                      {typeof lead.score === "number" ? (
                        <ScoreRing score={lead.score} size={density === "compact" ? 56 : 72} />
                      ) : (
                        <div className="grid h-[66px] w-[66px] shrink-0 place-items-center rounded-full border border-white/10 text-zinc-500" aria-label="Score não registrado">—</div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedId(lead.id)}
                            className="min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 rounded-lg"
                            aria-label={`Ver detalhe de ${lead.name}`}
                          >
                            <span className="block break-words text-[16px] font-bold leading-snug tracking-tight text-white">{lead.name}</span>
                            <span className="mt-0.5 block break-words text-[13px] leading-snug text-zinc-400">{location || "Local não informado"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedId(lead.id)}
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 text-xl text-zinc-300 transition hover:bg-white/5 hover:text-white active:scale-95"
                            aria-label={`Abrir opções de ${lead.name}`}
                          >
                            ›
                          </button>
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center gap-2">
                          <span className="badge badge-gray">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: stageColor(lead.stage) }} aria-hidden="true" />
                            {lead.stage}
                          </span>
                          {typeof lead.score === "number"
                            ? <ScoreBadge score={lead.score} label={scoreLabel(lead.score)} />
                            : <span className="badge badge-gray">{scoreLabel(lead.score)}</span>}
                          {publishedUrl ? (
                            <a href={externalUrl(publishedUrl)} target="_blank" rel="noopener noreferrer" className="badge badge-green min-h-[32px] px-2.5">✓ Site online ↗</a>
                          ) : lead.has_published_site ? (
                            <span className="badge badge-green">✓ Site online</span>
                          ) : lead.hasSite ? (
                            <span className="badge badge-green">✓ Site criado</span>
                          ) : lead.website ? (
                            <a href={externalUrl(lead.website)} target="_blank" rel="noopener noreferrer" className="badge badge-gray min-h-[32px] px-2.5">Site atual ↗</a>
                          ) : (
                            <span className="badge badge-amber">Sem site</span>
                          )}
                          {followUp && (
                            <span className={`badge ${followUp.tone === "red" ? "border-red-400/40 bg-red-500/10 text-red-200" : followUp.tone === "amber" ? "badge-amber" : "badge-gray"}`}>
                              ◷ {followUp.label}
                            </span>
                          )}
                          {lead.notes?.trim() && <span className="badge badge-gray">✎ Com anotação</span>}
                        </div>

                        <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] px-4 py-3">
                          <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-300/80">Telefone / WhatsApp</span>
                          <span className="mt-1 block break-all text-[17px] font-extrabold tracking-wide text-white">{contact ? `☎ ${contact}` : "Sem telefone cadastrado"}</span>
                        </div>
                        {lead.instagram && (
                          <div className="mt-2.5 rounded-2xl border border-pink-400/25 bg-pink-500/[0.07] px-4 py-3">
                            <span className="block text-[11px] font-bold uppercase tracking-wider text-pink-300/80">Instagram</span>
                            {instagramUrl(lead.instagram)
                              ? <a className="mt-1 block break-all text-[15px] font-extrabold text-pink-100 underline-offset-2 hover:underline" href={instagramUrl(lead.instagram)} target="_blank" rel="noopener noreferrer">📷 {lead.instagram} ↗</a>
                              : <span className="mt-1 block break-all text-[15px] font-extrabold text-pink-100">📷 {lead.instagram}</span>}
                          </div>
                        )}
                        {!contact && !lead.instagram && (
                          <p className="mt-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3 py-2 text-[13px] font-semibold text-amber-200">Sem contato cadastrado — sem telefone nem Instagram.</p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-[13px] text-zinc-400">
                          {typeof lead.rating === "number" && (
                            <span className="text-amber-300">★ {lead.rating.toFixed(1)}{lead.reviews ? ` (${lead.reviews})` : ""}</span>
                          )}
                          {lead.createdAt && <span>salvo {timeAgo(lead.createdAt)}</span>}
                        </div>

                        {density === "cards" && lead.notes?.trim() && (
                          <p className="mt-2 line-clamp-2 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2 text-[13px] leading-relaxed text-zinc-400">
                            {lead.notes}
                          </p>
                        )}
                        <p className="mt-4 rounded-xl border border-cyan-400/20 bg-cyan-500/[0.07] px-3 py-2 text-[13px] font-semibold leading-snug text-cyan-100">
                          {nextAction(lead, publishedUrl)}
                        </p>
                        <label className="mt-4 flex items-center gap-2 text-xs font-bold text-zinc-400">
                          Etapa
                          <select value={lead.stage} disabled={busyAction !== null}
                            onChange={(e) => void changeStage(lead, e.target.value)}
                            aria-label={`Mudar etapa de ${lead.name}`}
                            className="mt-0 min-h-[44px] flex-1 cursor-pointer rounded-xl text-sm">
                            {STAGES.map(([stage]) => <option key={stage} value={stage}>{stage}</option>)}
                          </select>
                        </label>
                      </div>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-white/[0.07] pt-5 sm:flex sm:flex-wrap">
                      {wa && (
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 px-2.5 py-2 text-center text-sm font-bold leading-tight text-white shadow-[0_8px_22px_-8px_rgba(16,185,129,.8)] transition hover:brightness-110 active:scale-[.97]"
                        >
                          💬 Abrir WhatsApp
                        </a>
                      )}
                      {lead.phone && (
                        <a
                          href={`tel:+${waDigits(lead.phone)}`}
                          className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-cyan-400/40 bg-cyan-500/[0.06] px-2.5 py-2 text-center text-sm font-bold leading-tight text-[#a5f3fc] transition hover:bg-cyan-500/[0.12] active:scale-[.97]"
                        >
                          Ligar
                        </a>
                      )}
                      {instagramUrl(lead.instagram) && (
                        <a
                          href={instagramUrl(lead.instagram)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-pink-400/50 bg-pink-500/10 px-2.5 py-2 text-center text-sm font-bold leading-tight text-pink-200 transition hover:bg-pink-500/20 active:scale-[.97]"
                        >
                          📷 Instagram
                        </a>
                      )}
                      {contact && (
                        <button
                          type="button"
                          onClick={() => void copyPhone(lead)}
                          className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.04] px-2.5 py-2 text-center text-sm font-bold leading-tight text-zinc-200 transition hover:bg-white/[0.08] active:scale-[.97]"
                        >
                          📋 {wa ? "Copiar WhatsApp" : "Copiar telefone"}
                        </button>
                      )}
                      <Link
                        href={`/studio?lead=${lead.id}`}
                        className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-purple-400/50 bg-purple-500/10 px-2.5 py-2 text-center text-sm font-bold leading-tight text-purple-200 transition hover:bg-purple-500/20 active:scale-[.97]"
                      >
                        ✦ Criar site
                      </Link>
                      <button
                        type="button"
                        onClick={() => setSelectedId(lead.id)}
                        className="inline-flex min-h-[50px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.04] px-2.5 py-2 text-center text-sm font-bold leading-tight text-zinc-200 transition hover:bg-white/[0.08] active:scale-[.97]"
                      >
                        Opções
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}

      {selected && detail && (
        <Modal title={selected.name} onClose={() => setSelectedId(null)} wide>
          <div className="space-y-6 fade-up">
            <section
              className="-mx-1 overflow-hidden rounded-2xl border border-white/10 p-4 sm:p-5"
              style={{
                background: `linear-gradient(120deg, ${scoreColor(detail.score)}22, rgba(0,0,0,0) 65%)`,
                boxShadow: `0 0 48px -16px ${scoreColor(detail.score)}66`,
              }}
            >
              <div className="flex items-center gap-4">
                <ScoreRing score={detail.score} size={96} />
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-1.5">
                    <ScoreBadge score={detail.score} label={detail.label} />
                    {selectedPublishedUrl || selected.has_published_site ? (
                      <span className="badge badge-green">✓ Site online</span>
                    ) : selected.hasSite ? (
                      <span className="badge badge-green">✓ Site criado</span>
                    ) : selected.website ? (
                      <span className="badge badge-gray">Tem site atual</span>
                    ) : (
                      <span className="badge badge-amber">Sem site</span>
                    )}
                  </div>
                  <p className="mt-2 break-words text-sm leading-snug text-zinc-300">
                    {[selected.niche, selected.city, selected.state, selected.country].filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500">
                    Etapa: <b className="text-zinc-300">{selected.stage}</b>
                    {selected.createdAt ? ` · salvo ${timeAgo(selected.createdAt)}` : ""}
                  </p>
                </div>
              </div>
            </section>

            <section>
              <h3 className="section-title mb-3">Ações do lead</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {leadWa(selected) && (
                  <a
                    href={`https://wa.me/${leadWa(selected)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[50px] min-w-0 items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-emerald-400 to-emerald-600 px-2.5 py-2 text-center text-sm font-bold leading-tight text-white shadow-[0_8px_22px_-8px_rgba(16,185,129,.8)] transition hover:brightness-110 active:scale-[.97]"
                  >
                    💬 Abrir WhatsApp
                  </a>
                )}
                {selected.phone && (
                  <a href={`tel:+${waDigits(selected.phone)}`} className="inline-flex min-h-[50px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-cyan-400/40 bg-cyan-500/[0.06] px-2.5 py-2 text-center text-sm font-bold leading-tight text-[#a5f3fc] transition hover:bg-cyan-500/[0.12] active:scale-[.97]">
                    Ligar
                  </a>
                )}
                {(selected.whatsapp || selected.phone) && (
                  <button type="button" onClick={() => void copyPhone(selected)} className="inline-flex min-h-[50px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-emerald-400/50 bg-emerald-500/[0.12] px-2.5 py-2 text-center text-sm font-extrabold leading-tight text-emerald-100 transition hover:bg-emerald-500/[0.2] active:scale-[.97]">
                    📋 {leadWa(selected) ? "Copiar WhatsApp" : "Copiar telefone"}
                  </button>
                )}
                <Link href={`/studio?lead=${selected.id}`} className="btn btn-shine inline-flex min-h-[48px] items-center justify-center text-center text-sm">
                  ✦ Criar site
                </Link>
                {selectedPublishedUrl && (
                  <a href={externalUrl(selectedPublishedUrl)} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex min-h-[48px] items-center justify-center text-center text-sm">
                    Abrir site criado ↗
                  </a>
                )}
                {selected.website && (
                  <a href={externalUrl(selected.website)} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex min-h-[48px] items-center justify-center text-center text-sm">
                    Abrir site atual ↗
                  </a>
                )}
                {instagramUrl(selected.instagram) && (
                  <a href={instagramUrl(selected.instagram)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[50px] min-w-0 items-center justify-center gap-1.5 rounded-2xl border border-pink-400/50 bg-pink-500/10 px-2.5 py-2 text-center text-sm font-bold leading-tight text-pink-200 transition hover:bg-pink-500/20 active:scale-[.97]">
                    📷 Abrir Instagram ↗
                  </a>
                )}
                <Link href="/crm" className="btn-ghost inline-flex min-h-[48px] items-center justify-center text-center text-sm">
                  Abrir no CRM →
                </Link>
              </div>
              <p className="hint mt-2">Criar site abre o Studio com os dados deste lead já preenchidos.</p>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-black/25 p-4 sm:p-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h3 className="section-title">Etapa no funil</h3>
                  <p className="hint mt-1">Mesmas etapas do CRM/Kanban. A mudança salva na hora.</p>
                </div>
                <label className="w-full sm:w-64">
                  <span className="sr-only">Mudar etapa de {selected.name}</span>
                  <select
                    value={selected.stage}
                    disabled={busyAction !== null}
                    onChange={(e) => void changeStage(selected, e.target.value)}
                    className="mt-0 min-h-[48px] cursor-pointer"
                    aria-label={`Mudar etapa de ${selected.name}`}
                  >
                    {STAGES.map(([stage]) => <option key={stage} value={stage}>{stage}</option>)}
                  </select>
                </label>
              </div>
            </section>

            <div className="divider my-0" aria-hidden="true" />

            <details className="rounded-2xl border border-white/[0.08] bg-black/25 px-4 py-2">
              <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span className="section-title">Por que esse score?</span>
                <span className="text-sm font-bold text-[#a5f3fc]">Abrir</span>
              </summary>
              <ul className="space-y-1 pb-3">
                {detail.hasStoredReasons && (
                  <li className="list-row items-start gap-2.5 px-2.5 py-2 text-sm leading-relaxed text-zinc-300">
                    <span className="shrink-0 text-zinc-500">•</span>
                    <span><b className="text-zinc-100">35 · Base</b> — todo lead começa com 35 pontos</span>
                  </li>
                )}
                {detail.reasons.map((reason, index) => (
                  <li key={index} className="list-row items-start gap-2.5 px-2.5 py-2 text-sm leading-relaxed text-zinc-300">
                    <span className={`shrink-0 ${detail.hasStoredReasons ? "text-[#22d3ee]" : "text-zinc-500"}`}>
                      {detail.hasStoredReasons ? "✓" : "•"}
                    </span>
                    <span>{reason}</span>
                  </li>
                ))}
                <li className="list-row justify-between gap-2.5 border-t border-white/10 px-2.5 py-2 text-sm">
                  <span className="font-bold text-zinc-100">Total</span>
                  <b className="mono text-base" style={{ color: scoreColor(detail.score) }}>{detail.score}</b>
                </li>
              </ul>
            </details>

            <details className="rounded-2xl border border-white/[0.08] bg-black/25 px-4 py-2">
              <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span className="section-title">Dados e verificação</span>
                <span className="text-sm font-bold text-[#a5f3fc]">Abrir</span>
              </summary>
              <div className="grid gap-2.5 pb-4 text-sm sm:grid-cols-2">
                {sameNumber ? (
                  <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">WhatsApp / Telefone</div>
                    <b className="mt-1 block break-words leading-snug">{selected.whatsapp ?? selected.phone ?? "—"}</b>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Telefone</div>
                      <b className="mt-1 block break-words leading-snug">{selected.phone ?? "—"}</b>
                    </div>
                    <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">WhatsApp</div>
                      <b className="mt-1 block break-words leading-snug">{selected.whatsapp ?? "—"}</b>
                    </div>
                  </>
                )}
                <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Instagram</div>
                  {instagramUrl(selected.instagram) ? (
                    <a href={instagramUrl(selected.instagram)} target="_blank" rel="noopener noreferrer" className="mt-1 block break-words font-bold leading-snug text-[#a5f3fc] hover:opacity-80">
                      {selected.instagram} ↗
                    </a>
                  ) : (
                    <b className="mt-1 block break-words leading-snug">{selected.instagram ?? "—"}</b>
                  )}
                </div>
                <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Avaliação</div>
                  <b className="mt-1 block leading-snug">
                    {typeof selected.rating === "number"
                      ? `★ ${selected.rating.toFixed(1)}${typeof selected.reviews === "number" ? ` (${selected.reviews} avaliações)` : ""}`
                      : "—"}
                  </b>
                </div>
                <div className="min-w-0 rounded-2xl border border-white/10 bg-black/30 p-3.5 transition-colors hover:border-cyan-400/30 sm:col-span-2">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-500">Site atual da empresa</div>
                  {selected.website ? (
                    <a href={externalUrl(selected.website)} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all font-bold leading-snug text-[#a5f3fc] hover:opacity-80">
                      {selected.website} ↗
                    </a>
                  ) : (
                    <b className="mt-1 block leading-snug">Não identificado</b>
                  )}
                </div>
              </div>

              <div className="mt-3.5">
                <button
                  type="button"
                  className="btn-ghost min-h-[48px] w-full text-sm sm:w-auto"
                  onClick={verifySite}
                  disabled={verify.status === "loading" || !selected.website}
                >
                  {verify.status === "loading" ? "Verificando…" : "Verificar site (WhatsApp + Instagram)"}
                </button>
                <p className="hint mt-1.5">
                  {selected.website
                    ? "Abre o site atual da empresa e procura botão de WhatsApp e Instagram. O score não muda."
                    : "Sem site atual cadastrado para verificar."}
                </p>
                {verify.status === "done" && (
                  <div className="mt-2.5 space-y-1 rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-3.5 text-sm">
                    <p className="font-bold text-[#a5f3fc]">
                      ✓ Verificado{verify.verifiedAt ? ` · ${new Date(verify.verifiedAt).toLocaleDateString("pt-BR")}` : ""}
                    </p>
                    <p className="text-zinc-300">
                      Botão de WhatsApp no site:{" "}
                      <b className="text-zinc-100">
                        {verify.whatsappButton === true ? "sim" : verify.whatsappButton === false ? "não" : "não foi possível confirmar"}
                      </b>
                    </p>
                    <p className="text-zinc-300">Instagram: <b className="text-zinc-100">{verify.instagram ?? "não encontrado"}</b></p>
                  </div>
                )}
                {verify.status === "error" && <p className="mt-2.5 text-sm text-red-300">{verify.error}</p>}
              </div>
            </details>

            <div className="divider my-0" aria-hidden="true" />

            <section className="grid gap-5 md:grid-cols-2">
              <div>
                <h3 className="section-title mb-3">Anotações</h3>
                <textarea
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Ex.: liguei dia 10, pediu orçamento do site…"
                  rows={4}
                  aria-label={`Anotações de ${selected.name}`}
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className="btn min-h-[44px] px-4 text-sm" onClick={saveNotes} disabled={savingNotes}>
                    {savingNotes ? "Salvando…" : "Salvar anotação"}
                  </button>
                  {notesMsg && <span className="text-xs text-zinc-400">{notesMsg}</span>}
                </div>
              </div>

              <div>
                <h3 className="section-title mb-3">Próximo contato</h3>
                <label className="block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Data do follow-up</span>
                  <input
                    type="date"
                    value={contactDraft}
                    onChange={(e) => setContactDraft(e.target.value)}
                    className="min-h-[48px]"
                    aria-label={`Data do follow-up de ${selected.name}`}
                  />
                </label>
                <p className="hint mt-1.5">Quando a data chegar, o lead entra nos follow-ups de hoje.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className="btn min-h-[44px] px-4 text-sm" onClick={saveContact} disabled={savingContact}>
                    {savingContact ? "Salvando…" : "Salvar lembrete"}
                  </button>
                  {contactDraft && (
                    <button type="button" className="btn-ghost min-h-[44px] text-sm" onClick={() => setContactDraft("")}>
                      Limpar data
                    </button>
                  )}
                  {contactMsg && <span className="text-xs text-zinc-400">{contactMsg}</span>}
                </div>
              </div>
            </section>

            <div className="divider my-0" aria-hidden="true" />

            <section>
              <h3 className="section-title mb-3">Site publicado</h3>
              {selectedSites.length > 0 ? (
                <div className="space-y-2">
                  {selectedSites.map((site) => (
                    <a
                      key={site.id}
                      href={externalUrl(site.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-3 text-sm font-bold text-[#a5f3fc] transition hover:bg-cyan-500/20"
                    >
                      <span className="shrink-0">Ver site online ↗</span>
                      <span className="min-w-0 truncate text-xs font-normal text-zinc-400">{site.url}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <p className="hint">
                  {selected.has_published_site
                    ? "O lead está marcado como publicado, mas a URL não foi encontrada na lista de sites."
                    : "Nenhum site publicado para este lead ainda — ele aparece aqui quando for publicado de verdade."}
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-red-400/25 bg-red-500/[0.05] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="section-title text-red-100">Excluir lead</h3>
                  <p className="hint mt-1">Remove este lead da sua base. Essa ação pede confirmação.</p>
                </div>
                <button
                  type="button"
                  className="btn-danger min-h-[48px] text-sm"
                  onClick={() => setDeleteTarget({ ids: [selected.id], label: selected.name })}
                >
                  Excluir lead
                </button>
              </div>
            </section>
          </div>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title="Confirmar exclusão" onClose={() => busyAction !== "delete" && setDeleteTarget(null)}>
          <div className="space-y-5">
            <p className="text-sm leading-relaxed text-zinc-300">
              Excluir <b className="text-white">{deleteTarget.label}</b>?{" "}
              {deleteTarget.ids.length > 1
                ? "Todos os leads selecionados sairão da base."
                : "O lead sairá da base."}{" "}
              Essa ação não pode ser desfeita pela tela.
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                className="btn-ghost min-h-[48px] text-sm"
                disabled={busyAction === "delete"}
                onClick={() => setDeleteTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger min-h-[48px] justify-center text-sm"
                disabled={busyAction === "delete"}
                onClick={() => void confirmDelete()}
              >
                {busyAction === "delete" ? "Excluindo…" : "Sim, excluir"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      <Toast toast={toast.toast} onClose={toast.close} />
    </div>
  );
}

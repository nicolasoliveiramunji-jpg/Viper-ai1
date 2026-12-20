"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing, { ScoreBadge, scoreColor } from "../../components/ui/ScoreRing";
import LeadMedia from "../../components/ui/LeadMedia";
import AnimatedNumber from "../../components/ui/AnimatedNumber";
import Modal from "../../components/ui/Modal";
import Toast from "../../components/Toast";
import ApproachPanel from "../../components/ApproachPanel";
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
  if (fu?.due) return "Follow-up vencido/hoje: chama agora no WhatsApp ou ligação.";
  if (lead.stage === "Cliente conquistado") return "Cliente conquistado: mantém contato e pede indicação.";
  if (lead.stage === "Perdido") return "Lead perdido: só volta se ele te procurar.";
  if (!hasAnySite(lead, publishedUrl)) return "Sem site: gera a prévia no Studio e manda pra ele ver.";
  if (lead.stage === "Novo lead") return "Primeiro contato: apresenta a prévia e pergunta o que achou.";
  if (lead.stage === "Proposta enviada" || lead.stage === "Aguardando resposta") return "Proposta na mesa: cobra a resposta com educação.";
  if (lead.stage === "Negociação") return "Negociando: fecha preço e prazo hoje.";
  return "Avança a etapa conforme a conversa andar.";
}


/** Ícones minimalistas (traço fino, currentColor) — mesmo padrão do Hunter. */
/** Email/foto reais salvos nas notas pelo Hunter (sem coluna nova no banco). */
function noteField(notes: string | undefined, label: string): string | undefined {
  const m = new RegExp(`^${label}:\\s*(\\S+)`, "m").exec(notes ?? "");
  return m?.[1];
}
function visibleNotes(notes: string | undefined): string {
  return (notes ?? "").split("\n").filter(l => !/^(Email|Foto|FotoTipo):/.test(l.trim())).join("\n").trim();
}

function LeadIcon({ name, className = "h-4 w-4" }: { name: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5Z" />,
    phone: <path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />,
    camera: <><rect x="3" y="7" width="18" height="13" rx="3" /><circle cx="12" cy="13.5" r="3.5" /><path d="M8.5 7 10 4h4l1.5 3" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8L12 3Z" />,
    spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />,
    site: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M6.5 6.5h.01M9.5 6.5h.01" /></>,
    copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
    eye: <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>,
    note: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></>,
    layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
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
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [approachLead, setApproachLead] = useState<LeadRec | null>(null);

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
    { label: "Sem site", value: counts.semSite, sub: "pra vender site", accent: "#a855f7", action: () => { clearFilters(); setSiteFilter("sem"); } },
    { label: "Excelentes", value: counts.excelente, sub: "score 80 ou mais", accent: "#22d3ee", action: () => { clearFilters(); setScoreFilter("excelente"); } },
    { label: "Follow-ups", value: counts.followUps, sub: "hoje ou atrasados", accent: "#fb923c", action: () => { clearFilters(); setFollowUpOnly(true); } },
    { label: "Com WhatsApp", value: counts.comWhatsapp, sub: "chama no zap", accent: "#34d399", action: () => { clearFilters(); setWhatsappFilter("com"); } },
    { label: "Clientes", value: counts.clientes, sub: "conquistados", accent: "#4cc9f0", action: () => { clearFilters(); setStageFilter("Cliente conquistado"); } },
  ];

  const stageCounts = STAGES.map(([stage, color]) => ({
    stage, color, count: leads.filter((l) => l.stage === stage).length,
  }));

  // Uma fileira só de filtros rápidos (inclui contato) — nada de duas
  // fileiras de chips empilhadas ocupando a tela.
  const quickFilters = [
    { label: "Todos", active: !filtersActive, action: clearFilters },
    { label: `Excelentes (${counts.excelente})`, active: scoreFilter === "excelente" && activeFilterCount === 1, action: () => { clearFilters(); setScoreFilter("excelente"); } },
    { label: `Sem site (${counts.semSite})`, active: siteFilter === "sem" && activeFilterCount === 1, action: () => { clearFilters(); setSiteFilter("sem"); } },
    { label: `Com WhatsApp (${counts.comWhatsapp})`, active: whatsappFilter === "com" && activeFilterCount === 1, action: () => { clearFilters(); setWhatsappFilter("com"); } },
    { label: `Follow-up hoje (${counts.followUps})`, active: followUpOnly && activeFilterCount === 1, action: () => { clearFilters(); setFollowUpOnly(true); } },
    { label: `Com telefone (${counts.comTelefone})`, active: contactFilter === "phone" && activeFilterCount === 1, action: () => { clearFilters(); setContactFilter("phone"); } },
    { label: `Com Instagram (${counts.comInstagram})`, active: contactFilter === "instagram" && activeFilterCount === 1, action: () => { clearFilters(); setContactFilter("instagram"); } },
    { label: `Sem contato (${counts.semContato})`, active: contactFilter === "none" && activeFilterCount === 1, action: () => { clearFilters(); setContactFilter("none"); } },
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
    <div className="space-y-4 sm:space-y-5 page-enter">
      <PageHeader
        eyebrow="AURORA Leads · Base de contatos"
        title="AURORA Leads"
        description="Filtre quem atacar, chame no WhatsApp e avance a etapa. Toque num lead pra abrir todas as opções."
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
          {/* Resumo + funil num painel só: número toca e filtra. */}
          <section className="card card-premium overflow-hidden fade-up" aria-label="Resumo e funil dos leads">
            <div className="grid grid-cols-3 xl:grid-cols-6">
              {stats.map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  onClick={stat.action}
                  className="min-w-0 border-b border-r border-white/[0.05] px-3 py-3.5 text-left transition hover:bg-cyan-500/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-400/60 active:scale-[.98] sm:px-4 xl:border-b-0 [&:nth-child(3n)]:border-r-0 xl:[&:nth-child(3n)]:border-r xl:[&:nth-child(6)]:border-r-0"
                  aria-label={`Filtrar: ${stat.label}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: stat.accent, boxShadow: `0 0 8px ${stat.accent}` }} aria-hidden="true" />
                    <span className="truncate text-[10.5px] font-bold uppercase tracking-[0.08em] text-zinc-400">{stat.label}</span>
                  </span>
                  <span className="mono mt-1.5 block text-[26px] font-bold leading-none tracking-tight text-white">
                    <AnimatedNumber value={stat.value} />
                  </span>
                  <span className="mt-1 hidden text-[11px] leading-snug text-zinc-500 md:block">{stat.sub}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 border-t border-white/[0.06] px-3 py-2.5 sm:px-4">
              <span className="hidden shrink-0 items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-zinc-500 sm:flex">
                <LeadIcon name="layers" className="h-3.5 w-3.5 text-cyan-300" />Funil
              </span>
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Funil por etapa">
                {stageCounts.map(({ stage, color, count }) => (
                  <button key={stage} type="button" aria-pressed={stageFilter === stage}
                    onClick={() => setStageFilter(stageFilter === stage ? "" : stage)}
                    className="chip min-h-[44px] shrink-0 whitespace-nowrap px-3 text-[12.5px] font-bold">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
                    {stage}
                    <span className="mono text-white">{count}</span>
                  </button>
                ))}
                {stageFilter && (
                  <button type="button" onClick={() => setStageFilter("")} className="chip min-h-[44px] shrink-0 whitespace-nowrap px-3 font-bold text-red-200">
                    Todas ✕
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Busca + ordenação + uma fileira de filtros rápidos. */}
          <section className="card p-3.5 sm:p-4 fade-up" aria-label="Busca e filtros">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <label className="relative min-w-0 flex-1">
                <span className="sr-only">Buscar lead</span>
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"><LeadIcon name="search" className="h-4 w-4" /></span>
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Buscar por nome, nicho, cidade ou telefone…"
                  className="mt-0 min-h-[48px] rounded-xl !pl-10 pr-11 text-[15px]"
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
                  Filtros{activeFilterCount ? ` (${activeFilterCount})` : ""} {filtersOpen ? "▴" : "▾"}
                </button>
              </div>
            </div>

            <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Filtros rápidos">
              {quickFilters.map((filter) => (
                <button
                  key={filter.label}
                  type="button"
                  onClick={filter.action}
                  aria-pressed={filter.active}
                  className="chip min-h-[44px] shrink-0 whitespace-nowrap px-3.5 font-bold"
                >
                  {filter.label}
                </button>
              ))}
              {filtersActive && (
                <button type="button" onClick={clearFilters} className="chip min-h-[44px] shrink-0 whitespace-nowrap px-3.5 font-bold text-red-200">
                  Limpar tudo ✕
                </button>
              )}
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
            <p className="text-sm text-zinc-400 tabular-nums">
              <b className="text-white">{rows.length}</b> de {leads.length} leads
              {filtersActive ? " · filtros ativos" : ""}
            </p>
            <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-1" role="group" aria-label="Modo de visualização">
              {([["cards", "Cards"], ["compact", "Compacto"]] as const).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={density === key}
                  onClick={() => { setDensity(key); try { localStorage.setItem("aurora_leads_density", key); } catch {} }}
                  className={`min-h-[40px] rounded-lg px-3.5 text-xs font-bold transition active:scale-95 ${density === key ? "bg-cyan-500/[0.16] text-[#a5f3fc]" : "text-zinc-400 hover:text-white"}`}>{label}</button>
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
              title="Nenhum lead com esses filtros"
              description="Tenta limpar a busca, tirar um filtro ou buscar empresas novas no Hunter."
              action={(
                <span className="flex flex-wrap justify-center gap-2">
                  {filtersActive && <button type="button" onClick={clearFilters} className="btn min-h-[44px]">Limpar filtros</button>}
                  <Link href="/hunter" className="btn-ghost inline-flex min-h-[44px] items-center px-4">Buscar no Hunter</Link>
                </span>
              )}
            />
          ) : (
            <section className={`grid items-stretch gap-4 sm:gap-5 ${density === "compact" ? "lg:grid-cols-3" : "lg:grid-cols-2"}`} aria-label="Lista de leads">
              {rows.map((lead, index) => {
                const wa = leadWa(lead);
                const ig = instagramUrl(lead.instagram);
                const publishedUrl = publishedByLead.get(lead.id)?.[0]?.url ?? "";
                const followUp = followUpInfo(lead);
                const contact = lead.whatsapp || lead.phone;
                const color = typeof lead.score === "number" ? scoreColor(lead.score) : "#7186a3";
                const location = [lead.niche, [lead.city, lead.state].filter(Boolean).join("/"), lead.country && normalize(lead.country) !== "brasil" ? lead.country : ""]
                  .filter(Boolean).join(" · ");
                const primary = "inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-center text-[12px] font-bold leading-tight transition duration-150 hover:-translate-y-px hover:brightness-110 active:translate-y-0 active:scale-[.97] sm:text-[13px]";
                const menuItem = "flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-zinc-100 transition hover:bg-white/[0.06] active:scale-[.99]";
                const row = "flex min-w-0 items-center gap-2.5 text-[13.5px] leading-snug";
                const iconBox = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-cyan-300";
                const menuOpen = openMenu === lead.id;
                const leadEmail = noteField(lead.notes, "Email");
                const leadPhoto = noteField(lead.notes, "Foto");
                const leadPhotoKind = noteField(lead.notes, "FotoTipo") === "profile" ? "profile" as const : "photo" as const;

                return (
                  <article
                    key={lead.id}
                    className={`card group relative overflow-hidden p-4 animate-rise hover-lift sm:p-5 ${checked.has(lead.id) ? "border-cyan-400/60 shadow-[0_0_32px_-12px_rgba(34,211,238,.65)]" : ""}`}
                    style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
                  >
                    <span className="absolute inset-x-0 top-0 z-10 h-[3px] opacity-90" style={{ background: `linear-gradient(90deg, ${color}, transparent 130%)` }} aria-hidden="true" />
                    <div className="-mx-4 -mt-4 mb-4 sm:-mx-5 sm:-mt-5">
                      <LeadMedia name={lead.name} niche={lead.niche} photoUrl={leadPhoto} photoKind={leadPhotoKind} compact={density === "compact"}>
                        {typeof lead.score === "number" && lead.score >= 80 && (
                          <span className="badge border border-rose-400/40 bg-rose-500/25 font-bold text-rose-100 absolute left-3 top-3 backdrop-blur-sm">🔥 Lead quente</span>
                        )}
                      </LeadMedia>
                    </div>
                    <div className="flex items-start gap-3.5 sm:gap-4">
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

                      <button type="button" onClick={() => setSelectedId(lead.id)} aria-label={`Ver detalhe de ${lead.name}`}
                        className="shrink-0 rounded-full transition hover:scale-[1.04] active:scale-95">
                        {typeof lead.score === "number" ? (
                          <ScoreRing score={lead.score} size={density === "compact" || selectMode ? 58 : 66} />
                        ) : (
                          <span className="grid h-[66px] w-[66px] place-items-center rounded-full border border-white/10 text-zinc-500" aria-label="Score não registrado">—</span>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex items-start gap-2">
                          <button type="button" onClick={() => setSelectedId(lead.id)} className="min-w-0 flex-1 text-left">
                            <h3 className="break-words text-[16.5px] font-extrabold leading-snug tracking-tight text-white transition group-hover:text-cyan-50">{lead.name}</h3>
                          </button>
                          <button
                            type="button"
                            aria-label={`Mais ações de ${lead.name}`}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            onClick={() => setOpenMenu(menuOpen ? null : lead.id)}
                            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-lg leading-none text-zinc-300 transition hover:bg-white/[0.09] hover:text-white active:scale-95"
                          >
                            <span aria-hidden="true" className="-mt-2 tracking-[2px]">…</span>
                          </button>
                        </div>
                        <p className="mt-0.5 break-words text-[13px] font-medium text-zinc-400">{location || "Local não informado"}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {typeof lead.score === "number"
                            ? <ScoreBadge score={lead.score} label={scoreLabel(lead.score)} />
                            : <span className="badge badge-gray">{scoreLabel(lead.score)}</span>}
                          <span className="badge badge-gray">
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: stageColor(lead.stage) }} aria-hidden="true" />
                            {lead.stage}
                          </span>
                          {publishedUrl || lead.has_published_site ? (
                            <span className="badge badge-green">✓ Site online</span>
                          ) : lead.hasSite ? (
                            <span className="badge badge-green">✓ Site criado</span>
                          ) : lead.website ? (
                            <span className="badge badge-gray">Site identificado</span>
                          ) : (
                            <span className="badge badge-green">Sem site</span>
                          )}
                          {followUp && (
                            <span className={`badge ${followUp.tone === "red" ? "badge-red" : followUp.tone === "amber" ? "badge-amber" : "badge-gray"}`}>
                              {followUp.label}
                            </span>
                          )}
                        </div>

                        {/* Info em linhas com ícone — só dado real do lead. */}
                        <div className="mt-3.5 space-y-2 border-t border-white/[0.06] pt-3.5">
                          {contact && (
                            <p className={row}>
                              <span className={iconBox}><LeadIcon name="phone" className="h-3.5 w-3.5" /></span>
                              <a href={`tel:+${waDigits(contact)}`} className="min-w-0 truncate font-extrabold tabular-nums tracking-tight text-white hover:text-cyan-200">{contact}</a>
                              {wa && <span className="badge badge-green shrink-0">WhatsApp</span>}
                            </p>
                          )}
                          {lead.instagram && (
                            <p className={row}>
                              <span className={`${iconBox} text-pink-300`}><LeadIcon name="camera" className="h-3.5 w-3.5" /></span>
                              {ig
                                ? <a className="min-w-0 truncate font-semibold text-pink-100 underline-offset-2 hover:underline" href={ig} target="_blank" rel="noopener noreferrer">{lead.instagram}</a>
                                : <span className="min-w-0 truncate font-semibold text-pink-100">{lead.instagram}</span>}
                            </p>
                          )}
                          {publishedUrl ? (
                            <p className={row}>
                              <span className={iconBox}><LeadIcon name="globe" className="h-3.5 w-3.5" /></span>
                              <a className="min-w-0 truncate font-medium text-zinc-300 underline-offset-2 hover:text-cyan-200 hover:underline" href={externalUrl(publishedUrl)} target="_blank" rel="noopener noreferrer">{publishedUrl.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</a>
                            </p>
                          ) : lead.website ? (
                            <p className={row}>
                              <span className={iconBox}><LeadIcon name="globe" className="h-3.5 w-3.5" /></span>
                              <a className="min-w-0 truncate font-medium text-zinc-300 underline-offset-2 hover:text-cyan-200 hover:underline" href={externalUrl(lead.website)} target="_blank" rel="noopener noreferrer">{lead.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</a>
                            </p>
                          ) : null}
                          {typeof lead.rating === "number" && (
                            <p className={row}>
                              <span className={`${iconBox} text-amber-300`}><LeadIcon name="star" className="h-3.5 w-3.5" /></span>
                              <span className="font-semibold text-zinc-200">{lead.rating.toFixed(1)}{lead.reviews ? <span className="font-normal text-zinc-400"> · {lead.reviews} avaliações</span> : null}</span>
                            </p>
                          )}
                          {lead.createdAt && (
                            <p className={row}>
                              <span className={iconBox}><LeadIcon name="clock" className="h-3.5 w-3.5" /></span>
                              <span className="font-medium text-zinc-400">Salvo {timeAgo(lead.createdAt)}</span>
                            </p>
                          )}
                          {!contact && !lead.instagram && (
                            <p className="text-[13px] font-semibold text-amber-200">Sem contato cadastrado — sem telefone nem Instagram.</p>
                          )}
                        </div>

                        {density === "cards" && visibleNotes(lead.notes) && (
                          <p className="mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-zinc-400">
                            <span className={`${iconBox} mt-0.5`}><LeadIcon name="note" className="h-3.5 w-3.5" /></span>
                            <span className="line-clamp-2 min-w-0">{visibleNotes(lead.notes)}</span>
                          </p>
                        )}

                        {/* Próxima ação + etapa: sempre visíveis, sem caixa gigante. */}
                        <div className="mt-3.5 rounded-xl border border-cyan-400/[0.16] bg-cyan-500/[0.05] px-3 py-2.5">
                          <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-cyan-300/80">
                            <LeadIcon name="target" className="h-3.5 w-3.5" />Próxima ação
                          </span>
                          <p className="mt-1 text-[13px] font-semibold leading-snug text-cyan-50">{nextAction(lead, publishedUrl)}</p>
                        </div>
                        <label className="mt-2.5 flex items-center gap-2.5">
                          <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                            <span className="h-2 w-2 rounded-full" style={{ background: stageColor(lead.stage) }} aria-hidden="true" />Etapa
                          </span>
                          <select value={lead.stage} disabled={busyAction !== null}
                            onChange={(e) => void changeStage(lead, e.target.value)}
                            aria-label={`Mudar etapa de ${lead.name}`}
                            className="mt-0 min-h-[44px] min-w-0 flex-1 cursor-pointer rounded-xl text-sm font-semibold">
                            {STAGES.map(([stage]) => <option key={stage} value={stage}>{stage}</option>)}
                          </select>
                        </label>
                      </div>
                    </div>

                    {/* Primárias: WhatsApp · Abordar com IA · Criar site.
                        Copiar WhatsApp SEMPRE grande e visível (nunca no menu). */}
                    <div className="relative mt-4 border-t border-white/[0.07] pt-3.5">
                      <div className="grid grid-cols-3 gap-2">
                        {wa
                          ? <a className={`${primary} bg-gradient-to-br from-[#2ee06f] to-[#0e9f6e] text-white shadow-[0_8px_22px_-10px_rgba(37,211,102,.85)]`} href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer"><LeadIcon name="chat" className="h-3.5 w-3.5" />WhatsApp</a>
                          : lead.phone
                            ? <a className={`${primary} border border-cyan-400/40 bg-cyan-500/[0.07] text-[#a5f3fc]`} href={`tel:+${waDigits(lead.phone)}`}><LeadIcon name="phone" />Ligar</a>
                            : ig
                              ? <a className={`${primary} border border-pink-400/40 bg-pink-500/[0.08] text-pink-200`} href={ig} target="_blank" rel="noopener noreferrer"><LeadIcon name="camera" />Instagram</a>
                              : <button type="button" className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200`} onClick={() => setSelectedId(lead.id)}><LeadIcon name="eye" />Detalhes</button>}
                        <button type="button" className={`btn ${primary}`} onClick={() => setApproachLead(lead)}>
                          <LeadIcon name="spark" className="h-3.5 w-3.5" />Abordar IA
                        </button>
                        <Link href={`/studio?lead=${lead.id}`} className={`${primary} border border-purple-400/40 bg-purple-500/[0.09] text-purple-200 hover:bg-purple-500/[0.16]`}>
                          <LeadIcon name="site" className="h-3.5 w-3.5" />Criar site
                        </Link>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {contact
                          ? <a className={`${primary} border border-cyan-400/40 bg-cyan-500/[0.07] text-[#a5f3fc]`} href={`tel:+${waDigits(contact)}`}><LeadIcon name="phone" />Ligar</a>
                          : <button type="button" disabled title="Sem telefone cadastrado" className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200 disabled:opacity-45`}><LeadIcon name="phone" />Ligar</button>}
                        {leadEmail
                          ? <a className={`${primary} border border-amber-400/40 bg-amber-500/[0.08] text-amber-100`} href={`mailto:${leadEmail}?subject=${encodeURIComponent(`Prévia de site para ${lead.name}`)}`}><LeadIcon name="mail" />Email</a>
                          : <button type="button" disabled title="A fonte não informou email" className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200 disabled:opacity-45`}><LeadIcon name="mail" />Email</button>}
                        {ig
                          ? <a className={`${primary} border border-pink-400/40 bg-pink-500/[0.08] text-pink-200`} href={ig} target="_blank" rel="noopener noreferrer"><LeadIcon name="camera" />Instagram</a>
                          : <button type="button" disabled title="Sem Instagram cadastrado" className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200 disabled:opacity-45`}><LeadIcon name="camera" />Instagram</button>}
                        {(publishedUrl || lead.website)
                          ? <a className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200`} href={externalUrl(publishedUrl || lead.website!)} target="_blank" rel="noopener noreferrer"><LeadIcon name="globe" />Website</a>
                          : <button type="button" disabled title="Sem site identificado" className={`${primary} border border-white/12 bg-white/[0.04] text-zinc-200 disabled:opacity-45`}><LeadIcon name="globe" />Website</button>}
                      </div>
                      <button type="button" className={`${primary} mt-2 w-full bg-gradient-to-br from-purple-500 to-violet-700 text-white shadow-[0_8px_22px_-10px_rgba(139,92,246,.9)]`} onClick={() => setSelectedId(lead.id)}>
                        <LeadIcon name="eye" />Ver detalhes
                      </button>
                      {contact && (
                        <button type="button" onClick={() => void copyPhone(lead)} aria-label={`Copiar ${wa ? "WhatsApp" : "telefone"} de ${lead.name}`}
                          className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/[0.12] px-3 py-2 text-[14px] font-extrabold text-emerald-100 transition hover:bg-emerald-500/[0.2] active:scale-[.98]">
                          <LeadIcon name="copy" />{wa ? "📋 Copiar WhatsApp" : "📋 Copiar telefone"}<span className="min-w-0 truncate tabular-nums font-bold opacity-90">{contact}</span>
                        </button>
                      )}
                    </div>

                    {/* Secundárias no menu de 3 pontos. */}
                    {menuOpen && (
                      <>
                        <button type="button" aria-label="Fechar menu de ações" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpenMenu(null)} />
                        <div className="absolute right-3 top-14 z-40 w-60 max-w-[calc(100vw-3rem)] rounded-2xl border border-white/12 bg-[#07142e] p-1.5 shadow-[0_24px_50px_-16px_rgba(0,0,0,.9)] animate-rise" role="menu" aria-label={`Mais ações de ${lead.name}`}>
                          <button type="button" className={menuItem} onClick={() => { setOpenMenu(null); setSelectedId(lead.id); }}><LeadIcon name="eye" />Ver detalhes</button>
                          {lead.phone && <a className={menuItem} href={`tel:+${waDigits(lead.phone)}`} onClick={() => setOpenMenu(null)}><LeadIcon name="phone" />Ligar</a>}
                          {ig && <a className={menuItem} href={ig} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="camera" />Abrir Instagram</a>}
                          {publishedUrl && <a className={menuItem} href={externalUrl(publishedUrl)} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="globe" />Ver site online</a>}
                          {lead.website && <a className={menuItem} href={externalUrl(lead.website)} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="globe" />Ver site atual</a>}
                          <Link className={menuItem} href="/crm" onClick={() => setOpenMenu(null)}><LeadIcon name="layers" />Abrir no CRM</Link>
                          <button type="button" className={`${menuItem} text-red-200`} onClick={() => { setOpenMenu(null); setDeleteTarget({ ids: [lead.id], label: lead.name }); }}><LeadIcon name="trash" />Excluir lead</button>
                        </div>
                      </>
                    )}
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
              <div className="grid grid-cols-3 gap-2">
                {leadWa(selected)
                  ? <a href={`https://wa.me/${leadWa(selected)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-br from-[#2ee06f] to-[#0e9f6e] px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight text-white shadow-[0_8px_22px_-10px_rgba(37,211,102,.85)] transition hover:brightness-110 active:scale-[.97] sm:text-[13px]"><LeadIcon name="chat" className="h-3.5 w-3.5" />WhatsApp</a>
                  : selected.phone
                    ? <a href={`tel:+${waDigits(selected.phone)}`} className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/[0.07] px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight text-[#a5f3fc] transition hover:bg-cyan-500/[0.12] active:scale-[.97] sm:text-[13px]"><LeadIcon name="phone" />Ligar</a>
                    : instagramUrl(selected.instagram)
                      ? <a href={instagramUrl(selected.instagram)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-pink-400/40 bg-pink-500/[0.08] px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight text-pink-200 transition hover:bg-pink-500/[0.16] active:scale-[.97] sm:text-[13px]"><LeadIcon name="camera" />Instagram</a>
                      : <span className="inline-flex min-h-[48px] min-w-0 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight text-zinc-400 sm:text-[13px]">Sem contato</span>}
                <button type="button" className="btn inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight active:scale-[.97] sm:text-[13px]" onClick={() => setApproachLead(selected)}>
                  <LeadIcon name="spark" className="h-3.5 w-3.5" />Abordar IA
                </button>
                <Link href={`/studio?lead=${selected.id}`} className="inline-flex min-h-[48px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/[0.09] px-1.5 py-2 text-center text-[12.5px] font-bold leading-tight text-purple-200 transition hover:bg-purple-500/[0.16] active:scale-[.97] sm:text-[13px]">
                  <LeadIcon name="site" className="h-3.5 w-3.5" />Criar site
                </Link>
              </div>
              {(selected.whatsapp || selected.phone) && (
                <button type="button" onClick={() => void copyPhone(selected)} aria-label={`Copiar ${leadWa(selected) ? "WhatsApp" : "telefone"} de ${selected.name}`}
                  className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/[0.12] px-3 py-2 text-[14px] font-extrabold text-emerald-100 transition hover:bg-emerald-500/[0.2] active:scale-[.98]">
                  <LeadIcon name="copy" />{leadWa(selected) ? "📋 Copiar WhatsApp" : "📋 Copiar telefone"}<span className="min-w-0 truncate tabular-nums font-bold opacity-90">{selected.whatsapp || selected.phone}</span>
                </button>
              )}
              <div className="mt-2 grid grid-cols-2 gap-2">
                {selected.phone && leadWa(selected) && (
                  <a href={`tel:+${waDigits(selected.phone)}`} className="btn-ghost inline-flex min-h-[44px] items-center justify-center gap-1.5 text-center text-sm"><LeadIcon name="phone" />Ligar</a>
                )}
                {instagramUrl(selected.instagram) && leadWa(selected) && (
                  <a href={instagramUrl(selected.instagram)} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex min-h-[44px] items-center justify-center gap-1.5 text-center text-sm"><LeadIcon name="camera" />Instagram ↗</a>
                )}
                {selectedPublishedUrl && (
                  <a href={externalUrl(selectedPublishedUrl)} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex min-h-[44px] items-center justify-center text-center text-sm">Abrir site criado ↗</a>
                )}
                {selected.website && (
                  <a href={externalUrl(selected.website)} target="_blank" rel="noopener noreferrer" className="btn-ghost inline-flex min-h-[44px] items-center justify-center text-center text-sm">Abrir site atual ↗</a>
                )}
                <Link href="/crm" className="btn-ghost inline-flex min-h-[44px] items-center justify-center text-center text-sm">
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

      {approachLead && (
        <ApproachPanel
          lead={{
            id: approachLead.id, name: approachLead.name, niche: approachLead.niche,
            city: approachLead.city, state: approachLead.state,
            phone: approachLead.phone, whatsapp: approachLead.whatsapp,
            instagram: approachLead.instagram, website: approachLead.website,
            rating: approachLead.rating ?? null, reviews: approachLead.reviews ?? null,
            hasSite: hasAnySite(approachLead, publishedByLead.get(approachLead.id)?.[0]?.url),
            hasWhatsappButton: approachLead.whatsappButton ?? null,
          }}
          onClose={() => setApproachLead(null)}
          notify={(msg, kind) => toast.show(msg, kind)}
        />
      )}

      <Toast toast={toast.toast} onClose={toast.close} />
    </div>
  );
}

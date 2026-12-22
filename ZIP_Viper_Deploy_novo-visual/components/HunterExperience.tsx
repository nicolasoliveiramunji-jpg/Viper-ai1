"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ScoreRing, { ScoreBadge, scoreColor } from "./ui/ScoreRing";
import LeadMedia from "./ui/LeadMedia";
import PageHeader from "./ui/PageHeader";
import EmptyState, { ErrorBox } from "./ui/EmptyState";
import Toast from "./Toast";
import { useToastState } from "./ui/useToastState";
import Picker, { type PickerOption } from "./ui/Picker";
import { NICHE_GROUPS } from "../lib/niches";
import { CITIES_BY_UF } from "../lib/groups";
import { leadScore, scoreLabel, waDigits, type Lead } from "../lib/score";
import { listLeads, listSearches, recordSearch, saveLead, type SearchRec } from "../lib/data";
import { hasValidPhone, isBrazilianMobile, isValidPhone, validPhoneOf } from "../lib/osm-search";
import { authedFetch } from "../lib/authed-fetch";
import TrialBanner, { TrialPaywallModal } from "./TrialBanner";
import ApproachPanel from "./ApproachPanel";
import HunterMap, { nicheEmoji, type HunterMapMode } from "./HunterMap";
import { notifyTrialChanged, TRIAL_EXHAUSTED_CODE } from "../lib/trial-shared";
import { hasOwnSite, onlineReason } from "../lib/online-presence";

/** Resultado da busca real: Lead + score e motivos calculados no servidor. */
type HunterResult = Lead & { score: number; reasons: string[] };
type HunterSourceStatus = { name: string; status: string; found: number };

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const UF_NAMES: Record<string, string> = { AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins" };
/** Países em destaque no topo do seletor (o resto vem da base mundial). */
const POPULAR_COUNTRY_CODES = ["BR", "PT", "US", "ES", "AR", "MX", "GB", "FR", "DE", "IT", "CA", "AU", "JP", "AO", "MZ"];
type GeoCountry = { code: string; name: string; englishName: string; capital?: string };
type GeoState = { id: number; name: string; englishName?: string; code?: string; type?: string; level?: string | null; parentId?: number | null };
type GeoCity = { name: string; population?: number | null };
/** Quantos resultados aparecem de cada vez na lista (o resto vem com "Ver mais"). */
const PAGE_SIZE = 30;
type SiteFilter = "all" | "no" | "yes";
type PhoneFilter = "all" | "yes" | "no";
type RatingFilter = "all" | "yes" | "no";
type ContactFilter = "all" | "phone" | "instagram" | "none";
type SortKey = "score" | "name" | "phone";
type SearchContext = { niche: string; city: string; state: string; country: string; radius: string };
const SORTS = [["score", "Maior score"], ["phone", "Telefone primeiro"], ["name", "Nome (A–Z)"]] as const;

const hasInstagram = (r: Lead) => Boolean(r.instagram?.trim());
const instagramUrl = (raw?: string) => {
  const v = raw?.trim();
  if (!v || /\s/.test(v)) return "";
  if (/^https?:\/\//i.test(v)) return v;
  const handle = v.replace(/^@/, "").replace(/^instagram\.com\//i, "").replace(/\/$/, "");
  return handle ? `https://instagram.com/${handle}` : "";
};
const hasRating = (r: Lead) => typeof r.rating === "number" || (typeof r.reviews === "number" && r.reviews > 0);
/** Dígitos do WhatsApp só se o número for válido/discável — campo
 * preenchido com lixo ou sem DDD não vira botão nem conta no filtro. */
const whatsappDigitsOf = (r: Lead, country?: string) => {
  if (isValidPhone(r.whatsapp, country) && isBrazilianMobile(r.whatsapp)) return waDigits(r.whatsapp);
  if (isValidPhone(r.phone, country) && isBrazilianMobile(r.phone)) return waDigits(r.phone);
  if (isValidPhone(r.whatsapp, country)) {
    const raw = r.whatsapp!.trim();
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 10) return raw.startsWith("+") && !digits.startsWith("55") ? digits : waDigits(r.whatsapp);
  }
  return "";
};
const externalUrl = (raw?: string) => raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : "";
const mapsUrl = (r: Lead) => r.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${r.address}`)}` : "";
/** Classificação exibida no card (faixas do redesign premium). */
const opportunityLabel = (score: number) => score >= 80 ? "Excelente oportunidade" : score >= 60 ? "Boa oportunidade" : score >= 40 ? "Oportunidade moderada" : "Lead frio";
const normalizeText = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** AURORA Online: empresa que já está online (Instagram, Linktree,
 * Facebook, diretório ou avaliação/listagem pública) mas sem site
 * próprio. Classificação compartilhada em lib/online-presence —
 * selo 🌐 só com evidência real; sem evidência a empresa aparece
 * marcada como presença não confirmada, nunca como "online". */
export type HunterMode = "hunter" | "online";
export { onlineReason };

/** Ícones minimalistas (traço fino, currentColor) das ações do lead. */
function LeadIcon({ name, className = "h-4 w-4" }: { name: string; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.4A8.5 8.5 0 1 1 21 11.5Z" />,
    phone: <path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />,
    camera: <><rect x="3" y="7" width="18" height="13" rx="3" /><circle cx="12" cy="13.5" r="3.5" /><path d="M8.5 7 10 4h4l1.5 3" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    pin: <><path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z" /><circle cx="12" cy="10" r="2.6" /></>,
    star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8L12 3Z" />,
    spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />,
    save: <><path d="M6 3h12v18l-6-4-6 4V3Z" /></>,
    site: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M6.5 6.5h.01M9.5 6.5h.01" /></>,
    copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
    eye: <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" /><circle cx="12" cy="12" r="3" /></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
    check: <path d="m4.5 12.5 5 5L19.5 7" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

/** Quadradinho de check pequeno e animado (filtros e seleção).
 *  O input de verdade fica sr-only com a classe peer logo antes dele,
 *  então o foco do teclado acende o anel aqui. */
function CheckSquare({ checked }: { checked: boolean }) {
  return (
    <span aria-hidden="true" className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border transition-all duration-200 ease-out peer-focus-visible:ring-2 peer-focus-visible:ring-cyan-300/70 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-black ${checked ? "scale-105 border-cyan-300 bg-gradient-to-br from-cyan-400 to-purple-500 shadow-[0_4px_14px_-4px_rgba(34,211,238,.9)]" : "border-zinc-500/70 bg-black/40 group-hover:border-cyan-300/60"}`}>
      <svg viewBox="0 0 12 12" className="h-[11px] w-[11px] text-white" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 6.5 4.8 9 10 3" pathLength={1} className="transition-[stroke-dashoffset] duration-300 ease-out" style={{ strokeDasharray: 1, strokeDashoffset: checked ? 0 : 1 }} />
      </svg>
    </span>
  );
}

/** Buscas salvas sem repetir o mesmo nicho+cidade+estado+país — fica a mais recente de cada. */
function dedupSearches(list: SearchRec[]): SearchRec[] {
  const seen = new Set<string>(); const out: SearchRec[] = [];
  for (const s of list) { const k = `${s.niche}|${s.city}|${s.state ?? ""}|${s.country ?? ""}`; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out.slice(0, 8);
}

export function HunterExperience({ mode = "hunter" }: { mode?: HunterMode }) {
  const online = mode === "online";
  const [niche, setNiche] = useState("Barbearia");
  const [country, setCountry] = useState("Brasil");
  const [countryCode, setCountryCode] = useState("BR");
  const [state, setState] = useState("CE");
  // undefined = ainda não escolheu estado; null = "Não sei"/texto livre.
  const [stateId, setStateId] = useState<number | null | undefined>(undefined);
  const [city, setCity] = useState("");
  const [radius, setRadius] = useState("15 km");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const isBrazil = country === "Brasil";
  const [results, setResults] = useState<HunterResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [unsupportedNiche, setUnsupportedNiche] = useState(false);
  const [trialPaywall, setTrialPaywall] = useState(false);
  const [savedSearches, setSavedSearches] = useState<SearchRec[]>([]);
  const [siteFilter, setSiteFilter] = useState<SiteFilter>(online ? "no" : "all");
  const [phoneFilter, setPhoneFilter] = useState<PhoneFilter>("yes");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [whatsappOnly, setWhatsappOnly] = useState(false);
  const [contactFilter, setContactFilter] = useState<ContactFilter>("all");
  const [minScore, setMinScore] = useState(0);
  const [sort, setSort] = useState<SortKey>("score");
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [creatingSite, setCreatingSite] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkSaving, setBulkSaving] = useState(false);
  const [searchContext, setSearchContext] = useState<SearchContext | null>(null);
  const [source, setSource] = useState("OpenStreetMap");
  const [sourceStatuses, setSourceStatuses] = useState<HunterSourceStatus[]>([]);
  const [approachLead, setApproachLead] = useState<Lead | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"lista" | HunterMapMode>("lista");
  const [mapCenter, setMapCenter] = useState<{ lat: number; lon: number } | null>(null);
  const [teleportSignal, setTeleportSignal] = useState(0);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ r: HunterResult; s: { score: number; label: string; reasons: string[] } } | null>(null);
  const router = useRouter();
  const t = useToastState();
  const place = [city.trim() || state, !isBrazil && country ? country : ""].filter(Boolean).join(", ");
  // Telefone só conta se for válido/discável no país da busca
  // (validPhoneOf): campo preenchido com lixo/sem DDD é "sem
  // telefone" para filtro, badge, ordenação e botão de copiar.
  const phoneCountry = searchContext?.country ?? country;
  const hasPhone = (r: Lead) => hasValidPhone(r, phoneCountry);
  const phoneOf = (r: Lead) => validPhoneOf(r, phoneCountry);
  const validWhatsapp = (r: Lead) => whatsappDigitsOf(r, phoneCountry);
  /** Abordável primeiro: WhatsApp+Instagram > WhatsApp > telefone+
   * Instagram > telefone > Instagram > sem contato. */
  const contactRank = (r: Lead) => {
    const wa = Boolean(validWhatsapp(r));
    const phone = hasPhone(r);
    if (wa && hasInstagram(r)) return 5;
    if (wa) return 4;
    if (phone && hasInstagram(r)) return 3;
    if (phone) return 2;
    if (hasInstagram(r)) return 1;
    return 0;
  };
  // No Brasil, cidade em lista fechada (mesma lista da página Grupos,
  // lib/groups.ts): capitais + principais cidades do estado escolhido.
  // Cidade vazia = "Não sei" — a busca usa o estado inteiro (contrato
  // da rota intacto: ela recebe uma string de cidade e geocodifica
  // cidade ou estado). Uma cidade salva antes (fora da lista) continua
  // aparecendo como opção, para a busca salva não perder o valor.
  // Fora do Brasil não há lista viável de cidades: campo de texto
  // livre, geocodificado pelo Nominatim (vazio = "Não sei", busca a
  // região inteira). O mesmo vale para o estado/província.
  // TODAS as cidades do estado (IBGE via /api/cities; CE = 184).
  // Enquanto carrega ou se o IBGE cair, usa as principais embutidas.
  const [allCities, setAllCities] = useState<string[]>([]);
  const [citiesSource, setCitiesSource] = useState<"ibge" | "fallback" | "">("");
  const [loadingCities, setLoadingCities] = useState(false);
  useEffect(() => {
    if (!isBrazil || !state) return;
    let alive = true;
    setLoadingCities(true);
    authedFetch(`/api/cities?uf=${state}`)
      .then(r => r.json())
      .then(d => {
        if (!alive) return;
        setAllCities(Array.isArray(d?.cities) ? d.cities : []);
        setCitiesSource(d?.source === "ibge" ? "ibge" : "fallback");
      })
      .catch(() => { if (alive) { setAllCities([]); setCitiesSource("fallback"); } })
      .finally(() => { if (alive) setLoadingCities(false); });
    return () => { alive = false; };
  }, [isBrazil, state]);

  // Mundo inteiro (base aberta dr5hn via /api/geo): todos os países,
  // estados/províncias do país e todas as cidades do estado. Brasil
  // continua no IBGE acima. Texto livre continua possível ("usar
  // texto digitado") para lugar fora da base.
  const [geoCountries, setGeoCountries] = useState<GeoCountry[]>([]);
  const [geoStates, setGeoStates] = useState<GeoState[]>([]);
  const [geoCities, setGeoCities] = useState<GeoCity[]>([]);
  const [geoSource, setGeoSource] = useState<"dr5hn" | "fallback" | "">("");
  const [loadingGeo, setLoadingGeo] = useState("");
  useEffect(() => {
    let alive = true;
    authedFetch("/api/geo?type=countries").then(r => r.json()).then(d => {
      if (!alive || !Array.isArray(d?.countries)) return;
      setGeoCountries(d.countries);
      setGeoSource(d?.source === "dr5hn" ? "dr5hn" : "fallback");
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  // Busca salva antiga só tem o nome do país: resolve o código.
  useEffect(() => {
    if (!geoCountries.length || !country) return;
    const hit = geoCountries.find(c => c.name === country || c.englishName === country);
    if (hit && hit.code !== countryCode) setCountryCode(hit.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoCountries, country]);
  useEffect(() => {
    if (isBrazil || !countryCode) { setGeoStates([]); return; }
    let alive = true;
    setLoadingGeo("states");
    authedFetch(`/api/geo?type=states&country=${countryCode}`).then(r => r.json()).then(d => {
      if (!alive) return;
      const list: GeoState[] = Array.isArray(d?.states) ? d.states : [];
      setGeoStates(list);
      setGeoSource(d?.source === "dr5hn" ? "dr5hn" : "fallback");
      // Estado vindo de busca salva (texto): casa com a lista pelo nome/código.
      if (state && stateId === undefined) {
        const hit = list.find(x => x.name === state || x.englishName === state || x.code === state);
        setStateId(hit ? hit.id : null);
      }
    }).catch(() => { if (alive) { setGeoStates([]); setGeoSource("fallback"); } })
      .finally(() => { if (alive) setLoadingGeo(g => g === "states" ? "" : g); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBrazil, countryCode]);
  useEffect(() => {
    if (isBrazil || !countryCode || stateId === undefined) { setGeoCities([]); return; }
    let alive = true;
    setLoadingGeo("cities");
    const q = stateId === null ? "" : `&stateId=${stateId}`;
    authedFetch(`/api/geo?type=cities&country=${countryCode}${q}`).then(r => r.json()).then(d => {
      if (!alive) return;
      setGeoCities(Array.isArray(d?.cities) ? d.cities : []);
      setGeoSource(d?.source === "dr5hn" ? "dr5hn" : "fallback");
    }).catch(() => { if (alive) { setGeoCities([]); setGeoSource("fallback"); } })
      .finally(() => { if (alive) setLoadingGeo(g => g === "cities" ? "" : g); });
    return () => { alive = false; };
  }, [isBrazil, countryCode, stateId]);

  const cityPickerOptions = useMemo<PickerOption[]>(() => {
    const popular = CITIES_BY_UF[state] ?? [];
    const all = allCities.length ? allCities : popular;
    const rest = all.filter(c => !popular.includes(c));
    const opts: PickerOption[] = [
      { value: "", label: "Não sei (todo o estado)", hint: "Buscar no estado inteiro" },
      ...popular.filter(c => all.includes(c)).map(c => ({ value: c, label: c, group: "Mais buscadas" })),
      ...rest.map(c => ({ value: c, label: c, group: `Todas as cidades de ${UF_NAMES[state] ?? state} (${all.length})` })),
    ];
    if (city && !opts.some(o => o.value === city)) opts.splice(1, 0, { value: city, label: city, group: "Cidade atual" });
    return opts;
  }, [state, city, allCities]);

  const nicheOptions = useMemo<PickerOption[]>(
    () => NICHE_GROUPS.flatMap(g => g.niches.map(n => ({ value: n, label: n, group: g.group }))), []);
  const countryOptions = useMemo<PickerOption[]>(() => {
    const popular = POPULAR_COUNTRY_CODES
      .map(code => geoCountries.find(c => c.code === code)).filter(Boolean) as GeoCountry[];
    const rest = geoCountries.filter(c => !POPULAR_COUNTRY_CODES.includes(c.code));
    const opt = (c: GeoCountry, group: string): PickerOption => ({
      value: c.code, label: c.name, group,
      hint: [c.englishName !== c.name ? c.englishName : "", c.capital ? `capital: ${c.capital}` : ""].filter(Boolean).join(" · ") || undefined,
    });
    return [
      { value: "", label: "Não sei" },
      ...popular.map(c => opt(c, "Mais buscados")),
      ...rest.map(c => opt(c, `Todos os países (${geoCountries.length})`)),
    ];
  }, [geoCountries]);
  const stateOptions = useMemo<PickerOption[]>(
    () => UFS.map(u => ({ value: u, label: `${u} — ${UF_NAMES[u]}` })), []);
  const worldStateOptions = useMemo<PickerOption[]>(() => [
    { value: "__none", label: "Não sei (país inteiro)", hint: "Buscar no país todo" },
    ...geoStates.map(x => ({
      value: String(x.id), label: x.name,
      hint: [x.code, x.type].filter(Boolean).join(" · ") || undefined,
      group: `Estados / províncias de ${country} (${geoStates.length})`,
    })),
  ], [geoStates, country]);
  const worldCityOptions = useMemo<PickerOption[]>(() => {
    const byPop = [...geoCities].filter(c => (c.population ?? 0) > 0)
      .sort((a, b) => (b.population ?? 0) - (a.population ?? 0)).slice(0, 10);
    const popNames = new Set(byPop.map(c => c.name));
    const opts: PickerOption[] = [
      { value: "", label: state ? "Não sei (estado inteiro)" : "Não sei (país inteiro)", hint: "Buscar na região toda" },
      ...byPop.map(c => ({ value: c.name, label: c.name, group: "Mais populosas" })),
      ...geoCities.filter(c => !popNames.has(c.name))
        .map(c => ({ value: c.name, label: c.name, group: `Todas as cidades (${geoCities.length})` })),
    ];
    if (city && !opts.some(o => o.value === city)) opts.splice(1, 0, { value: city, label: city, group: "Cidade atual" });
    return opts;
  }, [geoCities, city, state]);
  const radiusOptions = useMemo<PickerOption[]>(
    () => ["5 km", "15 km", "30 km", "50 km", "100 km"].map(o => ({ value: o, label: o })), []);

  // Resultados guardados na sessão: sair da tela e voltar (ou
  // recarregar) não perde a busca — crucial no teste (1 busca só).
  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(online ? "aurora-online-results-v2" : "aurora-hunter-results-v2");
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.results)) return;
      setResults(d.results);
      setSearched(true);
      if (d.searchContext) setSearchContext(d.searchContext);
      if (typeof d.source === "string") setSource(d.source);
      if (Array.isArray(d.sourceStatuses)) setSourceStatuses(d.sourceStatuses);
      if (Array.isArray(d.saved)) setSaved(d.saved);
      if (d.filters) {
        // Valor guardado fora da lista (build antiga) NÃO pode entrar:
        // phoneFilter desconhecido caía no ramo "sem telefone" do
        // filtro e mostrava só empresa sem contato, sem nenhum
        // checkbox marcado. E "Com telefone" volta SEMPRE marcado ao
        // reabrir a tela — desmarcar vale só na visita atual, nunca
        // ressuscita da sessão para a gravação seguinte.
        if (online) setSiteFilter("no"); else if (["all","yes","no"].includes(d.filters.siteFilter)) setSiteFilter(d.filters.siteFilter);
        setPhoneFilter("yes");
        if (["all","yes","no"].includes(d.filters.ratingFilter)) setRatingFilter(d.filters.ratingFilter);
        setWhatsappOnly(!!d.filters.whatsappOnly);
        if (["all","phone","instagram","none"].includes(d.filters.contactFilter)) setContactFilter(d.filters.contactFilter);
        setMinScore(Number(d.filters.minScore) || 0);
        if (["score","name","phone"].includes(d.filters.sort)) setSort(d.filters.sort);
      }
    } catch { /* sem resultados guardados: abre limpo */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!searched) return;
    try {
      window.sessionStorage.setItem(online ? "aurora-online-results-v2" : "aurora-hunter-results-v2", JSON.stringify({
        results, searchContext, source, sourceStatuses, saved,
        filters: { siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort },
      }));
    } catch { /* storage cheio: segue sem guardar */ }
  }, [results, searched, searchContext, source, sourceStatuses, saved, siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort]);
  // Buscas salvas: uma só fonte (recordSearch/listSearches em
  // lib/data.ts, chave viper_searches) — sem espelho local separado.
  useEffect(() => {
    (async () => {
      try { setSavedSearches(dedupSearches(await listSearches())); }
      catch { setSavedSearches([]); }
    })();
  }, []);

  async function search(override?: { niche: string; city: string; state: string; country?: string }) {
    const n = override?.niche ?? niche;
    const co = override ? (override.country ?? "Brasil") : country;
    const st = override?.state ?? state;
    const c = (override ? override.city : city).trim() || st;
    if (override) { setNiche(n); setCountry(co); setState(st); setStateId(undefined); setCity(override.city); }
    setSearching(true); setSearchError(null); setUnsupportedNiche(false); setVisibleCount(PAGE_SIZE);
    try {
      const params = new URLSearchParams({ niche: n, city: c, state: st, country: co, radius_km: String(parseInt(radius, 10) || 15), ...(online ? { mode: "online" } : {}) });
      const res = await authedFetch(`/api/hunter/search?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.code === TRIAL_EXHAUSTED_CODE) { setTrialPaywall(true); notifyTrialChanged(); }
        setSearchError(typeof data?.error === "string" && data.error ? data.error : "Não consegui buscar empresas agora. Tente de novo.");
        setUnsupportedNiche(!!data?.unsupported);
        setResults([]); setSearched(true); setSearching(false);
        return;
      }
      if (data?.trial) notifyTrialChanged();
      const r: HunterResult[] = Array.isArray(data?.results) ? data.results : [];
      setSource(typeof data?.source === "string" && data.source ? data.source : "OpenStreetMap");
      setSourceStatuses(Array.isArray(data?.sources) ? data.sources : []);
      try { await recordSearch(n, c, st, r.length, co); } catch (e) { t.show("A busca foi feita, mas não foi possível registrá-la na sua conta.", "error"); }
      // A busca já foi registrada por recordSearch() (chave única
      // viper_searches em lib/data.ts) — relê a lista salva da mesma fonte.
      try { setSavedSearches(dedupSearches(await listSearches())); } catch {}
      setResults(r); setSearched(true); if (data?.center && Number.isFinite(data.center.lat) && Number.isFinite(data.center.lon)) setMapCenter(data.center); if (typeof data?.note === "string" && data.note) t.show(data.note, r.length ? "info" : "error"); setSearchContext({ niche: n, city: c, state: st, country: co, radius: data?.searchRadiusKm ? `${data.searchRadiusKm} km` : radius }); clearResultFilters(); setSaved([]); setSelected(new Set()); setSelectMode(false); setSearching(false);
    } catch {
      setSearchError("Não consegui buscar empresas agora. Verifique sua conexão e tente de novo.");
      setResults([]); setSearched(true); setSearching(false);
    }
  }
  function clearResultFilters() {
    setSiteFilter(online ? "no" : "all"); setPhoneFilter("yes"); setRatingFilter("all");
    setWhatsappOnly(false); setContactFilter("all"); setMinScore(0); setSort("score"); setVisibleCount(PAGE_SIZE);
    setQuery(""); setOpenMenu(null);
  }

  async function save(r: Lead, s: { score: number; reasons: string[] }, quiet = false): Promise<"created" | "exists" | "error"> {
    setSaving(r.id);
    try {
      const res = await saveLead({ name: r.name, niche: r.niche, city: r.city, state: r.state, country: searchContext?.country || country || undefined, phone: phoneOf(r), whatsapp: validWhatsapp(r) ? phoneOf(r) : undefined, instagram: r.instagram, website: r.website, rating: r.rating ?? undefined, reviews: r.reviews ?? undefined, hasSite: hasOwnSite(r), score: s.score, scoreReasons: s.reasons, notes: [r.address ? `Endereço: ${r.address}` : "", r.email ? `Email: ${r.email}` : "", r.photoUrl ? `Foto: ${r.photoUrl}` : "", r.photoKind ? `FotoTipo: ${r.photoKind}` : "", r.source ? `Fonte: ${r.source}` : "", r.sourceUrl ? `Conferir: ${r.sourceUrl}` : ""].filter(Boolean).join("\n") || undefined });
      setSaved(current => current.includes(r.id) ? current : [...current, r.id]);
      if (!quiet) t.show(res === "exists" ? `${r.name} já estava nos seus leads.` : `Lead salvo: ${r.name}`, res === "exists" ? "info" : "success");
      return res;
    } catch {
      if (!quiet) t.show("Não foi possível salvar o lead. Tente de novo.", "error");
      return "error";
    } finally { setSaving(null); }
  }

  async function createSite(r: Lead, s: { score: number; reasons: string[] }) {
    if (creatingSite) return;
    setCreatingSite(r.id);
    try {
      const status = await save(r, s, true);
      if (status === "error") throw new Error("save");
      const leads = await listLeads();
      const lead = leads.find(l => l.name === r.name && l.niche === r.niche && l.city === r.city);
      if (!lead) throw new Error("not-found");
      router.push(`/studio?lead=${lead.id}`);
    } catch {
      t.show("Não consegui salvar o lead para abrir o Studio. Tente de novo.", "error");
      setCreatingSite(null);
    }
  }

  function toggleSelected(id: string) {
    setSelected(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function saveSelected() {
    if (!selected.size || bulkSaving) return;
    setBulkSaving(true);
    const chosen = scored.filter(({ r }) => selected.has(r.id));
    const seen = new Set<string>();
    let created = 0, existing = 0, errors = 0;
    for (const item of chosen) {
      const key = `${item.r.name}|${item.r.niche}|${item.r.city}`.toLowerCase();
      if (seen.has(key)) { existing++; continue; }
      seen.add(key);
      const status = await save(item.r, item.s, true);
      if (status === "created") created++;
      else if (status === "exists") existing++;
      else errors++;
    }
    setBulkSaving(false);
    if (created || existing) setSelected(new Set());
    const parts = [
      created ? `${created} ${created === 1 ? "lead salvo" : "leads salvos"}` : "",
      existing ? `${existing} já ${existing === 1 ? "estava" : "estavam"} na base` : "",
      errors ? `${errors} não ${errors === 1 ? "foi salvo" : "foram salvos"}` : "",
    ].filter(Boolean).join(" · ");
    t.show(parts || "Nada para salvar.", errors ? "error" : "success");
  }

  // O score e os motivos vêm da busca (servidor); leadScore só como
  // segurança, caso um resultado chegue sem eles.
  const scored = useMemo(() => results.map(r => ({
    r,
    s: typeof r.score === "number" && Array.isArray(r.reasons) && r.reasons.length
      ? { score: r.score, label: scoreLabel(r.score), reasons: r.reasons }
      : leadScore(r),
  })), [results]);
  const counts = useMemo(() => ({
    total: scored.length,
    noSite: scored.filter(({ r }) => !hasOwnSite(r)).length,
    onlineConfirmed: scored.filter(({ r }) => onlineReason(r) !== null).length,
    withSite: scored.filter(({ r }) => hasOwnSite(r)).length,
    withPhone: scored.filter(({ r }) => hasPhone(r)).length,
    noPhone: scored.filter(({ r }) => !hasPhone(r)).length,
    withRating: scored.filter(({ r }) => hasRating(r)).length,
    noRating: scored.filter(({ r }) => !hasRating(r)).length,
    withWhatsapp: scored.filter(({ r }) => Boolean(validWhatsapp(r))).length,
    withInstagram: scored.filter(({ r }) => hasInstagram(r)).length,
    contactable: scored.filter(({ r }) => hasPhone(r) || hasInstagram(r)).length,
    noContact: scored.filter(({ r }) => !hasPhone(r) && !hasInstagram(r)).length,
    excellent: scored.filter(({ s }) => s.score >= 80).length,
    average: scored.length ? Math.round(scored.reduce((sum, x) => sum + x.s.score, 0) / scored.length) : 0,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [scored, phoneCountry]);
  const rows = useMemo(() => scored.filter(({ r, s }) => {
    const q = normalizeText(query.trim());
    const qDigits = query.replace(/\D/g, "");
    const matchesQuery = !q || normalizeText([r.name, r.niche, r.city, r.state ?? "", r.address ?? "", r.instagram ?? ""].join(" ")).includes(q)
      || (qDigits.length >= 4 && `${r.phone ?? ""}${r.whatsapp ?? ""}`.replace(/\D/g, "").includes(qDigits));
    return matchesQuery && (!online || !hasOwnSite(r)) && (
    (siteFilter === "all" || (siteFilter === "no" ? !hasOwnSite(r) : hasOwnSite(r))) &&
    (phoneFilter === "all" || (phoneFilter === "yes" ? hasPhone(r) : !hasPhone(r))) &&
    (ratingFilter === "all" || (ratingFilter === "yes" ? hasRating(r) : !hasRating(r))) &&
    (!whatsappOnly || Boolean(validWhatsapp(r))) &&
    (contactFilter === "all" || (contactFilter === "phone" ? hasPhone(r) : contactFilter === "instagram" ? hasInstagram(r) : !hasPhone(r) && !hasInstagram(r))) &&
    s.score >= minScore);
  }).sort((a, b) => sort === "name"
    ? a.r.name.localeCompare(b.r.name, "pt-BR")
    // Abordável primeiro SEMPRE (score e telefone): a ordenação
    // antiga só por score desfazia a ordem do servidor e punha
    // empresa sem contato de score alto no topo da lista.
    : (online ? Number(onlineReason(b.r) !== null) - Number(onlineReason(a.r) !== null) : 0)
      || contactRank(b.r) - contactRank(a.r) || b.s.score - a.s.score || a.r.name.localeCompare(b.r.name, "pt-BR")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [scored, query, siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort, phoneCountry]);
  const visibleRows = rows.slice(0, visibleCount);
  // Foto sob demanda: card sem foto pede a foto real com prazo
  // próprio (a passada dentro da busca morria no prazo da rota e
  // o card ficava só no placeholder).
  //
  // Causa raiz corrigida em 2026-12-22: a versão anterior marcava
  // os 30 cards como "tentados" de uma vez e o cleanup do efeito
  // cancelava a fila na primeira foto que chegava (setResults
  // mudava `results`, efeito remontava) — os outros 26 nunca eram
  // pedidos. Agora é fila de verdade: só marca ao iniciar cada
  // empresa, prioriza os cards VISÍVEIS (filtro/ordenação atuais),
  // 3 por vez, e atualizar um card não cancela os demais.
  const photoTried = useRef<Set<string>>(new Set());
  const photoQueue = useRef<{ r: HunterResult; city: string }[]>([]);
  const photoActive = useRef(0);
  const photoMounted = useRef(true);
  useEffect(() => {
    photoMounted.current = true;
    return () => { photoMounted.current = false; };
  }, []);
  const pumpPhotoQueue = () => {
    while (photoActive.current < 3 && photoQueue.current.length) {
      const { r, city: queueCity } = photoQueue.current.shift()!;
      photoActive.current++;
      void (async () => {
        try {
          const q = new URLSearchParams({ name: r.name, niche: r.niche ?? "", city: r.city ?? queueCity, instagram: r.instagram ?? "", website: r.website ?? "", sourceUrl: r.sourceUrl ?? "" });
          const res = await authedFetch(`/api/hunter/photo?${q.toString()}`);
          const d = await res.json().catch(() => ({}));
          if (photoMounted.current && d?.photo?.url) {
            setResults((cur) => cur.map((x) => x.id === r.id && !x.photoUrl ? { ...x, photoUrl: d.photo.url, photoKind: d.photo.kind } : x));
          }
        } catch { /* placeholder segue */ }
        finally {
          photoActive.current--;
          pumpPhotoQueue();
        }
      })();
    }
  };
  // Chave estável dos visíveis sem foto: efeito só roda quando o
  // conjunto muda de verdade (nova busca, filtro, "ver mais").
  const visiblePhotoKey = visibleRows
    .filter(({ r }) => !r.photoUrl)
    .map(({ r }) => r.id)
    .join(",");
  useEffect(() => {
    if (!searched || searching || !visiblePhotoKey) return;
    for (const { r } of visibleRows) {
      if (r.photoUrl || photoTried.current.has(r.id)) continue;
      photoTried.current.add(r.id);
      photoQueue.current.push({ r, city: searchContext?.city ?? "" });
    }
    pumpPhotoQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visiblePhotoKey, searched, searching]);

  const activeFilterCount = [siteFilter !== (online ? "no" : "all"), phoneFilter !== "yes", ratingFilter !== "all", whatsappOnly, contactFilter !== "all", minScore > 0, Boolean(query.trim())].filter(Boolean).length;
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every(({ r }) => selected.has(r.id));

  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort]);

  const locationOf = (r: Lead) => [r.niche, [r.city, r.state].filter(Boolean).join("/"), searchContext?.country && searchContext.country !== "Brasil" ? searchContext.country : ""].filter(Boolean).join(" · ");

  /** Ações do card no layout em grade (foto de referência do Nicolas):
   * Salvar/Abordar, Criar site largo, Ligar/WhatsApp, Instagram/Email,
   * Website/Ver detalhes. Sem botão de copiar telefone: o contato é direto pelo WhatsApp. Botão sem dado real
   * fica desabilitado — nunca inventa telefone/email/site. */
  function resultActions(r: HunterResult, s: { score: number; label: string; reasons: string[] }) {
    const wa = validWhatsapp(r);
    const ig = instagramUrl(r.instagram);
    const isSaved = saved.includes(r.id);
    const phone = phoneOf(r);
    const email = r.email?.trim();
    const primary = "inline-flex min-h-[46px] min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-center text-[13px] font-bold leading-tight transition duration-150 hover:-translate-y-px hover:brightness-110 active:translate-y-0 active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:translate-y-0";
    const ghost = `${primary} border border-white/12 bg-white/[0.04] text-zinc-200`;
    const menuItem = "flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold text-zinc-100 transition hover:bg-white/[0.06] active:scale-[.99]";
    const menuOpen = openMenu === r.id;
    return (
      <div className="relative space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={`${primary} ${isSaved ? "border border-emerald-400/40 bg-emerald-500/10 text-emerald-200" : "border border-cyan-400/35 bg-cyan-500/[0.08] text-cyan-100"}`} disabled={isSaved || saving === r.id || bulkSaving} onClick={() => void save(r, s)}>
            <LeadIcon name={isSaved ? "check" : "save"} />{isSaved ? "Lead salvo" : saving === r.id ? "Salvando…" : "Salvar lead"}
          </button>
          <button type="button" className={`btn ${primary}`} onClick={() => setApproachLead(r)}><LeadIcon name="spark" />Abordar com IA</button>
        </div>
        <button type="button" className={`${primary} w-full border border-purple-400/45 bg-purple-500/[0.12] text-purple-100 hover:bg-purple-500/[0.2]`} disabled={creatingSite !== null || bulkSaving} onClick={() => void createSite(r, s)}>
          <LeadIcon name="site" />{creatingSite === r.id ? "Abrindo Studio…" : "Criar site para esta empresa"}
        </button>
        <div className="grid grid-cols-2 gap-2">
          {phone
            ? <a className={`${primary} border border-cyan-400/40 bg-cyan-500/[0.07] text-[#a5f3fc]`} href={`tel:+${waDigits(phone)}`}><LeadIcon name="phone" />Ligar</a>
            : <button type="button" disabled title="A fonte não informou telefone" className={ghost}><LeadIcon name="phone" />Ligar</button>}
          {wa
            ? <a className={`${primary} bg-gradient-to-br from-[#2ee06f] to-[#0e9f6e] text-white shadow-[0_8px_22px_-10px_rgba(37,211,102,.85)]`} href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer"><LeadIcon name="chat" />WhatsApp</a>
            : <button type="button" disabled title="Sem WhatsApp válido na fonte" className={ghost}><LeadIcon name="chat" />WhatsApp</button>}
          {ig
            ? <a className={`${primary} border border-pink-400/40 bg-pink-500/[0.08] text-pink-200`} href={ig} target="_blank" rel="noopener noreferrer"><LeadIcon name="camera" />Instagram</a>
            : <button type="button" disabled title="A fonte não informou Instagram" className={ghost}><LeadIcon name="camera" />Instagram</button>}
          {email
            ? <a className={`${primary} border border-amber-400/40 bg-amber-500/[0.08] text-amber-100`} href={`mailto:${email}?subject=${encodeURIComponent(`Prévia de site para ${r.name}`)}`}><LeadIcon name="mail" />Email</a>
            : <button type="button" disabled title="A fonte não informou email" className={ghost}><LeadIcon name="mail" />Email</button>}
          {r.website
            ? <a className={ghost} href={externalUrl(r.website)} target="_blank" rel="noopener noreferrer"><LeadIcon name="globe" />Website</a>
            : <button type="button" disabled title="Sem site identificado nas fontes" className={ghost}><LeadIcon name="globe" />Website</button>}
          <button type="button" className={`${primary} bg-gradient-to-br from-purple-500 to-violet-700 text-white shadow-[0_8px_22px_-10px_rgba(139,92,246,.9)]`} onClick={() => setDetail({ r, s })}><LeadIcon name="eye" />Ver detalhes</button>
        </div>
        {menuOpen && (
          <>
            <button type="button" aria-label="Fechar menu de ações" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpenMenu(null)} />
            <div className="absolute bottom-full right-0 z-40 mb-2 w-60 max-w-[calc(100vw-3rem)] rounded-2xl border border-white/12 bg-[#07142e] p-1.5 shadow-[0_24px_50px_-16px_rgba(0,0,0,.9)] animate-rise" role="menu" aria-label={`Mais ações de ${r.name}`}>
              <button type="button" className={menuItem} onClick={() => { setOpenMenu(null); setDetail({ r, s }); }}><LeadIcon name="eye" />Ver detalhes</button>
              {phone && <a className={menuItem} href={`tel:+${waDigits(phone)}`} onClick={() => setOpenMenu(null)}><LeadIcon name="phone" />Ligar</a>}
              {email && <a className={menuItem} href={`mailto:${email}`} onClick={() => setOpenMenu(null)}><LeadIcon name="mail" />Enviar email</a>}
              {ig && <a className={menuItem} href={ig} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="camera" />Abrir Instagram</a>}
              {r.website && <a className={menuItem} href={externalUrl(r.website)} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="globe" />Ver site atual</a>}
              {r.address && <a className={menuItem} href={mapsUrl(r)} target="_blank" rel="noopener noreferrer" onClick={() => setOpenMenu(null)}><LeadIcon name="pin" />Abrir localização</a>}
            </div>
          </>
        )}
      </div>
    );
  }

  /** Etiquetas + linhas de informação do card (só o que a fonte informou). */
  function resultFacts(r: Lead) {
    const phone = phoneOf(r);
    const ig = instagramUrl(r.instagram);
    const row = "flex min-w-0 items-center gap-2.5 text-[13.5px] leading-snug";
    const iconBox = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-cyan-300";
    return (
      <>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {online && onlineReason(r)
            ? <span className="badge border border-cyan-400/40 bg-gradient-to-r from-cyan-400/18 to-purple-500/18 font-bold text-cyan-100">🌐 {onlineReason(r)}</span>
            : online
              ? <span className="badge badge-amber">Sem site · presença online não confirmada</span>
              : <span className={`badge ${hasOwnSite(r) ? "badge-gray" : "badge-green"}`}>{hasOwnSite(r) ? "Site identificado" : "Sem site"}</span>}
          {hasPhone(r) && <span className="badge badge-green">Com telefone</span>}
          {validWhatsapp(r) && <span className="badge badge-green">WhatsApp disponível</span>}
          {hasInstagram(r) && <span className="badge badge-gray">Com Instagram</span>}
          {!hasPhone(r) && !hasInstagram(r) && <span className="badge badge-amber">Sem contato</span>}
        </div>
        <div className="mt-3.5 space-y-2 border-t border-white/[0.06] pt-3.5">
          {phone && (
            <p className={row}>
              <span className={iconBox}><LeadIcon name="phone" className="h-3.5 w-3.5" /></span>
              <a href={`tel:+${waDigits(phone)}`} className="min-w-0 truncate font-extrabold tabular-nums tracking-tight text-white hover:text-cyan-200">{phone}</a>
            </p>
          )}
          {r.instagram && (
            <p className={row}>
              <span className={`${iconBox} text-pink-300`}><LeadIcon name="camera" className="h-3.5 w-3.5" /></span>
              {ig
                ? <a className="min-w-0 truncate font-semibold text-pink-100 underline-offset-2 hover:underline" href={ig} target="_blank" rel="noopener noreferrer">{r.instagram}</a>
                : <span className="min-w-0 truncate font-semibold text-pink-100">{r.instagram}</span>}
            </p>
          )}
          {r.email && (
            <p className={row}>
              <span className={`${iconBox} text-amber-300`}><LeadIcon name="mail" className="h-3.5 w-3.5" /></span>
              <a className="min-w-0 truncate font-semibold text-amber-100 underline-offset-2 hover:underline" href={`mailto:${r.email}`}>{r.email}</a>
            </p>
          )}
          {r.website && (
            <p className={row}>
              <span className={iconBox}><LeadIcon name="globe" className="h-3.5 w-3.5" /></span>
              <a className="min-w-0 truncate font-medium text-zinc-300 underline-offset-2 hover:text-cyan-200 hover:underline" href={externalUrl(r.website)} target="_blank" rel="noopener noreferrer">{r.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</a>
            </p>
          )}
          {typeof r.rating === "number" && (
            <p className={row}>
              <span className={`${iconBox} text-amber-300`}><LeadIcon name="star" className="h-3.5 w-3.5" /></span>
              <span className="font-semibold text-zinc-200">{r.rating.toFixed(1)}{typeof r.reviews === "number" && r.reviews > 0 ? <span className="font-normal text-zinc-400"> · {r.reviews} avaliações</span> : null}</span>
            </p>
          )}
          {r.address && (
            <p className={`${row} items-start`}>
              <span className={`${iconBox} mt-0.5`}><LeadIcon name="pin" className="h-3.5 w-3.5" /></span>
              <a className="min-w-0 break-words font-medium text-zinc-400 underline-offset-2 hover:text-cyan-200 hover:underline" href={mapsUrl(r)} target="_blank" rel="noopener noreferrer">{r.address}</a>
            </p>
          )}
          {!phone && !r.instagram && !r.email && !r.website && !r.address && typeof r.rating !== "number" && (
            <p className="text-[13px] text-zinc-500">A fonte não informou contato desta empresa.</p>
          )}
        </div>
      </>
    );
  }

  /** Descrição curta do card — só fatos reais da fonte, sem inventar. */
  function resultDescription(r: Lead) {
    const parts: string[] = [];
    parts.push(hasOwnSite(r) ? "Site identificado nas fontes" : online && onlineReason(r) === null ? "Sem site próprio encontrado, presença online não confirmada" : "Não tem site próprio");
    if (validWhatsapp(r)) parts.push("telefone com cara de WhatsApp");
    else if (hasPhone(r)) parts.push("telefone na fonte");
    if (typeof r.reviews === "number" && r.reviews > 0) parts.push(`${r.reviews} avaliações`);
    if (typeof r.rating === "number") parts.push(`bem avaliado: nota ${r.rating.toFixed(1).replace(".", ",")}`);
    if (hasInstagram(r)) parts.push("Instagram ativo");
    return parts.join(", ") + ".";
  }

  /** Painel de detalhes: lateral no desktop, folha inferior no celular. */
  function detailPanel() {
    if (!detail) return null;
    const { r, s } = detail;
    const phone = phoneOf(r);
    const ig = instagramUrl(r.instagram);
    const fact = (label: string, value: React.ReactNode) => (
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
        <span className="block text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
        <span className="mt-0.5 block break-words text-sm font-semibold text-zinc-100">{value}</span>
      </div>
    );
    return (
      <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={`Detalhes de ${r.name}`}>
        <button type="button" aria-label="Fechar detalhes" className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={() => setDetail(null)} />
        <aside className="lead-modal-panel absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-3xl border border-white/12 bg-[#050f26] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-24px_60px_-20px_rgba(0,0,0,.95)] sm:inset-x-auto sm:right-0 sm:top-0 sm:h-full sm:max-h-none sm:w-[420px] sm:max-w-[92vw] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <ScoreRing score={s.score} size={68} />
              <div className="min-w-0">
                <h3 className="break-words text-lg font-extrabold leading-tight tracking-tight text-white">{r.name}</h3>
                <p className="mt-0.5 break-words text-[13px] text-zinc-400">{locationOf(r)}</p>
                <div className="mt-1.5"><ScoreBadge score={s.score} label={opportunityLabel(s.score)} /></div>
              </div>
            </div>
            <button type="button" aria-label="Fechar" onClick={() => setDetail(null)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/12 bg-white/[0.04] text-lg text-zinc-200 transition hover:bg-white/[0.09] active:scale-95">✕</button>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, s.score))}%`, background: scoreColor(s.score) }} />
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">Lead Score {s.score} de 100 · {opportunityLabel(s.score)}</p>
          {resultFacts(r)}
          <div className="mt-4 grid grid-cols-1 gap-2">
            {phone && fact("Telefone / WhatsApp", phone)}
            {r.instagram && fact("Instagram", ig ? <a className="underline-offset-2 hover:underline" href={ig} target="_blank" rel="noopener noreferrer">{r.instagram}</a> : r.instagram)}
            {r.email && fact("Email", <a className="break-all underline-offset-2 hover:underline" href={`mailto:${r.email}`}>{r.email}</a>)}
            {r.website && fact("Site", <a className="break-all underline-offset-2 hover:underline" href={externalUrl(r.website)} target="_blank" rel="noopener noreferrer">{r.website}</a>)}
            {r.address && fact("Endereço", <a className="underline-offset-2 hover:underline" href={mapsUrl(r)} target="_blank" rel="noopener noreferrer">{r.address}</a>)}
            {typeof r.rating === "number" && fact("Avaliação", `${r.rating.toFixed(1)}${typeof r.reviews === "number" && r.reviews > 0 ? ` · ${r.reviews} avaliações` : ""}`)}
            {r.source && fact("Fonte", r.sourceUrl ? <a className="underline-offset-2 hover:underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{r.source} · conferir ↗</a> : r.source)}
          </div>
          <div className="mt-5">{resultActions(r, s)}</div>
          <p className="hint mt-4">Telefone, site e avaliação só aparecem quando a fonte informa — confirme antes de ligar.</p>
        </aside>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 page-enter">
      {online
        ? <PageHeader eyebrow="AURORA Online · Prospecção" title="AURORA Online" description="Empresas sem site próprio, com quem já está online primeiro — Instagram, Linktree, Facebook ou avaliação pública, selo 🌐 com o motivo. Se a região tiver poucas confirmadas, as demais sem site aparecem marcadas como presença não confirmada." />
        : <PageHeader eyebrow="AURORA Hunter · Prospecção" title="AURORA Hunter" description="Encontre empresas reais, veja quem tem mais chance de virar cliente e salve os melhores leads. Telefone, site e avaliação só aparecem quando a fonte informa — confirme antes de ligar." />}
      <TrialBanner />

      <section className="card card-premium p-4 sm:p-6 fade-up" aria-label="Filtros da busca">
          <div className="flex items-start gap-3 mb-4 sm:mb-5">
            <span className="icon-chip shrink-0" aria-hidden="true">⌕</span>
            <div className="min-w-0">
              <h2 className="section-title">1 · Buscar</h2>
              <p className="hint mt-0.5">Escolha o nicho e a região e toque em Buscar empresas. Os resultados aparecem na seção 2, logo abaixo.</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
            <div className="sm:col-span-2 md:col-span-1"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Nicho</span>
              <Picker value={niche} onChange={setNiche} options={nicheOptions} searchPlaceholder="Buscar nicho…" ariaLabel="Nicho" />
            </div>
            <div><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">País</span><Picker value={countryCode} onChange={code => { const hit = geoCountries.find(c => c.code === code); setCountryCode(code); setCountry(hit?.name ?? ""); setCity(""); setStateId(undefined); setState(code === "BR" ? "CE" : ""); }} options={countryOptions} placeholder="Não sei" searchPlaceholder="Buscar país…" ariaLabel="País" footer={geoCountries.length ? `${geoCountries.length} países · base mundial aberta` : "Carregando países…"} /></div>
            <div><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Estado{isBrazil ? "" : " / província"}</span>{isBrazil ? (
              <Picker value={state} onChange={v => { setState(v); setCity(""); }} options={stateOptions} searchPlaceholder="Buscar estado…" ariaLabel="Estado" />
            ) : (
              <Picker
                value={stateId === undefined ? "__unset" : stateId === null ? (state ? state : "__none") : String(stateId)}
                onChange={v => {
                  setCity("");
                  if (v === "__none") { setState(""); setStateId(null); return; }
                  const hit = geoStates.find(x => String(x.id) === v);
                  if (hit) { setState(hit.name); setStateId(hit.id); }
                  else { setState(v); setStateId(null); }
                }}
                options={worldStateOptions}
                placeholder={loadingGeo === "states" ? "Carregando…" : "Escolha o estado / província"}
                searchPlaceholder="Buscar estado / província…"
                ariaLabel="Estado ou província"
                allowCustom
                footer={loadingGeo === "states" ? "Carregando estados…" : geoStates.length ? `${geoStates.length} estados/divisões de ${country}` : geoSource === "fallback" ? "Base mundial indisponível — digite o estado" : "Sem divisões na base — digite o estado"}
              />
            )}</div>
            <div><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Cidade</span>{isBrazil ? (
              <Picker
                value={city}
                onChange={setCity}
                options={cityPickerOptions}
                placeholder="Não sei (todo o estado)"
                searchPlaceholder="Buscar cidade…"
                ariaLabel="Cidade"
                footer={loadingCities ? "Carregando todas as cidades…" : citiesSource === "ibge" ? `${allCities.length} cidades de ${UF_NAMES[state] ?? state} · fonte IBGE` : "Mostrando as principais cidades (IBGE indisponível agora)"}
              />
            ) : (
              <Picker
                value={city}
                onChange={setCity}
                options={worldCityOptions}
                placeholder={stateId === undefined ? "Escolha o estado primeiro" : loadingGeo === "cities" ? "Carregando cidades…" : "Não sei (região inteira)"}
                searchPlaceholder="Buscar cidade…"
                ariaLabel="Cidade"
                allowCustom
                footer={stateId === undefined ? "Escolha o estado/província (ou Não sei) para listar as cidades" : loadingGeo === "cities" ? "Carregando todas as cidades…" : geoCities.length ? `${geoCities.length} cidades${state ? ` de ${state}` : ` de ${country}`} · base mundial aberta` : geoSource === "fallback" ? "Mostrando principais cidades (base mundial indisponível)" : "Nenhuma cidade na base — digite o nome"}
              />
            )}</div>
            <div><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Raio</span><Picker value={radius} onChange={setRadius} options={radiusOptions} searchable={false} ariaLabel="Raio" /></div>
          </div>
          <fieldset className="mt-4 rounded-2xl border border-white/[0.08] bg-black/25 px-3 py-2.5 sm:px-3.5 sm:py-3">
            <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Filtrar empresas</legend>
            <div className={`grid ${online ? "grid-cols-2" : "grid-cols-3"} gap-1.5 sm:gap-3`}>
              {([
                { label: "Telefone", value: phoneFilter, set: setPhoneFilter, yes: "Com telefone", no: "Sem telefone" },
                { label: "Avaliação", value: ratingFilter, set: setRatingFilter, yes: "Com avaliação", no: "Sem avaliação" },
                ...(online ? [] : [{ label: "Site", value: siteFilter, set: setSiteFilter, yes: "Com site", no: "Sem site" }]),
              ] as const).map(group => (
                <div key={group.label} className="min-w-0">
                  <p className="mb-1 truncate px-1.5 text-[11px] font-bold uppercase tracking-wide text-zinc-400">{group.label}</p>
                  <div className="space-y-0.5">
                  {(["yes", "no"] as const).map(opt => {
                    const checked = group.value === opt;
                    return (
                      <label key={opt} className={`group flex min-h-[38px] cursor-pointer select-none items-center gap-1.5 rounded-lg px-1.5 py-1 text-[13px] font-semibold leading-none transition-all duration-150 active:scale-[.98] sm:gap-2 sm:px-2 ${checked ? "bg-cyan-500/[0.10] text-white" : "text-zinc-300 hover:bg-white/[0.04]"}`}>
                        <input type="checkbox" className="peer sr-only" checked={checked} aria-label={opt === "yes" ? group.yes : group.no}
                          onChange={() => group.set(checked ? "all" : opt)} />
                        <CheckSquare checked={checked} />
                        <span className="min-w-0 truncate">{opt === "yes" ? "Com" : "Sem"}</span>
                      </label>
                    );
                  })}
                  </div>
                </div>
              ))}
            </div>
            <p className="hint mt-2">{online
              ? <>Empresa <b className="text-[#a5f3fc]">sem site próprio</b>, online confirmada primeiro, com telefone por padrão. Desmarque o telefone para ver também quem só tem Instagram.</>
              : <>Por padrão só aparecem empresas <b className="text-[#a5f3fc]">com telefone</b>. Desmarque para ver todas.</>}</p>
          </fieldset>
          <div className="mt-5">
            <button className="btn btn-shine anim-glow w-full whitespace-nowrap px-7 max-sm:min-h-[52px] max-sm:text-base sm:w-auto" onClick={() => search()} disabled={searching}>{searching ? "Buscando…" : "Buscar empresas"}</button>
          </div>
        </section>


      <div className="card fade-up p-3 sm:p-4" aria-label="Como ver as empresas">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 basis-full gap-1.5 rounded-2xl border border-white/[0.08] bg-black/30 p-1.5 sm:basis-auto" role="tablist" aria-label="Lista, Mapa Mundi ou Radar">
            {([["lista", "Lista"], ["mundi", "Mapa Mundi"], ["radar", "Radar"]] as const).map(([v, label]) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
                className={`min-h-[46px] flex-1 whitespace-nowrap rounded-xl px-3 text-sm font-extrabold transition active:scale-[.97] ${view === v ? "bg-gradient-to-br from-cyan-400 to-purple-600 text-white shadow-[0_10px_26px_-10px_rgba(34,211,238,.9)]" : "text-zinc-300 hover:bg-white/[0.06]"}`}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" disabled={!city.trim() && !state}
            onClick={() => { if (view === "lista") setView("mundi"); setTeleportSignal(s => s + 1); }}
            className="min-h-[52px] flex-1 basis-full whitespace-nowrap rounded-2xl border border-purple-400/50 bg-purple-500/[0.14] px-4 text-sm font-extrabold text-purple-100 transition hover:bg-purple-500/[0.22] active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none sm:basis-auto">
            Teleportar pra {city.trim() || state || "cidade escolhida"}
          </button>
        </div>
        <p className="hint mt-2.5">
          {view === "mundi" && <>Mapa Mundi: dê zoom no mundo e veja cada empresa como um ponto {nicheEmoji(searchContext?.niche ?? niche)} do nicho. Toque num pin pra ver a empresa.</>}
          {view === "radar" && <>Radar: o mundo inteiro de uma vez, com os pins pulsando. Nicho, cidade, estado e país continuam nos filtros acima.</>}
          {view === "lista" && <>Lista de sempre — ou abra o <b className="text-[#a5f3fc]">Mapa Mundi</b> / <b className="text-[#a5f3fc]">Radar</b> pra ver as empresas no mapa e teleportar pra cidade.</>}
        </p>
      </div>
      {view !== "lista" && (
        <HunterMap
          mode={view}
          pins={rows}
          niche={searchContext?.niche ?? niche}
          placeQuery={[city.trim(), isBrazil ? UF_NAMES[state] ?? state : state, country].filter(Boolean).join(", ")}
          center={mapCenter}
          teleportSignal={teleportSignal}
          onSelect={({ r, s }) => setDetail({ r: r as HunterResult, s: { score: s.score, label: scoreLabel(s.score), reasons: (r as HunterResult).reasons ?? [] } })}
        />
      )}

      {searching && (
        <div className="space-y-3 fade-up" role="status" aria-label="Buscando empresas">
          <div className="flex items-center gap-2 px-1">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" aria-hidden="true" />
            <span className="text-sm text-zinc-400">Buscando empresas em {place}…</span>
          </div>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="card overflow-hidden">
              <div className="skeleton h-40 w-full !rounded-none sm:h-44" />
              <div className="space-y-3 p-4 sm:p-5">
                <div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-1/2" />
                <div className="skeleton h-11 w-full" /><div className="skeleton h-11 w-full" />
              </div>
            </div>
          ))}
          </div>
        </div>
      )}

      {!searched ? (
        <div className="fade-up-1">
          <EmptyState title="Faça a sua primeira busca" description="Os resultados aparecem aqui com Lead Score de 0 a 100, telefone e WhatsApp para o contato." />
        </div>
      ) : searchError ? (
        <div className="fade-up-1">
          <ErrorBox message={searchError} onRetry={() => search()} />
          {unsupportedNiche && <p className="hint text-center mt-3">Esse nicho ainda não tem cobertura no mapa — escolha outro nicho na lista acima.</p>}
        </div>
      ) : (<>
        {rows.length === 0 && results.length === 0 && <EmptyState title="Nenhuma empresa encontrada" description={`Nenhuma empresa de ${searchContext?.niche ?? niche} foi encontrada num raio de ${searchContext?.radius ?? radius} de ${place}. Tente um raio maior, outra cidade ou outro nicho.`} action={<button type="button" className="btn-ghost min-h-[44px]" onClick={() => search()}>Buscar de novo</button>} />}
        {rows.length === 0 && results.length > 0 && online && counts.noSite === 0
          ? <EmptyState title="Todas já têm site próprio nessa busca" description="As empresas encontradas já têm site próprio nas fontes. Tente outro nicho, raio maior ou outra cidade." action={<button type="button" className="btn min-h-[44px]" onClick={() => search()}>Buscar de novo</button>} />
          : rows.length === 0 && results.length > 0 && (phoneFilter === "yes" && counts.withPhone === 0
          ? <EmptyState title="Nenhuma com telefone nessa busca" description={`Foram ${counts.total} ${counts.total === 1 ? "empresa encontrada" : "empresas encontradas"}, mas nenhuma com telefone válido nas fontes. Tente um raio maior ou outra cidade — ou desmarque "Com telefone" para ver todas mesmo assim.`} action={<button type="button" className="btn min-h-[44px]" onClick={() => setPhoneFilter("all")}>Ver todas mesmo assim</button>} />
          : <EmptyState title="Nenhuma empresa com esses filtros" description="Troque uma opção acima ou limpe os filtros para ver a busca inteira." action={<button type="button" className="btn min-h-[44px]" onClick={clearResultFilters}>Limpar filtros</button>} />)}

        {results.length > 0 && (
          <div className="card fade-up p-3 sm:p-4" aria-label="Pesquisar e ordenar resultados">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-full sm:basis-56">
                <label className="relative block">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"><LeadIcon name="search" className="h-4 w-4" /></span>
                  <input
                    type="search"
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Pesquisar nos resultados…"
                    aria-label="Pesquisar nos resultados"
                    className="input min-h-[46px] w-full !pl-10 text-sm"
                  />
                </label>
              </div>
              <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Ordenar resultados" className="min-h-[46px] w-auto min-w-0 flex-1 basis-32 rounded-xl px-3 text-sm font-semibold sm:flex-none sm:basis-auto">
                {SORTS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
              <select value={minScore} onChange={e => setMinScore(Number(e.target.value))} aria-label="Score mínimo" className="min-h-[46px] w-auto min-w-0 flex-1 basis-32 rounded-xl px-3 text-sm font-semibold sm:flex-none sm:basis-auto">
                <option value={0}>Score: todos</option>
                <option value={40}>Score 40+</option>
                <option value={60}>Score 60+</option>
                <option value={80}>Score 80+</option>
              </select>
              <button
                type="button"
                aria-pressed={whatsappOnly}
                onClick={() => setWhatsappOnly(v => !v)}
                className={`min-h-[46px] min-w-0 flex-1 basis-28 whitespace-nowrap rounded-xl border px-3 text-sm font-bold transition active:scale-[.97] sm:flex-none sm:basis-auto ${whatsappOnly ? "border-emerald-400/60 bg-emerald-500/15 text-emerald-200" : "border-white/12 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]"}`}
              >
                Só WhatsApp
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5">
              <p className="text-[13px] text-zinc-400">
                {online
                  ? <><b className="text-emerald-300">{counts.onlineConfirmed} online confirmada{counts.onlineConfirmed === 1 ? "" : "s"} sem site</b> · {counts.noSite} sem site próprio de {counts.total} {counts.total === 1 ? "encontrada" : "encontradas"}</>
                  : <><b className="text-emerald-300">{counts.withPhone} com telefone</b> de {counts.total} {counts.total === 1 ? "encontrada" : "encontradas"}</>}
                <> · mostrando <b className="text-white">{rows.length}</b></>
                {searchContext ? <> · {searchContext.niche} em {searchContext.city}{searchContext.state && searchContext.city !== searchContext.state ? `/${searchContext.state}` : ""}</> : null}
                {phoneFilter === "yes" ? <> · só com telefone</> : phoneFilter === "no" ? <> · só sem telefone</> : null}
              </p>
              <label className="flex min-h-[36px] cursor-pointer select-none items-center gap-2 text-[13px] font-semibold text-zinc-300">
                <input type="checkbox" className="h-4.5 w-4.5 h-[18px] w-[18px] accent-cyan-400" checked={allVisibleSelected}
                  onChange={() => setSelected(allVisibleSelected ? new Set() : new Set(visibleRows.map(({ r }) => r.id)))}
                  aria-label="Selecionar todas as empresas visíveis" />
                Selecionar todos · {selected.size} selecionado{selected.size === 1 ? "" : "s"}
              </label>
              {selected.size > 0 && (
                <button type="button" disabled={bulkSaving} onClick={() => void saveSelected()}
                  className="min-h-[36px] rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 px-3 text-[13px] font-bold text-white transition active:scale-95 disabled:opacity-60">
                  {bulkSaving ? "Salvando…" : `Salvar selecionados (${selected.size})`}
                </button>
              )}
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearResultFilters} className="min-h-[36px] text-[13px] font-bold text-cyan-300 underline-offset-2 transition hover:underline active:scale-95">
                  Limpar filtros ({activeFilterCount})
                </button>
              )}
            </div>
          </div>
        )}

        <section className="grid items-stretch gap-4 sm:gap-5 lg:grid-cols-2" aria-label="Resultados da busca">
          {visibleRows.map(({ r, s }, i) => (
            <article
              key={r.id}
              className={`card group relative flex flex-col overflow-hidden animate-rise hover-lift ${selected.has(r.id) ? "border-cyan-400/60 shadow-[0_0_32px_-12px_rgba(34,211,238,.65)]" : ""}`}
              style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
            >
              <LeadMedia name={r.name} niche={r.niche} photoUrl={r.photoUrl} photoKind={r.photoKind}>
                <label className="absolute left-3 top-3 grid h-10 w-10 cursor-pointer place-items-center rounded-xl border border-white/25 bg-black/45 backdrop-blur-sm transition hover:bg-black/65" aria-label={`Selecionar ${r.name}`}>
                  <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSelected(r.id)} className="h-5 w-5 accent-cyan-400" />
                </label>
                {saved.includes(r.id) && (
                  <span className="badge badge-green absolute left-16 top-4 shadow-lg">✓ Nos leads</span>
                )}
                <button
                  type="button"
                  aria-label={`Mais ações de ${r.name}`}
                  aria-haspopup="menu"
                  aria-expanded={openMenu === r.id}
                  onClick={() => setOpenMenu(openMenu === r.id ? null : r.id)}
                  className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-xl border border-white/25 bg-black/45 text-lg leading-none text-white backdrop-blur-sm transition hover:bg-black/65 active:scale-95"
                >
                  <span aria-hidden="true" className="-mt-2 tracking-[2px]">…</span>
                </button>
                <button type="button" onClick={() => setDetail({ r, s })} aria-label={`Ver detalhes de ${r.name} — score ${s.score}`}
                  className="absolute bottom-3 right-3 rounded-full bg-black/55 p-1 backdrop-blur-sm transition hover:scale-[1.05] active:scale-95">
                  <ScoreRing score={s.score} size={58} />
                </button>
              </LeadMedia>
              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <button type="button" onClick={() => setDetail({ r, s })} className="text-left">
                  <h3 className="break-words text-[17px] font-extrabold leading-snug tracking-tight text-white transition group-hover:text-cyan-50">{r.name}</h3>
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {typeof r.rating === "number" && r.rating >= 4.5 && (
                    <span className="badge border border-emerald-400/40 bg-emerald-500/15 font-bold text-emerald-200">★ Excelente, {r.rating.toFixed(1).replace(".", ",")}{typeof r.reviews === "number" && r.reviews > 0 ? ` (${r.reviews} avaliações)` : ""}</span>
                  )}
                  {s.score >= 80 && <span className="badge border border-rose-400/40 bg-rose-500/15 font-bold text-rose-200">🔥 Lead quente</span>}
                  <ScoreBadge score={s.score} label={opportunityLabel(s.score)} />
                  {online && onlineReason(r)
                    ? <span className="badge border border-cyan-400/40 bg-gradient-to-r from-cyan-400/18 to-purple-500/18 font-bold text-cyan-100">🌐 {onlineReason(r)}</span>
                    : online
                      ? <span className="badge badge-amber">Sem site · presença online não confirmada</span>
                      : <span className={`badge ${hasOwnSite(r) ? "badge-gray" : "badge-green"}`}>{hasOwnSite(r) ? "Site identificado" : "Sem site"}</span>}
                </div>
                <p className="mt-2.5 text-[13.5px] leading-relaxed text-zinc-400">{resultDescription(r)}</p>
                <p className="mt-2 text-[13px] font-bold text-zinc-300">{r.niche}</p>
                {r.address ? (
                  <p className="mt-1 flex items-start gap-1.5 text-[13px] leading-snug text-zinc-400">
                    <LeadIcon name="pin" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    <a className="min-w-0 break-words underline-offset-2 hover:text-cyan-200 hover:underline" href={mapsUrl(r)} target="_blank" rel="noopener noreferrer">{r.address}</a>
                  </p>
                ) : (
                  <p className="mt-1 flex items-start gap-1.5 text-[13px] leading-snug text-zinc-500">
                    <LeadIcon name="pin" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-300/60" />
                    <span>{locationOf(r)}</span>
                  </p>
                )}
                <div className="mt-auto pt-4">{resultActions(r, s)}</div>
              </div>
              <span className="absolute inset-x-0 top-0 h-[3px] opacity-90" style={{ background: `linear-gradient(90deg, ${scoreColor(s.score)}, transparent 130%)` }} aria-hidden="true" />
            </article>
          ))}
        </section>

        {rows.length > visibleCount && (
          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="hint">Mostrando {visibleCount} de {rows.length} empresas com os filtros atuais</p>
            <button type="button" className="btn-ghost min-h-[48px] w-full whitespace-nowrap px-5 transition active:scale-[.98] sm:w-auto" onClick={() => setVisibleCount(v => v + PAGE_SIZE)}>Ver mais empresas ({rows.length - visibleCount} restantes)</button>
          </div>
        )}
      </>)}
      {detailPanel()}
      {trialPaywall && <TrialPaywallModal kind="search" onClose={() => setTrialPaywall(false)} />}
      {approachLead && (
        <ApproachPanel
          lead={approachLead}
          onClose={() => setApproachLead(null)}
          notify={(msg, kind) => t.show(msg, kind)}
        />
      )}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}


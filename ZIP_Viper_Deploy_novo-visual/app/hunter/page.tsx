"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Radar from "../../components/Radar";
import ScoreRing, { scoreColor } from "../../components/ui/ScoreRing";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import Picker, { type PickerOption } from "../../components/ui/Picker";
import { NICHE_GROUPS } from "../../lib/niches";
import { CITIES_BY_UF } from "../../lib/groups";
import { leadScore, scoreLabel, waDigits, type Lead } from "../../lib/score";
import { listLeads, listSearches, recordSearch, saveLead, type SearchRec } from "../../lib/data";
import { isBrazilianMobile } from "../../lib/osm-search";
import { authedFetch } from "../../lib/authed-fetch";
import TrialBanner, { TrialPaywallModal } from "../../components/TrialBanner";
import ApproachPanel from "../../components/ApproachPanel";
import { notifyTrialChanged, TRIAL_EXHAUSTED_CODE } from "../../lib/trial-shared";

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
const POPULAR_NICHES = ["Barbearia", "Restaurante", "Dentista", "Mecânica", "Academia", "Salão de beleza", "Pizzaria", "Clínica médica"];
type SiteFilter = "all" | "no" | "yes";
type PhoneFilter = "all" | "yes" | "no";
type RatingFilter = "all" | "yes" | "no";
type ContactFilter = "all" | "phone" | "instagram" | "none";
type SortKey = "score" | "name" | "phone";
type SearchContext = { niche: string; city: string; state: string; country: string; radius: string };
const SORTS = [["score", "Maior Lead Score"], ["phone", "Com telefone primeiro"], ["name", "Nome (A–Z)"]] as const;

const hasPhone = (r: Lead) => Boolean(r.phone?.trim() || r.whatsapp?.trim());
const hasInstagram = (r: Lead) => Boolean(r.instagram?.trim());
const instagramUrl = (raw?: string) => {
  const v = raw?.trim();
  if (!v || /\s/.test(v)) return "";
  if (/^https?:\/\//i.test(v)) return v;
  const handle = v.replace(/^@/, "").replace(/^instagram\.com\//i, "").replace(/\/$/, "");
  return handle ? `https://instagram.com/${handle}` : "";
};
const hasRating = (r: Lead) => typeof r.rating === "number" || (typeof r.reviews === "number" && r.reviews > 0);
const validWhatsapp = (r: Lead) => {
  if (isBrazilianMobile(r.whatsapp)) return waDigits(r.whatsapp);
  if (isBrazilianMobile(r.phone)) return waDigits(r.phone);
  const raw = (r.whatsapp || r.phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (r.whatsapp && digits.length >= 10) return waDigits(r.whatsapp);
  if (raw.startsWith("+") && digits.length >= 11 && digits.length <= 15 && !digits.startsWith("55")) return digits;
  return "";
};
const externalUrl = (raw?: string) => raw ? (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : "";

/** Buscas salvas sem repetir o mesmo nicho+cidade+estado+país — fica a mais recente de cada. */
function dedupSearches(list: SearchRec[]): SearchRec[] {
  const seen = new Set<string>(); const out: SearchRec[] = [];
  for (const s of list) { const k = `${s.niche}|${s.city}|${s.state ?? ""}|${s.country ?? ""}`; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out.slice(0, 8);
}

export default function Hunter() {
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
  const [siteFilter, setSiteFilter] = useState<SiteFilter>("all");
  const [phoneFilter, setPhoneFilter] = useState<PhoneFilter>("all");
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
  const router = useRouter();
  const t = useToastState();
  const place = [city.trim() || state, !isBrazil && country ? country : ""].filter(Boolean).join(", ");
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
      const raw = window.sessionStorage.getItem("aurora-hunter-results");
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
        setSiteFilter(d.filters.siteFilter ?? "all");
        setPhoneFilter(d.filters.phoneFilter ?? "all");
        setRatingFilter(d.filters.ratingFilter ?? "all");
        setWhatsappOnly(!!d.filters.whatsappOnly);
        if (["all","phone","instagram","none"].includes(d.filters.contactFilter)) setContactFilter(d.filters.contactFilter);
        setMinScore(Number(d.filters.minScore) || 0);
        if (d.filters.sort) setSort(d.filters.sort);
      }
    } catch { /* sem resultados guardados: abre limpo */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!searched) return;
    try {
      window.sessionStorage.setItem("aurora-hunter-results", JSON.stringify({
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
      const params = new URLSearchParams({ niche: n, city: c, state: st, country: co, radius_km: String(parseInt(radius, 10) || 15) });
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
      setResults(r); setSearched(true); if (typeof data?.note === "string" && data.note) t.show(data.note, r.length ? "info" : "error"); setSearchContext({ niche: n, city: c, state: st, country: co, radius: data?.searchRadiusKm ? `${data.searchRadiusKm} km` : radius }); clearResultFilters(); setSaved([]); setSelected(new Set()); setSelectMode(false); setSearching(false);
    } catch {
      setSearchError("Não consegui buscar empresas agora. Verifique sua conexão e tente de novo.");
      setResults([]); setSearched(true); setSearching(false);
    }
  }
  function clearResultFilters() {
    setSiteFilter("all"); setPhoneFilter("all"); setRatingFilter("all");
    setWhatsappOnly(false); setContactFilter("all"); setMinScore(0); setSort("score"); setVisibleCount(PAGE_SIZE);
  }

  async function save(r: Lead, s: { score: number; reasons: string[] }, quiet = false): Promise<"created" | "exists" | "error"> {
    setSaving(r.id);
    try {
      const res = await saveLead({ name: r.name, niche: r.niche, city: r.city, state: r.state, country: searchContext?.country || country || undefined, phone: r.phone, whatsapp: r.whatsapp, instagram: r.instagram, website: r.website, rating: r.rating ?? undefined, reviews: r.reviews ?? undefined, hasSite: r.hasSite, score: s.score, scoreReasons: s.reasons, notes: [r.address ? `Endereço: ${r.address}` : "", r.source ? `Fonte: ${r.source}` : "", r.sourceUrl ? `Conferir: ${r.sourceUrl}` : ""].filter(Boolean).join("\n") || undefined });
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

  async function copyPhone(r: Lead) {
    const number = r.whatsapp || r.phone;
    if (!number) return;
    try { await navigator.clipboard.writeText(number); }
    catch {
      const textarea = document.createElement("textarea");
      textarea.value = number; textarea.style.position = "fixed"; textarea.style.opacity = "0";
      document.body.appendChild(textarea); textarea.select(); document.execCommand("copy"); textarea.remove();
    }
    t.show(`Telefone de ${r.name} copiado.`);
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
    noSite: scored.filter(({ r }) => !r.hasSite).length,
    withSite: scored.filter(({ r }) => r.hasSite).length,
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
  }), [scored]);
  const rows = useMemo(() => scored.filter(({ r, s }) =>
    (siteFilter === "all" || (siteFilter === "no" ? !r.hasSite : r.hasSite)) &&
    (phoneFilter === "all" || (phoneFilter === "yes" ? hasPhone(r) : !hasPhone(r))) &&
    (ratingFilter === "all" || (ratingFilter === "yes" ? hasRating(r) : !hasRating(r))) &&
    (!whatsappOnly || Boolean(validWhatsapp(r))) &&
    (contactFilter === "all" || (contactFilter === "phone" ? hasPhone(r) : contactFilter === "instagram" ? hasInstagram(r) : !hasPhone(r) && !hasInstagram(r))) &&
    s.score >= minScore
  ).sort((a, b) => sort === "name"
    ? a.r.name.localeCompare(b.r.name, "pt-BR")
    : sort === "phone"
      ? Number(hasPhone(b.r)) - Number(hasPhone(a.r)) || b.s.score - a.s.score || a.r.name.localeCompare(b.r.name, "pt-BR")
      : b.s.score - a.s.score || a.r.name.localeCompare(b.r.name, "pt-BR")
  ), [scored, siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort]);
  const topRows = useMemo(() => [...scored].sort((a, b) => b.s.score - a.s.score || a.r.name.localeCompare(b.r.name, "pt-BR")).slice(0, 3), [scored]);
  const visibleRows = rows.slice(0, visibleCount);
  const activeFilterCount = [siteFilter !== "all", phoneFilter !== "all", ratingFilter !== "all", whatsappOnly, contactFilter !== "all", minScore > 0].filter(Boolean).length;
  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every(({ r }) => selected.has(r.id));

  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [siteFilter, phoneFilter, ratingFilter, whatsappOnly, contactFilter, minScore, sort]);

  const locationOf = (r: Lead) => [r.niche, [r.city, r.state].filter(Boolean).join("/"), searchContext?.country && searchContext.country !== "Brasil" ? searchContext.country : ""].filter(Boolean).join(" · ");

  function resultActions(r: Lead, s: { score: number; reasons: string[] }, compact = false) {
    const wa = validWhatsapp(r);
    const ig = instagramUrl(r.instagram);
    const isSaved = saved.includes(r.id);
    const phone = r.phone || r.whatsapp;
    const base = "min-h-[52px] flex-1 justify-center whitespace-nowrap px-3 text-[15px] font-bold";
    return (
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
        {wa && <a className={`contact-btn contact-wpp ${base} font-extrabold`} href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer">💬 Abrir WhatsApp</a>}
        {ig && <a className={`inline-flex items-center rounded-xl border border-pink-400/50 bg-pink-500/10 text-pink-200 transition hover:bg-pink-500/20 active:scale-[.98] ${base}`} href={ig} target="_blank" rel="noopener noreferrer">📷 Instagram</a>}
        {phone && <a className={`contact-btn contact-tel ${base}`} href={`tel:+${waDigits(phone)}`}>☎ Ligar</a>}
        <button type="button" className={`btn ${base}`} onClick={() => setApproachLead(r)}>💬 Abordar com IA</button>
        <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} ${base}`} disabled={isSaved || saving === r.id || bulkSaving} onClick={() => void save(r, s)}>{isSaved ? "✓ Lead salvo" : saving === r.id ? "Salvando…" : "Salvar lead"}</button>
        <button type="button" className={`btn-ghost ${base}`} disabled={creatingSite !== null || bulkSaving} onClick={() => void createSite(r, s)}>{creatingSite === r.id ? "Abrindo Studio…" : "✦ Criar site"}</button>
        {phone && <button type="button" className={`btn-ghost ${base}`} onClick={() => void copyPhone(r)}>📋 Copiar telefone</button>}
        {!compact && r.website && <a className={`btn-ghost inline-flex items-center ${base}`} href={externalUrl(r.website)} target="_blank" rel="noopener noreferrer">Ver site atual ↗</a>}
      </div>
    );
  }

  function resultFacts(r: Lead) {
    const phone = r.whatsapp || r.phone;
    const ig = instagramUrl(r.instagram);
    return (
      <>
        <div className="mt-3.5 flex flex-wrap gap-2">
          <span className={`badge ${r.hasSite ? "badge-gray" : "badge-green"}`}>{r.hasSite ? "Com site" : "Sem site"}</span>
          {hasPhone(r)
            ? <span className="badge badge-green">☎ Com telefone</span>
            : hasInstagram(r)
              ? <span className="badge badge-amber">Sem telefone · tem Instagram</span>
              : <span className="badge badge-amber">Sem contato</span>}
          {hasInstagram(r) && <span className="badge badge-gray">📷 Com Instagram</span>}
          {validWhatsapp(r) && <span className="badge badge-green">WhatsApp válido</span>}
          {typeof r.rating === "number" && <span className="badge badge-amber">★ {r.rating.toFixed(1)}{typeof r.reviews === "number" && r.reviews > 0 ? ` (${r.reviews})` : ""}</span>}
        </div>
        <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] px-4 py-3">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-300/80">Telefone / WhatsApp</span>
          <span className="mt-1 block break-all text-[17px] font-extrabold tracking-wide text-white">{phone ? `☎ ${phone}` : "Telefone não informado"}</span>
        </div>
        {r.instagram && (
          <div className="mt-2.5 rounded-2xl border border-pink-400/25 bg-pink-500/[0.07] px-4 py-3">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-pink-300/80">Instagram</span>
            {ig
              ? <a className="mt-1 block break-all text-[15px] font-extrabold text-pink-100 underline-offset-2 hover:underline" href={ig} target="_blank" rel="noopener noreferrer">📷 {r.instagram} ↗</a>
              : <span className="mt-1 block break-all text-[15px] font-extrabold text-pink-100">📷 {r.instagram}</span>}
          </div>
        )}
        <details className="mt-3 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-1.5">
          <summary className="flex min-h-[40px] cursor-pointer list-none select-none items-center text-xs font-semibold text-zinc-400 [&::-webkit-details-marker]:hidden">Mais detalhes (endereço, fonte, avaliação)</summary>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 pb-2 text-[13px] text-zinc-400">
            {r.address && <span className="break-all">📍 {r.address}</span>}
            {(r.sources?.length ? r.sources : r.source ? [r.source] : []).map(src => <span key={src}>Fonte: {src}</span>)}
            {r.sourceUrl && <a className="font-semibold text-cyan-300 underline-offset-2 hover:underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Conferir fonte ↗</a>}
            {r.hasWhatsappButton === false && <span>Sem botão de WhatsApp no site</span>}
            {typeof r.rating !== "number" && (typeof r.reviews === "number" && r.reviews > 0
              ? <span>{r.reviews} avaliações</span>
              : <span>Avaliação não informada</span>)}
          </div>
        </details>
      </>
    );
  }

  function scoreDetails(s: { score: number; reasons: string[] }) {
    return (
      <details className="mt-3 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5">
        <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center gap-2 [&::-webkit-details-marker]:hidden text-xs font-semibold text-zinc-400 hover:text-cyan-600">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400/70" aria-hidden="true" />Por que esse score?
        </summary>
        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-zinc-400">
          <li><b className="text-zinc-200">35 · Base</b> — todo lead começa com 35 pontos</li>
          {s.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
          <li className="mt-1.5 flex items-center justify-between border-t border-white/[0.07] pt-1.5"><span className="font-bold text-zinc-200">Total</span><b className="mono text-sm text-[#22d3ee]">{s.score}</b></li>
        </ul>
      </details>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 page-enter">
      <PageHeader eyebrow="AURORA Hunter · Prospecção" title="AURORA Hunter" description="Encontre empresas reais, veja quem tem mais chance de virar cliente e salve os melhores leads. Telefone, site e avaliação só aparecem quando a fonte informa — confirme antes de ligar." />
      <TrialBanner />

      <div className="grid lg:grid-cols-[1fr_auto] gap-4 items-start">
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
          <div className="mt-5">
            <button className="btn btn-shine anim-glow w-full sm:w-auto px-7 max-sm:py-3.5 max-sm:text-base" onClick={() => search()} disabled={searching}>{searching ? "Buscando…" : "Buscar empresas"}</button>
          </div>
          <div className="divider my-4" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mr-1">Populares:</span>
            {POPULAR_NICHES.map(n => (
              <button key={n} type="button" className="chip max-sm:px-3.5 max-sm:py-2" aria-pressed={niche === n} onClick={() => setNiche(n)}>{n}</button>
            ))}
          </div>
          <p className="hint mt-4">{searchContext && results.length ? `Última busca: ${searchContext.niche} em ${searchContext.city || searchContext.state}${searchContext.country && searchContext.country !== "Brasil" ? `, ${searchContext.country}` : ""}, raio de ${searchContext.radius}.` : "Escolha o nicho e a região e toque em Buscar empresas."}</p>
        </section>
        <div className="card p-4 sm:p-5 w-full sm:max-w-[300px] mx-auto lg:mx-0 fade-up-1" aria-label="Radar de empresas">
          <div className="flex items-start gap-3 mb-2">
            <span className="icon-chip shrink-0" aria-hidden="true">◎</span>
            <div className="min-w-0">
              <h2 className="section-title">Radar</h2>
              <p className="hint mt-0.5">Cada ponto é uma empresa da busca atual.</p>
            </div>
          </div>
          <div className="grid place-items-center">
            <Radar size={250} blips={rows.map(({ r, s }) => ({ id: r.id, score: s.score }))} />
          </div>
          <p className="hint text-center mt-1">{rows.length ? `${rows.length} ${rows.length === 1 ? "empresa" : "empresas"} no radar` : "Faça uma busca para ver os pontos."}</p>
        </div>
      </div>

      {savedSearches.length > 0 && (
        <details className="card p-4 sm:p-5 fade-up-1" aria-label="Buscas salvas">
          <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
            <span className="section-title">Buscas salvas ({savedSearches.length})</span>
            <span className="text-sm font-bold text-[#a5f3fc]">Abrir</span>
          </summary>
          <p className="hint mt-1">Toque numa busca para rodar de novo com os mesmos filtros.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {savedSearches.map(s => (
              <button key={s.id} type="button" className="chip max-sm:px-3.5 max-sm:py-2 max-w-full break-words text-left" disabled={searching} onClick={() => search({ niche: s.niche, city: s.city, state: s.state ?? "", country: s.country })}>
                {s.niche} · {[s.city || s.state, s.country && s.country !== "Brasil" ? s.country : ""].filter(Boolean).join(", ")}{s.count ? ` (${s.count})` : ""}
              </button>
            ))}
          </div>
        </details>
      )}

      {searching && (
        <div className="space-y-3 fade-up" role="status" aria-label="Buscando empresas">
          <div className="flex items-center gap-2 px-1">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" aria-hidden="true" />
            <span className="text-sm text-zinc-400">Buscando empresas em {place}…</span>
          </div>
          {[0, 1, 2].map(i => (
            <div key={i} className="card p-4 sm:p-5 space-y-3">
              <div className="flex gap-4">
                <div className="skeleton h-[72px] w-[72px] rounded-full shrink-0" />
                <div className="flex-1 space-y-2 pt-1"><div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-4 w-1/3" /></div>
              </div>
              <div className="skeleton h-9 w-full" />
            </div>
          ))}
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
        <section className="card card-premium p-4 sm:p-5 fade-up-1" aria-label="Informações e filtros dos resultados">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow">2 · Resultados</p>
              <h2 className="section-title mt-1">Quem dá pra contatar</h2>
              <p className="hint mt-1">
                {searchContext ? `${searchContext.niche} em ${searchContext.city || searchContext.state}${searchContext.country && searchContext.country !== "Brasil" ? `, ${searchContext.country}` : ""} · raio de ${searchContext.radius}` : "Resultados da busca atual"}
                {" · "}Fontes: {source}
              </p>
            </div>
            <button
              type="button"
              className={`${selectMode ? "btn" : "btn-ghost"} min-h-[44px] shrink-0 px-3.5 text-sm`}
              aria-pressed={selectMode}
              onClick={() => { setSelectMode(v => !v); setSelected(new Set()); }}
            >
              {selectMode ? "Sair da seleção" : "Selecionar empresas"}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" aria-label="Resumo clicável dos resultados">
            {[
              { label: "Encontradas", value: counts.total, sub: "nesta busca", active: activeFilterCount === 0, action: clearResultFilters },
              { label: "Com telefone", value: counts.withPhone, sub: "chama no WhatsApp/ligação", active: contactFilter === "phone", action: () => setContactFilter(contactFilter === "phone" ? "all" : "phone") },
              { label: "Com Instagram", value: counts.withInstagram, sub: "chama na DM", active: contactFilter === "instagram", action: () => setContactFilter(contactFilter === "instagram" ? "all" : "instagram") },
              { label: "Sem contato", value: counts.noContact, sub: "sem telefone nem Instagram", active: contactFilter === "none", action: () => setContactFilter(contactFilter === "none" ? "all" : "none") },
              { label: "Sem site", value: counts.noSite, sub: "oportunidade direta", active: siteFilter === "no", action: () => setSiteFilter(siteFilter === "no" ? "all" : "no") },
              { label: "Score médio", value: counts.average, sub: `${counts.excellent} excelente${counts.excellent === 1 ? "" : "s"} (80+)`, active: minScore === 80, action: () => setMinScore(minScore === 80 ? 0 : 80) },
            ].map(stat => (
              <button
                key={stat.label}
                type="button"
                onClick={stat.action}
                aria-pressed={stat.active}
                className={`min-w-0 rounded-2xl border p-3 text-left transition active:scale-[.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${stat.active ? "border-cyan-400/60 bg-cyan-400/[0.09] shadow-[0_0_24px_-10px_rgba(34,211,238,.7)]" : "border-white/[0.08] bg-black/25 hover:border-cyan-400/30"}`}
              >
                <span className="block truncate text-[11px] font-bold uppercase tracking-[0.07em] text-zinc-400">{stat.label}</span>
                <b className="mono mt-1 block text-[26px] leading-none text-white">{stat.value}</b>
                <span className="mt-1 block text-[11px] leading-snug text-zinc-500">{stat.sub}</span>
              </button>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por contato">
            {([
              ["all", `Todos (${counts.total})`],
              ["phone", `☎ Com telefone (${counts.withPhone})`],
              ["instagram", `📷 Com Instagram (${counts.withInstagram})`],
              ["none", `Sem contato (${counts.noContact})`],
            ] as [ContactFilter, string][]).map(([value, label]) => (
              <button key={value} type="button" className="chip min-h-[48px] flex-1 justify-center whitespace-nowrap px-3.5 font-bold sm:flex-none" aria-pressed={contactFilter === value} onClick={() => setContactFilter(value)}>
                {label}
              </button>
            ))}
          </div>
          <p className="hint mt-2">{counts.contactable} de {counts.total} empresas têm algum contato (telefone ou Instagram).</p>

          <details className="mt-3 rounded-2xl border border-white/[0.08] bg-black/25 px-3.5 py-2.5">
            <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between [&::-webkit-details-marker]:hidden gap-3 text-sm font-bold text-zinc-200">
              <span>ⓘ Informações: como entender o score e os filtros</span><span className="text-[#a5f3fc]">Abrir</span>
            </summary>
            <div className="grid gap-3 border-t border-white/[0.07] pt-3 text-[13px] leading-relaxed text-zinc-400 sm:grid-cols-2">
              <p><b className="text-zinc-100">Lead Score (0–100):</b> quanto maior, maior a chance de a empresa precisar de um site e valer o contato. <b className="text-[#a5f3fc]">80+</b> excelente · <b className="text-amber-300">60–79</b> boa · <b className="text-zinc-200">40–59</b> moderada · abaixo de 40, prioridade menor.</p>
              <p><b className="text-zinc-100">Sem site</b> mostra quem ainda não tem site identificado. <b className="text-zinc-100">Com telefone</b> mostra quem dá para contatar agora. <b className="text-zinc-100">Com avaliação</b> mostra só quem tem nota/avaliações conhecidas; “sem avaliação” significa dado desconhecido, não empresa ruim.</p>
              <p>Os filtros se somam: por exemplo, <b className="text-zinc-100">Sem site + Com telefone + Score 60+</b> deixa só empresas sem site, contatáveis e com boa oportunidade.</p>
              <p>Fontes mescladas: {source}. Telefone, site e avaliação só aparecem quando uma fonte pública informa; listagem da web pode estar desatualizada, então confira no link da fonte antes de ligar ou mandar mensagem.</p>
            </div>
          </details>

          {sourceStatuses.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Fontes consultadas">
              {sourceStatuses.map(src => (
                <span key={src.name} className="badge badge-gray whitespace-normal text-left" title={src.status}>
                  {src.name}: {src.found} encontrada{src.found === 1 ? "" : "s"} · {src.status}
                </span>
              ))}
            </div>
          )}

          <details className="mt-4 rounded-2xl border border-white/[0.08] bg-black/25 px-3.5 py-2.5">
            <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-3 text-sm font-bold text-zinc-200 [&::-webkit-details-marker]:hidden">
              <span>⚙️ Filtros avançados (site, telefone, avaliação, score, ordem){activeFilterCount ? ` · ${activeFilterCount} ativo${activeFilterCount > 1 ? "s" : ""}` : ""}</span>
              <span className="text-[#a5f3fc]">Abrir</span>
            </summary>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
            <div>
              <h3 className="text-sm font-bold text-white">Escolha o que quer ver</h3>
              <p className="hint mt-0.5"><b className="text-[#a5f3fc]">{rows.length}</b> de {results.length} empresas com os filtros atuais{activeFilterCount ? ` · ${activeFilterCount} filtro${activeFilterCount > 1 ? "s" : ""} ativo${activeFilterCount > 1 ? "s" : ""}` : ""}</p>
            </div>
            {activeFilterCount > 0 && <button type="button" className="btn-ghost min-h-[44px] px-3.5 text-sm" onClick={clearResultFilters}>Limpar filtros ✕</button>}
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-3">
            {[
              {
                label: "Site", value: siteFilter, set: (v: string) => setSiteFilter(v as SiteFilter),
                options: [["all", `Todos (${counts.total})`], ["no", `Sem site (${counts.noSite})`], ["yes", `Com site (${counts.withSite})`]],
              },
              {
                label: "Telefone", value: phoneFilter, set: (v: string) => setPhoneFilter(v as PhoneFilter),
                options: [["all", `Todos (${counts.total})`], ["yes", `Com telefone (${counts.withPhone})`], ["no", `Sem telefone (${counts.noPhone})`]],
              },
              {
                label: "Avaliação", value: ratingFilter, set: (v: string) => setRatingFilter(v as RatingFilter),
                options: [["all", `Todas (${counts.total})`], ["yes", `Com avaliação (${counts.withRating})`], ["no", `Sem avaliação (${counts.noRating})`]],
              },
            ].map(group => (
              <div key={group.label} className="rounded-2xl border border-white/[0.07] bg-black/20 p-2.5">
                <p className="px-1 pb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">{group.label}</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Filtro: ${group.label}`}>
                  {group.options.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="chip min-h-[44px] flex-1 justify-center whitespace-nowrap px-3 font-bold"
                      aria-pressed={group.value === value}
                      onClick={() => group.set(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <button
              type="button"
              className="chip min-h-[48px] rounded-xl px-3.5 text-left font-bold"
              aria-pressed={whatsappOnly}
              onClick={() => setWhatsappOnly(v => !v)}
            >
              {whatsappOnly ? "✓ " : ""}Só com WhatsApp ({counts.withWhatsapp})
            </button>
            <label>
              <span className="sr-only">Lead Score mínimo</span>
              <select value={minScore} onChange={e => setMinScore(Number(e.target.value))} className="mt-0 min-h-[48px] cursor-pointer rounded-xl" aria-label="Lead Score mínimo">
                <option value={0}>Score: todos</option>
                <option value={40}>Score: 40 ou mais</option>
                <option value={60}>Score: 60 ou mais</option>
                <option value={80}>Score: 80 ou mais</option>
              </select>
            </label>
            <label>
              <span className="sr-only">Ordenar resultados</span>
              <select value={sort} onChange={e => setSort(e.target.value as SortKey)} className="mt-0 min-h-[48px] cursor-pointer rounded-xl" aria-label="Ordenar resultados">
                {SORTS.map(([k, l]) => <option key={k} value={k}>Ordenar: {l}</option>)}
              </select>
            </label>
          </div>
          </details>
        </section>

        {topRows.length > 0 && (
          <details className="card card-premium overflow-hidden p-4 sm:p-6" aria-label="Top oportunidades desta busca">
            <summary className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span>
                <span className="eyebrow block">Atalho · opcional</span>
                <span className="section-title mt-1 block">⭐ Top 3 oportunidades</span>
                <span className="hint mt-0.5 block">Os 3 maiores Lead Scores — os mesmos cards também estão na lista abaixo.</span>
              </span>
              <span className="text-sm font-bold text-[#a5f3fc]">Abrir</span>
            </summary>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              {topRows.map(({ r, s }, i) => (
                <article
                  key={r.id}
                  className={`relative overflow-hidden rounded-2xl border p-5 animate-rise hover-lift ${i === 0 ? "border-cyan-400/50 bg-cyan-400/[0.06] shadow-[0_0_34px_-12px_rgba(34,211,238,.65)]" : "border-white/10 bg-black/30"} ${selected.has(r.id) ? "border-cyan-300" : ""}`}
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: scoreColor(s.score) }} aria-hidden="true" />
                  <div className="flex items-start gap-3">
                    {selectMode && (
                      <label className="grid min-h-[44px] min-w-[34px] cursor-pointer place-items-center" aria-label={`Selecionar ${r.name}`}>
                        <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSelected(r.id)} className="h-5 w-5 accent-cyan-400" />
                      </label>
                    )}
                    <ScoreRing score={s.score} size={62} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <b className="break-words text-[16px] leading-snug text-white">{r.name}</b>
                        <span className={`mono shrink-0 rounded-full border px-2 py-0.5 text-xs font-bold ${i === 0 ? "border-cyan-300/50 bg-cyan-400/15 text-[#a5f3fc]" : "border-white/10 bg-white/[0.04] text-zinc-300"}`}>#{i + 1}</span>
                      </div>
                      <span className="mt-1 block break-words text-[13px] text-zinc-400">{locationOf(r)}</span>
                      <span className={`badge mt-2 ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span>
                    </div>
                  </div>
                  {resultFacts(r)}
                  <div className="mt-3.5 border-t border-white/[0.07] pt-3.5">{resultActions(r, s, true)}</div>
                  {scoreDetails(s)}
                </article>
              ))}
            </div>
          </details>
        )}

        <div className="flex flex-wrap items-end justify-between gap-2 px-1 pt-2">
          <div>
            <h2 className="section-title">Todas as empresas</h2>
            <p className="hint mt-0.5">Mostrando {Math.min(visibleCount, rows.length)} de {rows.length} com os filtros escolhidos.</p>
          </div>
          <p className="text-xs text-zinc-500">{sort === "score" ? "Maior score primeiro" : sort === "phone" ? "Com telefone primeiro" : "Nome A–Z"}</p>
        </div>

        {selectMode && (
          <section className="aurora-solid sticky top-[4.35rem] z-20 rounded-2xl border border-cyan-400/35 p-3 shadow-pop anim-slide-up" aria-label="Salvar empresas selecionadas">
            <div className="flex flex-wrap items-center gap-2">
              <b className="mr-1 text-sm text-white tabular-nums">{selected.size} selecionada{selected.size === 1 ? "" : "s"}</b>
              <button
                type="button"
                className="btn-ghost min-h-[44px] px-3 text-sm"
                disabled={!visibleRows.length || bulkSaving}
                onClick={() => setSelected(current => {
                  const next = new Set(current);
                  if (allVisibleSelected) visibleRows.forEach(({ r }) => next.delete(r.id));
                  else visibleRows.forEach(({ r }) => next.add(r.id));
                  return next;
                })}
              >
                {allVisibleSelected ? "Desmarcar visíveis" : "Selecionar visíveis"}
              </button>
              <button type="button" className="btn-ghost min-h-[44px] px-3 text-sm" disabled={!selected.size || bulkSaving} onClick={() => setSelected(new Set())}>Limpar</button>
              <button type="button" className="btn min-h-[44px] flex-1 px-4 text-sm sm:flex-none" disabled={!selected.size || bulkSaving} onClick={() => void saveSelected()}>
                {bulkSaving ? "Salvando…" : `Salvar selecionados (${selected.size})`}
              </button>
            </div>
            <p className="hint mt-2">Quem já estiver nos seus leads é reconhecido e não é duplicado.</p>
          </section>
        )}

        {rows.length === 0 && results.length === 0 && <EmptyState title="Nenhuma empresa encontrada" description={`Nenhuma empresa de ${searchContext?.niche ?? niche} foi encontrada num raio de ${searchContext?.radius ?? radius} de ${place}. Tente um raio maior, outra cidade ou outro nicho.`} action={<button type="button" className="btn-ghost min-h-[44px]" onClick={() => search()}>Buscar de novo</button>} />}
        {rows.length === 0 && results.length > 0 && <EmptyState title="Nenhuma empresa com esses filtros" description="Troque uma opção acima ou limpe os filtros para ver a busca inteira." action={<button type="button" className="btn min-h-[44px]" onClick={clearResultFilters}>Limpar filtros</button>} />}

        <section className="grid gap-5 sm:gap-6 lg:grid-cols-2" aria-label="Resultados da busca">
          {visibleRows.map(({ r, s }, i) => (
            <article
              key={r.id}
              className={`card relative overflow-hidden p-5 animate-rise hover-lift sm:p-6 ${selected.has(r.id) ? "border-cyan-400/60 shadow-[0_0_32px_-12px_rgba(34,211,238,.65)]" : ""}`}
              style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
            >
              <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: scoreColor(s.score) }} aria-hidden="true" />
              <div className="flex items-start gap-3 sm:gap-4">
                {selectMode && (
                  <label className="grid min-h-[44px] min-w-[34px] cursor-pointer place-items-center" aria-label={`Selecionar ${r.name}`}>
                    <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSelected(r.id)} className="h-5 w-5 accent-cyan-400" />
                  </label>
                )}
                <ScoreRing score={s.score} size={68} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <h3 className="break-words text-[16px] font-bold leading-snug tracking-tight text-white">{r.name}</h3>
                    <span className={`badge ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span>
                    {saved.includes(r.id) && <span className="badge badge-green">✓ Nos leads</span>}
                  </div>
                  <p className="mt-1 break-words text-[13px] text-zinc-400">{locationOf(r)}</p>
                  {resultFacts(r)}
                </div>
              </div>
              <div className="mt-4 border-t border-white/[0.07] pt-3.5">{resultActions(r, s)}</div>
              {scoreDetails(s)}
            </article>
          ))}
        </section>

        {rows.length > visibleCount && (
          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="hint">Mostrando {visibleCount} de {rows.length} empresas com os filtros atuais</p>
            <button type="button" className="btn-ghost min-h-[48px] px-5" onClick={() => setVisibleCount(v => v + PAGE_SIZE)}>Ver mais empresas ({rows.length - visibleCount} restantes)</button>
          </div>
        )}
      </>)}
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

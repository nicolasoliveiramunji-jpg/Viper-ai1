// GET /api/hunter/search?niche=...&city=...&state=...&country=...&radius_km=15
// Busca REAL de empresas no OpenStreetMap (Overpass + Nominatim),
// no mundo todo: cidade + estado/província + país vão para o Nominatim.
// Sem chave, sem cadastro, sem cartão. Nunca inventa dados: sem
// avaliação, sem Instagram e sem botão de WhatsApp quando o mapa não
// tem — o score é "sem inventar" (ver lib/score.ts). Se tudo falhar,
// 502 com erro amigável — NUNCA volta para os dados de demonstração.
// Item 26: quando FSQ_API_KEY existe, os primeiros resultados OSM são
// enriquecidos com o Foursquare (avaliação/site/telefone) — opcional,
// nunca bloqueia os resultados do mapa. Item 29: o único nicho sem tag
// no OpenStreetMap ("Reforço escolar") usa o Foursquare como fonte
// (fallback); sem a chave, erro honesto com lista vazia — nunca demo.
import { NextResponse } from "next/server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { NICHE_OSM, fsqQueryFor } from "../../../../lib/osm-tags";
import {
  OSM_USER_AGENT, OVERPASS_INSTANCES, UF_NAMES,
  buildOverpassQL, elementToLead, parseNominatim, type OsmElement,
} from "../../../../lib/osm-search";
import {
  enrichLeadFromFoursquare, foursquareApiKey, foursquarePlaceToLead,
  searchFoursquarePlaces,
} from "../../../../lib/foursquare";
import { leadScore, type Lead } from "../../../../lib/score";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { recordMissionEvent } from "../../../../lib/missions-server";
import { hasActivePaidPlan, trialExhaustedMessage, TRIAL_EXHAUSTED_CODE } from "../../../../lib/trial-shared";
import { claimTrial, refundTrial } from "../../../../lib/trial-server";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const MAX_RESULTS = 150;
const OVERPASS_TIMEOUT_MS = 15000;
const GEOCODE_TIMEOUT_MS = 8000;
const ROUTE_DEADLINE_MS = 55000;
/** Quantos resultados OSM passam pelo enriquecimento Foursquare (no máx.). */
const ENRICH_MAX_LEADS = 10;
const ENRICH_TIMEOUT_MS = 6000;

type ScoredLead = Lead & { score: number; reasons: string[]; enriched?: boolean };

/**
 * Enriquecimento opcional (item 26): preenche avaliação/site/telefone
 * dos primeiros leads com o Foursquare, SÓ onde o mapa não tinha.
 * Nunca lança erro e nunca atrasa a resposta além do prazo: qualquer
 * falha é ignorada e os resultados OSM seguem intactos.
 */
async function enrichResults(results: ScoredLead[], apiKey: string, city: string, state: string, lat: number, lon: number): Promise<void> {
  const targets = results.slice(0, ENRICH_MAX_LEADS);
  await Promise.allSettled(targets.map(async (lead) => {
    try {
      const enriched = await enrichLeadFromFoursquare({
        apiKey, name: lead.name, city, state, niche: lead.niche, lat, lon, timeoutMs: ENRICH_TIMEOUT_MS,
      });
      if (!enriched) return;
      let changed = false;
      if (typeof enriched.rating === "number" && lead.rating == null) { lead.rating = enriched.rating; changed = true; }
      if (typeof enriched.reviews === "number" && lead.reviews == null) { lead.reviews = enriched.reviews; changed = true; }
      if (enriched.website && !lead.website) { lead.website = enriched.website; lead.hasSite = true; changed = true; }
      if (enriched.phone && !lead.phone) { lead.phone = enriched.phone; changed = true; }
      if (!changed) return;
      const s = leadScore(lead);
      lead.score = s.score;
      lead.reasons = s.reasons;
      lead.enriched = true;
    } catch {
      /* enriquecimento falhou para este lead — segue com os dados OSM */
    }
  }));
}

async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

type Coords = { lat: number; lon: number; displayName: string };

/** Cache cidade → coordenadas (tabela city_coords). Best-effort: a tabela
 * pode não existir ainda — qualquer erro vira "sem cache", nunca quebra.
 * `region` é a UF no Brasil, ou "estado, país" (ou só o país) fora dele —
 * vai na coluna `state`, que guarda a região usada na geocodificação. */
async function cachedCoords(city: string, region: string): Promise<Coords | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return null;
    // Escapa curingas do ilike (% _ \): cidade com % não vira padrão.
    const cityPattern = city.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const { data, error } = await sb.from("city_coords").select("lat,lon").ilike("city", cityPattern).eq("state", region).limit(1);
    if (error || !data || data.length === 0) return null;
    const lat = Number((data[0] as any).lat), lon = Number((data[0] as any).lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, displayName: `${city}, ${region}` };
  } catch {
    return null;
  }
}

async function cacheCoords(city: string, region: string, lat: number, lon: number): Promise<void> {
  if (!city.trim()) return;
  try {
    const sb = getServiceSupabase();
    if (!sb) return;
    // Upsert em (city, state): a mesma cidade pode ser buscada de novo e
    // o insert simples falhava em duplicata. A tabela ao vivo pode não
    // ter a constraint única (city, state) — nesse caso o upsert erra e
    // o insert simples abaixo mantém o cache funcionando.
    const { error } = await sb.from("city_coords").upsert({ city, state: region, lat, lon }, { onConflict: "city,state" });
    if (error) await sb.from("city_coords").insert({ city, state: region, lat, lon });
  } catch {
    /* cache é opcional — erro de gravação nunca quebra a busca */
  }
}

/**
 * Nominatim: máx. 1 req/s (política de uso do serviço). Best-effort por
 * instância serverless — cada instância guarda seu próprio último
 * horário, então o limite é aproximado quando várias instâncias rodam
 * juntas; ainda assim evita rajadas da mesma instância.
 */
let lastNominatimAt = 0;
const NOMINATIM_MIN_GAP_MS = 1100;
async function throttleNominatim(): Promise<void> {
  const wait = NOMINATIM_MIN_GAP_MS - (Date.now() - lastNominatimAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimAt = Date.now();
}

/** Geocodificação mundial: "cidade, estado/província, país" — qualquer
 * parte pode estar vazia ("Não sei"), mas pelo menos uma tem que existir.
 * No Brasil o estado é a UF e vira o nome por extenso (UF_NAMES); fora,
 * o estado é texto livre e o país é o nome em português (o Nominatim
 * entende "Lisboa, Portugal" tanto quanto "Lisbon, Portugal"). */
async function geocode(city: string, state: string, country: string): Promise<Coords | null> {
  const isBrazil = country === "Brasil";
  const stateName = isBrazil ? (UF_NAMES[state] ?? state) : state;
  const region = isBrazil ? state : [state, country].filter(Boolean).join(", ");
  const cached = await cachedCoords(city, region);
  if (cached) return cached;
  const parts = [city, stateName, country].map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const q = parts.join(", ");
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", q);
  url.searchParams.set("accept-language", "pt-BR");
  try {
    await throttleNominatim();
    const res = await fetchWithTimeout(url.toString(), GEOCODE_TIMEOUT_MS, {
      headers: { "User-Agent": OSM_USER_AGENT, Referer: "https://viperai-tau.vercel.app" },
    });
    if (!res.ok) return null;
    const parsed = parseNominatim(await res.json());
    if (!parsed) return null;
    void cacheCoords(city, region, parsed.lat, parsed.lon);
    return parsed;
  } catch {
    return null;
  }
}

/** Overpass com fallback entre instâncias e 1 retry por instância (~500 ms de espera). Devolve null se nenhuma responder. */
async function queryOverpass(query: string, startedAt: number): Promise<OsmElement[] | null> {
  for (const base of OVERPASS_INSTANCES) {
    for (let attempt = 0; attempt < 2; attempt++) {
      // Reavaliado antes de CADA tentativa: não começa uma chamada de 8 s
      // se faltar menos que isso no prazo da rota, para o fallback entre
      // instâncias sempre engajar.
      if (Date.now() - startedAt > ROUTE_DEADLINE_MS - OVERPASS_TIMEOUT_MS) return null;
      if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
      try {
        const res = await fetchWithTimeout(base, OVERPASS_TIMEOUT_MS, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": OSM_USER_AGENT },
          body: `data=${encodeURIComponent(query)}`,
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (!Array.isArray((data as any)?.elements)) continue;
        return (data as any).elements as OsmElement[];
      } catch {
        continue;
      }
    }
  }
  return null;
}

export async function GET(req: Request) {
  // Auth + rate-limit (auditoria 2026-12-14, A2/F-04): busca cara
  // (Overpass/Nominatim/Foursquare) só para usuário aprovado — sem
  // login vira proxy/scraper público e queima quota/IP. O cache
  // city_coords também só é escrito a partir daqui, autenticado.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ results: [], error: auth.error }, { status: auth.status });
  if (
    rateLimited(`hunter:user:${auth.user.uid}`, 30, 60 * 60 * 1000) ||
    rateLimited(`hunter:ip:${clientIp(req)}`, 60, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ results: [], error: "Muitas buscas em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const startedAt = Date.now();
  const params = new URL(req.url).searchParams;
  const niche = (params.get("niche") ?? "").trim().slice(0, 60);
  const city = (params.get("city") ?? "").trim().slice(0, 80);
  // País em português ("Brasil", "Portugal", "Estados Unidos"...);
  // vazio = "Não sei" — o Nominatim resolve cidade/estado sozinho.
  const country = (params.get("country") ?? "Brasil").trim().slice(0, 60);
  const isBrazil = country === "Brasil";
  // No Brasil o estado é a UF (2 letras, maiúscula); fora, é texto
  // livre ("Lisboa", "Califórnia"...) ou vazio ("Não sei").
  const stateRaw = (params.get("state") ?? "").trim().slice(0, 60);
  const state = isBrazil ? stateRaw.toUpperCase() : stateRaw;
  const radiusKm = Number(params.get("radius_km") ?? "15");

  // hasOwnProperty: "constructor"/"toString" não são nichos (o `in`
  // enxergava a cadeia de protótipos e quebrava/enganava o mapa).
  if (!niche || !Object.prototype.hasOwnProperty.call(NICHE_OSM, niche)) {
    return NextResponse.json({ results: [], error: "Nicho inválido. Escolha um nicho da lista." }, { status: 400 });
  }
  const radius = [5, 15, 30, 50, 100].includes(radiusKm) ? radiusKm : null;
  if (radius === null) {
    return NextResponse.json({ results: [], error: "Raio inválido. Escolha 5, 15, 30, 50 ou 100 km." }, { status: 400 });
  }
  if (isBrazil && !/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }
  if (!city && !state && !country) {
    return NextResponse.json({ results: [], error: "Escolha ao menos um país, estado ou cidade para buscar." }, { status: 400 });
  }

  // Teste grátis (2026-12-14): dono/plano pago busca sem limite;
  // conta aprovada sem plano tem 1 busca grátis na vida da conta.
  // O crédito é reservado ANTES do trabalho caro (claim atômico) e
  // devolvido se o mapa/serviço falhar — erro nosso não queima o teste.
  const unlimited = auth.user.isOwner || hasActivePaidPlan(auth.user);
  let trialClaimed = false;
  if (!unlimited) {
    const claim = await claimTrial(auth.user.sb, auth.user.uid, "search");
    if (claim === "exhausted") {
      return NextResponse.json(
        { results: [], error: trialExhaustedMessage("search"), code: TRIAL_EXHAUSTED_CODE, trial: { searchRemaining: 0 } },
        { status: 403 }
      );
    }
    if (claim === "unavailable") {
      return NextResponse.json({ results: [], error: "O teste grátis está indisponível no momento. Tente de novo em instantes." }, { status: 503 });
    }
    trialClaimed = true;
  }
  const refundIfTrial = async () => {
    if (trialClaimed) await refundTrial(auth.user.sb, auth.user.uid, "search");
  };
  let trialRefunded = false;
  const refundOnce = async () => {
    if (trialClaimed && !trialRefunded) {
      trialRefunded = true;
      await refundIfTrial();
    }
  };
  const trialInfo = () =>
    unlimited ? undefined : { searchRemaining: trialRefunded ? 1 : 0, ...(trialRefunded ? { refunded: true } : {}) };
  try {

  const coords = await geocode(city, state, country);
  if (!coords) {
    await refundOnce();
    return NextResponse.json({ results: [], error: `Não consegui localizar "${[city, state, country].filter(Boolean).join(", ") || "essa região"}" no mapa. Confira a cidade e tente de novo.` }, { status: 502 });
  }
  const fallbackCity = city || coords.displayName.split(",")[0]?.trim() || state || country;

  // Item 29 — nicho sem tag no OpenStreetMap: fonte é o Foursquare.
  // Sem FSQ_API_KEY, erro honesto com lista vazia (nunca demo).
  const mapping = NICHE_OSM[niche];
  if (mapping === null) {
    const fsqQuery = fsqQueryFor(niche);
    const apiKey = foursquareApiKey();
    if (!fsqQuery || !apiKey) {
      // Dica de configuração fica só no log do servidor — o usuário final
      // vê apenas a mensagem simples.
      console.warn(`[hunter] nicho "${niche}" sem cobertura OSM e sem FSQ_API_KEY (configurar a chave gratuita do Foursquare no Vercel — ver lib/foursquare.ts).`);
      await refundOnce();
      return NextResponse.json({
        results: [],
        unsupported: true,
        source: "none",
        error: `O nicho "${niche}" ainda não tem cobertura no mapa.`,
      }, { status: 400 });
    }
    let places;
    try {
      places = await searchFoursquarePlaces({
        apiKey, query: fsqQuery, lat: coords.lat, lon: coords.lon,
        radiusM: radius * 1000, limit: MAX_RESULTS, timeoutMs: OVERPASS_TIMEOUT_MS,
      });
    } catch {
      await refundOnce();
      return NextResponse.json({ results: [], error: "O Foursquare não respondeu agora. Tente de novo em instantes." }, { status: 502 });
    }
    const seen = new Set<string>();
    const results: ScoredLead[] = [];
    for (const place of places) {
      const lead = foursquarePlaceToLead(place, niche, fallbackCity, state);
      if (!lead || seen.has(lead.id)) continue;
      seen.add(lead.id);
      const s = leadScore(lead);
      results.push({ ...lead, score: s.score, reasons: s.reasons });
      if (results.length >= MAX_RESULTS) break;
    }
    // Zero resultados não queima o teste: devolve o crédito p/ tentar
    // outra cidade/nicho (busca vazia não provou nada).
    if (results.length === 0) await refundOnce();
    void recordMissionEvent(auth.user.uid, "prospectar", results.length);
    return NextResponse.json({ results, source: "foursquare", ...(trialInfo() ? { trial: trialInfo() } : {}) });
  }

  // Cidade pequena (ex.: Potirendaba/SP): se o raio escolhido não
  // acha nada com nome, amplia sozinho p/ cidades vizinhas (30→50km)
  // em vez de devolver vazio — e avisa o raio realmente usado.
  const radii = [radius, 30, 50].filter((r, i, a) => r >= radius && a.indexOf(r) === i);
  let elements: OsmElement[] | null = null;
  let usedRadius = radius;
  const seen = new Set<string>();
  const results: ScoredLead[] = [];
  for (const r of radii) {
    const ql = buildOverpassQL(mapping, coords.lat, coords.lon, r * 1000);
    elements = await queryOverpass(ql, startedAt);
    if (elements === null) break;
    usedRadius = r;
    for (const el of elements) {
      const lead = elementToLead(el, niche, fallbackCity, state);
      if (!lead || seen.has(lead.id)) continue;
      seen.add(lead.id);
      const sc = leadScore(lead);
      results.push({ ...lead, score: sc.score, reasons: sc.reasons });
      if (results.length >= MAX_RESULTS) break;
    }
    if (results.length > 0) break;
  }
  if (elements === null && results.length === 0) {
    await refundOnce();
    return NextResponse.json({ results: [], error: "O mapa não respondeu agora. Tente de novo em instantes." }, { status: 502 });
  }

  // Item 26 — enriquecimento opcional com o Foursquare. Sem chave, pula
  // direto; com chave, falha nunca bloqueia os resultados do mapa.
  // Pula também quando não sobra tempo no prazo da rota para enriquecer.
  const apiKey = foursquareApiKey();
  if (apiKey && results.length > 0 && Date.now() - startedAt <= ROUTE_DEADLINE_MS - ENRICH_TIMEOUT_MS) {
    await enrichResults(results, apiKey, fallbackCity, state, coords.lat, coords.lon);
  }
  if (results.length === 0) await refundOnce();
  void recordMissionEvent(auth.user.uid, "prospectar", results.length);
  return NextResponse.json({ results, source: "openstreetmap", searchRadiusKm: usedRadius, expanded: usedRadius > radius, ...(results.length===0?{note:`Nenhuma empresa de ${niche} mapeada num raio de ${usedRadius} km de ${fallbackCity}. O mapa gratuito pode não ter cadastrado as empresas da cidade.`}:usedRadius>radius?{note:`Ampliei a busca para ${usedRadius} km (cidades vizinhas) para encontrar empresas.`}:{}), ...(trialInfo() ? { trial: trialInfo() } : {}) });
  } catch (e) {
    // Exceção inesperada depois do claim: devolve o crédito do teste.
    console.error("[hunter] erro inesperado", e);
    await refundOnce();
    return NextResponse.json({ results: [], error: "Não consegui buscar empresas agora. Tente de novo em instantes." }, { status: 502 });
  }
}

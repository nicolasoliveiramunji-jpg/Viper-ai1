// GET /api/hunter/search?niche=...&city=...&state=...&radius_km=15
// Busca REAL de empresas no OpenStreetMap (Overpass + Nominatim).
// Sem chave, sem cadastro, sem cartão. Nunca inventa dados: sem
// avaliação, sem Instagram e sem botão de WhatsApp quando o mapa não
// tem — o score é "sem inventar" (ver lib/score.ts). Se tudo falhar,
// 502 com erro amigável — NUNCA volta para os dados de demonstração.
// Item 26: quando FSQ_API_KEY existe, os primeiros resultados OSM são
// enriquecidos com o Foursquare (avaliação/site/telefone) — opcional,
// nunca bloqueia os resultados do mapa. Item 29: os 6 nichos sem tag
// no OpenStreetMap usam o Foursquare como fonte (fallback); sem a
// chave, erro honesto com lista vazia — nunca demo.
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

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_RESULTS = 60;
const OVERPASS_TIMEOUT_MS = 8000;
const GEOCODE_TIMEOUT_MS = 8000;
const ROUTE_DEADLINE_MS = 50000;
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
 * pode não existir ainda — qualquer erro vira "sem cache", nunca quebra. */
async function cachedCoords(city: string, state: string): Promise<Coords | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return null;
    const { data, error } = await sb.from("city_coords").select("lat,lon").ilike("city", city).eq("state", state).limit(1);
    if (error || !data || data.length === 0) return null;
    const lat = Number((data[0] as any).lat), lon = Number((data[0] as any).lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, displayName: `${city}, ${state}` };
  } catch {
    return null;
  }
}

async function cacheCoords(city: string, state: string, lat: number, lon: number): Promise<void> {
  if (!city.trim()) return;
  try {
    const sb = getServiceSupabase();
    if (!sb) return;
    // Upsert em (city, state): a mesma cidade pode ser buscada de novo e
    // o insert simples falhava em duplicata. A tabela ao vivo pode não
    // ter a constraint única (city, state) — nesse caso o upsert erra e
    // o insert simples abaixo mantém o cache funcionando.
    const { error } = await sb.from("city_coords").upsert({ city, state, lat, lon }, { onConflict: "city,state" });
    if (error) await sb.from("city_coords").insert({ city, state, lat, lon });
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

async function geocode(city: string, state: string): Promise<Coords | null> {
  const cached = await cachedCoords(city, state);
  if (cached) return cached;
  const stateName = UF_NAMES[state] ?? state;
  const q = city ? `${city}, ${stateName}, Brasil` : `${stateName}, Brasil`;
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
    void cacheCoords(city, state, parsed.lat, parsed.lon);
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
  const startedAt = Date.now();
  const params = new URL(req.url).searchParams;
  const niche = (params.get("niche") ?? "").trim();
  const city = (params.get("city") ?? "").trim();
  const state = (params.get("state") ?? "").trim().toUpperCase();
  const radiusKm = Number(params.get("radius_km") ?? "15");

  if (!niche || !(niche in NICHE_OSM)) {
    return NextResponse.json({ results: [], error: "Nicho inválido. Escolha um nicho da lista." }, { status: 400 });
  }
  const radius = [5, 15, 30, 50].includes(radiusKm) ? radiusKm : null;
  if (radius === null) {
    return NextResponse.json({ results: [], error: "Raio inválido. Escolha 5, 15, 30 ou 50 km." }, { status: 400 });
  }
  if (!/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }

  const coords = await geocode(city, state);
  if (!coords) {
    return NextResponse.json({ results: [], error: `Não consegui localizar "${city || state}" no mapa. Confira a cidade e tente de novo.` }, { status: 502 });
  }
  const fallbackCity = city || coords.displayName.split(",")[0]?.trim() || state;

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
    return NextResponse.json({ results, source: "foursquare" });
  }

  const ql = buildOverpassQL(mapping, coords.lat, coords.lon, radius * 1000);
  const elements = await queryOverpass(ql, startedAt);
  if (elements === null) {
    return NextResponse.json({ results: [], error: "O mapa não respondeu agora. Tente de novo em instantes." }, { status: 502 });
  }

  const seen = new Set<string>();
  const results: ScoredLead[] = [];
  for (const el of elements) {
    const lead = elementToLead(el, niche, fallbackCity, state);
    if (!lead || seen.has(lead.id)) continue;
    seen.add(lead.id);
    const s = leadScore(lead);
    results.push({ ...lead, score: s.score, reasons: s.reasons });
    if (results.length >= MAX_RESULTS) break;
  }

  // Item 26 — enriquecimento opcional com o Foursquare. Sem chave, pula
  // direto; com chave, falha nunca bloqueia os resultados do mapa.
  // Pula também quando não sobra tempo no prazo da rota para enriquecer.
  const apiKey = foursquareApiKey();
  if (apiKey && results.length > 0 && Date.now() - startedAt <= ROUTE_DEADLINE_MS - ENRICH_TIMEOUT_MS) {
    await enrichResults(results, apiKey, fallbackCity, state, coords.lat, coords.lon);
  }
  return NextResponse.json({ results, source: "openstreetmap" });
}

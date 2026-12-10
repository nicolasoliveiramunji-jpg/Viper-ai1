// GET /api/hunter/search?niche=...&city=...&state=...&radius_km=15
// Busca REAL de empresas no OpenStreetMap (Overpass + Nominatim).
// Sem chave, sem cadastro, sem cartão. Nunca inventa dados: sem
// avaliação, sem Instagram e sem botão de WhatsApp quando o mapa não
// tem — o score é "sem inventar" (ver lib/score.ts). Se tudo falhar,
// 502 com erro amigável — NUNCA volta para os dados de demonstração.
import { NextResponse } from "next/server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { NICHE_OSM } from "../../../../lib/osm-tags";
import {
  OSM_USER_AGENT, OVERPASS_INSTANCES, UF_NAMES,
  buildOverpassQL, elementToLead, parseNominatim, type OsmElement,
} from "../../../../lib/osm-search";
import { leadScore, type Lead } from "../../../../lib/score";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_RESULTS = 60;
const OVERPASS_TIMEOUT_MS = 25000;
const GEOCODE_TIMEOUT_MS = 8000;
const ROUTE_DEADLINE_MS = 50000;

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
  try {
    const sb = getServiceSupabase();
    if (!sb) return;
    await sb.from("city_coords").insert({ city, state, lat, lon });
  } catch {
    /* cache é opcional — erro de gravação nunca quebra a busca */
  }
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

/** Overpass com fallback entre instâncias. Devolve null se nenhuma responder. */
async function queryOverpass(query: string, startedAt: number): Promise<OsmElement[] | null> {
  for (const base of OVERPASS_INSTANCES) {
    // Não começa uma chamada de 25 s se faltar menos que isso no prazo da rota.
    if (Date.now() - startedAt > ROUTE_DEADLINE_MS - OVERPASS_TIMEOUT_MS) break;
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
  const mapping = NICHE_OSM[niche];
  if (mapping === null) {
    return NextResponse.json({
      results: [],
      unsupported: true,
      error: `O nicho "${niche}" ainda não tem cobertura no mapa do OpenStreetMap. Escolha outro nicho para buscar empresas reais.`,
    }, { status: 400 });
  }
  const radius = [5, 15, 30, 50].includes(radiusKm) ? radiusKm : 15;
  if (!/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }

  const coords = await geocode(city, state);
  if (!coords) {
    return NextResponse.json({ results: [], error: `Não consegui localizar "${city || state}" no mapa. Confira a cidade e tente de novo.` }, { status: 502 });
  }

  const ql = buildOverpassQL(mapping, coords.lat, coords.lon, radius * 1000);
  const elements = await queryOverpass(ql, startedAt);
  if (elements === null) {
    return NextResponse.json({ results: [], error: "O mapa não respondeu agora. Tente de novo em instantes." }, { status: 502 });
  }

  const fallbackCity = city || coords.displayName.split(",")[0]?.trim() || state;
  const seen = new Set<string>();
  const results: (Lead & { score: number; reasons: string[] })[] = [];
  for (const el of elements) {
    const lead = elementToLead(el, niche, fallbackCity, state);
    if (!lead || seen.has(lead.id)) continue;
    seen.add(lead.id);
    const s = leadScore(lead);
    results.push({ ...lead, score: s.score, reasons: s.reasons });
    if (results.length >= MAX_RESULTS) break;
  }
  return NextResponse.json({ results, source: "openstreetmap" });
}

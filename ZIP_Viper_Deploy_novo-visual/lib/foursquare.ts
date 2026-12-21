// Enriquecimento com Foursquare Places API v3 — lib/foursquare.ts
// (item 26 do lote: enriquecimento opcional + item 29: fallback dos
// 6 nichos sem cobertura no OpenStreetMap).
//
// COMO O DONO CONSEGUE A CHAVE (grátis, sem cartão):
//   1. Criar uma conta grátis em https://developer.foursquare.com
//   2. Criar um app (qualquer nome, ex.: "AURORA AI")
//   3. Copiar a "API key" gerada para o app
//   4. Colar no Vercel (projeto viperai → Settings → Environment
//      Variables) como FSQ_API_KEY, em Production, e redeployar.
// Sem a chave, TUDO continua funcionando com os dados do OpenStreetMap:
// o enriquecimento é pulado e os 6 nichos sem cobertura devolvem um
// erro honesto (nunca dados de demonstração).
//
// REGRAS DE HONESTIDADE (não negociáveis):
// - A avaliação do Foursquare vai de 0 a 10; a do Aurora vai de 0 a 5 —
//   por isso o rating é dividido por 2 (9,2 no Foursquare = 4,6 aqui).
// - Só entra no lead o que o Foursquare DEVOLVEU: sem avaliação,
//   sem site ou sem telefone no Foursquare, o campo fica desconhecido
//   (undefined) — nunca inventado e nunca preenchido com chute.
// - O enriquecimento nunca bloqueia os resultados do OpenStreetMap:
//   qualquer falha do Foursquare é ignorada e os dados do mapa seguem.
// - O Instagram NÃO vem do Foursquare (a API não devolve) — só da
//   verificação do site do lead (POST /api/leads/verify).
import { isBrazilianMobile, normalizeEmail, normalizeInstagram, normalizePhotoUrl } from "./osm-search";
import { classifyPresenceUrl } from "./online-presence";
import type { Lead } from "./score";

export const FSQ_SEARCH_URL = "https://api.foursquare.com/v3/places/search";
/** Campos pedidos à API — só o que o Aurora usa. */
export const FSQ_FIELDS = "fsq_id,name,geocodes,location,tel,website,email,rating,stats,photos,social_media";
const FSQ_TIMEOUT_MS = 8000;

/** Chave do servidor (nunca vai para o cliente). undefined = sem chave. */
export function foursquareApiKey(): string | undefined {
  const k = process.env.FSQ_API_KEY?.trim();
  return k ? k : undefined;
}

export type FoursquarePlace = {
  fsq_id: string;
  name?: string;
  geocodes?: { main?: { latitude?: number; longitude?: number } };
  location?: { address?: string; locality?: string; region?: string; postcode?: string; country?: string };
  tel?: string;
  website?: string;
  email?: string;
  photos?: { prefix?: string; suffix?: string }[];
  social_media?: { facebook_id?: string; instagram?: string; twitter?: string };
  /** Avaliação do Foursquare, escala 0–10 (não 0–5!). */
  rating?: number;
  stats?: { total_ratings?: number; total_tips?: number; total_photos?: number };
};

async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export type FoursquareSearchOpts = {
  apiKey: string;
  /** Termo da busca (nome da empresa ou nicho). */
  query: string;
  lat?: number;
  lon?: number;
  /** Alternativa a lat/lon: "Fortaleza, CE, Brasil". */
  near?: string;
  radiusM?: number;
  limit?: number;
  timeoutMs?: number;
};

/** Busca lugares no Foursquare. Lança erro se a API falhar — quem chama
 * decide o que fazer (o Hunter nunca deixa isso quebrar a busca OSM). */
export async function searchFoursquarePlaces(opts: FoursquareSearchOpts): Promise<FoursquarePlace[]> {
  const url = new URL(FSQ_SEARCH_URL);
  url.searchParams.set("query", opts.query);
  url.searchParams.set("fields", FSQ_FIELDS);
  url.searchParams.set("limit", String(Math.min(Math.max(opts.limit ?? 10, 1), 50)));
  if (typeof opts.lat === "number" && typeof opts.lon === "number") {
    url.searchParams.set("ll", `${opts.lat},${opts.lon}`);
    url.searchParams.set("radius", String(Math.min(Math.max(opts.radiusM ?? 15000, 100), 100000)));
  } else if (opts.near) {
    url.searchParams.set("near", opts.near);
  }
  const res = await fetchWithTimeout(url.toString(), opts.timeoutMs ?? FSQ_TIMEOUT_MS, {
    headers: { Authorization: opts.apiKey, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Foursquare ${res.status}`);
  const data: any = await res.json();
  if (!Array.isArray(data?.results)) throw new Error("Foursquare: resposta inesperada");
  return data.results as FoursquarePlace[];
}

/**
 * Lugar do Foursquare → Lead. Sem nome, descarta. Avaliação, nº de
 * avaliações, site e telefone só entram quando a API devolveu — o resto
 * fica desconhecido (undefined), nunca inventado. O rating 0–10 do
 * Foursquare vira 0–5 (dividido por 2, 1 casa decimal).
 */
export function foursquarePlaceToLead(place: FoursquarePlace, niche: string, city: string, state: string): Lead | null {
  const name = (place.name ?? "").trim();
  if (!name) return null;
  const phone = (place.tel ?? "").trim() || undefined;
  const social = place.social_media ?? {};
  const website = (place.website ?? "").trim()
    || (social.facebook_id ? `https://www.facebook.com/${social.facebook_id}` : "")
    || undefined;
  const rating = typeof place.rating === "number" && Number.isFinite(place.rating) && place.rating > 0
    ? Math.round((place.rating / 2) * 10) / 10
    : undefined;
  const reviews = typeof place.stats?.total_ratings === "number" ? place.stats.total_ratings : undefined;
  return {
    id: `fsq-${place.fsq_id}`,
    name, niche, city, state,
    phone,
    whatsapp: isBrazilianMobile(phone) ? phone : undefined,
    instagram: normalizeInstagram(social.instagram),
    website,
    email: normalizeEmail(place.email),
    photoUrl: normalizePhotoUrl(place.photos?.[0]?.prefix && place.photos?.[0]?.suffix ? `${place.photos[0].prefix}800x450${place.photos[0].suffix}` : undefined),
    address: [place.location?.address, place.location?.locality, place.location?.region].filter(Boolean).join(", ") || undefined,
    source: "Foursquare",
    sources: ["Foursquare"],
    rating,
    reviews,
    lat: Number.isFinite(place.geocodes?.main?.latitude) ? place.geocodes?.main?.latitude : undefined,
    lon: Number.isFinite(place.geocodes?.main?.longitude) ? place.geocodes?.main?.longitude : undefined,
    hasSite: classifyPresenceUrl(website) === "own",
    hasWhatsappButton: undefined,
  };
}

/** Normaliza para comparar nomes ("Barbearia Estrela" ≈ "barbearia-estrela"). */
export function normalizePlaceName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Melhor candidato da busca para o nome procurado, por sobreposição de
 * palavras DISTINTIVAS: a palavra genérica do nicho (ex.: "barbearia"
 * em "Barbearia Estrela") é excluída da comparação, e é preciso casar
 * pelo menos 2 palavras com ≥ metade das palavras distintivas — senão
 * "Barbearia Estrela" casaria com "Barbearia do Zé" por uma palavra só.
 * Sem correspondência razoável, devolve null — melhor não enriquecer do
 * que enriquecer com a empresa errada.
 */
export function matchFoursquarePlace(places: FoursquarePlace[], name: string, niche?: string): FoursquarePlace | null {
  const generic = new Set(normalizePlaceName(niche ?? "").split(" ").filter(Boolean));
  const wanted = normalizePlaceName(name).split(" ").filter(Boolean).filter((w) => !generic.has(w));
  if (wanted.length === 0) return null;
  let best: FoursquarePlace | null = null;
  let bestScore = 0;
  let bestHits = 0;
  for (const p of places) {
    const candidate = normalizePlaceName(p.name ?? "");
    if (!candidate) continue;
    const tokens = new Set(candidate.split(" ").filter(Boolean));
    const hits = wanted.filter((w) => tokens.has(w)).length;
    const score = hits / wanted.length;
    if (score > bestScore || (score === bestScore && hits > bestHits)) { bestScore = score; bestHits = hits; best = p; }
  }
  // Exceção: nome com UMA só palavra distintiva (ex.: "Estrela") casa
  // quando essa palavra aparece no candidato (score 1,0) — exigir 2
  // acertos ali tornaria o enriquecimento impossível para esses nomes.
  return bestScore >= 0.5 && (bestHits >= 2 || (wanted.length === 1 && bestHits === 1)) ? best : null;
}

/** Campos que o Foursquare pode enriquecer num lead (só os presentes). */
export type FoursquareEnrichment = {
  rating?: number;
  reviews?: number;
  website?: string;
  phone?: string;
  email?: string;
  photoUrl?: string;
};

/**
 * Enriquecimento de UM lead por nome + cidade: busca no Foursquare,
 * casa pelo nome e devolve só os campos que a API trouxe. null = sem
 * correspondência confiável ou sem campo útil — quem chama mantém os
 * dados do OpenStreetMap como estão. Lança erro se a API falhar.
 */
export async function enrichLeadFromFoursquare(opts: {
  apiKey: string;
  name: string;
  city: string;
  state: string;
  /** Nicho do lead — a palavra genérica dele é excluída do casamento por nome. */
  niche?: string;
  lat?: number;
  lon?: number;
  timeoutMs?: number;
}): Promise<FoursquareEnrichment | null> {
  const places = await searchFoursquarePlaces({
    apiKey: opts.apiKey,
    query: opts.name,
    lat: opts.lat,
    lon: opts.lon,
    near: opts.lat === undefined ? `${opts.city}, ${opts.state}, Brasil` : undefined,
    radiusM: 30000,
    limit: 5,
    timeoutMs: opts.timeoutMs,
  });
  const match = matchFoursquarePlace(places, opts.name, opts.niche);
  if (!match) return null;
  const lead = foursquarePlaceToLead(match, "", opts.city, opts.state);
  if (!lead) return null;
  const out: FoursquareEnrichment = {};
  if (typeof lead.rating === "number") out.rating = lead.rating;
  if (typeof lead.reviews === "number") out.reviews = lead.reviews;
  if (lead.website) out.website = lead.website;
  if (lead.phone) out.phone = lead.phone;
  if (lead.email) out.email = lead.email;
  if (lead.photoUrl) out.photoUrl = lead.photoUrl;
  return Object.keys(out).length > 0 ? out : null;
}

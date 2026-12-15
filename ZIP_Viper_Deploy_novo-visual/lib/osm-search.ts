// Funções puras da busca real (OpenStreetMap) — sem imports de Next ou
// Supabase, para poderem ser testadas isoladamente.
import type { OsmTagQuery } from "./osm-tags";
import type { Lead } from "./score";

export const OSM_USER_AGENT = "AuroraAI/1.0 (contact: nicolasoliveiramunji@gmail.com)";
export const OVERPASS_INSTANCES = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.openstreetmap.fr/api/interpreter",
];

/** Nome do estado por UF (para o Nominatim entender "Fortaleza, Ceará, Brasil"). */
export const UF_NAMES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará",
  DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão",
  MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará",
  PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima",
  SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins",
};

/** Monta a consulta Overpass QL (node/way/relation) para os filtros de tag. */
export function buildOverpassQL(queries: OsmTagQuery[], lat: number, lon: number, radiusM: number): string {
  const around = `(around:${radiusM},${lat},${lon})`;
  const blocks = queries.map((q) => {
    if (q.nameRegex) return `nwr["name"~"${q.nameRegex}",i]${around};`;
    let f = `["${q.key}"="${q.value}"]`;
    if (q.cuisine) f += `["cuisine"~"${q.cuisine}",i]`;
    if (q.extraKey && q.extraValue) f += `["${q.extraKey}"="${q.extraValue}"]`;
    return `nwr${f}${around};`;
  });
  return `[out:json][timeout:25];\n(\n${blocks.join("\n")}\n);\nout center tags;`;
}

/** DDD + 9 + 8 dígitos = celular brasileiro (portanto, WhatsApp). Fixo não é. */
export function isBrazilianMobile(phone: string | undefined | null): boolean {
  if (!phone) return false;
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("55") && d.length === 13) d = d.slice(2);
  return /^[1-9]{2}9\d{8}$/.test(d);
}

/** "@loja" ou URL do Instagram → "@loja". */
export function normalizeInstagram(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let v = raw.trim();
  if (!v) return undefined;
  const m = /instagram\.com\/([A-Za-z0-9._]+)/.exec(v);
  if (m) v = m[1];
  v = v.replace(/^@/, "").replace(/\/$/, "");
  return v ? `@${v}` : undefined;
}

export type OsmElement = { type: string; id: number; tags?: Record<string, string> };
function firstTag(tags: Record<string, string>, ...keys: string[]): string | undefined {
  for (const k of keys) { const v = (tags[k] ?? "").trim(); if (v) return v; }
  return undefined;
}

/**
 * Elemento do Overpass → Lead. Sem nome, descarta (não dá para vender
 * sem saber quem é a empresa). Tudo que o mapa não tem fica desconhecido:
 * avaliação, nº de avaliações e botão de WhatsApp são undefined — nunca
 * inventados. O telefone só vira WhatsApp se for celular brasileiro.
 */
export function elementToLead(el: OsmElement, niche: string, city: string, state: string): Lead | null {
  const tags = el.tags ?? {};
  const name = (tags.name ?? "").trim();
  if (!name) return null;
  // O telefone no OSM pode trazer vários números separados por ";"
  // — fica só o primeiro, senão o link de WhatsApp/ligação sai quebrado.
  const phoneRaw = firstTag(tags, "phone", "contact:phone");
  const phone = phoneRaw?.split(";")[0]?.trim() || undefined;
  const website = firstTag(tags, "website", "contact:website");
  const address = [firstTag(tags, "addr:street"), firstTag(tags, "addr:housenumber"), firstTag(tags, "addr:suburb", "addr:neighbourhood"), firstTag(tags, "addr:city")]
    .filter(Boolean).join(", ") || undefined;
  return {
    id: `osm-${el.type}-${el.id}`,
    name, niche, city, state,
    phone: phone ?? undefined,
    whatsapp: isBrazilianMobile(phone) ? phone : undefined,
    instagram: normalizeInstagram(tags["contact:instagram"]),
    website: website ?? undefined,
    address,
    source: "OpenStreetMap",
    sources: ["OpenStreetMap"],
    sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    rating: undefined,
    reviews: undefined,
    hasSite: !!website,
    hasWhatsappButton: undefined,
  };
}

/** Resposta do Nominatim (search) → coordenadas. */
export function parseNominatim(data: unknown): { lat: number; lon: number; displayName: string } | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const first = data[0] as any;
  const lat = Number(first?.lat), lon = Number(first?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon, displayName: typeof first?.display_name === "string" ? first.display_name : "" };
}

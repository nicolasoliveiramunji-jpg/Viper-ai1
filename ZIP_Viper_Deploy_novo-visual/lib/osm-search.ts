// Funções puras da busca real (OpenStreetMap) — sem imports de Next ou
// Supabase, para poderem ser testadas isoladamente.
import type { OsmTagQuery } from "./osm-tags";
import type { Lead } from "./score";
import { commonsPhotoUrl } from "./lead-photo";
import { classifyPresenceUrl } from "./online-presence";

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

/**
 * Telefone REAL e discável — não basta o campo vir preenchido.
 * Fonte pública devolve lixo no campo de telefone ("unknown", "-",
 * "sem telefone", número sem DDD, data/CEP capturado de um resumo):
 * contar isso como "com telefone" fazia o filtro padrão mostrar
 * empresa sem número utilizável (sem Copiar WhatsApp de verdade).
 * Regras: só dígitos e pontuação telefônica (letra reprova), sem
 * dígito repetido placeholder; Brasil exige DDD + assinante
 * (10/11 dígitos, com 55 na frente 12/13, tronco 0+DDD, ou 0800);
 * fora do Brasil aceita nacional de 8-11 ou internacional com +
 * de 10-15. Nunca "conserta" inventando DDD/DDI que a fonte não deu.
 */
export function isValidPhone(raw: string | undefined | null, country?: string): boolean {
  if (typeof raw !== "string") return false;
  const v = raw.trim();
  if (!v || /[^\d+().\-\s]/.test(v)) return false;
  if (v.indexOf("+") > 0) return false;
  const d = v.replace(/\D/g, "");
  if (d.length < 8 || d.length > 15) return false;
  if (/^(\d)\1+$/.test(d)) return false;
  const brazil = !country || country === "Brasil";
  if (brazil) {
    if (/^0800\d{7}$/.test(d)) return true; // 0800 discável (não é WhatsApp)
    let n = d;
    if (n.startsWith("55") && (n.length === 12 || n.length === 13)) n = n.slice(2);
    else if (n.startsWith("0") && (n.length === 11 || n.length === 12)) n = n.slice(1); // tronco 0+DDD
    if (n.length === 11) return /^[1-9][1-9]9\d{8}$/.test(n); // DDD + celular
    if (n.length === 10) return /^[1-9][1-9][2-9]\d{7}$/.test(n); // DDD + fixo
    return false; // sem DDD (8/9 dígitos) não dá para ligar/copiar
  }
  if (v.startsWith("+")) return d.length >= 10 && !d.startsWith("0");
  return d.length >= 8 && d.length <= 11 && !d.startsWith("0");
}

/** Primeiro número válido do lead (WhatsApp primeiro: é o botão que
 * o usuário copia). Campo inválido é tratado como sem telefone. */
export function validPhoneOf(
  lead: { phone?: string; whatsapp?: string },
  country?: string,
): string | undefined {
  if (isValidPhone(lead.whatsapp, country)) return lead.whatsapp!.trim();
  if (isValidPhone(lead.phone, country)) return lead.phone!.trim();
  return undefined;
}

export function hasValidPhone(
  lead: { phone?: string; whatsapp?: string },
  country?: string,
): boolean {
  return validPhoneOf(lead, country) !== undefined;
}

/**
 * WhatsApp válido/discável de verdade — regra única do Hunter/Online
 * (pedido do Nicolas: só empresa com telefone E WhatsApp; ninguém quer
 * empresa sem WhatsApp). Brasil: só celular DDD+9 (fixo/0800 NÃO é
 * WhatsApp). Fora do Brasil: campo whatsapp explícito e válido da
 * fonte. Espelha o botão "Mandar para o WhatsApp" da tela: quem passa
 * aqui sempre tem o botão habilitado.
 */
export function hasValidWhatsapp(
  lead: { phone?: string; whatsapp?: string },
  country?: string,
): boolean {
  if (!hasValidPhone(lead, country)) return false;
  if (isValidPhone(lead.whatsapp, country) && isBrazilianMobile(lead.whatsapp)) return true;
  if (isValidPhone(lead.phone, country) && isBrazilianMobile(lead.phone)) return true;
  if (isValidPhone(lead.whatsapp, country)) {
    const raw = lead.whatsapp!.trim();
    const digits = raw.replace(/\D/g, "");
    if (digits.length >= 10 && (raw.startsWith("+") ? !digits.startsWith("55") : country !== undefined && country !== "Brasil")) return true;
  }
  return false;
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

/** E-mail só se tiver formato válido — lixo da fonte vira undefined. */
export function normalizeEmail(raw: string | undefined | null): string | undefined {
  const v = (raw ?? "").trim().split(";")[0]?.trim().toLowerCase();
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v : undefined;
}

/** Foto só se for URL http(s) direta informada pela fonte. */
export function normalizePhotoUrl(raw: string | undefined | null): string | undefined {
  const v = (raw ?? "").trim().split(";")[0]?.trim();
  return v && /^https?:\/\/[^\s]+$/i.test(v) ? v : undefined;
}

export type OsmElement = { type: string; id: number; lat?: number; lon?: number; center?: { lat?: number; lon?: number }; tags?: Record<string, string> };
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
export function elementToLead(el: OsmElement, niche: string, city: string, state: string, country?: string): Lead | null {
  const tags = el.tags ?? {};
  const name = (tags.name ?? "").trim();
  if (!name) return null;
  // O telefone no OSM pode trazer vários números separados por ";"
  // — fica só o primeiro, senão o link de WhatsApp/ligação sai quebrado.
  // Tag preenchida com lixo/sem DDD não é telefone: vira undefined
  // para o filtro "Com telefone" e o enriquecimento tratarem certo.
  const phoneRaw = firstTag(tags, "phone", "contact:phone", "contact:mobile", "mobile");
  const phoneCandidate = phoneRaw?.split(";")[0]?.trim() || undefined;
  const phone = isValidPhone(phoneCandidate, country) ? phoneCandidate : undefined;
  const whatsappRaw = firstTag(tags, "contact:whatsapp", "whatsapp")?.split(";")[0]?.trim() || undefined;
  const whatsappTag = isValidPhone(whatsappRaw, country) ? whatsappRaw : undefined;
  // Presença online também mora nas tags contact:*: empresa que só
  // tem Facebook/Instagram no mapa precisa aparecer no AURORA Online
  // (antes só website/contact:website era lido e ela sumia do filtro).
  const website = firstTag(tags, "website", "contact:website", "url",
    "contact:facebook", "facebook", "contact:linktree", "contact:tiktok",
    "contact:youtube", "contact:twitter");
  const address = [firstTag(tags, "addr:street"), firstTag(tags, "addr:housenumber"), firstTag(tags, "addr:suburb", "addr:neighbourhood"), firstTag(tags, "addr:city")]
    .filter(Boolean).join(", ") || undefined;
  return {
    id: `osm-${el.type}-${el.id}`,
    name, niche, city, state,
    phone: phone ?? whatsappTag,
    whatsapp: whatsappTag ?? (isBrazilianMobile(phone) ? phone : undefined),
    instagram: normalizeInstagram(tags["contact:instagram"]),
    website: website ?? undefined,
    email: normalizeEmail(firstTag(tags, "email", "contact:email")),
    photoUrl: normalizePhotoUrl(firstTag(tags, "image", "contact:image"))
      ?? commonsPhotoUrl(firstTag(tags, "image", "wikimedia_commons")),
    address,
    source: "OpenStreetMap",
    sources: ["OpenStreetMap"],
    sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    rating: undefined,
    reviews: undefined,
    lat: Number.isFinite(el.lat ?? el.center?.lat) ? (el.lat ?? el.center?.lat) : undefined,
    lon: Number.isFinite(el.lon ?? el.center?.lon) ? (el.lon ?? el.center?.lon) : undefined,
    hasSite: classifyPresenceUrl(website) === "own",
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

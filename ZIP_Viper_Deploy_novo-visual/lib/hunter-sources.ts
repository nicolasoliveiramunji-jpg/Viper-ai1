// Fontes complementares globais do AURORA Hunter.
//
// O OpenStreetMap é ótimo onde voluntários mapearam as empresas, mas
// cidades pequenas do mundo todo têm buracos enormes. Esta lib junta
// fontes públicas/gratuitas, sempre rotuladas e sem inventar empresa:
// - Foursquare Places (só com FSQ_API_KEY; ver lib/foursquare.ts)
// - Nominatim amenity/name search e Photon (ambos OpenStreetMap)
// - listagens públicas indexadas por Bing RSS e DuckDuckGo HTML,
//   com consultas extras de Instagram/WhatsApp/telefone e uma
//   passada de enriquecimento por empresa (só preenche contato que
//   aparece num resultado público casado pelo nome — nunca inventa)
//
// A web NÃO é uma base de empresas: resultado genérico, lista
// ("melhores academias em..."), notícia e página institucional são
// descartados. Só entra título que parece uma empresa concreta e que
// traz evidência da cidade/nicho no título, resumo ou link. Telefone,
// avaliação, Instagram, endereço e site só entram quando aparecem no
// resultado público; o link da fonte vai junto para conferência.
import { hasValidPhone, isBrazilianMobile, isValidPhone, normalizeEmail, normalizeInstagram, normalizePhotoUrl, validPhoneOf } from "./osm-search";
import type { OsmTagQuery } from "./osm-tags";
import { normalizePlaceName } from "./foursquare";
import type { Lead } from "./score";
import { commonsPhotoUrl, findLeadPhoto } from "./lead-photo";
import { classifyPresenceUrl, hasOwnSite, onlineReason } from "./online-presence";

export type HunterSourceStatus = { name: string; status: string; found: number };
export type HunterPlace = Lead & { source: string; sources: string[] };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const OSM_UA = "AuroraAI/1.0 (contact: nicolasoliveiramunji@gmail.com)";

async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Roda jobs com concorrência limitada: muitas consultas web sem
 * disparar dezenas de requisições simultâneas no mesmo buscador. */
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Termos de busca por nicho: português + inglês (mundo todo). */
export const NICHE_SEARCH_TERMS: Record<string, { pt: string[]; en: string[] }> = {
  "Barbearia": { pt: ["barbearia", "barber shop"], en: ["barber shop", "barbershop"] },
  "Salão de beleza": { pt: ["salão de beleza", "cabeleireiro"], en: ["beauty salon", "hair salon"] },
  "Estética": { pt: ["clínica de estética", "estética"], en: ["beauty clinic", "aesthetics clinic"] },
  "Tatuagem": { pt: ["estúdio de tatuagem", "tatuagem"], en: ["tattoo studio", "tattoo shop"] },
  "Massagem": { pt: ["massagem", "massoterapia"], en: ["massage", "massage therapy"] },
  "Manicure e pedicure": { pt: ["manicure", "nail designer"], en: ["nail salon", "manicure"] },
  "Spa": { pt: ["spa"], en: ["spa"] },
  "Depilação": { pt: ["depilação"], en: ["waxing salon", "hair removal"] },
  "Design de sobrancelha": { pt: ["design de sobrancelha", "sobrancelha"], en: ["eyebrow studio", "brow bar"] },
  "Restaurante": { pt: ["restaurante"], en: ["restaurant"] },
  "Lanchonete": { pt: ["lanchonete", "lanches"], en: ["snack bar", "fast food"] },
  "Pizzaria": { pt: ["pizzaria"], en: ["pizzeria", "pizza restaurant"] },
  "Padaria": { pt: ["padaria", "panificadora"], en: ["bakery"] },
  "Hamburgueria": { pt: ["hamburgueria", "burger"], en: ["burger restaurant", "hamburger"] },
  "Cafeteria": { pt: ["cafeteria", "café"], en: ["coffee shop", "cafe"] },
  "Sorveteria": { pt: ["sorveteria", "açaí e sorvete"], en: ["ice cream shop", "gelato"] },
  "Marmita": { pt: ["marmita", "marmitaria"], en: ["meal prep", "lunch delivery"] },
  "Açaí": { pt: ["açaí", "açaiteria"], en: ["acai shop", "acai"] },
  "Dentista": { pt: ["dentista", "clínica odontológica"], en: ["dentist", "dental clinic"] },
  "Clínica médica": { pt: ["clínica médica", "centro médico"], en: ["medical clinic", "doctor"] },
  "Farmácia": { pt: ["farmácia", "drogaria"], en: ["pharmacy", "drugstore"] },
  "Fisioterapia": { pt: ["fisioterapia", "clínica de fisioterapia"], en: ["physiotherapy", "physical therapy"] },
  "Psicologia": { pt: ["psicólogo", "clínica de psicologia"], en: ["psychologist", "psychology clinic"] },
  "Nutricionista": { pt: ["nutricionista", "nutrição"], en: ["nutritionist", "dietitian"] },
  "Laboratório": { pt: ["laboratório de análises", "laboratório"], en: ["medical laboratory", "lab tests"] },
  "Ótica": { pt: ["ótica"], en: ["optician", "optical store"] },
  "Veterinária": { pt: ["clínica veterinária", "veterinário"], en: ["veterinary clinic", "veterinarian"] },
  "Mecânica": { pt: ["oficina mecânica", "mecânica automotiva"], en: ["auto repair", "car mechanic"] },
  "Lava-jato": { pt: ["lava jato", "lava rápido"], en: ["car wash"] },
  "Eletricista": { pt: ["eletricista"], en: ["electrician"] },
  "Encanador": { pt: ["encanador", "desentupidora"], en: ["plumber", "plumbing"] },
  "Chaveiro": { pt: ["chaveiro"], en: ["locksmith"] },
  "Marcenaria": { pt: ["marcenaria", "móveis planejados"], en: ["carpentry", "cabinet maker"] },
  "Vidraçaria": { pt: ["vidraçaria"], en: ["glass shop", "glazier"] },
  "Dedetização": { pt: ["dedetização", "controle de pragas"], en: ["pest control"] },
  "Limpeza": { pt: ["empresa de limpeza", "limpeza"], en: ["cleaning service", "cleaners"] },
  "Loja de roupas": { pt: ["loja de roupas", "moda"], en: ["clothing store", "fashion store"] },
  "Mercado": { pt: ["mercado", "supermercado"], en: ["supermarket", "grocery store"] },
  "Pet shop": { pt: ["pet shop", "agropecuária"], en: ["pet shop", "pet store"] },
  "Papelaria": { pt: ["papelaria"], en: ["stationery store", "office supplies"] },
  "Floricultura": { pt: ["floricultura", "flores"], en: ["florist", "flower shop"] },
  "Joalheria": { pt: ["joalheria", "joias"], en: ["jewelry store", "jeweller"] },
  "Loja de móveis": { pt: ["loja de móveis", "móveis"], en: ["furniture store"] },
  "Eletrônicos": { pt: ["loja de eletrônicos", "eletrônicos"], en: ["electronics store"] },
  "Calçados": { pt: ["loja de calçados", "calçados"], en: ["shoe store"] },
  "Advocacia": { pt: ["advocacia", "escritório de advocacia"], en: ["law firm", "lawyer"] },
  "Contabilidade": { pt: ["contabilidade", "escritório contábil"], en: ["accounting firm", "accountant"] },
  "Arquitetura": { pt: ["arquitetura", "arquiteto"], en: ["architecture firm", "architect"] },
  "Engenharia": { pt: ["engenharia", "engenheiro"], en: ["engineering firm", "engineer"] },
  "Marketing": { pt: ["agência de marketing", "marketing digital"], en: ["marketing agency"] },
  "Consultoria": { pt: ["consultoria"], en: ["consulting firm", "consultant"] },
  "Imobiliária": { pt: ["imobiliária"], en: ["real estate agency", "estate agent"] },
  "Corretora": { pt: ["corretora de seguros", "seguros"], en: ["insurance agency", "insurance broker"] },
  "Fotografia": { pt: ["fotógrafo", "estúdio fotográfico"], en: ["photographer", "photography studio"] },
  "Escola": { pt: ["escola", "colégio"], en: ["school"] },
  "Curso de inglês": { pt: ["curso de inglês", "escola de inglês"], en: ["english school", "language school"] },
  "Autoescola": { pt: ["autoescola", "centro de formação de condutores"], en: ["driving school"] },
  "Reforço escolar": { pt: ["reforço escolar", "aulas particulares"], en: ["tutoring", "private tutor"] },
  "Aula de música": { pt: ["aula de música", "escola de música"], en: ["music school", "music lessons"] },
  "Aula de dança": { pt: ["aula de dança", "escola de dança"], en: ["dance school", "dance studio"] },
  "Informática": { pt: ["informática", "assistência técnica computador"], en: ["computer store", "computer repair"] },
  "Idiomas": { pt: ["escola de idiomas", "curso de idiomas"], en: ["language school"] },
  "Pré-vestibular": { pt: ["pré-vestibular", "cursinho"], en: ["test prep", "prep school"] },
  "Academia": { pt: ["academia", "academia de ginástica"], en: ["gym", "fitness center"] },
  "Crossfit": { pt: ["crossfit", "box crossfit"], en: ["crossfit gym"] },
  "Pilates": { pt: ["pilates", "studio pilates"], en: ["pilates studio"] },
  "Yoga": { pt: ["yoga", "studio yoga"], en: ["yoga studio"] },
  "Natação": { pt: ["natação", "escola de natação"], en: ["swimming school", "swim lessons"] },
  "Artes marciais": { pt: ["artes marciais", "jiu jitsu"], en: ["martial arts", "jiu jitsu"] },
  "Personal trainer": { pt: ["personal trainer"], en: ["personal trainer"] },
  "Studio de dança": { pt: ["studio de dança", "escola de dança"], en: ["dance studio"] },
  "Boxe": { pt: ["boxe", "academia de boxe"], en: ["boxing gym"] },
  "Hotel": { pt: ["hotel"], en: ["hotel"] },
  "Pousada": { pt: ["pousada"], en: ["guest house", "bed and breakfast"] },
  "Salão de festas": { pt: ["salão de festas", "espaço de eventos"], en: ["event venue", "party hall"] },
  "Buffet": { pt: ["buffet", "buffet infantil"], en: ["catering", "event venue"] },
  "Locadora": { pt: ["locadora de veículos", "aluguel de carros"], en: ["car rental"] },
  "Lavanderia": { pt: ["lavanderia"], en: ["laundry", "laundromat"] },
};

const PT_COUNTRIES = new Set(["Brasil", "Portugal", "Angola", "Moçambique", "Cabo Verde", "Guiné-Bissau", "São Tomé e Príncipe", "Timor-Leste"]);
export function nicheTerms(niche: string, country: string): string[] {
  const t = NICHE_SEARCH_TERMS[niche] ?? { pt: [niche.toLowerCase()], en: [niche.toLowerCase()] };
  return PT_COUNTRIES.has(country) ? [...t.pt, ...t.en] : [...t.en, ...t.pt];
}

export function cleanText(s: string): string {
  return s
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bbox(lat: number, lon: number, radiusKm: number): [number, number, number, number] {
  const dLat = radiusKm / 111.32;
  const dLon = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}

export type PlaceSearchOpts = {
  /** "online" = AURORA Online: prioriza empresa sem site próprio e
   * evidência de presença online no enriquecimento/expansão. */
  mode?: "hunter" | "online";
  niche: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  radiusKm: number;
  mapping: OsmTagQuery[] | null;
  timeoutMs?: number;
};

function baseLead(opts: PlaceSearchOpts, partial: Partial<Lead> & { id: string; name: string }, source: string): HunterPlace {
  return {
    niche: opts.niche,
    city: opts.city,
    state: opts.state,
    hasSite: classifyPresenceUrl(partial.website) === "own",
    hasWhatsappButton: undefined,
    ...partial,
    source,
    sources: [source],
  } as HunterPlace;
}

/* ---------------- Nominatim (OpenStreetMap) ---------------- */

export function parseNominatimPlaces(data: unknown, opts: PlaceSearchOpts): HunterPlace[] {
  if (!Array.isArray(data)) return [];
  const out: HunterPlace[] = [];
  for (const raw of data as any[]) {
    const lat = Number(raw?.lat), lon = Number(raw?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (distanceKm(opts.lat, opts.lon, lat, lon) > opts.radiusKm * 1.15) continue;
    const tags = (raw?.extratags ?? {}) as Record<string, string>;
    const named = (raw?.namedetails ?? {}) as Record<string, string>;
    const display = typeof raw?.display_name === "string" ? raw.display_name : "";
    const name = (named.name || tags.name || display.split(",")[0] || "").trim();
    if (!name || normalizePlaceName(name) === normalizePlaceName(opts.city)) continue;
    // Amenity search pode devolver rua/bairro/cidade: só POI concreto.
    const cls = String(raw?.class ?? "");
    if (["highway", "place", "boundary", "natural", "waterway", "railway"].includes(cls)) continue;
    const phoneCandidate = (tags.phone || tags["contact:phone"] || tags["contact:mobile"] || "").split(";")[0]?.trim() || undefined;
    const phone = isValidPhone(phoneCandidate, opts.country) ? phoneCandidate : undefined;
    const website = (tags.website || tags["contact:website"] || tags.url
      || tags["contact:facebook"] || tags.facebook || tags["contact:linktree"]
      || tags["contact:tiktok"] || tags["contact:youtube"] || tags["contact:twitter"] || "").trim() || undefined;
    const address = display.split(",").slice(1, 4).join(",").trim() || undefined;
    out.push(baseLead(opts, {
      id: `nominatim-${raw?.osm_type ?? "x"}-${raw?.osm_id ?? hash(name + lat + lon)}`,
      name, phone, whatsapp: isBrazilianMobile(phone) ? phone : undefined,
      instagram: normalizeInstagram(tags["contact:instagram"]),
      website, address, lat, lon,
      email: normalizeEmail(tags.email || tags["contact:email"]),
      photoUrl: normalizePhotoUrl(tags.image || tags["contact:image"]) ?? commonsPhotoUrl(tags.image || tags["wikimedia_commons"]),
      sourceUrl: raw?.osm_type && raw?.osm_id ? `https://www.openstreetmap.org/${raw.osm_type}/${raw.osm_id}` : undefined,
    }, "OpenStreetMap"));
  }
  return out;
}

export async function searchNominatimPlaces(opts: PlaceSearchOpts): Promise<HunterPlace[]> {
  const [minLon, minLat, maxLon, maxLat] = bbox(opts.lat, opts.lon, opts.radiusKm);
  const terms = nicheTerms(opts.niche, opts.country);
  const raw = NICHE_SEARCH_TERMS[opts.niche];
  // Amenity search "[gym]" só entende o termo OSM em inglês; name
  // search com cidade pega quem foi mapeado só pelo nome. Até 4
  // consultas (limit 50 é o teto da API), sequenciais pelo 1 req/s.
  const queries = Array.from(new Set([
    raw?.en[0] ? `[${raw.en[0]}]` : `[${terms[terms.length - 1]}]`,
    `${terms[0]} ${opts.city}`,
    terms[1] && terms[1] !== terms[0] ? `${terms[1]} ${opts.city}` : "",
    raw?.en[1] ? `[${raw.en[1]}]` : "",
  ].filter(Boolean))).slice(0, 4);
  const all: HunterPlace[] = [];
  let answered = 0;
  for (let i = 0; i < queries.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1100)); // política: 1 req/s
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", queries[i]);
    url.searchParams.set("viewbox", `${minLon},${maxLat},${maxLon},${minLat}`);
    url.searchParams.set("bounded", "1");
    url.searchParams.set("limit", "50");
    url.searchParams.set("extratags", "1");
    url.searchParams.set("namedetails", "1");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", PT_COUNTRIES.has(opts.country) ? "pt-BR" : "en");
    try {
      const res = await fetchWithTimeout(url.toString(), Math.min(opts.timeoutMs ?? 9000, 7000), {
        headers: { "User-Agent": OSM_UA, Referer: "https://aurora-ai-app.vercel.app" },
      });
      if (!res.ok) continue;
      answered++;
      all.push(...parseNominatimPlaces(await res.json(), opts));
    } catch { /* uma consulta falhar não apaga as outras */ }
  }
  if (answered === 0) throw new Error("Nominatim não respondeu");
  return all;
}

/* ---------------- Photon (OpenStreetMap) ---------------- */

export function parsePhotonPlaces(data: unknown, opts: PlaceSearchOpts): HunterPlace[] {
  const features = (data as any)?.features;
  if (!Array.isArray(features)) return [];
  const wantedTags = new Set((opts.mapping ?? []).filter((q) => !q.nameRegex).map((q) => `${q.key}:${q.value}`));
  const out: HunterPlace[] = [];
  for (const f of features as any[]) {
    const p = f?.properties ?? {};
    const coords = f?.geometry?.coordinates;
    const lon = Number(coords?.[0]), lat = Number(coords?.[1]);
    const name = typeof p.name === "string" ? p.name.trim() : "";
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (distanceKm(opts.lat, opts.lon, lat, lon) > opts.radiusKm * 1.15) continue;
    const tag = p.osm_key && p.osm_value ? `${p.osm_key}:${p.osm_value}` : "";
    if (wantedTags.size && tag && !wantedTags.has(tag)) continue;
    if (["city", "town", "village", "state", "country", "street", "locality"].includes(String(p.type ?? ""))) continue;
    const address = [p.housenumber, p.street, p.district, p.city].filter(Boolean).join(", ") || undefined;
    out.push(baseLead(opts, {
      id: `photon-${p.osm_type ?? "x"}-${p.osm_id ?? hash(name + lat + lon)}`,
      name,
      city: typeof p.city === "string" && p.city ? p.city : opts.city,
      state: typeof p.state === "string" && p.state && opts.country !== "Brasil" ? p.state : opts.state,
      address, lat, lon,
      sourceUrl: p.osm_type && p.osm_id ? `https://www.openstreetmap.org/${String(p.osm_type).toLowerCase()}/${p.osm_id}` : undefined,
    }, "OpenStreetMap"));
  }
  return out;
}

export async function searchPhotonPlaces(opts: PlaceSearchOpts): Promise<HunterPlace[]> {
  const [minLon, minLat, maxLon, maxLat] = bbox(opts.lat, opts.lon, opts.radiusKm);
  const terms = nicheTerms(opts.niche, opts.country);
  // Um termo só devolve no máximo 50 e enviesa para quem tem o termo
  // no nome; até 3 termos (pt + en) em paralelo, dedupe no merge.
  const queries = Array.from(new Set([terms[0], terms[1], terms[terms.length - 1]].filter(Boolean))).slice(0, 3);
  const settled = await Promise.allSettled(queries.map(async (term) => {
    const url = new URL("https://photon.komoot.io/api/");
    url.searchParams.set("q", `${term} ${opts.city}`.trim());
    url.searchParams.set("lat", String(opts.lat));
    url.searchParams.set("lon", String(opts.lon));
    url.searchParams.set("bbox", `${minLon},${minLat},${maxLon},${maxLat}`);
    url.searchParams.set("limit", "50");
    url.searchParams.set("lang", PT_COUNTRIES.has(opts.country) ? "pt" : "en");
    for (const q of (opts.mapping ?? []).filter((x) => !x.nameRegex).slice(0, 6)) {
      url.searchParams.append("osm_tag", `${q.key}:${q.value}`);
    }
    const res = await fetchWithTimeout(url.toString(), Math.min(opts.timeoutMs ?? 9000, 8000), {
      headers: { "User-Agent": OSM_UA, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Photon ${res.status}`);
    return parsePhotonPlaces(await res.json(), opts);
  }));
  const ok = settled.filter((s): s is PromiseFulfilledResult<HunterPlace[]> => s.status === "fulfilled");
  if (ok.length === 0) throw new Error("Photon não respondeu");
  return ok.flatMap((s) => s.value);
}

/* ---------------- Web pública (Brave + Bing RSS + DuckDuckGo) ---------------- */

export type WebItem = { title: string; link: string; description: string; engine: "Bing" | "DuckDuckGo" | "Brave" };

const DIRECTORY_DOMAINS = [
  "google.com", "maps.google", "bing.com", "duckduckgo.com", "tripadvisor.", "yelp.", "foursquare.com",
  "guiamais.com.br", "telelistas.net", "apontador.com.br", "soludo.com.br", "cnpj.biz", "empresaqui.com.br",
  "econodata.com.br", "infobel.com", "yellowpages.", "pagesjaunes.", "hotfrog.", "cylex.", "brownbook.net",
  "chamberofcommerce.com", "mapquest.com", "apple.com", "openstreetmap.org", "wikimapia.org", "wikipedia.org",
  "youtube.com", "tiktok.com", "linkedin.com", "linktr.ee", "bestbarbers.app", "topsalao.com",
  "divulgaempresasmarketing.com.br", "agendamentos.", "booksy.com", "treatwell.", "fresha.com",
  "doctoralia.", "ifood.com.br", "rappi.", "ubereats.", "justeat.", "thefork.", "zomato.",
  "hotels.com", "booking.com", "expedia.", "trivago.", "airbnb.", "kayak.",
  "gov.br", "prefeitura", "jusbrasil.com.br", "reclameaqui.com.br",
];
const SOCIAL_DOMAINS = ["instagram.com", "facebook.com", "fb.com"];
const GENERIC_TITLE = /\b(melhores|top\s*\d+|lista de|guia de|empresas de|onde encontrar|perto de mim|near me|best\s+\d*|top\s+\d+|list of|directory|diretório|resultados? para|search results|avaliações de|reviews of|horário de funcionamento|opening hours|telefone e endereço|phone and address|como chegar|directions)\b/i;

function hostOf(link: string): string {
  try { return new URL(link).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}
function isDomain(host: string, list: string[]): boolean {
  return list.some((d) => host === d || host.endsWith(`.${d}`) || host.includes(d));
}

/** Telefone/WhatsApp SÓ quando aparece no resultado público:
 * link wa.me/api.whatsapp, rótulo (WhatsApp/telefone/contato) ou
 * formato telefônico claro. Número solto de 8-9 dígitos sem rótulo
 * não entra (pode ser CEP, data, código) — nada é inventado. */
export function extractContact(text: string, country?: string): { phone?: string; whatsapp?: string } {
  const wa = /(?:wa\.me\/|api\.whatsapp\.com\/send\?phone=|whatsapp\.com\/send\?phone=)(\+?\d{10,15})/i.exec(text);
  if (wa) {
    const digits = wa[1].replace(/\D/g, "");
    const phone = `+${digits}`;
    // wa.me com placeholder/repetido não é número de ninguém.
    if (isValidPhone(phone, country) || isValidPhone(phone)) return { phone, whatsapp: phone };
    return {};
  }
  const labeled = /(?:whatsapp|whats|telefone|fone|celular|contato|ligue|phone|tel\.?)\s*[:\-]?\s*(\+?\d[\d\s().-]{7,17}\d)/i.exec(text);
  const patterns = [
    /\+\d{1,3}[\s().-]*\d{2,4}[\s().-]*\d{3,5}[\s.-]*\d{4}\b/,
    /\(\d{2}\)\s*9?\d{4}[- ]\d{4}\b/,
    /\b\d{2}\s9\d{4}[- ]\d{4}\b/,
    /\b\d{2}\s[2-5]\d{3}[- ]\d{4}\b/,
    /\b0\d{2,4}[\s.-]\d{3,4}[\s.-]\d{3,4}\b/,
  ];
  let phone: string | undefined;
  // Só número discável entra (isValidPhone): rótulo "contato:" seguido
  // de 8 dígitos sem DDD, CEP ou data NÃO é telefone — antes isso
  // contava como "com telefone" e bloqueava o enriquecimento real.
  if (labeled && isValidPhone(labeled[1].trim(), country)) phone = labeled[1].trim();
  if (!phone) {
    for (const re of patterns) {
      const m = re.exec(text);
      if (m && isValidPhone(m[0].trim(), country)) { phone = m[0].trim(); break; }
    }
  }
  if (!phone) return {};
  // WhatsApp só com evidência: rótulo whatsapp perto do número ou
  // celular brasileiro (9 dígitos com DDD) — mesmo critério de antes.
  const nearWhats = /whatsapp|whats\b/i.test(text.slice(Math.max(0, text.indexOf(phone) - 40), text.indexOf(phone) + phone.length + 10));
  return { phone, whatsapp: nearWhats || isBrazilianMobile(phone) ? phone : undefined };
}

function extractRating(text: string): { rating?: number | null; reviews?: number | null } {
  const m = /\b([0-5](?:[.,]\d)?)\s*(?:★|stars?|estrelas?)?\s*\(\s*(\d{1,6})\s*(?:avaliações|avaliacoes|reviews?|ratings?)?\s*\)/i.exec(text)
    ?? /\b([0-5](?:[.,]\d)?)\s*(?:de\s*5|\/\s*5|★|stars?|estrelas?)\b[^.]{0,40}?(\d{1,6})\s*(?:avaliações|avaliacoes|reviews?)/i.exec(text);
  if (!m) return {};
  const rating = Number(m[1].replace(",", "."));
  const reviews = Number(m[2]);
  return {
    rating: rating > 0 && rating <= 5 ? rating : undefined,
    reviews: Number.isFinite(reviews) && reviews > 0 ? reviews : undefined,
  };
}

const IG_RESERVED = new Set(["p", "reel", "reels", "explore", "stories", "accounts", "instagram", "direct", "tv"]);
export function extractInstagram(item: WebItem): string | undefined {
  // 1) URL do perfil no link/resumo. 2) "@handle" colado num rótulo
  // Instagram/insta/ig no resumo. 3) "@handle" no título. "@" solto
  // no resumo não entra: pode ser menção a terceiro ou e-mail.
  const fromText = /instagram\.com\/([A-Za-z0-9._]{3,30})/i.exec(`${item.link} ${item.description} ${item.title}`)
    ?? /(?:instagram|insta|\big\b)[^@]{0,30}@([A-Za-z0-9._]{3,30})/i.exec(item.description)
    ?? /@([A-Za-z0-9._]{3,30})\b/.exec(item.title);
  if (!fromText) return undefined;
  const handle = fromText[1].replace(/[./]+$/, "");
  if (handle.length < 3 || IG_RESERVED.has(handle.toLowerCase())) return undefined;
  return normalizeInstagram(handle);
}

function cleanBusinessName(title: string, opts: PlaceSearchOpts): string {
  let name = cleanText(title)
    .replace(/\s*[•·]\s*Instagram.*$/i, "")
    .replace(/\s*\(@[A-Za-z0-9._]+\)\s*$/i, "")
    .replace(/\s*[-–—|]\s*(Instagram|Facebook|Google Maps|TripAdvisor|Yelp|Foursquare).*$/i, "")
    .trim();
  const parts = name.split(/\s+(?:[-–—|]|::)\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    const cityNorm = normalizePlaceName(opts.city);
    const terms = nicheTerms(opts.niche, opts.country).map(normalizePlaceName);
    const scored = parts.map((p, index) => {
      const n = normalizePlaceName(p);
      let score = Math.min(p.length, 60) / 60 + (index === 0 ? 1.5 : 0);
      if (cityNorm && n === cityNorm) score -= 3;
      if (terms.some((t) => n === t)) score -= 3;
      // "Academia em Potirendaba" é descrição genérica, não nome.
      if (cityNorm && n.includes(cityNorm) && terms.some((t) => n.includes(t))) score -= 4;
      if (GENERIC_TITLE.test(p)) score -= 4;
      if (/\b(telefone|endereço|endereco|horário|horario|avaliações|reviews|phone|address)\b/i.test(p)) score -= 2;
      return { p, score };
    }).sort((a, b) => b.score - a.score);
    name = scored[0].p;
  }
  name = name
    .replace(new RegExp(`\\s*[-–—,]\\s*${opts.city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*$`, "i"), "")
    .replace(/\s+/g, " ")
    .trim();
  return name.slice(0, 90);
}

export function webItemToLead(item: WebItem, opts: PlaceSearchOpts): HunterPlace | null {
  const host = hostOf(item.link);
  if (!host || !item.title) return null;
  const title = cleanText(item.title);
  const desc = cleanText(item.description);
  const haystack = normalizePlaceName(`${title} ${desc} ${item.link}`);
  const cityNorm = normalizePlaceName(opts.city);
  const terms = nicheTerms(opts.niche, opts.country).map(normalizePlaceName);
  const hasCity = !!cityNorm && haystack.includes(cityNorm);
  // Evidência de nicho: termo inteiro OU palavra distintiva dele
  // ("barber" em "Barber Shop", "odonto" não; "beleza" sozinha é
  // genérica demais e fica de fora). Sem isso, perfil real cuja bio
  // diz só "barber | Potirendaba" era descartado.
  const GENERIC_TOKENS = new Set(["loja", "clinica", "studio", "escola", "centro", "empresa", "servicos", "beleza", "shop", "store", "center", "salon", "salao", "aula", "curso", "casa", "de", "do", "da", "e"]);
  const hayWords = new Set(haystack.split(" "));
  const hasNiche = terms.some((t) => t && haystack.includes(t))
    || terms.flatMap((t) => t.split(" ")).some((w) => w.length >= 4 && !GENERIC_TOKENS.has(w) && hayWords.has(w));
  const { phone, whatsapp } = extractContact(`${title} ${desc} ${item.link}`, opts.country);
  const isSocial = isDomain(host, SOCIAL_DOMAINS);
  const isDirectory = isDomain(host, DIRECTORY_DOMAINS);

  if (GENERIC_TITLE.test(title)) return null;
  if (/\b(prefeitura|secretaria|portal do cidadão|notícias|noticias|news|jornal|blog)\b/i.test(title) && !hasNiche) return null;
  // Sem evidência local não entra: cidade no resultado ou telefone +
  // nicho. Isso evita transformar página genérica em "empresa".
  if (!hasCity && !(phone && hasNiche)) return null;
  if (!hasNiche && !isSocial && !isDirectory) return null;

  let name = cleanBusinessName(title, opts);
  if (isSocial) {
    name = name.replace(/\s*(?:no|on)\s+(Instagram|Facebook).*$/i, "").trim();
    if (/^(instagram|facebook|post|reel|photo|foto|vídeo|video)\b/i.test(name)) return null;
  }
  const nameNorm = normalizePlaceName(name);
  if (!name || name.length < 3 || nameNorm === cityNorm || terms.includes(nameNorm)) return null;
  if (/^(home|início|inicio|bem[- ]vindo|welcome)$/i.test(name)) return null;

  const { rating, reviews } = extractRating(`${title} ${desc}`);
  const instagram = extractInstagram(item);
  const addressMatch = /(?:endereço|endereco|address)\s*[:\-]\s*([^|•]{8,110})/i.exec(desc);
  const presenceKind = classifyPresenceUrl(item.link);
  const website = !isSocial && !isDirectory ? item.link
    : ["instagram", "facebook", "tiktok", "linktree", "social"].includes(presenceKind) ? item.link
    : undefined;
  return baseLead(opts, {
    id: `web-${hash(`${nameNorm}|${host}|${opts.city}`)}`,
    name,
    phone,
    whatsapp,
    instagram,
    website,
    rating,
    reviews,
    address: addressMatch ? addressMatch[1].trim().replace(/\s+/g, " ") : undefined,
    sourceUrl: item.link,
  }, `Web (${item.engine})`);
}

function parseBingRss(xml: string): WebItem[] {
  const items: WebItem[] = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const body = m[1];
    const pick = (tag: string) => {
      const hit = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(body);
      return hit ? cleanText(hit[1].replace(/^<!\[CDATA\[|\]\]>$/g, "")) : "";
    };
    const link = pick("link");
    if (link) items.push({ title: pick("title"), link, description: pick("description"), engine: "Bing" });
  }
  return items;
}

function parseDuckDuckGo(html: string): WebItem[] {
  const items: WebItem[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="result__a"|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    let link = cleanText(m[1]);
    try {
      const u = new URL(link, "https://duckduckgo.com");
      link = u.searchParams.get("uddg") ?? link;
    } catch { /* mantém */ }
    const snippet = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(m[3])
      ?? /class="result__snippet"[^>]*>([\s\S]*?)<\/td>/.exec(m[3]);
    items.push({ title: cleanText(m[2]), link, description: snippet ? cleanText(snippet[1]) : "", engine: "DuckDuckGo" });
  }
  return items;
}

async function fetchBingItems(query: string, first: number, timeoutMs: number): Promise<WebItem[]> {
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("format", "rss");
  url.searchParams.set("q", query);
  url.searchParams.set("count", "20");
  url.searchParams.set("cc", "BR");
  url.searchParams.set("setlang", "pt-BR");
  url.searchParams.set("mkt", "pt-BR");
  url.searchParams.set("first", String(first));
  const res = await fetchWithTimeout(url.toString(), timeoutMs, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`Bing ${res.status}`);
  return parseBingRss(await res.text());
}


/** Brave Search público: o Bing RSS passou a devolver resultados sem
 * relação com a consulta (testado 2026-12-22: busca por empresa+cidade
 * retornava páginas de ajuda do Google/Chegg) e o DuckDuckGo responde
 * 202 anti-robô. O Brave devolve a página pública certa (Instagram/
 * Facebook/site) no HTML; o link real é reconstruído do <cite>
 * (domínio › caminho), nunca do redirect opaco /go/v1. Sem captcha
 * resolvido nem login: se bloquear, falha honesta e cai no Bing. */
export function parseBraveItems(html: string): WebItem[] {
  const items: WebItem[] = [];
  const chunks = html.split(/data-pos="\d+" data-type="web"/).slice(1);
  for (const chunk of chunks.slice(0, 20)) {
    const cite = /<cite[^>]*class="snippet-url[^"]*"[^>]*>([\s\S]*?)<\/cite>/.exec(chunk);
    const titleM = /class="title search-snippet-title[^"]*" title="([^"]*)"/.exec(chunk);
    if (!cite || !titleM) continue;
    const citeText = cleanText(cite[1]).replace(/^https?:\/\//i, "");
    const parts = citeText.split(/\s*›\s*/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(parts[0])) continue;
    const path = parts.slice(1).map((x) => encodeURIComponent(x.replace(/\s+/g, "-"))).join("/");
    const link = `https://${parts[0].toLowerCase()}${path ? `/${path}` : ""}`;
    const descM = /class="generic-snippet[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<!--\]-->/.exec(chunk)
      ?? /class="content[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(chunk);
    items.push({
      title: cleanText(titleM[1]),
      link,
      description: descM ? cleanText(descM[1]).slice(0, 500) : "",
      engine: "Brave",
    });
  }
  return items;
}

// Brave limita rajada (429 testado com UA de navegador em sequência):
// fila serial com respiro entre consultas, UA honesto da AURORA.
let braveChain: Promise<unknown> = Promise.resolve();
let braveLastAt = 0;
async function fetchBraveItems(query: string, timeoutMs: number): Promise<WebItem[]> {
  const run = async (): Promise<WebItem[]> => {
    const wait = Math.max(0, 1200 - (Date.now() - braveLastAt));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    braveLastAt = Date.now();
    return fetchBraveItemsNow(query, timeoutMs);
  };
  const result = braveChain.then(run, run);
  braveChain = result.catch(() => undefined);
  return result;
}

async function fetchBraveItemsNow(query: string, timeoutMs: number): Promise<WebItem[]> {
  const url = new URL("https://search.brave.com/search");
  url.searchParams.set("q", query);
  url.searchParams.set("source", "web");
  const res = await fetchWithTimeout(url.toString(), timeoutMs, {
    headers: { "User-Agent": "AuroraAI/1.0 (+https://aurora-ai-app.vercel.app)", "Accept-Language": "pt-BR,pt;q=0.9" },
  });
  if (!res.ok) throw new Error(`Brave ${res.status}`);
  const html = await res.text();
  if (/captcha|verify you are human|unusual traffic/i.test(html) && !html.includes("data-pos=")) {
    throw new Error("Brave captcha");
  }
  return parseBraveItems(html);
}

async function fetchDuckDuckGoItems(query: string, timeoutMs: number): Promise<WebItem[]> {
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", query);
  const res = await fetchWithTimeout(url.toString(), timeoutMs, { headers: { "User-Agent": UA } });
  const html = await res.text();
  if (/captcha|bots use duckduckgo|anomaly/i.test(html)) throw new Error("captcha");
  if (!res.ok) throw new Error(`DuckDuckGo ${res.status}`);
  return parseDuckDuckGo(html);
}

export async function searchWebListings(opts: PlaceSearchOpts): Promise<{ leads: HunterPlace[]; statuses: HunterSourceStatus[] }> {
  const terms = nicheTerms(opts.niche, opts.country);
  const place = [opts.city, opts.state, opts.country].filter(Boolean).join(" ");
  const pt = PT_COUNTRIES.has(opts.country);
  const t0 = terms[0], t1 = terms[1] && terms[1] !== terms[0] ? terms[1] : "";
  const last = terms[terms.length - 1];
  // Consultas de contato (Instagram/WhatsApp/telefone) são as que
  // trazem empresa pequena de cidade pequena: ela raramente tem
  // site, mas quase sempre tem perfil e número indexados.
  const queries = Array.from(new Set([
    `"${t0}" "${opts.city}" ${opts.state} ${pt ? "telefone endereço" : "phone address"}`,
    `${t0} ${pt ? "em" : "in"} ${place}`,
    t1 ? `"${t1}" "${opts.city}" ${opts.country}` : "",
    `site:instagram.com "${t0}" "${opts.city}"`,
    t1 ? `site:instagram.com "${t1}" "${opts.city}"` : `site:instagram.com ${t0} ${opts.city} ${opts.state}`,
    `${t0} ${opts.city} whatsapp`,
    `${t0} ${opts.city} ${pt ? "telefone whatsapp instagram" : "phone whatsapp instagram"}`,
    `site:facebook.com "${t0}" "${opts.city}"`,
    `"${opts.city}" "${last}" ${pt ? "telefone" : "phone"}`,
    t1 ? `${t1} ${opts.city} whatsapp ${pt ? "telefone" : "phone"}` : "",
    `${t0} ${opts.city} ${pt ? "contato instagram" : "contact instagram"}`,
    // Telefone primeiro: consulta com o rótulo entre aspas força o
    // buscador a devolver listagem com número no resumo, não só nome.
    `"${t0}" "${opts.city}" "${pt ? "whatsapp" : "whatsapp"}" ${pt ? "contato" : "contact"}`,
    t1 ? `"${t1}" "${opts.city}" ${pt ? "telefone contato" : "phone contact"}` : "",
  ].filter(Boolean))).slice(0, 13);

  const statuses: HunterSourceStatus[] = [];
  const leads: HunterPlace[] = [];
  const timeoutMs = Math.min(opts.timeoutMs ?? 9000, 8000);

  // Página 1 de todas + página 2 das 4 principais (first=11):
  // empresa local costuma cair na 2ª página atrás de diretórios.
  const bingJobs = queries.flatMap((q, qi) => (qi < 4 ? [1, 11] : [1]).map((first) => ({ q, first })));
  const bingSettled = await mapPool(bingJobs, 8, (job) => fetchBingItems(job.q, job.first, timeoutMs));
  let bingOk = 0;
  let bingFound = 0;
  for (const s of bingSettled) {
    if (s.status !== "fulfilled") continue;
    bingOk++;
    for (const item of s.value) {
      const lead = webItemToLead(item, opts);
      if (lead) { leads.push(lead); bingFound++; }
    }
  }
  statuses.push({
    name: "Web (Bing)",
    status: bingOk === 0 ? "não respondeu" : `${bingOk}/${bingJobs.length} consultas respondidas`,
    found: bingFound,
  });

  // DuckDuckGo: consulta geral + consulta de contato. Se bloquear
  // (CAPTCHA), registra honesto e não tenta burlar.
  const ddgQueries = [`${t0} ${place}`, `${t0} ${opts.city} whatsapp instagram`];
  const ddgSettled = await mapPool(ddgQueries, 2, async (q) => {
    const url = new URL("https://html.duckduckgo.com/html/");
    url.searchParams.set("q", q);
    const res = await fetchWithTimeout(url.toString(), timeoutMs, { headers: { "User-Agent": UA } });
    const html = await res.text();
    if (/captcha|bots use duckduckgo|anomaly/i.test(html)) throw new Error("captcha");
    if (!res.ok) throw new Error(`DuckDuckGo ${res.status}`);
    return parseDuckDuckGo(html);
  });
  let ddgFound = 0;
  let ddgOk = 0;
  let ddgCaptcha = false;
  for (const s of ddgSettled) {
    if (s.status === "rejected") {
      if (String((s.reason as Error)?.message ?? s.reason).includes("captcha")) ddgCaptcha = true;
      continue;
    }
    ddgOk++;
    for (const item of s.value) {
      const lead = webItemToLead(item, opts);
      if (lead) { leads.push(lead); ddgFound++; }
    }
  }
  statuses.push({
    name: "Web (DuckDuckGo)",
    status: ddgOk > 0 ? "respondeu" : ddgCaptcha ? "bloqueou robôs (CAPTCHA) — sem burlar" : "não respondeu",
    found: ddgFound,
  });
  return { leads, statuses };
}

/* ---------------- Merge / dedupe / enriquecimento ---------------- */

function phoneKey(phone?: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-10) : "";
}
function instagramKey(instagram?: string): string {
  return (instagram ?? "").replace(/^@/, "").toLowerCase();
}
function domainKey(website?: string): string {
  if (!website || classifyPresenceUrl(website) !== "own") return "";
  return hostOf(website.startsWith("http") ? website : `https://${website}`);
}
const NAME_GENERIC = new Set(["loja", "clinica", "studio", "escola", "centro", "empresa", "servicos", "beleza", "shop", "store", "center", "salon", "salao", "fitness", "gym", "oficial", "official", "brasil", "brazil"]);
/** Tokens distintivos do nome: fora termo do nicho e palavra genérica. */
export function nameTokens(name: string, niche: string): Set<string> {
  const generic = new Set([
    ...nicheTerms(niche, "Brasil").flatMap((t) => normalizePlaceName(t).split(" ")),
    ...Array.from(NAME_GENERIC),
  ]);
  return new Set(normalizePlaceName(name).split(" ").filter((w) => w.length > 2 && !generic.has(w)));
}
/** Casamento de token tolerante: igual, plural/prefixo (min. 5) ou
 * 1 letra de diferença em token longo (grafia divergente entre fontes). */
function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 5 && long.startsWith(short)) return true;
  if (short.length >= 6 && long.length - short.length <= 1) {
    let diff = 0, i = 0, j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++diff > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return diff + (a.length - i) + (b.length - j) <= 1;
  }
  return false;
}
/** Quantos tokens distintivos de `a` casam com algum de `b`. */
export function tokenHits(a: Set<string>, b: Set<string>): number {
  const used = new Set<string>();
  let hits = 0;
  for (const w of Array.from(a)) {
    const hit = Array.from(b).find((x) => !used.has(x) && tokenMatch(w, x));
    if (hit) { used.add(hit); hits++; }
  }
  return hits;
}
/** Mesmo negócio pelos tokens distintivos do nome. 2+ tokens com
 * cobertura alta, ou 1 token longo que é o nome distintivo inteiro
 * de um dos lados ("Barbearia Navalha" x "Navalha Barbearia
 * Potirendaba"). É o que permite o resultado web com telefone/
 * Instagram enriquecer o lead do mapa em vez de virar duplicata. */
export function sameNameTokens(aName: string, bName: string, niche: string): boolean {
  const ta = nameTokens(aName, niche), tb = nameTokens(bName, niche);
  if (!ta.size || !tb.size) return false;
  const hits = tokenHits(ta, tb);
  if (hits >= 2 && hits / Math.min(ta.size, tb.size) >= 0.66) return true;
  if (hits === 1 && Math.min(ta.size, tb.size) === 1 && Math.max(ta.size, tb.size) <= 2) {
    const only = Array.from(ta.size === 1 ? ta : tb)[0];
    return only.length >= 5;
  }
  return false;
}
function sameBusiness(a: HunterPlace, b: HunterPlace, country?: string): boolean {
  // Só telefone válido identifica empresa: lixo igual em duas fontes
  // ("00000000") não pode fundir empresas diferentes.
  const pa = phoneKey(validPhoneOf(a, country)), pb = phoneKey(validPhoneOf(b, country));
  if (pa && pa === pb) return true;
  const ia = instagramKey(a.instagram), ib = instagramKey(b.instagram);
  if (ia && ia === ib) return true;
  // Contato conflitante (telefone ou Instagram diferentes dos dois
  // lados) bloqueia merge só por nome/domínio: são empresas distintas
  // com nome parecido, e fundir roubaria o contato de uma p/ outra.
  if ((pa && pb && pa !== pb) || (ia && ib && ia !== ib)) return false;
  const na = normalizePlaceName(a.name), nb = normalizePlaceName(b.name);
  if (na && na === nb) return true;
  const da = domainKey(a.website), db = domainKey(b.website);
  if (da && da === db) return true;
  return sameNameTokens(a.name, b.name, a.niche);
}

const SOURCE_PRIORITY = ["Foursquare", "OpenStreetMap", "Web (Bing)", "Web (DuckDuckGo)"];
function sourceRank(source: string): number {
  const i = SOURCE_PRIORITY.indexOf(source);
  return i === -1 ? 99 : i;
}

/** Remove telefone/WhatsApp inválido (lixo de fonte, sem DDD,
 * placeholder) de todos os leads. Sem isto o campo preenchido
 * contava como "com telefone", bloqueava o número válido de outra
 * fonte no merge e tirava a empresa da fila de enriquecimento. */
export function sanitizeHunterPhones<T extends { phone?: string; whatsapp?: string }>(leads: T[], country?: string): T[] {
  for (const lead of leads) {
    if (!isValidPhone(lead.phone, country)) lead.phone = undefined;
    if (!isValidPhone(lead.whatsapp, country)) lead.whatsapp = undefined;
    lead.phone = lead.phone ?? lead.whatsapp;
    lead.whatsapp = lead.whatsapp ?? (isBrazilianMobile(lead.phone) ? lead.phone : undefined);
  }
  return leads;
}

/** Junta a mesma empresa vinda de várias fontes, preenchendo só o
 * que falta (telefone/WhatsApp/Instagram/endereço/avaliação). */
export function mergeHunterPlaces(groups: HunterPlace[][], country?: string): HunterPlace[] {
  const flat = sanitizeHunterPhones(groups.flat(), country)
    .sort((a, b) => sourceRank(a.source) - sourceRank(b.source));
  const out: HunterPlace[] = [];
  for (const lead of flat) {
    const existing = out.find((x) => sameBusiness(x, lead, country));
    if (!existing) {
      out.push({ ...lead, sources: Array.from(new Set(lead.sources?.length ? lead.sources : [lead.source])) });
      continue;
    }
    existing.phone = existing.phone ?? lead.phone ?? lead.whatsapp;
    existing.whatsapp = existing.whatsapp ?? lead.whatsapp
      ?? (isBrazilianMobile(existing.phone) ? existing.phone : undefined);
    existing.instagram = existing.instagram ?? lead.instagram;
    // Site de verdade ganha de link social/diretório gravado como site.
    if (!existing.website || (!domainKey(existing.website) && domainKey(lead.website))) {
      existing.website = lead.website ?? existing.website;
    }
    existing.email = existing.email ?? lead.email;
    if (!existing.photoUrl && lead.photoUrl) { existing.photoUrl = lead.photoUrl; existing.photoKind = lead.photoKind; }
    existing.lat = existing.lat ?? lead.lat;
    existing.lon = existing.lon ?? lead.lon;
    existing.rating = existing.rating ?? lead.rating;
    existing.reviews = existing.reviews ?? lead.reviews;
    if (!existing.address || (lead.address && lead.address.length > existing.address.length + 12)) {
      existing.address = lead.address ?? existing.address;
    }
    existing.sourceUrl = existing.sourceUrl ?? lead.sourceUrl;
    existing.sources = Array.from(new Set([...(existing.sources ?? [existing.source]), ...(lead.sources ?? [lead.source])]));
    existing.source = existing.sources.join(" + ");
  }
  // WhatsApp derivado só de celular BR já presente (sem inventar).
  sanitizeHunterPhones(out, country);
  for (const lead of out) {
    // Link social/diretório gravado como "site" não é site próprio.
    lead.hasSite = hasOwnSite(lead);
    if (!lead.instagram && lead.website && hostOf(lead.website.startsWith("http") ? lead.website : `https://${lead.website}`).includes("instagram.com")) {
      lead.instagram = extractInstagram({ title: "", link: lead.website, description: "", engine: "Bing" });
    }
  }
  return out;
}

/** Prioridade de contato (só número VÁLIDO conta): WhatsApp+Instagram
 * > WhatsApp > telefone+Instagram > telefone > só Instagram > sem
 * contato. Rota e página ordenam por isto antes do score. */
export function contactabilityRank(
  lead: { phone?: string; whatsapp?: string; instagram?: string },
  country?: string,
): number {
  const wa = isValidPhone(lead.whatsapp, country) || isBrazilianMobile(lead.phone);
  const phone = hasValidPhone(lead, country);
  if (wa && lead.instagram) return 5;
  if (wa) return 4;
  if (phone && lead.instagram) return 3;
  if (phone) return 2;
  if (lead.instagram) return 1;
  return 0;
}

/** Resultado web casa FORTE com esta empresa? Nome distintivo no
 * título/resumo/handle + cidade quando o nome é curto. É o critério
 * tanto pra contato quanto pra página/foto: sem casamento forte,
 * nada do resultado entra (foto de outra empresa é pior que nenhuma). */
export function strongWebMatch(
  item: WebItem,
  lead: { name: string; niche: string },
  opts?: { city?: string },
): boolean {
  const tokens = nameTokens(lead.name, lead.niche);
  // Cidade no nome ("Soz Café Bebedouro") não é token distintivo:
  // sem tirar, qualquer resultado da cidade casava forte e a
  // presença/telefone de outra empresa entrava no lead.
  if (opts?.city) for (const w of normalizePlaceName(opts.city).split(" ")) tokens.delete(w);
  if (!tokens.size) return false;
  const hayText = normalizePlaceName(`${item.title} ${item.description} ${item.link}`);
  const hayWords = new Set(hayText.split(" "));
  const hits = tokenHits(tokens, hayWords);
  const instagram = extractInstagram(item);
  const handle = instagramKey(instagram).replace(/[^a-z0-9]/g, "");
  const linkNorm = normalizePlaceName(item.link).replace(/[^a-z0-9]/g, "");
  const handleHits = Array.from(tokens).filter((w) => w.length >= 3 && (handle.includes(w) || linkNorm.includes(w))).length;
  const cityNorm = opts?.city ? normalizePlaceName(opts.city) : "";
  const hasCity = !!cityNorm && hayText.includes(cityNorm);
  const longestHit = Array.from(tokens)
    .filter((w) => Array.from(hayWords).some((x) => tokenMatch(w, x)))
    .reduce((m, w) => Math.max(m, w.length), 0);
  // Nome colado no handle/link ("sozcafebebedouro") com cidade no
  // resultado também casa, mesmo com token curto ("soz").
  const glued = Array.from(tokens).filter((w) => linkNorm.includes(w)).length;
  // Nome curto exato no título/resumo + cidade ("Soz Café" em
  // Bebedouro): token distintivo curto demais pras regras acima.
  const exactName = normalizePlaceName(lead.name);
  if (exactName.length >= 5 && hayText.includes(exactName) && hasCity) return true;
  return hits >= 2
    || (hits === 1 && tokens.size === 1 && Array.from(tokens)[0].length >= 5)
    || (hasCity && hits >= 1 && longestHit >= 6)
    || handleHits >= 2 || (handleHits === 1 && tokens.size === 1)
    || (hasCity && handleHits >= 1 && Array.from(tokens).some((w) => w.length >= 6 && handle.includes(w)))
    || (hasCity && glued >= Math.min(2, tokens.size) && hits >= 1);
}

/** Páginas públicas DESTA empresa num resultado web casado forte:
 * Instagram/Facebook (perfil/logo), site próprio (capa) e, por
 * último, página de diretório da empresa. Só link que o resultado
 * realmente mostra — nunca URL chutada pelo nome. */
export function photoPagesFromWebItem(
  item: WebItem,
  lead: { name: string; niche: string },
  opts?: { city?: string },
): { url: string; kind: "photo" | "profile"; via: string }[] {
  if (!strongWebMatch(item, lead, opts)) return [];
  const out: { url: string; kind: "photo" | "profile"; via: string }[] = [];
  const push = (url: string, kind: "photo" | "profile", via: string) => {
    if (url && !out.some((x) => x.url === url)) out.push({ url, kind, via });
  };
  const instagram = extractInstagram(item);
  if (instagram) push(`https://www.instagram.com/${instagram.replace(/^@/, "")}/`, "profile", "Foto do Instagram da empresa");
  const urls = [`${item.link}`, ...Array.from(`${item.description} ${item.title}`.matchAll(/https?:\/\/[^\s"'<>]+/gi)).map((m) => m[0])];
  for (const raw of urls) {
    const host = hostOf(raw);
    if (!host) continue;
    if (host.includes("facebook.com") || host.includes("fb.com")) {
      push(raw, "profile", "Foto do Facebook da empresa");
    } else if (host.includes("instagram.com")) {
      const handle = extractInstagram({ ...item, link: raw, description: "", title: "" });
      if (handle) push(`https://www.instagram.com/${handle.replace(/^@/, "")}/`, "profile", "Foto do Instagram da empresa");
    } else if (!isDomain(host, DIRECTORY_DOMAINS)) {
      push(raw, "photo", "Foto do site da empresa");
    } else if (!/google\.|bing\.com|duckduckgo\.com|openstreetmap\.org/.test(host)) {
      push(raw, "photo", "Foto da página da empresa");
    }
  }
  return out;
}

/** Contato extraível de um resultado web para UMA empresa conhecida.
 * Só devolve algo se o resultado casa com o nome distintivo dela
 * (título, resumo ou handle do Instagram); nunca cria empresa nova
 * nem sobrescreve contato existente. */
export function enrichmentFromWebItem(
  item: WebItem,
  lead: { name: string; niche: string; phone?: string; whatsapp?: string; instagram?: string; website?: string; hasSite?: boolean; rating?: number | null; reviews?: number | null },
  opts?: { city?: string; country?: string },
): { phone?: string; whatsapp?: string; instagram?: string; website?: string; rating?: number | null; reviews?: number | null } | null {
  if (!strongWebMatch(item, lead, opts)) return null;
  const instagram = extractInstagram(item);
  const { phone, whatsapp } = extractContact(`${item.title} ${item.description} ${item.link}`, opts?.country);
  const out: { phone?: string; whatsapp?: string; instagram?: string; website?: string; rating?: number | null; reviews?: number | null } = {};
  if (!hasValidPhone(lead, opts?.country) && (phone || whatsapp)) {
    out.phone = phone ?? whatsapp;
    out.whatsapp = whatsapp;
  }
  if (!lead.instagram && instagram) out.instagram = instagram;
  // Presença online casada forte: Facebook/Linktree/diretório vira a
  // página dela (prova pro AURORA Online); site próprio de verdade
  // também entra — e aí ela sai do Online honestamente, em vez de
  // aparecer como "sem site" tendo site. Antes o enriquecimento
  // jogava essa evidência fora e o Online voltava zerado.
  const kind = classifyPresenceUrl(item.link);
  if (kind !== "none" && classifyPresenceUrl(lead.website) !== "own"
    && (kind === "own" || !lead.website)) {
    out.website = item.link;
  }
  const { rating, reviews } = extractRating(`${item.title} ${item.description}`);
  if (typeof lead.rating !== "number" && typeof rating === "number") out.rating = rating;
  if (!(typeof lead.reviews === "number" && lead.reviews > 0) && typeof reviews === "number") out.reviews = reviews;
  return Object.keys(out).length ? out : null;
}

/** Passada de enriquecimento telefone-primeiro: até `maxLeads`
 * empresas (sem telefone válido primeiro; quem já tem telefone só
 * entra se sobrar vaga, atrás de TODAS as sem telefone), várias
 * consultas por empresa em paralelo, parando de INICIAR empresas
 * novas ao bater `deadlineAt` (epoch ms) para caber no prazo da
 * rota sem estourar. Só preenche o que um resultado casado pelo
 * nome (+cidade) realmente mostra — nunca inventa número. */
export async function enrichHunterPlaces(
  leads: HunterPlace[],
  opts: PlaceSearchOpts,
  maxLeads = 40,
  deadlineAt?: number,
): Promise<{ leads: HunterPlace[]; status: HunterSourceStatus }> {
  sanitizeHunterPhones(leads, opts.country);
  const onlineMode = opts.mode === "online";
  const candidates = leads
    .filter((l) => !hasValidPhone(l, opts.country) || !l.instagram || !l.photoUrl
      || (onlineMode && !hasOwnSite(l) && onlineReason(l) === null))
    .sort((a, b) => onlineMode
      // Online: quem pode virar "online sem site" primeiro — sem site
      // próprio, ainda sem evidência, abordável (telefone) na frente.
      // Antes a fila era telefone-primeiro e as 40 vagas morriam em
      // empresa sem contato, sem nunca provar presença de ninguém.
      ? Number(hasOwnSite(a)) - Number(hasOwnSite(b))
        || Number(onlineReason(a) !== null) - Number(onlineReason(b) !== null)
        || Number(hasValidPhone(b, opts.country)) - Number(hasValidPhone(a, opts.country))
        || (b.reviews ?? 0) - (a.reviews ?? 0)
        || a.name.localeCompare(b.name, "pt-BR")
      : Number(hasValidPhone(a, opts.country) && !!a.instagram) - Number(hasValidPhone(b, opts.country) && !!b.instagram)
        || Number(hasValidPhone(a, opts.country)) - Number(hasValidPhone(b, opts.country))
        || Number(!!b.instagram) - Number(!!a.instagram)
        || Number(a.hasSite) - Number(b.hasSite)
        || (b.reviews ?? 0) - (a.reviews ?? 0)
        || (b.rating ?? 0) - (a.rating ?? 0)
        || a.name.localeCompare(b.name, "pt-BR"))
    .slice(0, maxLeads);
  const pt = PT_COUNTRIES.has(opts.country);
  let skippedForDeadline = 0;
  let gainedPhoto = 0;
  const itemsByLead = new Map<HunterPlace, WebItem[]>();

  // Foto real da empresa para TODOS os leads sem foto (não só os 40
  // do contato): quem aparece primeiro no card (abordável, avaliado)
  // primeiro. Roda EM PARALELO com o enriquecimento de contato —
  // antes a foto só começava depois de todas as consultas web e
  // morria no prazo (card do Soz Café sem foto mesmo com Facebook).
  const photoPass = async (extraByLead?: Map<HunterPlace, { url: string; kind: "photo" | "profile"; via: string }[]>) => {
    const pool = leads
      .filter((l) => !l.photoUrl && (l.website || l.instagram || l.sourceUrl || (extraByLead?.get(l)?.length ?? 0) > 0))
      .sort((a, b) =>
        contactabilityRank(b, opts.country) - contactabilityRank(a, opts.country)
        || (b.reviews ?? 0) - (a.reviews ?? 0)
        || (b.rating ?? 0) - (a.rating ?? 0)
        || a.name.localeCompare(b.name, "pt-BR"))
      .slice(0, 80);
    await mapPool(pool, 8, async (lead) => {
      if (lead.photoUrl) return;
      const remaining = deadlineAt ? deadlineAt - Date.now() : 8000;
      if (remaining < 900) return;
      const photo = await findLeadPhoto(lead, Math.min(6000, remaining - 300), extraByLead?.get(lead) ?? []);
      if (!photo || lead.photoUrl) return;
      lead.photoUrl = photo.url;
      lead.photoKind = photo.kind;
      gainedPhoto++;
      lead.sources = Array.from(new Set([...(lead.sources ?? [lead.source]), photo.via]));
      lead.source = lead.sources.join(" + ");
    });
  };

  const contactPass = async () => mapPool(candidates, 8, async (lead) => {
    if (deadlineAt && Date.now() > deadlineAt) {
      skippedForDeadline++;
      return { lead, items: [] as WebItem[], skipped: true };
    }
    const timeout = Math.min(opts.timeoutMs ?? 9000, 6500);
    const noPhone = !hasValidPhone(lead, opts.country);
    const queries = [
      `"${lead.name}" ${opts.city} ${pt ? "whatsapp telefone contato" : "whatsapp phone contact"}`,
      `${lead.name} ${opts.city} instagram ${pt ? "telefone" : "phone"}`,
      `"${lead.name}" "${opts.city}" ${pt ? "contato" : "contact"}`,
      `site:instagram.com "${lead.name}" ${opts.city}`,
      `${lead.name} ${opts.city} facebook instagram`,
      `site:facebook.com "${lead.name}" ${opts.city}`,
    ];
    // Sem telefone: contato + Instagram + Facebook + DuckDuckGo em
    // paralelo. Com telefone sem Instagram: Instagram + Facebook.
    // Contato completo mas SEM foto: busca a página pública dela
    // (Instagram/Facebook/site) pra foto — antes não buscava nada.
    const contactComplete = !noPhone && !!lead.instagram
      && !(onlineMode && !hasOwnSite(lead) && onlineReason(lead) === null);
    const jobs: Promise<WebItem[]>[] = contactComplete
      ? (lead.photoUrl ? [] : [fetchBingItems(queries[4], 1, timeout), fetchBingItems(queries[3], 1, timeout)])
      : noPhone
      ? [fetchBingItems(queries[0], 1, timeout), fetchBingItems(queries[0], 11, timeout),
         fetchBingItems(queries[1], 1, timeout), fetchBingItems(queries[3], 1, timeout),
         fetchBingItems(queries[5], 1, timeout), fetchDuckDuckGoItems(queries[0], timeout)]
      : [fetchBingItems(queries[1], 1, timeout), fetchBingItems(queries[4], 1, timeout),
         fetchBingItems(queries[5], 1, timeout)];
    const got = await Promise.allSettled(jobs);
    const items = got.flatMap((g) => g.status === "fulfilled" ? g.value : []);
    if (jobs.length && !items.length && got.every((g) => g.status === "rejected")) throw new Error("enrichment sources failed");
    return { lead, items, skipped: false };
  });

  const [settled] = await Promise.all([contactPass(), photoPass()]);
  let answered = 0;
  let enriched = 0;
  let gainedPhone = 0;
  let gainedPresence = 0;
  for (const s of settled) {
    if (s.status !== "fulfilled" || s.value.skipped) continue;
    answered++;
    const { lead, items } = s.value;
    itemsByLead.set(lead, items);
    const hadPhone = hasValidPhone(lead, opts.country);
    const hadPresence = onlineReason(lead) !== null;
    let gained = false;
    for (const item of items) {
      const extra = enrichmentFromWebItem(item, lead, { city: opts.city, country: opts.country });
      if (!extra) continue;
      if (extra.phone && !hasValidPhone(lead, opts.country)) { lead.phone = extra.phone; gained = true; }
      if (extra.whatsapp && !lead.whatsapp) { lead.whatsapp = extra.whatsapp; gained = true; }
      if (extra.instagram && !lead.instagram) { lead.instagram = extra.instagram; gained = true; }
      if (extra.website && classifyPresenceUrl(lead.website) !== "own"
        && (classifyPresenceUrl(extra.website) === "own" || !lead.website)) {
        lead.website = extra.website;
        lead.hasSite = hasOwnSite(lead);
        gained = true;
      }
      if (typeof extra.rating === "number" && typeof lead.rating !== "number") { lead.rating = extra.rating; gained = true; }
      if (typeof extra.reviews === "number" && !(typeof lead.reviews === "number" && lead.reviews > 0)) { lead.reviews = extra.reviews; gained = true; }
      if (hasValidPhone(lead, opts.country) && lead.instagram
        && (onlineReason(lead) !== null || hasOwnSite(lead))) break;
    }
    if (!hadPhone && hasValidPhone(lead, opts.country)) gainedPhone++;
    if (!hadPresence && onlineReason(lead) !== null) gainedPresence++;
    if (gained) {
      enriched++;
      lead.sources = Array.from(new Set([...(lead.sources ?? [lead.source]), "Web (Bing)"]));
      lead.source = lead.sources.join(" + ");
    }
  }
  sanitizeHunterPhones(leads, opts.country);
  // Segunda passada de foto: Instagram/páginas descobertos na busca
  // web casada forte (nome+cidade) entram como página da empresa.
  const extraByLead = new Map<HunterPlace, { url: string; kind: "photo" | "profile"; via: string }[]>();
  for (const [lead, items] of Array.from(itemsByLead.entries())) {
    if (lead.photoUrl) continue;
    const pages = items.flatMap((item: WebItem) => photoPagesFromWebItem(item, lead, { city: opts.city }));
    if (pages.length) extraByLead.set(lead, pages.slice(0, 6));
  }
  if (leads.some((l) => !l.photoUrl)) await photoPass(extraByLead);
  return {
    leads,
    status: {
      name: "Web (enriquecimento)",
      status: answered === 0 && gainedPhoto === 0
        ? (skippedForDeadline ? "sem tempo no prazo da busca" : "não respondeu")
        : `${answered}/${candidates.length} empresas consultadas · ${gainedPhone} ganharam telefone · ${gainedPresence} ganharam presença online · ${gainedPhoto} ganharam foto${skippedForDeadline ? ` · ${skippedForDeadline} fora do prazo` : ""}`,
      found: enriched + gainedPhoto,
    },
  };
}

/** Foto sob demanda de UMA empresa já exibida (cards sem foto depois
 * da busca): prazo próprio, fora do prazo da busca que comia a
 * passada de foto. Só página casada forte nome+cidade.
 *
 * Causa raiz corrigida em 2026-12-22: esta função só consultava o
 * Bing RSS, que passou a devolver resultado sem relação com a
 * empresa (ajuda do Google, Chegg) — casamento forte nunca batia e
 * TODA empresa sem Instagram/site conhecido voltava sem foto, mesmo
 * tendo Instagram/Facebook público. Agora a primeira fonte é o
 * Brave (devolve a página certa), Bing fica de reserva, e há cache
 * + dedupe em voo: 30 cards não viram 30 buscas repetidas. */
const PHOTO_RESOLVE_CACHE = new Map<string, { photo: { url: string; kind: "photo" | "profile"; via: string } | null; exp: number }>();
const PHOTO_RESOLVE_INFLIGHT = new Map<string, Promise<{ url: string; kind: "photo" | "profile"; via: string } | null>>();

export async function resolvePhotoForLead(
  lead: { name: string; niche: string; city?: string; instagram?: string; website?: string; sourceUrl?: string; phone?: string; whatsapp?: string },
): Promise<{ url: string; kind: "photo" | "profile"; via: string } | null> {
  const key = [lead.name, lead.city ?? "", lead.instagram ?? "", lead.website ?? ""]
    .join("|").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const hit = PHOTO_RESOLVE_CACHE.get(key);
  if (hit && hit.exp > Date.now()) return hit.photo;
  const flying = PHOTO_RESOLVE_INFLIGHT.get(key);
  if (flying) return flying;
  const work = (async () => {
    const direct = await findLeadPhoto(lead, 6000);
    if (direct) return direct;
    const city = lead.city ?? "";
    // Uma consulta Brave bem montada acha Instagram+Facebook+site da
    // empresa de uma vez; Bing só entra se o Brave não der página
    // casada (bloqueio/queda), pra não martelar buscador à toa.
    const braveItems = await fetchBraveItems(
      `"${lead.name}" ${city} instagram facebook`, 8000,
    ).catch(() => [] as WebItem[]);
    let pages = braveItems.flatMap((item) => photoPagesFromWebItem(item, lead as HunterPlace, { city }));
    if (!pages.length) {
      const queries = [
        `${lead.name} ${city} facebook instagram`,
        `site:instagram.com "${lead.name}" ${city}`,
        `site:facebook.com "${lead.name}" ${city}`,
      ];
      const got = await Promise.allSettled(queries.map((q, i) => fetchBingItems(q, i === 0 ? 1 : i + 2, 6500)));
      const items = got.flatMap((g) => g.status === "fulfilled" ? g.value : []);
      pages = items.flatMap((item) => photoPagesFromWebItem(item, lead as HunterPlace, { city }));
    }
    if (!pages.length) return null;
    // Instagram primeiro (foto de perfil real), Facebook depois
    // (pode ser silhueta padrão, rejeitada em lead-photo), site por último.
    const rank = (u: string) => u.includes("instagram.com") ? 0 : u.includes("facebook.com") || u.includes("fb.com") ? 1 : 2;
    pages.sort((a, b) => rank(a.url) - rank(b.url));
    return findLeadPhoto(lead, 9000, pages.slice(0, 6));
  })();
  PHOTO_RESOLVE_INFLIGHT.set(key, work);
  try {
    const photo = await work;
    if (PHOTO_RESOLVE_CACHE.size >= 500) PHOTO_RESOLVE_CACHE.clear();
    PHOTO_RESOLVE_CACHE.set(key, { photo, exp: Date.now() + (photo ? 6 * 3600_000 : 15 * 60_000) });
    return photo;
  } finally {
    PHOTO_RESOLVE_INFLIGHT.delete(key);
  }
}

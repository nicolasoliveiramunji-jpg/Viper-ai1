// Fontes complementares globais do AURORA Hunter.
//
// O OpenStreetMap é ótimo onde voluntários mapearam as empresas, mas
// cidades pequenas do mundo todo têm buracos enormes. Esta lib junta
// fontes públicas/gratuitas, sempre rotuladas e sem inventar empresa:
// - Foursquare Places (só com FSQ_API_KEY; ver lib/foursquare.ts)
// - Nominatim amenity/name search e Photon (ambos OpenStreetMap)
// - listagens públicas indexadas por Bing RSS e DuckDuckGo HTML
//
// A web NÃO é uma base de empresas: resultado genérico, lista
// ("melhores academias em..."), notícia e página institucional são
// descartados. Só entra título que parece uma empresa concreta e que
// traz evidência da cidade/nicho no título, resumo ou link. Telefone,
// avaliação, Instagram, endereço e site só entram quando aparecem no
// resultado público; o link da fonte vai junto para conferência.
import { isBrazilianMobile, normalizeInstagram } from "./osm-search";
import type { OsmTagQuery } from "./osm-tags";
import { normalizePlaceName } from "./foursquare";
import type { Lead } from "./score";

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
    hasSite: !!partial.website,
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
    const phone = (tags.phone || tags["contact:phone"] || "").split(";")[0]?.trim() || undefined;
    const website = (tags.website || tags["contact:website"] || "").trim() || undefined;
    const address = display.split(",").slice(1, 4).join(",").trim() || undefined;
    out.push(baseLead(opts, {
      id: `nominatim-${raw?.osm_type ?? "x"}-${raw?.osm_id ?? hash(name + lat + lon)}`,
      name, phone, whatsapp: isBrazilianMobile(phone) ? phone : undefined,
      instagram: normalizeInstagram(tags["contact:instagram"]),
      website, address,
      sourceUrl: raw?.osm_type && raw?.osm_id ? `https://www.openstreetmap.org/${raw.osm_type}/${raw.osm_id}` : undefined,
    }, "OpenStreetMap"));
  }
  return out;
}

export async function searchNominatimPlaces(opts: PlaceSearchOpts): Promise<HunterPlace[]> {
  const [minLon, minLat, maxLon, maxLat] = bbox(opts.lat, opts.lon, opts.radiusKm);
  const terms = nicheTerms(opts.niche, opts.country);
  const queries = [
    `[${terms[terms.length - 1]}]`,
    `${terms[0]} ${opts.city}`,
  ];
  const all: HunterPlace[] = [];
  for (const q of queries) {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("q", q);
    url.searchParams.set("viewbox", `${minLon},${maxLat},${maxLon},${minLat}`);
    url.searchParams.set("bounded", "1");
    url.searchParams.set("limit", "50");
    url.searchParams.set("extratags", "1");
    url.searchParams.set("namedetails", "1");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("accept-language", PT_COUNTRIES.has(opts.country) ? "pt-BR" : "en");
    const res = await fetchWithTimeout(url.toString(), opts.timeoutMs ?? 9000, {
      headers: { "User-Agent": OSM_UA, Referer: "https://aurora-ai-app.vercel.app" },
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    all.push(...parseNominatimPlaces(await res.json(), opts));
    // Política do Nominatim: no máximo 1 requisição/segundo.
    await new Promise((r) => setTimeout(r, 1100));
  }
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
      address,
      sourceUrl: p.osm_type && p.osm_id ? `https://www.openstreetmap.org/${String(p.osm_type).toLowerCase()}/${p.osm_id}` : undefined,
    }, "OpenStreetMap"));
  }
  return out;
}

export async function searchPhotonPlaces(opts: PlaceSearchOpts): Promise<HunterPlace[]> {
  const [minLon, minLat, maxLon, maxLat] = bbox(opts.lat, opts.lon, opts.radiusKm);
  const terms = nicheTerms(opts.niche, opts.country);
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", `${terms[0]} ${opts.city}`.trim());
  url.searchParams.set("lat", String(opts.lat));
  url.searchParams.set("lon", String(opts.lon));
  url.searchParams.set("bbox", `${minLon},${minLat},${maxLon},${maxLat}`);
  url.searchParams.set("limit", "50");
  url.searchParams.set("lang", PT_COUNTRIES.has(opts.country) ? "pt" : "en");
  for (const q of (opts.mapping ?? []).filter((x) => !x.nameRegex).slice(0, 6)) {
    url.searchParams.append("osm_tag", `${q.key}:${q.value}`);
  }
  const res = await fetchWithTimeout(url.toString(), opts.timeoutMs ?? 9000, {
    headers: { "User-Agent": OSM_UA, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  return parsePhotonPlaces(await res.json(), opts);
}

/* ---------------- Web pública (Bing RSS + DuckDuckGo) ---------------- */

export type WebItem = { title: string; link: string; description: string; engine: "Bing" | "DuckDuckGo" };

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

function extractPhone(text: string): string | undefined {
  const patterns = [
    /\+\d{1,3}[\s().-]*\d{2,4}[\s().-]*\d{3,5}[\s.-]*\d{4}\b/,
    /\(\d{2}\)\s*9?\d{4}[- ]\d{4}\b/,
    /\b\d{2}\s9\d{4}[- ]\d{4}\b/,
    /\b0\d{2,4}[\s.-]\d{3,4}[\s.-]\d{3,4}\b/,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const digits = m[0].replace(/\D/g, "");
      if (digits.length >= 8 && digits.length <= 15) return m[0].trim();
    }
  }
  return undefined;
}

function extractRating(text: string): { rating?: number; reviews?: number } {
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

function extractInstagram(item: WebItem): string | undefined {
  const fromText = /instagram\.com\/([A-Za-z0-9._]+)/i.exec(`${item.link} ${item.description}`)
    ?? /@([A-Za-z0-9._]{3,30})\b/.exec(item.title);
  if (!fromText) return undefined;
  const handle = fromText[1].replace(/\/$/, "");
  if (["p", "reel", "reels", "explore", "stories", "accounts"].includes(handle.toLowerCase())) return undefined;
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
  const hasNiche = terms.some((t) => t && haystack.includes(t));
  const phone = extractPhone(`${title} ${desc}`);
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
  const website = !isSocial && !isDirectory ? item.link : undefined;
  return baseLead(opts, {
    id: `web-${hash(`${nameNorm}|${host}|${opts.city}`)}`,
    name,
    phone,
    whatsapp: isBrazilianMobile(phone) ? phone : undefined,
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

export async function searchWebListings(opts: PlaceSearchOpts): Promise<{ leads: HunterPlace[]; statuses: HunterSourceStatus[] }> {
  const terms = nicheTerms(opts.niche, opts.country);
  const place = [opts.city, opts.state, opts.country].filter(Boolean).join(" ");
  const pt = PT_COUNTRIES.has(opts.country);
  const queries = Array.from(new Set([
    `"${terms[0]}" "${opts.city}" ${opts.state} ${pt ? "telefone endereço" : "phone address"}`,
    `${terms[0]} ${pt ? "em" : "in"} ${place}`,
    terms[1] ? `"${terms[1]}" "${opts.city}" ${opts.country}` : "",
    `site:instagram.com "${terms[0]}" "${opts.city}"`,
    `site:facebook.com "${terms[0]}" "${opts.city}"`,
    `"${opts.city}" "${terms[terms.length - 1]}" ${pt ? "telefone" : "phone"}`,
  ].filter(Boolean))).slice(0, 6);

  const statuses: HunterSourceStatus[] = [];
  const leads: HunterPlace[] = [];

  const bingJobs = queries.flatMap((q, qi) => (qi < 3 ? [1, 11] : [1]).map(async (first) => {
    const url = new URL("https://www.bing.com/search");
    url.searchParams.set("format", "rss");
    url.searchParams.set("q", q);
    url.searchParams.set("count", "20");
    url.searchParams.set("first", String(first));
    const res = await fetchWithTimeout(url.toString(), opts.timeoutMs ?? 9000, { headers: { "User-Agent": UA } });
    if (!res.ok) throw new Error(`Bing ${res.status}`);
    return parseBingRss(await res.text());
  }));
  const bingSettled = await Promise.allSettled(bingJobs);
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

  let ddgFound = 0;
  let ddgStatus = "não respondeu";
  try {
    const url = new URL("https://html.duckduckgo.com/html/");
    url.searchParams.set("q", `${terms[0]} ${place}`);
    const res = await fetchWithTimeout(url.toString(), opts.timeoutMs ?? 9000, { headers: { "User-Agent": UA } });
    const html = await res.text();
    if (/captcha|bots use duckduckgo|anomaly/i.test(html)) {
      ddgStatus = "bloqueou robôs (CAPTCHA) — sem burlar";
    } else if (!res.ok) {
      throw new Error(`DuckDuckGo ${res.status}`);
    } else {
      ddgStatus = "respondeu";
      for (const item of parseDuckDuckGo(html)) {
        const lead = webItemToLead(item, opts);
        if (lead) { leads.push(lead); ddgFound++; }
      }
    }
  } catch { /* status honesto acima */ }
  statuses.push({ name: "Web (DuckDuckGo)", status: ddgStatus, found: ddgFound });
  return { leads, statuses };
}

/* ---------------- Merge / dedupe ---------------- */

function phoneKey(phone?: string): string {
  const d = (phone ?? "").replace(/\D/g, "");
  return d.length >= 8 ? d.slice(-10) : "";
}
function domainKey(website?: string): string {
  if (!website) return "";
  const host = hostOf(website.startsWith("http") ? website : `https://${website}`);
  return isDomain(host, [...DIRECTORY_DOMAINS, ...SOCIAL_DOMAINS]) ? "" : host;
}
function nameTokens(name: string, niche: string): Set<string> {
  const generic = new Set(nicheTerms(niche, "Brasil").flatMap((t) => normalizePlaceName(t).split(" ")));
  return new Set(normalizePlaceName(name).split(" ").filter((w) => w.length > 2 && !generic.has(w)));
}
function sameBusiness(a: HunterPlace, b: HunterPlace): boolean {
  const pa = phoneKey(a.phone || a.whatsapp), pb = phoneKey(b.phone || b.whatsapp);
  if (pa && pa === pb) return true;
  if (a.instagram && b.instagram && a.instagram.toLowerCase() === b.instagram.toLowerCase()) return true;
  const na = normalizePlaceName(a.name), nb = normalizePlaceName(b.name);
  if (na && na === nb) return true;
  const da = domainKey(a.website), db = domainKey(b.website);
  if (da && da === db) return true;
  const ta = nameTokens(a.name, a.niche), tb = nameTokens(b.name, b.niche);
  if (!ta.size || !tb.size) return false;
  const hits = Array.from(ta).filter((w) => tb.has(w)).length;
  return hits >= 2 && hits / Math.min(ta.size, tb.size) >= 0.8;
}

const SOURCE_PRIORITY = ["Foursquare", "OpenStreetMap", "Web (Bing)", "Web (DuckDuckGo)"];
function sourceRank(source: string): number {
  const i = SOURCE_PRIORITY.indexOf(source);
  return i === -1 ? 99 : i;
}

/** Junta a mesma empresa vinda de várias fontes, preenchendo só o que falta. */
export function mergeHunterPlaces(groups: HunterPlace[][]): HunterPlace[] {
  const flat = groups.flat().sort((a, b) => sourceRank(a.source) - sourceRank(b.source));
  const out: HunterPlace[] = [];
  for (const lead of flat) {
    const existing = out.find((x) => sameBusiness(x, lead));
    if (!existing) {
      out.push({ ...lead, sources: Array.from(new Set(lead.sources?.length ? lead.sources : [lead.source])) });
      continue;
    }
    existing.phone = existing.phone ?? lead.phone;
    existing.whatsapp = existing.whatsapp ?? lead.whatsapp;
    existing.instagram = existing.instagram ?? lead.instagram;
    existing.website = existing.website ?? lead.website;
    existing.rating = existing.rating ?? lead.rating;
    existing.reviews = existing.reviews ?? lead.reviews;
    existing.address = existing.address ?? lead.address;
    existing.sourceUrl = existing.sourceUrl ?? lead.sourceUrl;
    existing.hasSite = !!existing.website;
    existing.sources = Array.from(new Set([...(existing.sources ?? [existing.source]), ...(lead.sources ?? [lead.source])]));
    existing.source = existing.sources.join(" + ");
  }
  return out;
}

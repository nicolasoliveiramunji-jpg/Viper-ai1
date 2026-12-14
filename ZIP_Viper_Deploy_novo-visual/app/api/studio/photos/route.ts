// POST /api/studio/photos — fotos do site (AURORA Studio, Photo Hub).
// Modos:
//  a) { mode: "upload", dataUrl } — foto DA EMPRESA enviada pelo
//     usuário (jpeg/png/webp, até 2,5 MB decodificados). Sobe para o
//     bucket público `sites`, prefixo photos/<uid>/, e devolve a URL
//     pública do storage (imagem pode ser servida crua; só .html é que
//     o storage serve como text/plain — ver app/sites/[path]/route.ts).
//  b) { mode: "stock", query } — fotos ILUSTRATIVAS do nicho via
//     Openverse (licenças comerciais cc0/pdm/by/by-sa, sem chave).
//     O nicho em PT é traduzido para buscas em EN (mapa abaixo, com
//     variantes se render pouco) e as candidatas são ranqueadas por
//     licença, tamanho/orientação e relevância do título.
//     Cada foto é baixada no servidor e RE-HOSPEDADA no bucket, para o
//     site publicado não depender de URL externa (CSP só libera
//     img-src *.supabase.co). NUNCA são apresentadas como fotos da
//     empresa — a UI rotula "ilustrativas" e a atribuição vai junto.
//  c) { mode: "link", url, count? } — fotos DA EMPRESA a partir do
//     site público dela: busca og:image/twitter:image e <img> da
//     página, baixa e re-hospeda no bucket (source "company").
//     Instagram/Google Maps bloqueiam esse acesso de fora: a rota
//     detecta o domínio e devolve orientação honesta (salvar as
//     fotos do perfil/ficha e enviar por upload), nunca foto falsa.
//     SSRF: só http/https em porta padrão, sem credenciais, host
//     público resolvido via DNS e conferido (IP privado/reservado/
//     localhost/metadata bloqueados), conexão fixada no IP validado
//     (sem rebinding entre checagem e fetch), redirect limitado e
//     revalidado a cada salto, timeout e teto de tamanho, e imagem
//     conferida por content-type E assinatura (magic bytes).
//  d) { mode: "ai", niche, name?, city? } — foto ILUSTRATIVA gerada
//     por IA (Gemini image, mesmo padrão de lib/shop-video.ts).
//     Sem chave ou sem quota (free tier de imagem = 0), devolve 503
//     honesto orientando as outras fontes. source "ai".
// SEGURANÇA: mesmo padrão da rota de geração (Bearer → perfil ativo +
// plano ou dono), rate limit 30/dia por usuário. Nenhuma chave exposta.
import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import { SITES_BUCKET } from "../../../../lib/sites";
import { sniffImage } from "../../../../lib/image-sniff";
import { randomPathSuffix } from "../../../../lib/server-random";
import { trialState } from "../../../../lib/trial-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const RATE_USER_PER_DAY = 30;
const RATE_IP_PER_DAY = 90;
const MAX_UPLOAD_BYTES = 2_500_000;
const MAX_STOCK_BYTES = 3_000_000;
const STOCK_WANTED = 6;
const ALLOWED_LICENSES = new Set(["cc0", "pdm", "by", "by-sa"]);
const USER_AGENT = "AuroraAI-Studio/1.0 (site builder; illustrative photos)";
const MIN_STOCK_BYTES = 8_000; // abaixo disso é ícone/placeholder, não foto de site
const MAX_LINK_BYTES = 3_000_000; // teto da página e de cada imagem do link
const MIN_LINK_IMAGE_BYTES = 5_000;
const LINK_CANDIDATES_TRIED = 16;
const MAX_AI_BYTES = 6_000_000;
const RATE_LINK_PER_DAY = 20;
const RATE_AI_PER_DAY = 10;
// Modelos de imagem do Gemini (mesmos de lib/shop-video.ts, docs
// ai.google.dev conferidos em 2026-12-13; free tier sem quota).
const AI_IMAGE_MODELS = ["gemini-3.1-flash-image", "gemini-2.5-flash-image"];

// Nicho em PT → buscas em EN no Openverse (o acervo é majoritariamente
// Flickr/Wikimedia com títulos em inglês; buscar "barbearia" cru devolve
// quase nada). Cada nicho tem variantes da mais específica para a mais
// ampla: variantes seguintes só são buscadas se a anterior rendeu poucas
// candidatas boas. Chaves já normalizadas (minúsculas, sem acento).
const NICHE_QUERIES: Record<string, string[]> = {
  "barbearia": ["barbershop haircut", "barber haircut", "barbershop interior"],
  "barbeiro": ["barbershop haircut", "barber haircut", "barbershop interior"],
  "salao de beleza": ["beauty salon hair", "hair salon interior", "beauty salon"],
  "salao": ["beauty salon hair", "hair salon interior", "beauty salon"],
  "cabeleireiro": ["beauty salon hair", "hair salon interior", "beauty salon"],
  "cabelo": ["beauty salon hair", "hair salon interior", "beauty salon"],
  "manicure": ["nail salon manicure", "manicure nails", "nail polish"],
  "unhas": ["nail salon manicure", "manicure nails", "nail polish"],
  "estetica": ["spa massage wellness", "beauty treatment spa", "spa interior"],
  "spa": ["spa massage wellness", "spa interior"],
  "massagem": ["spa massage wellness", "massage therapy"],
  "academia": ["gym workout", "fitness gym training", "gym interior"],
  "musculacao": ["gym workout", "weightlifting gym", "gym interior"],
  "crossfit": ["crossfit workout", "gym weightlifting"],
  "pilates": ["pilates studio exercise", "pilates reformer"],
  "yoga": ["yoga studio pose", "yoga class"],
  "personal trainer": ["personal trainer gym", "fitness trainer workout"],
  "pet shop": ["dog grooming", "pet shop dog", "dog bath grooming"],
  "petshop": ["dog grooming", "pet shop dog", "dog bath grooming"],
  "pet": ["dog grooming", "pet shop dog", "dog bath grooming"],
  "clinica veterinaria": ["veterinary clinic dog", "veterinarian cat exam"],
  "veterinaria": ["veterinary clinic dog", "veterinarian cat exam"],
  "veterinario": ["veterinary clinic dog", "veterinarian cat exam"],
  "restaurante": ["restaurant food plating", "restaurant interior dining", "chef plating dish"],
  "hamburgueria": ["burger restaurant", "hamburger fries", "burger grill"],
  "lanchonete": ["burger restaurant", "hamburger fries", "snack bar food"],
  "pizzaria": ["pizza oven restaurant", "pizza making chef"],
  "pizza": ["pizza oven restaurant", "pizza making chef"],
  "cafeteria": ["coffee shop cafe", "barista coffee latte", "cafe interior"],
  "cafe": ["coffee shop cafe", "barista coffee latte", "cafe interior"],
  "padaria": ["bakery bread pastry", "bakery interior", "fresh bread bakery"],
  "confeitaria": ["cake pastry bakery", "dessert cake decorating"],
  "doceria": ["cake pastry bakery", "dessert cake decorating"],
  "sorveteria": ["ice cream shop", "ice cream scoops"],
  "acai": ["acai bowl", "ice cream shop"],
  "cervejaria": ["craft beer bar", "bar interior cocktails"],
  "bar": ["bar interior cocktails", "craft beer bar"],
  "clinica odontologica": ["dental clinic dentist", "dentist teeth clinic"],
  "odontologia": ["dental clinic dentist", "dentist teeth clinic"],
  "dentista": ["dental clinic dentist", "dentist teeth clinic"],
  "clinica medica": ["medical clinic doctor", "doctor patient clinic"],
  "clinica": ["medical clinic doctor", "doctor patient clinic"],
  "fisioterapia": ["physical therapy physiotherapy", "physiotherapy exercise"],
  "psicologia": ["therapy counseling office", "psychologist therapy session"],
  "psicologo": ["therapy counseling office", "psychologist therapy session"],
  "advocacia": ["law office lawyer", "lawyer office meeting"],
  "advogado": ["law office lawyer", "lawyer office meeting"],
  "contabilidade": ["accounting office calculator", "accountant office desk"],
  "contador": ["accounting office calculator", "accountant office desk"],
  "imobiliaria": ["real estate house", "modern house exterior", "real estate keys"],
  "imoveis": ["real estate house", "modern house exterior", "real estate keys"],
  "oficina mecanica": ["auto repair mechanic", "car mechanic garage", "car repair workshop"],
  "mecanica": ["auto repair mechanic", "car mechanic garage", "car repair workshop"],
  "oficina": ["auto repair mechanic", "car mechanic garage", "car repair workshop"],
  "lava jato": ["car wash detailing", "car washing foam"],
  "estetica automotiva": ["car wash detailing", "car detailing polish"],
  "loja de roupas": ["clothing store fashion", "clothing rack store", "fashion boutique"],
  "moda": ["clothing store fashion", "fashion boutique"],
  "roupas": ["clothing store fashion", "clothing rack store"],
  "boutique": ["fashion boutique", "clothing store fashion"],
  "calcados": ["shoe store sneakers", "shoes display store"],
  "joalheria": ["jewelry store gold", "jewellery necklace"],
  "otica": ["optical store eyeglasses", "eyeglasses display"],
  "farmacia": ["pharmacy shelves medicine", "pharmacist pharmacy"],
  "supermercado": ["supermarket grocery store", "grocery store aisle"],
  "mercado": ["supermarket grocery store", "grocery store aisle"],
  "escola de musica": ["music studio instruments", "guitar music lesson"],
  "escola": ["school classroom students", "classroom teacher students"],
  "curso de ingles": ["language class students", "english class classroom"],
  "idiomas": ["language class students", "english class classroom"],
  "curso": ["classroom training course", "students classroom"],
  "fotografia": ["photographer camera studio", "photography studio portrait"],
  "fotografo": ["photographer camera studio", "photography studio portrait"],
  "tatuagem": ["tattoo studio artist", "tattoo artist work"],
  "tattoo": ["tattoo studio artist", "tattoo artist work"],
  "floricultura": ["flower shop florist", "florist bouquet flowers"],
  "flores": ["flower shop florist", "florist bouquet flowers"],
  "jardinagem": ["garden landscaping plants", "gardener garden flowers"],
  "paisagismo": ["garden landscaping plants", "landscaped garden"],
  "construcao": ["construction site workers", "building construction crane"],
  "reforma": ["home renovation construction", "construction workers renovation"],
  "arquitetura": ["modern architecture building", "architect office design"],
  "limpeza": ["house cleaning service", "professional cleaning home"],
  "diarista": ["house cleaning service", "professional cleaning home"],
  "assistencia tecnica": ["phone repair technician", "computer repair technician"],
  "celular": ["phone repair technician", "smartphone store display"],
  "informatica": ["computer repair technician", "computer store technology"],
  "eletronicos": ["electronics store gadgets", "smartphone store display"],
  "hotel": ["hotel room interior", "hotel lobby resort"],
  "pousada": ["hotel room interior", "guest house bedroom"],
  "agencia de viagens": ["travel destination beach", "tourist travel landmark"],
  "turismo": ["travel destination beach", "tourist travel landmark"],
  "eventos": ["event party decoration", "wedding reception decoration"],
  "buffet": ["event catering buffet", "party catering food"],
  "casamento": ["wedding ceremony bride", "wedding decoration reception"],
  "musica": ["music studio instruments", "live music concert"],
  "danca": ["dance studio dancers", "ballet dance class"],
  "artes marciais": ["martial arts training", "boxing gym training"],
  "boxe": ["boxing gym training", "boxer training gloves"],
  "futebol": ["soccer football stadium", "football player training"],
  "nutricao": ["healthy food nutrition", "nutritionist healthy meal"],
  "nutricionista": ["healthy food nutrition", "nutritionist healthy meal"],
};

function normalizeText(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

// Variantes de busca para o nicho digitado. Casa a chave mais longa contida
// no texto ("clinica odontologica" vence "clinica"); sem mapa, busca o
// termo cru como antes. O termo cru também entra como última variante do
// nicho mapeado — só é buscado se as variantes EN renderem pouco.
function searchVariants(query: string): string[] {
  const norm = ` ${normalizeText(query)} `;
  let best = "";
  for (const key of Object.keys(NICHE_QUERIES)) {
    if (norm.includes(` ${key} `) && key.length > best.length) best = key;
  }
  if (!best) return [query];
  const variants = [...NICHE_QUERIES[best]];
  if (!variants.some((v) => normalizeText(v) === normalizeText(query))) variants.push(query);
  return variants;
}

const TITLE_PENALTIES = ["logo", "icon", "illustration", "vector", "drawing",
  "sketch", "cartoon", "clipart", "watermark", "poster", "flyer", "banner",
  "screenshot", "diagram", "chart", "map"];

// Pontua uma candidata: licença livre primeiro, foto grande e paisagem
// (serve de hero), título relevante ao nicho; penaliza foto minúscula,
// retrato, arquivo ínfimo e título de ilustração/logo. Dimensão/tamanho
// ausentes (comum no Flickr) não excluem — só não pontuam.
function scoreCandidate(r: any, keywords: Set<string>, variantIdx: number, order: number): number {
  let score = variantIdx === 0 ? 6 : variantIdx === 1 ? 3 : 0;
  score -= order * 0.1; // relevância do Openverse como desempate
  const license = String(r?.license ?? "").toLowerCase();
  score += license === "cc0" || license === "pdm" ? 30 : license === "by" ? 15 : 8;
  const w = Number(r?.width) || 0;
  const h = Number(r?.height) || 0;
  if (w >= 1200 && h >= 700) score += 40;
  else if (w >= 1000) score += 28;
  else if (w >= 800) score += 18;
  else if (w >= 640) score += 8;
  else if (w > 0 && w < 400) score -= 30;
  if (h > 0 && h < 300) score -= 20;
  if (w > 0 && h > 0) {
    const aspect = w / h;
    if (aspect >= 1.3 && aspect <= 2.2) score += 25;
    else if (aspect >= 1.1 && aspect <= 3) score += 12;
    else if (aspect < 0.95) score -= 25; // retrato: ruim para hero/banner
    else if (aspect > 3.5) score -= 15; // panorâmica extrema: recorta mal
  } else score -= 5;
  const filesize = Number(r?.filesize) || 0;
  if (filesize > MAX_STOCK_BYTES) score -= 60; // estoura o teto de download
  else if (filesize >= 50_000) score += 10;
  else if (filesize > 0 && filesize < 20_000) score -= 20;
  const title = normalizeText(typeof r?.title === "string" ? r.title : "");
  let relevance = 0;
  keywords.forEach((kw) => { if (title.includes(kw)) relevance += 6; });
  score += Math.min(relevance, 18);
  for (const bad of TITLE_PENALTIES) if (title.split(" ").includes(bad)) score -= 40;
  if (/^(img|dsc|dscn|p|photo|image)? ?\d{3,}$/.test(title) || title.length < 3) score -= 8;
  return score;
}

const rateHits = new Map<string, number[]>();
function rateLimited(key: string, max: number): boolean {
  const today = new Date().toISOString().slice(0, 10);
  for (const k of Array.from(rateHits.keys())) if (!k.endsWith(`:${today}`)) rateHits.delete(k);
  const hits = rateHits.get(key) ?? [];
  if (hits.length >= max) { rateHits.set(key, hits); return true; }
  hits.push(Date.now()); rateHits.set(key, hits); return false;
}
function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
const rand = () => randomPathSuffix(8) + Date.now().toString(36);
function publicUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  return `${base}/storage/v1/object/public/${SITES_BUCKET}/${path}`;
}
function extFor(contentType: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("gif")) return "gif";
  return "jpg";
}

// Assinatura de imagem (magic bytes): lib/image-sniff.ts — fonte única
// compartilhada com avatar e foto do cardápio (M4).

// ---------- SSRF guard + fetch seguro (mode "link") ----------
// IP privado, reservado, loopback, link-local (inclui o metadata
// 169.254.169.254), multicast, documentação e NAT64/6to4 (que
// embutem IPv4 e poderiam alcançar rede interna) são bloqueados.
function isPrivateIp(ip: string): boolean {
  const kind = net.isIP(ip);
  if (kind === 4) {
    const [a, b, c] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113) ||
      (a === 100 && b >= 64 && b <= 127) // CGNAT 100.64/10
    );
  }
  if (kind === 6) {
    const v = ip.toLowerCase().split("%")[0];
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const mappedHex = v.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16), lo = parseInt(mappedHex[2], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    return (
      v === "::" || v === "::1" ||
      /^fe[89ab]/.test(v) || // fe80::/10 link-local
      /^f[cd]/.test(v) || // fc00::/7 unique-local
      v.startsWith("ff") || // multicast
      v.startsWith("2001:db8") || // documentação
      v.startsWith("64:ff9b") || // NAT64
      v.startsWith("2002:") || // 6to4
      v.startsWith("100::") // discard-only
    );
  }
  return true; // não é IP: trata como bloqueado (fail-closed)
}

const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".lan", ".home", ".corp"];
function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return (
    h === "localhost" || h === "metadata.google.internal" || h === "instance-data" ||
    !h.includes(".") && !net.isIP(h) || // nome curto de rede interna
    BLOCKED_HOST_SUFFIXES.some((s) => h.endsWith(s))
  );
}

/** Valida a URL colada: só http/https, porta padrão, sem credenciais. */
function parsePublicUrl(raw: string): URL | null {
  let text = raw.trim().slice(0, 2048);
  if (!text) return null;
  if (text.startsWith("//")) text = `https:${text}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || isBlockedHostname(host)) return null;
  if (net.isIP(host) && isPrivateIp(host)) return null;
  url.hash = "";
  return url;
}

/**
 * Resolve o host e devolve UM IP público — ou null se qualquer
 * endereço resolvido for privado (fail-closed contra rebinding com
 * resposta mista). A conexão é feita nesse IP exato (pinning), então
 * não há segunda resolução entre a checagem e o fetch.
 */
async function resolvePublicIp(hostname: string): Promise<string | null> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host)) return isPrivateIp(host) ? null : host;
  try {
    const records = await lookup(host, { all: true, verbatim: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) return null;
    return records[0].address;
  } catch { return null; }
}

interface SafeFetchResult {
  status: number;
  contentType: string;
  buffer: Buffer;
  finalUrl: URL;
}

/** Uma requisição GET fixada no IP validado (Host/SNI = hostname). */
function requestOnce(url: URL, ip: string, maxBytes: number, timeoutMs: number, accept: string)
  : Promise<{ status: number; headers: http.IncomingHttpHeaders; buffer: Buffer | null }> {
  return new Promise((resolve) => {
    const isHttps = url.protocol === "https:";
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const req = (isHttps ? https : http).request({
      protocol: url.protocol,
      host: ip,
      family: net.isIP(ip) === 6 ? 6 : 4,
      port: isHttps ? 443 : 80,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      agent: false,
      ...(isHttps && !net.isIP(host) ? { servername: host } : {}),
      headers: {
        Host: url.host,
        "User-Agent": USER_AGENT,
        Accept: accept,
        "Accept-Encoding": "identity",
        Connection: "close",
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      let total = 0;
      let settled = false;
      const done = (buffer: Buffer | null) => {
        if (settled) return; settled = true;
        resolve({ status: res.statusCode ?? 0, headers: res.headers, buffer });
      };
      res.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) { res.destroy(); req.destroy(); done(null); return; }
        chunks.push(chunk);
      });
      res.on("end", () => done(Buffer.concat(chunks)));
      res.on("error", () => done(null));
    });
    req.setTimeout(timeoutMs, () => { req.destroy(new Error("timeout")); });
    req.on("error", () => resolve({ status: 0, headers: {}, buffer: null }));
    req.end();
  });
}

/**
 * GET público com guard completo: valida URL, resolve e confere o
 * IP, fixa a conexão nele, segue no máximo 3 redirects revalidando
 * cada salto do zero, com timeout por salto e teto de bytes.
 * Devolve null para bloqueio de segurança, rede, tamanho ou status
 * de erro — o chamador traduz para mensagem honesta.
 */
async function safeFetch(initial: URL, maxBytes: number, accept: string): Promise<SafeFetchResult | null> {
  let url = initial;
  for (let hop = 0; hop <= 3; hop++) {
    const ip = await resolvePublicIp(url.hostname);
    if (!ip) return null;
    const { status, headers, buffer } = await requestOnce(url, ip, maxBytes, 8_000, accept);
    if (status >= 300 && status < 400 && typeof headers.location === "string") {
      if (hop === 3) return null;
      let next: URL | null = null;
      try { next = parsePublicUrl(new URL(headers.location, url).toString()); } catch { next = null; }
      if (!next) return null;
      url = next;
      continue;
    }
    if (status < 200 || status >= 300 || !buffer) return null;
    let body = buffer;
    const encoding = String(headers["content-encoding"] ?? "").toLowerCase();
    try {
      if (encoding.includes("gzip")) body = zlib.gunzipSync(buffer, { maxOutputLength: maxBytes });
      else if (encoding.includes("deflate")) body = zlib.inflateSync(buffer, { maxOutputLength: maxBytes });
      else if (encoding.includes("br")) body = zlib.brotliDecompressSync(buffer, { maxOutputLength: maxBytes });
    } catch { return null; }
    return {
      status,
      contentType: String(headers["content-type"] ?? "").split(";")[0].trim().toLowerCase(),
      buffer: body,
      finalUrl: url,
    };
  }
  return null;
}

/** Instagram/Google não deixam baixar fotos por link — detectar e orientar. */
function blockedPlatform(hostname: string): "instagram" | "google" | null {
  const h = hostname.toLowerCase().replace(/^www\./, "");
  if (h === "instagram.com" || h.endsWith(".instagram.com") || h === "instagr.am") return "instagram";
  if (
    h === "goo.gl" || h === "g.co" || h.endsWith(".goo.gl") ||
    /(^|\.)google\.[a-z]{2,}(\.[a-z]{2})?$/.test(h)
  ) return "google";
  return null;
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}
function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z][a-zA-Z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  return attrs;
}
function srcsetBest(srcset: string): string {
  const entries = srcset.split(",").map((part) => {
    const [u, descriptor] = part.trim().split(/\s+/);
    const width = descriptor?.endsWith("w") ? parseInt(descriptor, 10) || 0 : 0;
    return { u: u ?? "", width };
  }).filter((e) => e.u);
  entries.sort((a, b) => b.width - a.width);
  return entries[0]?.u ?? "";
}
const SKIP_IMG_PATH = /(favicon|sprite|placeholder|blank|pixel|tracking|spacer|1x1)/i;
const SKIP_IMG_PATH_SOFT = /(logo|icon|avatar|badge|button)/i;

/**
 * Candidatas a foto da página, em ordem de qualidade provável:
 * og:image/twitter:image, link image_src/preload, depois <img>
 * (src/srcset/data-src). Filtra ícone/logo/placeholder e imagem
 * declarada minúscula; deduplica.
 */
function extractImageCandidates(html: string, pageUrl: URL): { url: URL; alt: string }[] {
  let base = pageUrl;
  const baseMatch = html.match(/<base[^>]+href\s*=\s*["']([^"']+)["']/i);
  if (baseMatch) { try { base = new URL(decodeEntities(baseMatch[1]), pageUrl); } catch { /* fica a da página */ } }
  const out: { url: URL; alt: string; soft: boolean }[] = [];
  const seen = new Set<string>();
  const push = (raw: string, alt: string, soft: boolean) => {
    const text = raw.trim();
    if (!text || text.startsWith("data:") || text.startsWith("blob:")) return;
    let url: URL | null = null;
    try { url = parsePublicUrl(new URL(text, base).toString()); } catch { url = null; }
    if (!url) return;
    if (/\.(svg|ico|gif|bmp|tiff?)(\?|$)/i.test(url.pathname)) return;
    if (SKIP_IMG_PATH.test(url.pathname)) return;
    if (soft && SKIP_IMG_PATH_SOFT.test(url.pathname)) return;
    const key = url.toString();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ url, alt: alt.slice(0, 120), soft });
  };
  for (const tag of html.match(/<meta[^>]+>/gi) ?? []) {
    const attrs = parseAttrs(tag);
    const key = (attrs.property ?? attrs.name ?? "").toLowerCase();
    if (["og:image", "og:image:secure_url", "og:image:url", "twitter:image", "twitter:image:src"].includes(key) && attrs.content) {
      push(attrs.content, "", false);
    }
  }
  for (const tag of html.match(/<link[^>]+>/gi) ?? []) {
    const attrs = parseAttrs(tag);
    const rel = (attrs.rel ?? "").toLowerCase();
    if ((rel.includes("image_src") || (rel.includes("preload") && (attrs.as ?? "").toLowerCase() === "image")) && attrs.href) {
      push(attrs.href, "", false);
    }
  }
  const imgTags = [...(html.match(/<img[^>]+>/gi) ?? []), ...(html.match(/<source[^>]+>/gi) ?? [])];
  for (const tag of imgTags) {
    const attrs = parseAttrs(tag);
    const w = parseInt(attrs.width ?? "", 10) || 0;
    const h = parseInt(attrs.height ?? "", 10) || 0;
    if ((w > 0 && w < 200) || (h > 0 && h < 120)) continue;
    const raw = attrs.src || attrs["data-src"] || attrs["data-lazy-src"] || attrs["data-original"] ||
      (attrs.srcset ? srcsetBest(attrs.srcset) : "") || (attrs["data-srcset"] ? srcsetBest(attrs["data-srcset"]) : "");
    if (raw) push(raw, (attrs.alt ?? "").trim(), true);
  }
  return out.map(({ url, alt }) => ({ url, alt }));
}

export async function POST(req: Request) {
  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const mode = body?.mode;
  if (mode !== "upload" && mode !== "stock" && mode !== "link" && mode !== "ai") {
    return NextResponse.json({ error: "Modo de foto inválido." }, { status: 400 });
  }

  const token = getBearerToken(req);
  if (!token) return NextResponse.json({ error: "Faça login para adicionar fotos ao site." }, { status: 401 });
  const anon = getServerAnonSupabase();
  if (!anon) return NextResponse.json({ error: "Serviço indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });

  const today = new Date().toISOString().slice(0, 10);
  if (rateLimited(`user:${uid}:${today}`, RATE_USER_PER_DAY) || rateLimited(`ip:${clientIp(req)}:${today}`, RATE_IP_PER_DAY)) {
    return NextResponse.json({ error: "Você já usou o limite de fotos por hoje. Tente de novo amanhã." }, { status: 429 });
  }

  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ error: "Serviço indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  const { data: profile, error: profileError } = await sb
    .from("profiles").select("role, status, plan, plan_expires_at").eq("id", uid).single();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Sem perfil no sistema. Fale com o dono da AURORA AI para liberar sua conta." }, { status: 403 });
  }
  const isOwner = profile.role === "owner";
  const planActive =
    isOwner || profile.plan === "vitalicio" ||
    (typeof profile.plan_expires_at === "string" && new Date(profile.plan_expires_at).getTime() > Date.now());
  // Hub de fotos liberado durante o teste grátis (conta aprovada sem
  // plano monta o site do teste com fotos de verdade); os tetos
  // diários por modo continuam valendo. Dono nunca é travado por status.
  let trialHub = false;
  if (!isOwner && profile.status === "active" && !planActive) {
    trialHub = (await trialState(sb, uid)) !== null;
  }
  if (!isOwner && (profile.status !== "active" || (!planActive && !trialHub))) {
    return NextResponse.json({ error: "Sua conta precisa estar aprovada para adicionar fotos. Com plano ativo (ou no teste grátis) o hub de fotos libera." }, { status: 403 });
  }
  if (!(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim()) {
    return NextResponse.json({ error: "Armazenamento de fotos ainda não configurado. Peça ao dono para configurá-lo." }, { status: 503 });
  }

  async function uploadPhoto(bytes: Buffer, contentType: string, prefix: string): Promise<string | null> {
    const path = `photos/${uid}/${prefix}${rand()}.${extFor(contentType)}`;
    const { error } = await sb!.storage.from(SITES_BUCKET).upload(path, bytes, { contentType, upsert: false });
    if (error) { console.error("[studio/photos] upload falhou", { message: error.message }); return null; }
    return publicUrl(path);
  }

  if (mode === "upload") {
    const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";
    const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return NextResponse.json({ error: "Envie uma imagem JPG, PNG ou WebP válida." }, { status: 400 });
    let bytes: Buffer;
    try { bytes = Buffer.from(m[2], "base64"); } catch {
      return NextResponse.json({ error: "Não consegui ler essa imagem. Tente outra." }, { status: 400 });
    }
    if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "Essa foto é grande demais (limite de 2,5 MB). Tente uma menor." }, { status: 400 });
    }
    // Magic bytes obrigatórios: vale o tipo DETECTADO, nunca o
    // declarado no data URL (polyglot HTML/imagem não entra no bucket).
    const sniffed = sniffImage(bytes);
    if (!sniffed) {
      return NextResponse.json({ error: "Envie uma imagem JPG, PNG ou WebP de verdade." }, { status: 400 });
    }
    const url = await uploadPhoto(bytes, sniffed, "");
    if (!url) return NextResponse.json({ error: "Não foi possível subir a foto agora. Tente de novo em instantes." }, { status: 502 });
    return NextResponse.json({ url });
  }

  if (mode === "link") {
    // Fotos da empresa a partir do site público dela.
    if (rateLimited(`link:${uid}:${today}`, RATE_LINK_PER_DAY)) {
      return NextResponse.json({ error: "Você já importou fotos por link muitas vezes hoje. Tente de novo amanhã — ou envie as fotos direto do aparelho." }, { status: 429 });
    }
    const rawUrl = typeof body?.url === "string" ? body.url : "";
    const pageUrl = parsePublicUrl(rawUrl);
    if (!pageUrl) {
      return NextResponse.json({ error: "Cole um link público válido do site da empresa (começando com https://). Links internos, locais ou com senha não são aceitos." }, { status: 400 });
    }
    const platform = blockedPlatform(pageUrl.hostname);
    if (platform === "instagram") {
      return NextResponse.json({
        error: "O Instagram não deixa baixar as fotos do perfil por link — ele bloqueia esse acesso de fora, então não dá para importar daqui. Abra o perfil da empresa, salve as melhores fotos no aparelho e envie em “1 · Enviar fotos da empresa”, ou peça as fotos originais pelo WhatsApp (fonte 3).",
        code: "blocked_platform", platform,
      }, { status: 422 });
    }
    if (platform === "google") {
      return NextResponse.json({
        error: "O Google Maps não deixa baixar as fotos da ficha por link — ele bloqueia esse acesso de fora, então não dá para importar daqui. Abra a ficha da empresa no Maps, salve as melhores fotos no aparelho e envie em “1 · Enviar fotos da empresa”, ou peça as fotos originais pelo WhatsApp (fonte 3).",
        code: "blocked_platform", platform,
      }, { status: 422 });
    }
    const wanted = Math.min(12, Math.max(1, Number(body?.count) || 8));
    const page = await safeFetch(pageUrl, MAX_LINK_BYTES, "text/html,application/xhtml+xml,image/jpeg,image/png,image/webp");
    if (!page) {
      return NextResponse.json({ error: "Não consegui abrir esse link daqui — o site pode estar fora do ar ou bloqueando o acesso. Confira o endereço, ou envie as fotos direto do aparelho (fonte 1)." }, { status: 502 });
    }
    const photos: { url: string; alt: string; source: "company" }[] = [];
    const directType = sniffImage(page.buffer);
    if (directType && (page.contentType.startsWith("image/") || page.contentType === "application/octet-stream" || !page.contentType)) {
      // Link direto para uma imagem pública.
      if (page.buffer.length >= MIN_LINK_IMAGE_BYTES) {
        const url = await uploadPhoto(page.buffer, directType, "company-");
        if (url) photos.push({ url, alt: "", source: "company" });
      }
    } else if (page.contentType.includes("html") || page.contentType.includes("xml") || !page.contentType) {
      const html = page.buffer.subarray(0, 1_500_000).toString("utf8");
      const candidates = extractImageCandidates(html, page.finalUrl).slice(0, LINK_CANDIDATES_TRIED);
      // Lotes de 4 em paralelo, parando ao atingir o pedido; prazo
      // total confortável dentro do maxDuration da rota.
      const deadline = Date.now() + 40_000;
      for (let i = 0; i < candidates.length && photos.length < wanted && Date.now() < deadline; i += 4) {
        const batch = candidates.slice(i, i + 4);
        const fetched = await Promise.all(batch.map(async (candidate) => {
          const img = await safeFetch(candidate.url, MAX_LINK_BYTES, "image/jpeg,image/png,image/webp");
          if (!img || img.buffer.length < MIN_LINK_IMAGE_BYTES) return null;
          const type = sniffImage(img.buffer);
          if (!type) return null;
          if (img.contentType && !img.contentType.startsWith("image/") && img.contentType !== "application/octet-stream") return null;
          const url = await uploadPhoto(img.buffer, type, "company-");
          return url ? { url, alt: candidate.alt, source: "company" as const } : null;
        }));
        for (const photo of fetched) {
          if (photo && photos.length < wanted) photos.push(photo);
        }
      }
    }
    if (!photos.length) {
      return NextResponse.json({ error: "Abri o link, mas não encontrei fotos públicas aproveitáveis nessa página. Tente o link da página inicial do site, envie as fotos do aparelho (fonte 1) ou peça pelo WhatsApp (fonte 3)." }, { status: 422 });
    }
    return NextResponse.json({ photos });
  }

  if (mode === "ai") {
    // Foto ilustrativa gerada por IA (Gemini image). Nunca é foto da
    // empresa: a UI rotula "IA / ilustrativa" e a atribuição diz isso.
    if (rateLimited(`ai:${uid}:${today}`, RATE_AI_PER_DAY)) {
      return NextResponse.json({ error: "Você já gerou o limite de fotos com IA por hoje. Use fotos da empresa ou ilustrativas do nicho." }, { status: 429 });
    }
    const clean = (v: unknown, max: number) =>
      (typeof v === "string" ? v : "").replace(/["'`\\<>{}[\]\n\r]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
    const niche = clean(body?.niche, 60);
    const bizName = clean(body?.name, 60);
    const city = clean(body?.city, 40);
    if (!niche) return NextResponse.json({ error: "Informe o nicho da empresa (Etapa 1) para gerar a foto com IA." }, { status: 400 });
    const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
    const unavailable = (quota: boolean) => NextResponse.json({
      error: quota
        ? "A geração de foto por IA está indisponível: a chave atual não tem quota gratuita para imagem. Use fotos reais da empresa (fontes 1 a 3) ou as ilustrativas do nicho — elas funcionam agora."
        : "Não consegui gerar a foto com IA agora. Tente de novo em instantes — ou use fotos da empresa / ilustrativas do nicho.",
      code: quota ? "ai_quota" : "ai_unavailable",
    }, { status: 503 });
    if (!apiKey) return unavailable(true);
    const prompt =
      `Photorealistic wide 16:9 advertising photo for a local business website. ` +
      `Business type: ${niche}${city ? `, in ${city}, Brazil` : ", in Brazil"}. ` +
      `Show the welcoming interior and the main service in action, bright natural light, ` +
      `clean premium composition with copy space on one side. ` +
      `No text, no words, no letters, no logos, no brand marks, no watermark, no readable signs` +
      `${bizName ? `, do not write the business name` : ""}. Fictional people only, nobody famous.`;
    // Mesmo padrão de lib/shop-video.ts: TEXT+IMAGE com imageConfig
    // e, se o modelo recusar o shape, sem imageConfig. Quota zero
    // corta na hora (não adianta repetir). Prazo total ~50 s.
    const deadline = Date.now() + 50_000;
    let quotaZero = false;
    for (const model of AI_IMAGE_MODELS) {
      for (const generationConfig of [
        { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "16:9" } },
        { responseModalities: ["TEXT", "IMAGE"] },
      ]) {
        const remaining = deadline - Date.now();
        if (remaining < 5_000) return unavailable(quotaZero);
        try {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig }),
            signal: AbortSignal.timeout(Math.min(30_000, remaining)),
          });
          if (!res.ok) {
            const bodyText = await res.text().catch(() => "");
            quotaZero = res.status === 429 && /limit:\s*0|free tier/i.test(bodyText);
            console.error("[studio/photos] gemini-image recusou", { model, status: res.status, quotaZero });
            if (quotaZero) return unavailable(true);
            continue;
          }
          const json: any = await res.json().catch(() => null);
          const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
          for (const part of parts) {
            const data = part?.inlineData?.data ?? part?.inline_data?.data;
            if (typeof data !== "string" || data.length < 1000) continue;
            const buf = Buffer.from(data, "base64");
            const type = sniffImage(buf);
            if (!type || buf.length < 10_000 || buf.length > MAX_AI_BYTES) continue;
            const url = await uploadPhoto(buf, type, "ai-");
            if (!url) return unavailable(false);
            return NextResponse.json({
              photos: [{
                url,
                alt: `Foto ilustrativa gerada por IA — ${niche}`,
                source: "ai",
                attribution: "Imagem ilustrativa gerada por IA (não é foto da empresa)",
              }],
            });
          }
          console.error("[studio/photos] gemini-image sem imagem", { model, finishReason: json?.candidates?.[0]?.finishReason ?? null });
        } catch (e) {
          console.error("[studio/photos] gemini-image falhou", { model, message: e instanceof Error ? e.message : "erro" });
        }
      }
    }
    return unavailable(quotaZero);
  }

  // mode === "stock": fotos ilustrativas do nicho (Openverse).
  const query = typeof body?.query === "string" ? body.query.trim().slice(0, 80) : "";
  if (!query) return NextResponse.json({ error: "Informe o nicho para buscar fotos ilustrativas." }, { status: 400 });
  const variants = searchVariants(query);
  const keywords = new Set(variants.flatMap((v) => normalizeText(v).split(" ")).filter((t) => t.length >= 3));
  // Busca variante a variante (page_size 20) e para quando já há candidatas
  // boas de sobra; mescla deduplicando por id/URL/título (a mesma foto e
  // séries com o mesmo título voltam em variantes diferentes).
  const pool = new Map<string, { r: any; variantIdx: number; order: number }>();
  const seenTitles = new Set<string>();
  let fetchFailed = false;
  let rateLimitedBySource = false;
  for (let variantIdx = 0; variantIdx < Math.min(variants.length, 3); variantIdx++) {
    try {
      const api = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(variants[variantIdx])}&page_size=20&license_type=commercial&license=cc0,pdm,by,by-sa&filter_dead=false`;
      const res = await fetch(api, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        fetchFailed = true;
        if (res.status === 429) rateLimitedBySource = true;
        console.error("[studio/photos] openverse", { status: res.status, variant: variants[variantIdx] });
        if (rateLimitedBySource) break; // insistir só piora o limite anônimo
        continue;
      }
      const data = await res.json();
      const results: any[] = Array.isArray(data?.results) ? data.results : [];
      results.forEach((r, order) => {
        if (typeof r?.url !== "string" || !/^https?:\/\//.test(r.url)) return;
        if (!ALLOWED_LICENSES.has(String(r?.license ?? "").toLowerCase())) return;
        if (r?.mature === true) return;
        const filetype = String(r?.filetype ?? "").toLowerCase();
        if (filetype === "svg" || filetype === "gif") return; // ilustração/animação, não foto
        const urlKey = r.url.split("?")[0].toLowerCase();
        const idKey = typeof r?.id === "string" && r.id ? `id:${r.id}` : urlKey;
        if (pool.has(idKey) || pool.has(urlKey)) return;
        const titleKey = normalizeText(typeof r?.title === "string" ? r.title : "");
        if (titleKey.length >= 8 && seenTitles.has(titleKey)) return;
        if (titleKey.length >= 8) seenTitles.add(titleKey);
        pool.set(idKey, { r, variantIdx, order });
        pool.set(urlKey, pool.get(idKey)!);
      });
    } catch (e) {
      fetchFailed = true;
      console.error("[studio/photos] openverse falhou", { variant: variants[variantIdx], message: e instanceof Error ? e.message : "erro" });
    }
    const unique = new Set(pool.values());
    const heroQuality = Array.from(unique).filter(({ r }) =>
      (Number(r?.width) || 0) >= 900 && (Number(r?.width) || 0) > (Number(r?.height) || 0)).length;
    if (unique.size >= 12 && heroQuality >= 5) break;
  }
  if (!pool.size) {
    if (rateLimitedBySource) {
      return NextResponse.json({ error: "A busca de fotos ilustrativas está temporariamente limitada. Tente de novo em alguns minutos — ou envie fotos da empresa." }, { status: 502 });
    }
    if (fetchFailed) {
      return NextResponse.json({ error: "Não consegui buscar fotos ilustrativas agora. Tente de novo — ou envie fotos da empresa." }, { status: 502 });
    }
    return NextResponse.json({ error: "Nenhuma foto ilustrativa encontrada para esse nicho agora. Tente de novo — ou envie fotos da empresa." }, { status: 502 });
  }
  const candidates = Array.from(new Set(pool.values()))
    .sort((a, b) => scoreCandidate(b.r, keywords, b.variantIdx, b.order) - scoreCandidate(a.r, keywords, a.variantIdx, a.order))
    .map(({ r }) => r);
  const wanted = Math.min(12, Math.max(1, Number(body?.count) || STOCK_WANTED));
  const photos: { url: string; attribution: string; title: string; source: "stock" }[] = [];
  for (const r of candidates) {
    if (photos.length >= wanted) break;
    if ((Number(r?.filesize) || 0) > MAX_STOCK_BYTES) continue;
    try {
      // Mesmo fetch com guard SSRF do mode "link": a URL vem de um
      // índice externo, então host/IP/redirect são revalidados.
      const remote = parsePublicUrl(String(r.url));
      if (!remote) continue;
      const res = await safeFetch(remote, MAX_STOCK_BYTES, "image/jpeg,image/png,image/webp");
      if (!res) continue;
      const contentType = res.contentType;
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) continue;
      const buf = res.buffer;
      if (buf.length < MIN_STOCK_BYTES || buf.length > MAX_STOCK_BYTES) continue;
      if (sniffImage(buf) !== contentType) continue; // bytes têm que ser a imagem declarada
      const url = await uploadPhoto(buf, contentType, "stock-");
      if (!url) continue;
      const creator = typeof r.creator === "string" && r.creator.trim() ? r.creator.trim() : "autor desconhecido";
      photos.push({
        url,
        attribution: `Foto: ${creator} (${String(r.license).toUpperCase()}) via Openverse`,
        title: typeof r.title === "string" ? r.title.slice(0, 120) : "",
        source: "stock",
      });
    } catch { /* foto individual falhou: pula, sem derrubar a busca */ }
  }
  if (!photos.length) {
    return NextResponse.json({ error: "Nenhuma foto ilustrativa encontrada para esse nicho agora. Tente de novo — ou envie fotos da empresa." }, { status: 502 });
  }
  return NextResponse.json({ photos });
}

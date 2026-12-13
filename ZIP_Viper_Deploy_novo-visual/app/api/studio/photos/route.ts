// POST /api/studio/photos — fotos do site (AURORA Studio).
// Dois modos:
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
// SEGURANÇA: mesmo padrão da rota de geração (Bearer → perfil ativo +
// plano ou dono), rate limit 30/dia por usuário. Nenhuma chave exposta.
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { SITES_BUCKET } from "../../../../lib/sites";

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
const rand = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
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

export async function POST(req: Request) {
  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const mode = body?.mode;
  if (mode !== "upload" && mode !== "stock") {
    return NextResponse.json({ error: "Modo de foto inválido." }, { status: 400 });
  }

  const token = getBearerToken(req);
  if (!token) return NextResponse.json({ error: "Faça login para adicionar fotos ao site." }, { status: 401 });
  const anon = getSupabase();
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
  const planActive =
    profile.role === "owner" || profile.plan === "vitalicio" ||
    (typeof profile.plan_expires_at === "string" && new Date(profile.plan_expires_at).getTime() > Date.now());
  if (profile.status !== "active" || !planActive) {
    return NextResponse.json({ error: "Sua conta precisa estar aprovada e com plano ativo para adicionar fotos." }, { status: 403 });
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
    const url = await uploadPhoto(bytes, m[1], "");
    if (!url) return NextResponse.json({ error: "Não foi possível subir a foto agora. Tente de novo em instantes." }, { status: 502 });
    return NextResponse.json({ url });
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
  const photos: { url: string; attribution: string; title: string }[] = [];
  for (const r of candidates) {
    if (photos.length >= STOCK_WANTED) break;
    if ((Number(r?.filesize) || 0) > MAX_STOCK_BYTES) continue;
    try {
      const res = await fetch(r.url, {
        headers: { "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) continue;
      const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) continue;
      const declared = Number(res.headers.get("content-length")) || 0;
      if (declared > MAX_STOCK_BYTES) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < MIN_STOCK_BYTES || buf.length > MAX_STOCK_BYTES) continue;
      const url = await uploadPhoto(buf, contentType, "stock-");
      if (!url) continue;
      const creator = typeof r.creator === "string" && r.creator.trim() ? r.creator.trim() : "autor desconhecido";
      photos.push({
        url,
        attribution: `Foto: ${creator} (${String(r.license).toUpperCase()}) via Openverse`,
        title: typeof r.title === "string" ? r.title.slice(0, 120) : "",
      });
    } catch { /* foto individual falhou: pula, sem derrubar a busca */ }
  }
  if (!photos.length) {
    return NextResponse.json({ error: "Nenhuma foto ilustrativa encontrada para esse nicho agora. Tente de novo — ou envie fotos da empresa." }, { status: 502 });
  }
  return NextResponse.json({ photos });
}

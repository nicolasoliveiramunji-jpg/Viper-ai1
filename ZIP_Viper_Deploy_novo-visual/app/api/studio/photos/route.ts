// POST /api/studio/photos — fotos do site (AURORA Studio).
// Dois modos:
//  a) { mode: "upload", dataUrl } — foto DA EMPRESA enviada pelo
//     usuário (jpeg/png/webp, até 2,5 MB decodificados). Sobe para o
//     bucket público `sites`, prefixo photos/<uid>/, e devolve a URL
//     pública do storage (imagem pode ser servida crua; só .html é que
//     o storage serve como text/plain — ver app/sites/[path]/route.ts).
//  b) { mode: "stock", query } — fotos ILUSTRATIVAS do nicho via
//     Openverse (licenças comerciais cc0/pdm/by/by-sa, sem chave).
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
  let results: any[] = [];
  try {
    const api = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=12&license_type=commercial&license=cc0,pdm,by,by-sa&filter_dead=false`;
    const res = await fetch(api, {
      headers: { "User-Agent": "ViperAI-Studio/1.0 (site builder; illustrative photos)" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`openverse ${res.status}`);
    const data = await res.json();
    results = Array.isArray(data?.results) ? data.results : [];
  } catch {
    return NextResponse.json({ error: "Não consegui buscar fotos ilustrativas agora. Tente de novo — ou envie fotos da empresa." }, { status: 502 });
  }
  const candidates = results.filter((r) =>
    typeof r?.url === "string" && /^https?:\/\//.test(r.url) &&
    ALLOWED_LICENSES.has(String(r?.license ?? "").toLowerCase()));
  const photos: { url: string; attribution: string; title: string }[] = [];
  for (const r of candidates) {
    if (photos.length >= STOCK_WANTED) break;
    try {
      const res = await fetch(r.url, {
        headers: { "User-Agent": "ViperAI-Studio/1.0 (site builder; illustrative photos)" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) continue;
      const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!contentType.startsWith("image/")) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > MAX_STOCK_BYTES) continue;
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

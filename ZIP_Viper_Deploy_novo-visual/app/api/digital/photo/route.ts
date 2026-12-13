// POST /api/digital/photo — foto do cardápio (logo ou item).
// Sobe para o bucket público `sites`, prefixo menus/<uid>/, devolve a
// URL pública (imagem pode ser servida crua; o CSP da página publicada
// libera img-src *.supabase.co). Auth: login + conta aprovada.
// Limite 60 fotos/dia por usuário (dono sem limite).
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { SITES_BUCKET } from "../../../../lib/sites";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 2_500_000;
const RATE_PER_DAY = 60;
const rateHits = new Map<string, number>();
function rateLimited(uid: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  for (const k of Array.from(rateHits.keys())) if (!k.endsWith(`:${today}`)) rateHits.delete(k);
  const key = `${uid}:${today}`;
  const hits = rateHits.get(key) ?? 0;
  if (hits >= RATE_PER_DAY) return true;
  rateHits.set(key, hits + 1);
  return false;
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner, sb } = auth.user;

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl : "";
  const m = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return NextResponse.json({ error: "Envie uma imagem JPG, PNG ou WebP válida." }, { status: 400 });
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Essa foto é grande demais (limite de 2,5 MB). Tente uma menor." }, { status: 400 });
  }
  if (!isOwner && rateLimited(uid)) {
    return NextResponse.json({ error: "Você já usou o limite de fotos por hoje. Tente de novo amanhã." }, { status: 429 });
  }
  const ext = m[1].includes("png") ? "png" : m[1].includes("webp") ? "webp" : "jpg";
  const path = `menus/${uid}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await sb.storage.from(SITES_BUCKET).upload(path, bytes, { contentType: m[1], upsert: false });
  if (error) {
    console.error("[digital/photo] upload falhou", { message: error.message });
    return NextResponse.json({ error: "Não foi possível subir a foto agora. Tente de novo em instantes." }, { status: 502 });
  }
  const { data: pub } = sb.storage.from(SITES_BUCKET).getPublicUrl(path);
  return NextResponse.json({ url: pub.publicUrl });
}

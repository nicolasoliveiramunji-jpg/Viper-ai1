// Foto de perfil (pedido do dono 2026-12-13).
// POST { image: dataURL JPEG/PNG/WebP } — o cliente comprime e corta
// quadrado (512px); o servidor valida tipo/tamanho, sobe para o bucket
// público EXISTENTE `sites` em avatars/<uid>/... (sem bucket novo) e
// salva a URL em profiles.avatar_url (migration
// viper-ai-avatar-migration.sql). Se a coluna ainda não existir,
// apaga o upload e responde 503 honesto — nunca finge que salvou.
// DELETE — limpa avatar_url e apaga o arquivo nosso, se houver.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { extForImageType, sniffImage } from "../../../../lib/image-sniff";
import { randomPathSuffix } from "../../../../lib/server-random";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const BUCKET = "sites";
const MAX_BYTES = 1_500_000;
const MIGRATION_MSG =
  "A foto de perfil ainda precisa de uma atualização no banco (coluna avatar_url). Peça ao dono para rodar a migration da foto de perfil no Supabase e tente de novo.";

function isMissingColumn(error: any): boolean {
  const msg = String(error?.message ?? "").toLowerCase();
  return msg.includes("avatar_url") && (msg.includes("column") || msg.includes("schema cache") || msg.includes("does not exist"));
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;
  if (rateLimited(`avatar:user:${uid}`, 10, 60 * 60 * 1000) ||
      rateLimited(`avatar:ip:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Muitas trocas de foto em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }

  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const image = typeof body?.image === "string" ? body.image : "";
  const match = image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return NextResponse.json({ error: "Envie uma imagem JPEG, PNG ou WebP." }, { status: 400 });
  }
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Imagem grande demais. Escolha uma foto menor." }, { status: 400 });
  }
  // Magic bytes (auditoria 2026-12-14, M4): vale o tipo DETECTADO nos
  // bytes, não o declarado no data URL — polyglot HTML/JPEG não entra
  // no bucket público.
  const contentType = sniffImage(bytes);
  if (!contentType) {
    return NextResponse.json({ error: "Envie uma imagem JPEG, PNG ou WebP de verdade." }, { status: 400 });
  }
  const ext = extForImageType(contentType);

  const path = `avatars/${uid}/${Date.now().toString(36)}-${randomPathSuffix()}.${ext}`;
  const { error: uploadError } = await sb.storage.from(BUCKET).upload(path, bytes, {
    contentType,
    upsert: false,
    cacheControl: "31536000",
  });
  if (uploadError) {
    console.error("[profile/avatar] upload falhou", { message: uploadError.message });
    return NextResponse.json({ error: "Não foi possível enviar a foto agora. Tente de novo." }, { status: 502 });
  }
  const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(path);
  const url = pub?.publicUrl;
  if (!url) {
    await sb.storage.from(BUCKET).remove([path]).catch(() => null);
    return NextResponse.json({ error: "Não foi possível gerar o link da foto." }, { status: 502 });
  }
  const { data: prevProfile } = await sb.from("profiles").select("avatar_url").eq("id", uid).single();
  const { error: updateError } = await sb.from("profiles").update({ avatar_url: url }).eq("id", uid);
  if (updateError) {
    await sb.storage.from(BUCKET).remove([path]).catch(() => null);
    if (isMissingColumn(updateError)) {
      return NextResponse.json({ error: MIGRATION_MSG, migrationNeeded: true }, { status: 503 });
    }
    console.error("[profile/avatar] update falhou", { message: updateError.message });
    return NextResponse.json({ error: "Não foi possível salvar a foto no perfil." }, { status: 502 });
  }
  // Apaga a foto antiga (só arquivo nosso) para não acumular no bucket.
  const old = typeof (prevProfile as any)?.avatar_url === "string" ? (prevProfile as any).avatar_url : "";
  const marker = `/object/public/${BUCKET}/avatars/${uid}/`;
  const idx = old.indexOf(marker);
  if (idx >= 0) {
    const oldPath = `avatars/${uid}/${old.slice(idx + marker.length)}`;
    if (oldPath !== path) await sb.storage.from(BUCKET).remove([oldPath]).catch(() => null);
  }
  return NextResponse.json({ avatarUrl: url });
}

export async function DELETE(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;

  const { data: profile, error: readError } = await sb
    .from("profiles")
    .select("avatar_url")
    .eq("id", uid)
    .single();
  if (readError) {
    if (isMissingColumn(readError)) {
      return NextResponse.json({ error: MIGRATION_MSG, migrationNeeded: true }, { status: 503 });
    }
    return NextResponse.json({ error: "Não foi possível ler o perfil agora." }, { status: 502 });
  }
  const { error: updateError } = await sb.from("profiles").update({ avatar_url: null }).eq("id", uid);
  if (updateError) {
    return NextResponse.json({ error: "Não foi possível remover a foto agora." }, { status: 502 });
  }
  // Apaga o arquivo antigo só se for nosso (avatars/<uid>/...).
  const old = typeof (profile as any)?.avatar_url === "string" ? (profile as any).avatar_url : "";
  const marker = `/object/public/${BUCKET}/avatars/${uid}/`;
  const idx = old.indexOf(marker);
  if (idx >= 0) {
    const oldPath = `avatars/${uid}/${old.slice(idx + marker.length)}`;
    await sb.storage.from(BUCKET).remove([oldPath]).catch(() => null);
  }
  return NextResponse.json({ avatarUrl: null });
}

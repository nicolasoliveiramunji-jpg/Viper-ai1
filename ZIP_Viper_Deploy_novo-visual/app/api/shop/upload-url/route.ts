// POST /api/shop/upload-url — URL assinada para o usuário enviar o
// vídeo próprio (pessoa vestindo/usando o produto real, até 50 MB)
// direto ao bucket `shop-videos`, sem passar pelo corpo da função
// (limite de ~4,5 MB da Vercel). Mesmo padrão de auth do generate:
// Bearer -> perfil active + plano ativo ou dono. O arquivo vai para
// uploads/<uid>/... e a rota de geração apaga depois de usar.
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import { SHOP_BUCKET, SHOP_NOT_CONFIGURED_MSG } from "../../../../lib/shop";
import { randomPathSuffix } from "../../../../lib/server-random";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

export async function POST(req: Request) {
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const ext = typeof body?.ext === "string" ? body.ext.toLowerCase() : "";
  if (!["mp4", "mov", "webm"].includes(ext)) {
    return NextResponse.json({ error: "Envie um vídeo MP4, MOV ou WebM." }, { status: 400 });
  }
  const token = getBearerToken(req);
  if (!token) return NextResponse.json({ error: "Faça login para enviar o vídeo." }, { status: 401 });
  const anon = getServerAnonSupabase();
  if (!anon) return NextResponse.json({ error: "Serviço indisponível no momento." }, { status: 503 });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }
  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ error: SHOP_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
  const { data: profile, error: profileError } = await sb
    .from("profiles")
    .select("role, status, plan, plan_expires_at")
    .eq("id", uid)
    .single();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Sem perfil no sistema. Fale com o dono da AURORA AI." }, { status: 403 });
  }
  const isOwner = profile.role === "owner";
  const planActive =
    isOwner ||
    profile.plan === "vitalicio" ||
    (typeof profile.plan_expires_at === "string" && new Date(profile.plan_expires_at).getTime() > Date.now());
  if (!isOwner && (profile.status !== "active" || !planActive)) {
    return NextResponse.json({ error: "Sua conta precisa estar aprovada e com plano ativo." }, { status: 403 });
  }
  // URL assinada é permissão de upload: teto por usuário/IP para não
  // encher o bucket com vídeos de 50 MB abandonados.
  if (!isOwner && (rateLimited(`shop-upload:user:${uid}`, 10, 60 * 60 * 1000) ||
      rateLimited(`shop-upload:ip:${clientIp(req)}`, 20, 60 * 60 * 1000))) {
    return NextResponse.json({ error: "Muitos envios de vídeo em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const path = `uploads/${uid}/${Date.now().toString(36)}-${randomPathSuffix()}.${ext}`;
  const { data, error } = await sb.storage.from(SHOP_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[shop/upload-url] falhou", { message: error?.message });
    return NextResponse.json({ error: "Não foi possível preparar o envio agora. Tente de novo." }, { status: 502 });
  }
  return NextResponse.json({ path, token: data.token });
}

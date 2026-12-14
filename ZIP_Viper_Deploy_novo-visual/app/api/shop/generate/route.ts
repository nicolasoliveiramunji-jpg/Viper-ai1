// POST /api/shop/generate — gera o vídeo de divulgação do AURORA Shop.
// Fluxo v1 (relatório de viabilidade 2026-12-11): o usuário cola o
// link de afiliado dele (guardado SEM alteração), sobe a foto do
// produto, digita nome/preço e escolhe estilo/voz. O servidor monta
// roteiro curto (sem inventar benefício), narra (Edge TTS, reserva
// Gemini TTS), encoda 720x1280 com ffmpeg e sobe o MP4 para o bucket
// `shop-videos` com expiração de 14 dias. NÃO busca dados do produto
// pelo link, NÃO posta no TikTok — baixar e postar é manual no app.
// SEGURANÇA: mesmo padrão do Studio (Bearer → perfil active + plano
// ativo ou dono), teto diário por usuário (dono sem teto), rate limit
// por IP, foto validada (tipo/tamanho). Sem tabela/bucket, 503
// honesto — nunca finge que gerou.
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import {
  buildShopCaption,
  buildShopScript,
  formatPriceBRL,
  isShopPersonId,
  isShopScenarioId,
  SHOP_BUCKET,
  SHOP_DAILY_CAP,
  SHOP_MAX_OWN_VIDEO_BYTES,
  SHOP_NOT_CONFIGURED_MSG,
  SHOP_VIDEO_TTL_DAYS,
} from "../../../../lib/shop";
import { renderShopVideo, ShopVideoError } from "../../../../lib/shop-video";
import { randomPathSuffix } from "../../../../lib/server-random";
import { extForImageType, sniffImage } from "../../../../lib/image-sniff";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/**
 * Teto da função: com Fluid Compute o Hobby roda até 300 s (relatório
 * de viabilidade). O encode é desenhado para terminar em <60 s; os
 * 300 s são folga para TTS + encode em CPU compartilhada. Se o Fluid
 * estiver desligado no projeto, o teto real volta a ser o do plano e
 * gerações lentas podem ser cortadas — confirmar no dashboard.
 */
export const maxDuration = 300;

const MAX_NAME_CHARS = 80;
const MAX_LINK_CHARS = 500;
const MAX_HOOK_CHARS = 120;
const MAX_PHOTO_BYTES = 3_000_000;
const RATE_IP_PER_DAY = 15;

const rateHits = new Map<string, number[]>();
function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}
function ipRateLimited(ip: string): boolean {
  const today = todayKey();
  for (const k of Array.from(rateHits.keys())) {
    if (!k.endsWith(`:${today}`)) rateHits.delete(k);
  }
  const key = `ip:${ip}:${today}`;
  const hits = rateHits.get(key) ?? [];
  if (hits.length >= RATE_IP_PER_DAY) return true;
  hits.push(Date.now());
  rateHits.set(key, hits);
  return false;
}

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
function clientIp(req: Request): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}
function isMissingTable(error: any): boolean {
  const code = String(error?.code ?? "");
  const msg = String(error?.message ?? "").toLowerCase();
  return code === "42P01" || code === "PGRST205" || msg.includes("shop_videos");
}
function isBucketMissing(error: any): boolean {
  const msg = String(error?.message ?? error ?? "").toLowerCase();
  const status = error?.statusCode ?? error?.status;
  return msg.includes("bucket not found") || status === 404;
}

export async function POST(req: Request) {
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos. Confira o formulário e tente de novo." }, { status: 400 });
  }

  const affiliateLink = typeof body?.affiliateLink === "string" ? body.affiliateLink.trim() : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const priceRaw = typeof body?.price === "string" ? body.price.trim() : "";
  const hook = typeof body?.hook === "string" ? body.hook.trim() : "";
  const styleId = typeof body?.style === "string" ? body.style : "venom";
  const voiceId = typeof body?.voice === "string" ? body.voice : "feminina";
  const photoDataUrl = typeof body?.photoDataUrl === "string" ? body.photoDataUrl : "";
  const aiScenes = body?.aiScenes !== false;
  // Pessoa/cenário das cenas: enum fechado (qualquer outro valor é
  // erro do cliente, nunca chute silencioso).
  const personId = body?.person === undefined ? "any" : body.person;
  const scenarioId = body?.scenario === undefined ? "any" : body.scenario;
  if (!isShopPersonId(personId)) {
    return NextResponse.json({ error: "Escolha quem aparece no vídeo: qualquer pessoa, homem ou menina/mulher." }, { status: 400 });
  }
  if (!isShopScenarioId(scenarioId)) {
    return NextResponse.json({ error: "Escolha um cenário válido para as cenas do vídeo." }, { status: 400 });
  }
  const ownVideoPath = typeof body?.ownVideoPath === "string" ? body.ownVideoPath.trim() : "";

  if (!affiliateLink || affiliateLink.length > MAX_LINK_CHARS) {
    return NextResponse.json({ error: "Cole o seu link de afiliado do TikTok Shop." }, { status: 400 });
  }
  let linkOk = false;
  try {
    const u = new URL(affiliateLink);
    linkOk = u.protocol === "https:" || u.protocol === "http:";
  } catch {
    linkOk = false;
  }
  if (!linkOk) {
    return NextResponse.json({ error: "Esse link não parece válido. Cole o link completo do produto." }, { status: 400 });
  }
  if (!name || name.length > MAX_NAME_CHARS) {
    return NextResponse.json({ error: `Informe o nome do produto (até ${MAX_NAME_CHARS} caracteres).` }, { status: 400 });
  }
  const priceFormatted = formatPriceBRL(priceRaw);
  if (!priceFormatted) {
    return NextResponse.json({ error: "Informe um preço válido, por exemplo 49,90." }, { status: 400 });
  }
  if (hook.length > MAX_HOOK_CHARS) {
    return NextResponse.json({ error: `A chamada é longa demais (limite de ${MAX_HOOK_CHARS} caracteres).` }, { status: 400 });
  }
  const photoMatch = photoDataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!photoMatch) {
    return NextResponse.json({ error: "Envie a foto do produto (JPG, PNG ou WebP)." }, { status: 400 });
  }
  const photoBuffer = Buffer.from(photoMatch[2], "base64");
  if (photoBuffer.length < 1000 || photoBuffer.length > MAX_PHOTO_BYTES) {
    return NextResponse.json({ error: "A foto precisa ter até 3 MB. Tente uma imagem menor." }, { status: 400 });
  }
  // Magic bytes obrigatórios: tipo detectado manda, não o declarado.
  const sniffedPhoto = sniffImage(photoBuffer);
  if (!sniffedPhoto) {
    return NextResponse.json({ error: "Envie a foto do produto em JPG, PNG ou WebP de verdade." }, { status: 400 });
  }
  const photoExt = extForImageType(sniffedPhoto) as "jpg" | "png" | "webp";

  const token = getBearerToken(req);
  if (!token) return NextResponse.json({ error: "Faça login para gerar o vídeo." }, { status: 401 });
  const anon = getServerAnonSupabase();
  if (!anon) return NextResponse.json({ error: "Serviço indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }
  if (ipRateLimited(clientIp(req))) {
    return NextResponse.json({ error: "Muitas gerações por hoje neste acesso. Tente de novo amanhã." }, { status: 429 });
  }

  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ error: SHOP_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });

  const { data: profile, error: profileError } = await sb
    .from("profiles")
    .select("role, status, plan, plan_expires_at")
    .eq("id", uid)
    .single();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Sem perfil no sistema. Fale com o dono da AURORA AI para liberar sua conta." }, { status: 403 });
  }
  const isOwner = profile.role === "owner";
  const planActive =
    isOwner ||
    profile.plan === "vitalicio" ||
    (typeof profile.plan_expires_at === "string" && new Date(profile.plan_expires_at).getTime() > Date.now());
  if (!isOwner && (profile.status !== "active" || !planActive)) {
    return NextResponse.json({ error: "Sua conta precisa estar aprovada e com plano ativo para gerar vídeos." }, { status: 403 });
  }

  // Limpeza oportunista dos vídeos expirados do próprio usuário
  // (Storage free é pequeno; expiração de 14 dias). Mesma trava da
  // rota de histórico: só apaga vídeo criado há mais que o TTL E
  // expirado — expires_at errado nunca apaga vídeo recém-gerado.
  const nowIso = new Date().toISOString();
  const cutoffIso = new Date(Date.now() - SHOP_VIDEO_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: expired } = await sb
    .from("shop_videos")
    .select("id, video_path")
    .eq("user_id", uid)
    .lt("expires_at", nowIso)
    .lt("created_at", cutoffIso)
    .limit(50);
  if (expired && expired.length > 0) {
    const paths = expired.map((r: any) => r.video_path).filter(Boolean);
    if (paths.length) await sb.storage.from(SHOP_BUCKET).remove(paths).catch(() => null);
    await sb.from("shop_videos").delete().in("id", expired.map((r: any) => r.id));
  }

  // Teto diário (contagem real na tabela; dono sem teto).
  if (!isOwner) {
    const dayStart = `${todayKey()}T00:00:00.000Z`;
    const { count, error: countError } = await sb
      .from("shop_videos")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid)
      .gte("created_at", dayStart);
    if (countError) {
      if (isMissingTable(countError)) {
        return NextResponse.json({ error: SHOP_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
      }
      return NextResponse.json({ error: "Não foi possível verificar seu limite agora. Tente de novo em instantes." }, { status: 502 });
    }
    if ((count ?? 0) >= SHOP_DAILY_CAP) {
      return NextResponse.json(
        { error: `Você já gerou ${SHOP_DAILY_CAP} vídeos hoje (limite diário). Tente de novo amanhã.` },
        { status: 429 }
      );
    }
  }

  // Vídeo próprio (pessoa vestindo/usando o produto real): enviado
  // direto ao Storage via URL assinada (sem passar pelo corpo da
  // função). Só aceita caminho do próprio usuário; apaga depois.
  let ownVideoBuffer: Buffer | undefined;
  let ownVideoExt: "mp4" | "mov" | "webm" | undefined;
  if (ownVideoPath) {
    const m = ownVideoPath.match(new RegExp(`^uploads/${uid}/[a-z0-9-]+\\.(mp4|mov|webm)$`));
    if (!m) {
      return NextResponse.json({ error: "Vídeo enviado inválido. Envie de novo." }, { status: 400 });
    }
    ownVideoExt = m[1] as "mp4" | "mov" | "webm";
    const { data: blob, error: dlError } = await sb.storage.from(SHOP_BUCKET).download(ownVideoPath);
    if (dlError || !blob) {
      return NextResponse.json({ error: "Não consegui ler o vídeo enviado. Envie de novo." }, { status: 400 });
    }
    if (blob.size > SHOP_MAX_OWN_VIDEO_BYTES) {
      await sb.storage.from(SHOP_BUCKET).remove([ownVideoPath]).catch(() => null);
      return NextResponse.json({ error: "O vídeo precisa ter até 50 MB. Envie um mais curto." }, { status: 400 });
    }
    ownVideoBuffer = Buffer.from(await blob.arrayBuffer());
  }

  const script = buildShopScript({ name, priceFormatted, hook });
  const caption = buildShopCaption({ name, priceFormatted });

  let rendered;
  try {
    rendered = await renderShopVideo({
      photoBuffer,
      photoExt,
      name,
      priceFormatted,
      script,
      hook,
      aiScenes,
      personId,
      scenarioId,
      ownVideoBuffer,
      ownVideoExt,
      styleId: styleId as any,
      voiceId: voiceId as any,
    });
  } catch (err) {
    if (ownVideoPath) await sb.storage.from(SHOP_BUCKET).remove([ownVideoPath]).catch(() => null);
    if (err instanceof ShopVideoError) {
      console.error("[shop/generate] falha", { kind: err.kind });
      const msg =
        err.kind === "tts"
          ? "A narração não respondeu agora. Tente de novo em instantes."
          : "A montagem do vídeo falhou agora. Tente de novo em instantes.";
      return NextResponse.json({ error: msg }, { status: 502 });
    }
    console.error("[shop/generate] falha inesperada");
    return NextResponse.json({ error: "Não foi possível gerar o vídeo agora. Tente de novo em instantes." }, { status: 502 });
  }

  if (ownVideoPath) await sb.storage.from(SHOP_BUCKET).remove([ownVideoPath]).catch(() => null);

  const stamp = Date.now().toString(36);
  const rand = randomPathSuffix();
  const videoPath = `${uid}/${stamp}-${rand}.mp4`;
  const { error: uploadError } = await sb.storage.from(SHOP_BUCKET).upload(videoPath, rendered.mp4, {
    contentType: "video/mp4",
    upsert: false,
  });
  if (uploadError) {
    console.error("[shop/generate] upload falhou", { message: uploadError.message });
    if (isBucketMissing(uploadError)) {
      return NextResponse.json({ error: SHOP_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
    }
    return NextResponse.json({ error: "O vídeo foi gerado, mas não foi possível guardar agora. Tente de novo." }, { status: 502 });
  }
  const { data: pub } = sb.storage.from(SHOP_BUCKET).getPublicUrl(videoPath);
  const videoUrl = pub.publicUrl;
  const expiresAt = new Date(Date.now() + SHOP_VIDEO_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: inserted, error: insertError } = await sb
    .from("shop_videos")
    .insert({
      user_id: uid,
      product_name: name,
      price: priceFormatted,
      affiliate_link: affiliateLink,
      style: styleId,
      voice: voiceId,
      video_url: videoUrl,
      video_path: videoPath,
      caption,
      expires_at: expiresAt,
    })
    .select("id, product_name, price, affiliate_link, style, voice, video_url, caption, created_at, expires_at")
    .single();
  if (insertError || !inserted) {
    // Sem registro não há histórico nem teto confiável: apaga o arquivo
    // e devolve erro honesto em vez de um vídeo órfão.
    await sb.storage.from(SHOP_BUCKET).remove([videoPath]).catch(() => null);
    console.error("[shop/generate] registro falhou", { message: insertError?.message });
    if (insertError && isMissingTable(insertError)) {
      return NextResponse.json({ error: SHOP_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
    }
    return NextResponse.json({ error: "Não foi possível guardar o vídeo agora. Tente de novo em instantes." }, { status: 502 });
  }

  console.log("[shop/generate] vídeo gravado", {
    uid: uid.slice(0, 8),
    id: inserted.id,
    expiresAt: inserted.expires_at,
  });
  return NextResponse.json({
    video: inserted,
    durationSec: Math.round(rendered.durationSec),
    narrationProvider: rendered.narrationProvider,
    scenesSource: rendered.scenesSource,
    scenesNote: rendered.scenesNote,
  });
}

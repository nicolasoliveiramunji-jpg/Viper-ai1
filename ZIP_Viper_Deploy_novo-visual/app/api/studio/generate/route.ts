// POST /api/studio/generate — geração REAL de site com IA (Google Gemini).
// Contrato fixo (a UI do Studio é construída contra ele — não mudar):
//   POST, body { name, niche, city, uf, country, whatsapp, services: string[],
//   headline, about, theme: { bg, fg, ac } }, header Authorization: Bearer.
//   `country` é opcional e decide o idioma do site gerado (PT-BR / espanhol /
//   inglês); sem ele, uma UF brasileira implica Brasil, e sem UF o padrão é PT-BR.
//   Sucesso 200: { html, model: "<modelo que respondeu>", generated: true }.
//   Erros sempre JSON { error: "<mensagem amigável PT-BR>" }:
//   401 sem sessão/sessão inválida, 403 conta sem aprovação ou sem plano
//   ativo, 429 limite de gerações, 503 IA não configurada (sem chave),
//   502 provedor/timeout/validação.
// SEGURANÇA: rota autenticada — mesmo padrão da rota de publicação
// (Bearer → anon.auth.getUser → perfil status='active' + plano ativo ou
// role owner). A chave GEMINI_API_KEY é só do servidor e NUNCA aparece
// em resposta nem em log; erros do provedor são resumidos a um tipo,
// sem corpo da resposta. O HTML gerado passa pelas MESMAS regras de
// conteúdo proibido da publicação (lib/sites.ts). Não há template de
// fallback aqui: se a IA falhar, a rota devolve erro honesto com
// code + fallback:"template" e a UI aplica na hora o modelo pronto
// recomendado do nicho (rotulado sem IA) — ninguém fica preso.
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import { generateSiteHtml, GeminiError, type AiGenerateInput } from "../../../../lib/ai-generate";
import { isSiteLang } from "../../../../lib/site-i18n";
import { isPhotoPlace } from "../../../../lib/photo-placement";
import { hasActivePaidPlan, trialExhaustedMessage, TRIAL_EXHAUSTED_CODE } from "../../../../lib/trial-shared";
import { claimTrial, refundTrial } from "../../../../lib/trial-server";
import { recordMissionEvent } from "../../../../lib/missions-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/**
 * Teto da função: 300 s. O Fluid Compute está LIGADO no projeto
 * (confirmado no dashboard em 2026-12-11), então o teto do Hobby
 * sobe de 60 s para ~300 s. O orçamento interno de geração é de
 * 200 s (lib/ai-generate.ts): auth/perfil antes + serialização
 * depois fecham com folga dentro dos 300 s. Sem Fluid, este export
 * seria cortado em 60 s pela Vercel — se o Fluid for desligado um
 * dia, o orçamento de 200 s precisa voltar para ~52 s.
 */
export const maxDuration = 120;

const MAX_NAME_CHARS = 120;
const MAX_TEXT_CHARS = 500;
const MAX_SERVICES = 10;
/** Gerações por dia: 10 por usuário autenticado, 30 por IP. */
const RATE_USER_PER_DAY = 10;
const RATE_IP_PER_DAY = 30;

const GENERATE_FAILED_MSG = "A IA não conseguiu gerar um site válido agora.";
const PROVIDER_BUSY_MSG = "A IA está ocupada agora — tentamos vários modelos algumas vezes e nenhum respondeu.";
const AI_NOT_CONFIGURED_MSG =
  "IA não configurada ainda. Peça ao dono para configurar a chave do Gemini — enquanto isso, use o modelo padrão do Studio.";

/** Rate limit diário em memória (aceitável numa rota de instância única). */
const rateHits = new Map<string, number[]>();
function todayKey(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
}
function rateLimited(key: string, max: number): boolean {
  const today = todayKey();
  // Poda: descarta contadores de dias anteriores.
  for (const k of Array.from(rateHits.keys())) {
    if (!k.endsWith(`:${today}`)) rateHits.delete(k);
  }
  const hits = rateHits.get(key) ?? [];
  if (hits.length >= max) {
    rateHits.set(key, hits);
    return true;
  }
  hits.push(Date.now());
  rateHits.set(key, hits);
  return false;
}

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for") ?? "";
  const first = forwarded.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || "unknown";
}

function optString(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() : undefined;
}

export async function POST(req: Request) {
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos. Envie o nome da empresa para gerar o site." }, { status: 400 });
  }

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Informe o nome da empresa para gerar o site." }, { status: 400 });
  }
  if (name.length > MAX_NAME_CHARS) {
    return NextResponse.json({ error: `O nome da empresa é longo demais (limite de ${MAX_NAME_CHARS} caracteres).` }, { status: 400 });
  }
  const headline = optString(body?.headline);
  const about = optString(body?.about);
  if (headline !== undefined && headline.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: `O título é longo demais (limite de ${MAX_TEXT_CHARS} caracteres).` }, { status: 400 });
  }
  if (about !== undefined && about.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: `O texto "sobre" é longo demais (limite de ${MAX_TEXT_CHARS} caracteres).` }, { status: 400 });
  }
  const servicesRaw = body?.services;
  let services: string[] | undefined;
  if (servicesRaw !== undefined) {
    if (!Array.isArray(servicesRaw) || servicesRaw.some((s: unknown) => typeof s !== "string")) {
      return NextResponse.json({ error: "A lista de serviços precisa ser uma lista de textos." }, { status: 400 });
    }
    if (servicesRaw.length > MAX_SERVICES) {
      return NextResponse.json({ error: `Informe no máximo ${MAX_SERVICES} serviços.` }, { status: 400 });
    }
    services = servicesRaw.map((s: string) => s.trim().slice(0, 120)).filter(Boolean);
  }
  // Novos campos (2026-12-13): idioma escolhido, descrição livre do
  // dono, instrução de ajuste e fotos re-hospedadas no bucket `sites`.
  let language: AiGenerateInput["language"];
  if (body?.language !== undefined) {
    if (!isSiteLang(body.language)) {
      return NextResponse.json({ error: "Idioma do site inválido." }, { status: 400 });
    }
    language = body.language;
  }
  const userPrompt = optString(body?.userPrompt)?.slice(0, 600);
  const editInstruction = optString(body?.editInstruction)?.slice(0, 600);
  let photos: AiGenerateInput["photos"];
  if (body?.photos !== undefined) {
    const photoUrl = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/sites\//;
    if (!Array.isArray(body.photos) || body.photos.length > 12 ||
        body.photos.some((ph: any) => !ph || typeof ph.url !== "string" || !photoUrl.test(ph.url))) {
      return NextResponse.json({ error: "Fotos inválidas: envie até 12 fotos enviadas pelo Studio." }, { status: 400 });
    }
    // Lugar (place), foco e origem de cada foto: só valores validados
    // passam p/ a geração — place fora da lista é ignorado (foto vira
    // galeria), focus só com caracteres seguros de object-position e
    // source só da whitelist conhecida.
    const PHOTO_SOURCES = ["upload", "company", "stock", "ai"];
    photos = body.photos.map((ph: any) => {
      const focus = typeof ph.focus === "string"
        ? ph.focus.replace(/[^a-zA-Z0-9% .\-]/g, "").trim().slice(0, 40)
        : "";
      return {
        url: ph.url,
        ...(typeof ph.alt === "string" && ph.alt.trim() ? { alt: ph.alt.trim().slice(0, 160) } : {}),
        ...(isPhotoPlace(ph.place) ? { place: ph.place } : {}),
        ...(focus ? { focus } : {}),
        ...(typeof ph.source === "string" && PHOTO_SOURCES.includes(ph.source) ? { source: ph.source } : {}),
      };
    });
  }
  // Agendamento + Loja (2026-12-14): config viaja na requisição, sem
  // tabela nova. Só valores validados passam p/ prompt/gate; produto
  // sem preço continua sem preço ("Consultar" no site, nunca inventado)
  // e foto de produto só vale se for do bucket `sites` (hub de fotos).
  let booking: AiGenerateInput["booking"];
  if (body?.booking !== undefined && body.booking !== null) {
    const b = body.booking;
    if (typeof b !== "object" || Array.isArray(b) || typeof b.enabled !== "boolean") {
      return NextResponse.json({ error: "Configuração de agendamento inválida." }, { status: 400 });
    }
    const intIn = (v: unknown, allowed: number[]) =>
      typeof v === "number" && allowed.includes(v) ? v : undefined;
    const hour = (v: unknown) =>
      typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 24 ? v : undefined;
    const days: number[] | undefined = Array.isArray(b.days)
      ? Array.from(new Set(b.days.filter((d: unknown): d is number => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 7)))
      : undefined;
    booking = {
      enabled: b.enabled,
      ...(intIn(b.slotMinutes, [30, 45, 60, 90]) ? { slotMinutes: intIn(b.slotMinutes, [30, 45, 60, 90]) } : {}),
      ...(intIn(b.advanceDays, [7, 15, 30]) ? { advanceDays: intIn(b.advanceDays, [7, 15, 30]) } : {}),
      ...(hour(b.openHour) !== undefined ? { openHour: hour(b.openHour) } : {}),
      ...(hour(b.closeHour) !== undefined ? { closeHour: hour(b.closeHour) } : {}),
      ...(days?.length ? { days } : {}),
    };
  }
  let shop: AiGenerateInput["shop"];
  if (body?.shop !== undefined && body.shop !== null) {
    const sh = body.shop;
    if (typeof sh !== "object" || Array.isArray(sh) || typeof sh.enabled !== "boolean" ||
        (sh.products !== undefined && !Array.isArray(sh.products))) {
      return NextResponse.json({ error: "Configuração da loja inválida." }, { status: 400 });
    }
    const productPhoto = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/sites\//;
    const products = (sh.products ?? [])
      .slice(0, 24)
      .map((prod: any) => ({
        name: typeof prod?.name === "string" ? prod.name.trim().slice(0, 90) : "",
        ...(typeof prod?.price === "string" && prod.price.trim() ? { price: prod.price.trim().slice(0, 30) } : {}),
        ...(typeof prod?.description === "string" && prod.description.trim() ? { description: prod.description.trim().slice(0, 220) } : {}),
        ...(typeof prod?.photoUrl === "string" && productPhoto.test(prod.photoUrl) ? { photoUrl: prod.photoUrl } : {}),
      }))
      .filter((prod: { name: string }) => prod.name);
    shop = { enabled: sh.enabled, ...(products.length ? { products } : {}) };
  }
  const themeRaw = body?.theme;
  let theme: AiGenerateInput["theme"];
  if (themeRaw !== undefined && themeRaw !== null) {
    if (typeof themeRaw !== "object" || Array.isArray(themeRaw)) {
      return NextResponse.json({ error: "O tema precisa ser um objeto com as cores bg, fg e ac." }, { status: 400 });
    }
    // Cores só em formato seguro (hex/rgb/hsl/nome curto): tema livre
    // virava injeção de CSS no prompt/HTML gerado.
    const color = (v: unknown) => {
      const s = optString(v)?.slice(0, 40) ?? "";
      return /^(#[0-9a-fA-F]{3,8}|rgba?\([0-9., %]+\)|hsla?\([0-9., %deg]+\))$/.test(s) ? s : undefined;
    };
    const bg = color(themeRaw.bg);
    const fg = color(themeRaw.fg);
    const ac = color(themeRaw.ac);
    theme = { ...(bg ? { bg } : {}), ...(fg ? { fg } : {}), ...(ac ? { ac } : {}) };
  }

  // (a) Autenticação: Bearer token validado no Supabase (chave anon) —
  // mesmo padrão da rota de publicação.
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Faça login para gerar o site com IA." }, { status: 401 });
  }
  const anon = getServerAnonSupabase();
  if (!anon) {
    return NextResponse.json({ error: "Serviço indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  }
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }

  // (d) Rate limit diário: por usuário e por IP, antes de qualquer
  // trabalho caro (a chamada ao Gemini é paga em cota gratuita).
  const today = todayKey();
  if (rateLimited(`user:${uid}:${today}`, RATE_USER_PER_DAY) || rateLimited(`ip:${clientIp(req)}:${today}`, RATE_IP_PER_DAY)) {
    return NextResponse.json({ error: "Você já usou o limite de gerações com IA por hoje.", code: "rate-limited", fallback: "template" }, { status: 429 });
  }

  const sb = getServiceSupabase();
  if (!sb) {
    return NextResponse.json({ error: "Serviço indisponível no momento. Tente de novo em instantes." }, { status: 503 });
  }

  // (b) Perfil: só conta aprovada (status='active') com plano ativo — ou dono.
  const { data: profile, error: profileError } = await sb
    .from("profiles")
    .select("role, status, plan, plan_expires_at")
    .eq("id", uid)
    .single();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Sem perfil no sistema. Fale com o dono da AURORA AI para liberar sua conta." }, { status: 403 });
  }
  if (profile.role !== "owner" && profile.status !== "active") {
    return NextResponse.json({ error: "Sua conta precisa estar aprovada pelo dono para gerar sites com IA." }, { status: 403 });
  }
  // Teste grátis (2026-12-14): dono/plano pago gera sem limite;
  // conta aprovada sem plano tem 1 geração grátis na vida da conta.
  // Claim atômico antes da IA; falha do provedor devolve o crédito.
  const unlimited = hasActivePaidPlan(profile);
  let trialClaimed = false;
  if (!unlimited) {
    const claim = await claimTrial(sb, uid, "site");
    if (claim === "exhausted") {
      return NextResponse.json(
        { error: trialExhaustedMessage("site"), code: TRIAL_EXHAUSTED_CODE, trial: { siteRemaining: 0 } },
        { status: 403 }
      );
    }
    if (claim === "unavailable") {
      return NextResponse.json({ error: "O teste grátis está indisponível no momento. Tente de novo em instantes." }, { status: 503 });
    }
    trialClaimed = true;
  }
  const refundIfTrial = async () => {
    if (trialClaimed) await refundTrial(sb, uid, "site");
  };

  // (c) Chave do Gemini: sem ela, 503 honesto — nunca inventar site.
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    await refundIfTrial();
    return NextResponse.json({ error: AI_NOT_CONFIGURED_MSG, code: "ai-not-configured", fallback: "template" }, { status: 503 });
  }

  const input: AiGenerateInput = {
    name,
    ...(optString(body?.niche)?.slice(0, 60) ? { niche: optString(body?.niche)!.slice(0, 60) } : {}),
    ...(optString(body?.city)?.slice(0, 80) ? { city: optString(body?.city)!.slice(0, 80) } : {}),
    ...(optString(body?.uf)?.slice(0, 40) ? { uf: optString(body?.uf)!.slice(0, 40) } : {}),
    // País do negócio — decide o idioma do site gerado (PT-BR / espanhol /
    // inglês). Sem ele, buildAiPrompt infere Brasil a partir da UF.
    ...(optString(body?.country)?.slice(0, 80) ? { country: optString(body?.country)!.slice(0, 80) } : {}),
    ...(optString(body?.whatsapp)?.slice(0, 20) ? { whatsapp: optString(body?.whatsapp)!.slice(0, 20) } : {}),
    ...(services ? { services } : {}),
    ...(headline ? { headline } : {}),
    ...(about ? { about } : {}),
    ...(theme ? { theme } : {}),
    ...(language ? { language } : {}),
    ...(userPrompt ? { userPrompt } : {}),
    ...(editInstruction ? { editInstruction } : {}),
    ...(photos?.length ? { photos } : {}),
    ...(booking ? { booking } : {}),
    ...(shop ? { shop } : {}),
  };

  let html: string;
  let model: string;
  try {
    // IA reserva (OpenRouter :free): opcional — sem a chave, a cadeia
    // é só Gemini, exatamente como antes. Com a chave, ela entra como
    // último degrau quando o Google falha/estoura o tempo.
    ({ html, model } = await generateSiteHtml(
      apiKey,
      input,
      process.env.OPENROUTER_API_KEY
    ));
  } catch (err) {
    // Nunca logar nem devolver detalhes do provedor ou a chave: só o
    // tipo do erro, que já é uma mensagem genérica e segura.
    if (err instanceof GeminiError) {
      console.error("[studio/generate] falha na geração", {
        kind: err.kind,
        ...(err.status ? { status: err.status } : {}),
        ...(err.category ? { category: err.category } : {}),
        ...(err.diagnostic ? { diagnostic: err.diagnostic } : {}),
      });
    } else {
      console.error("[studio/generate] falha inesperada na geração");
    }
    await refundIfTrial();
    if (err instanceof GeminiError && err.kind !== "validation") {
      const byCategory: Record<string, { error: string; code: string }> = {
        quota: { error: "A cota grátis da IA acabou por agora (limite diário do provedor). Já montamos o modelo pronto — tenta gerar com IA de novo mais tarde.", code: "provider-quota" },
        auth: { error: "A chave da IA foi recusada pelo provedor. Já montamos o modelo pronto — avisa o dono pra conferir a chave.", code: "provider-auth" },
        "model-not-found": { error: "O modelo de IA configurado não existe mais no provedor. Já montamos o modelo pronto.", code: "provider-model" },
      };
      const mapped = (err.category && byCategory[err.category]) || { error: PROVIDER_BUSY_MSG, code: "provider-busy" };
      return NextResponse.json(
        { ...mapped, fallback: "template", ...(err.diagnostic ? { diagnostic: err.diagnostic } : {}) },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: GENERATE_FAILED_MSG, code: "generation-failed", fallback: "template" },
      { status: 502 }
    );
  }

  void recordMissionEvent(uid, "gerar_site");
  return NextResponse.json({ html, model, generated: true, ...(trialClaimed ? { trial: { siteRemaining: 0 } } : {}) });
}

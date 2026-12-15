// POST /api/sites/publish — publicação REAL do site gerado no Studio.
// Sobe o HTML para o bucket público `sites` do Supabase Storage e
// registra a URL na tabela `sites` (contrato fixo: id uuid default
// gen_random_uuid(), user_id uuid references auth.users(id) on delete
// cascade, lead_id uuid references public.leads(id) on delete set null,
// url text not null, created_at timestamptz default now()).
// O bucket `sites` EXISTE — criado pelas migrações do lote (2026-12-10).
// Sem ele (ou sem a service key) a rota devolve 503 com erro amigável —
// nunca afirma que publicou sem ter subido o arquivo.
// URL PÚBLICA (2026-12-10): a URL devolvida/gravada é a URL DO APP
// (/sites/<path>), NÃO a URL crua do storage — o Supabase serve .html
// como text/plain + CSP sandboxed e a URL crua nunca renderiza como
// página. app/sites/[path]/route.ts lê o HTML do bucket e o serve com
// Content-Type: text/html. O storage continua sendo o armazenamento.
// SEGURANÇA: rota autenticada — exige Bearer token válido, perfil
// status='active' e plano ativo (ou role owner); leadId só vincula
// lead do próprio usuário; rate limit por usuário/IP; HTML validado
// contra scripts/iframes/handlers/javascript:/meta refresh.
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import { forbiddenHtmlReason, isUuid, SITES_BUCKET, SITES_NOT_CONFIGURED_MSG, slugifySiteName } from "../../../../lib/sites";
import { rewriteWhatsAppLinks } from "../../../../lib/stats";
import { randomPathSuffix } from "../../../../lib/server-random";
import { trialState } from "../../../../lib/trial-server";
import { recordMissionEvent } from "../../../../lib/missions-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_HTML_BYTES = 1_000_000;
const MAX_NAME_CHARS = 120;
/** Publicações por hora: 10 por usuário autenticado, 30 por IP. */
const RATE_USER_PER_HOUR = 10;
const RATE_IP_PER_HOUR = 30;
const RATE_WINDOW_MS = 60 * 60 * 1000;

/** Rate limit em memória (aceitável numa rota de instância única). */
const rateHits = new Map<string, number[]>();
function rateLimited(key: string, max: number): boolean {
  const now = Date.now();
  const hits = (rateHits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= max) {
    rateHits.set(key, hits);
    return true;
  }
  hits.push(now);
  rateHits.set(key, hits);
  return false;
}

function isBucketMissing(error: any): boolean {
  const msg = String(error?.message ?? error ?? "").toLowerCase();
  const status = (error as any)?.statusCode ?? (error as any)?.status;
  return msg.includes("bucket not found") || msg.includes("bucket não encontrado") || status === 404;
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

export async function POST(req: Request) {
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos. Envie o HTML do site e o nome da empresa." }, { status: 400 });
  }
  const html = typeof body?.html === "string" ? body.html : "";
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const leadIdRaw = typeof body?.leadId === "string" ? body.leadId.trim() : "";
  if (!html.trim()) {
    return NextResponse.json({ error: "O HTML do site veio vazio. Gere o site no Studio e tente de novo." }, { status: 400 });
  }
  if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) {
    return NextResponse.json({ error: "O HTML do site é grande demais para publicar (limite de 1 MB)." }, { status: 400 });
  }
  if (!name) {
    return NextResponse.json({ error: "Informe o nome da empresa para publicar o site." }, { status: 400 });
  }
  if (name.length > MAX_NAME_CHARS) {
    return NextResponse.json({ error: `O nome da empresa é longo demais para publicar (limite de ${MAX_NAME_CHARS} caracteres).` }, { status: 400 });
  }

  // (a) Autenticação: Bearer token validado no Supabase (chave anon).
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Faça login para publicar o site." }, { status: 401 });
  }
  const anon = getServerAnonSupabase();
  if (!anon) {
    return NextResponse.json({ error: SITES_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
  }
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }

  // (d) Rate limit: por usuário e por IP, antes de qualquer trabalho caro.
  if (rateLimited(`user:${uid}`, RATE_USER_PER_HOUR) || rateLimited(`ip:${clientIp(req)}`, RATE_IP_PER_HOUR)) {
    return NextResponse.json({ error: "Muitas publicações em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }

  const sb = getServiceSupabase();
  if (!sb) {
    return NextResponse.json({ error: SITES_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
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
  const isOwner = profile.role === "owner";
  const planActive =
    isOwner ||
    profile.plan === "vitalicio" ||
    (typeof profile.plan_expires_at === "string" && new Date(profile.plan_expires_at).getTime() > Date.now());
  // Dono publica sempre (status não trava o dono). Conta aprovada sem
  // plano publica O site do teste grátis (depois de gerar com IA —
  // trial_site_used): sem isto o teste gerava e não conseguia pôr no
  // ar, que é justamente a prova que vende. Teto de 3 publicações no
  // teste (correções/republicações), depois é plano.
  let trialPublish = false;
  if (!isOwner && profile.status === "active" && !planActive) {
    const trial = await trialState(sb, uid);
    if (trial?.siteUsed) {
      const { count } = await sb
        .from("sites").select("id", { count: "exact", head: true }).eq("user_id", uid);
      trialPublish = (count ?? 0) < 3;
    }
  }
  if (!isOwner && (profile.status !== "active" || (!planActive && !trialPublish))) {
    return NextResponse.json({
      error: profile.status !== "active"
        ? "Sua conta precisa estar aprovada pelo dono para publicar sites."
        : "Para publicar, gere seu site grátis do teste ou assine um plano. No teste você publica 1 site; com plano, sem limite.",
      code: "paywall",
    }, { status: 403 });
  }

  // Só vincula o lead quando o id é UUID do Supabase; ids locais ("l-...")
  // não cabem na coluna sites.lead_id (uuid) e ficam sem vínculo.
  const leadId = leadIdRaw && isUuid(leadIdRaw) ? leadIdRaw : null;

  // (c) Se um lead foi informado, ele precisa existir E ser do usuário.
  if (leadId) {
    const { data: leadRow, error: leadError } = await sb
      .from("leads")
      .select("id, user_id")
      .eq("id", leadId)
      .single();
    if (leadError && (leadError as any).code === "PGRST116") {
      return NextResponse.json({ error: "Lead não encontrado." }, { status: 404 });
    }
    if (leadError || !leadRow) {
      return NextResponse.json({ error: "Não foi possível verificar o lead agora. Tente de novo em instantes." }, { status: 502 });
    }
    if ((leadRow as any).user_id !== uid) {
      return NextResponse.json({ error: "Esse lead não pertence à sua conta." }, { status: 403 });
    }
  }

  // (e) Validação de conteúdo: nada de script, iframe, handlers, javascript: ou refresh.
  const forbidden = forbiddenHtmlReason(html);
  if (forbidden) {
    return NextResponse.json({ error: `O HTML do site não pode conter ${forbidden}. Remova esse trecho e tente de novo.` }, { status: 400 });
  }

  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  if (!baseUrl) {
    return NextResponse.json({ error: SITES_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
  }

  const stamp = Date.now().toString(36);
  const rand = randomPathSuffix();
  const path = `${slugifySiteName(name)}-${stamp}-${rand}.html`;

  // AURORA Analytics: links wa.me viram /api/stats/wa?slug=<path>&to=…
  // (conta o clique e redireciona p/ o mesmo wa.me). A rota que serve
  // a página também reescreve (sites antigos/cardápios), então isto é
  // a primeira camada — o HTML guardado já nasce contando.
  const publishHtml = rewriteWhatsAppLinks(html, path);

  const { error: uploadError } = await sb.storage.from(SITES_BUCKET).upload(path, Buffer.from(publishHtml, "utf8"), {
    contentType: "text/html; charset=utf-8",
    upsert: false,
  });
  if (uploadError) {
    console.error("[sites/publish] upload falhou", { message: uploadError.message });
    if (isBucketMissing(uploadError)) {
      return NextResponse.json({ error: SITES_NOT_CONFIGURED_MSG, notConfigured: true }, { status: 503 });
    }
    return NextResponse.json(
      { error: "Não foi possível subir o site agora. Tente de novo em instantes — ou baixe o arquivo HTML." },
      { status: 502 }
    );
  }

  // URL PÚBLICA (2026-12-10): a URL crua do storage NUNCA renderiza
  // como página — o Supabase serve .html como text/plain + CSP
  // sandboxed, mesmo com contentType text/html no upload (provado com
  // curl). O link público é a URL DO APP (/sites/<path>), servida por
  // app/sites/[path]/route.ts com Content-Type: text/html. O storage
  // continua sendo o armazenamento; a tabela `sites` guarda a URL do
  // app (é ela que o Studio e os Leads exibem).
  const appOrigin = new URL(req.url).origin;
  const url = `${appOrigin}/sites/${path}`;

  // Registro na tabela `sites` (contrato fixo). Se a tabela ainda não
  // existir, o site JÁ está publicado — a URL é real e é devolvida
  // mesmo assim, só com recorded: false (e o motivo no log do servidor).
  // (g) user_id é o uid autenticado — nunca vindo do corpo da requisição.
  let siteId: string | null = null;
  let recorded = false;
  const { data: inserted, error: insertError } = await sb
    .from("sites")
    .insert({ user_id: uid, lead_id: leadId, url })
    .select("id")
    .single();
  if (insertError) {
    console.error("[sites/publish] registro na tabela sites falhou (o site já está no ar)", { message: insertError.message });
  } else if (inserted) {
    siteId = (inserted as any).id ?? null;
    recorded = true;
  }

  void recordMissionEvent(uid, "publicar");
  return NextResponse.json({ url, path, id: siteId, recorded });
}

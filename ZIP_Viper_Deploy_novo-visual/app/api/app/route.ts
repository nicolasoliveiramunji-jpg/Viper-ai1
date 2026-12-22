// AURORA APP — app/site tecnológico DA EMPRESA: cardápio + Pix da
// própria empresa (pedido do dono 2026-12-22). GET lista os apps do
// usuário; POST publica (HTML no bucket público `sites`, servido por
// /sites/<path> como os sites do Studio) e grava na tabela
// `aurora_apps`; DELETE remove. Republicar o MESMO app (id conhecido)
// reaproveita caminho/URL — link/QR já divulgado continua valendo.
//
// Banco seguro: escrita/leitura SÓ pelo servidor (service_role, chave
// secreta na Vercel), sempre filtrando user_id = dono da sessão. A
// tabela tem RLS ligado e nenhum acesso para anon/authenticated
// (supabase/aurora-app.sql) — navegador não lê nem grava direto, e
// ninguém vê o app/chave Pix cadastrada de outra conta pela API.
// Sem a tabela (migration não rodada), publica o HTML e devolve a URL
// real com recorded:false + aviso honesto — nunca finge que salvou.
//
// Pix: BR Code estático com a chave DA EMPRESA (lib/aurora-app.ts).
// Sem gateway e sem conta do dono da AURORA: o dinheiro cai direto na
// empresa, que confere o comprovante no WhatsApp.
//
// Auth: login + conta aprovada (requireApprovedUser). Publicar é
// recurso de plano ativo (mesma regra do AURORA Digital); dono sem
// limite, usuário comum 20/hora e até 50 apps salvos.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { SITES_BUCKET, forbiddenHtmlReason, slugifySiteName, isUuid } from "../../../lib/sites";
import {
  buildAuroraAppHtml,
  sanitizeAuroraApp,
  AURORA_APP_LIMITS,
  type AuroraAppRow,
} from "../../../lib/aurora-app";
import { randomPathSuffix } from "../../../lib/server-random";
import { hasActivePaidPlan } from "../../../lib/trial-shared";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const RATE_USER_PER_HOUR = 20;
const rateHits = new Map<string, number[]>();
function rateLimited(key: string, max: number): boolean {
  const now = Date.now();
  const hits = (rateHits.get(key) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  if (hits.length >= max) { rateHits.set(key, hits); return true; }
  hits.push(now); rateHits.set(key, hits); return false;
}

function isTableMissing(error: any): boolean {
  const msg = String(error?.message ?? "").toLowerCase();
  return error?.code === "42P01" || error?.code === "PGRST205" ||
    (msg.includes("aurora_apps") && (msg.includes("does not exist") || msg.includes("could not find")));
}

function toRow(r: any): AuroraAppRow {
  return {
    id: r.id,
    name: r.name ?? "",
    url: r.url ?? "",
    path: r.path ?? "",
    data: r.data,
    createdAt: r.created_at ?? null,
    updatedAt: r.updated_at ?? null,
  };
}

export async function GET(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;
  const { data, error } = await sb
    .from("aurora_apps")
    .select("id, name, url, path, data, created_at, updated_at")
    .eq("user_id", uid)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) {
    if (isTableMissing(error)) {
      return NextResponse.json({ apps: [], tableMissing: true });
    }
    console.error("[aurora-app] listagem falhou", { message: error.message });
    return NextResponse.json({ error: "Não foi possível carregar seus apps agora." }, { status: 502 });
  }
  return NextResponse.json({ apps: (data ?? []).map(toRow), tableMissing: false });
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner, sb } = auth.user;
  if (!isOwner && !hasActivePaidPlan(auth.user)) {
    return NextResponse.json({
      error: "Publicar app da empresa é recurso de plano ativo. Assine um plano para publicar apps com cardápio e Pix da empresa sem limite.",
      code: "paywall",
    }, { status: 403 });
  }

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const checked = sanitizeAuroraApp(body?.app);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const app = checked.app;
  const editId = typeof body?.id === "string" && isUuid(body.id) ? body.id : null;

  if (!isOwner && rateLimited(`user:${uid}`, RATE_USER_PER_HOUR)) {
    return NextResponse.json({ error: "Muitas publicações em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }

  // Republicação: o app precisa existir e ser do usuário; caminho
  // (e URL/QR) reaproveitado. App de outra conta nunca é tocado.
  let existingPath: string | null = null;
  let tableMissing = false;
  if (editId) {
    const { data: row, error } = await sb
      .from("aurora_apps").select("id, user_id, path").eq("id", editId).single();
    if (error && isTableMissing(error)) tableMissing = true;
    else if (error || !row) return NextResponse.json({ error: "App não encontrado." }, { status: 404 });
    else if ((row as any).user_id !== uid) return NextResponse.json({ error: "Esse app não pertence à sua conta." }, { status: 403 });
    else existingPath = String((row as any).path ?? "") || null;
  } else if (!isOwner) {
    const { count, error } = await sb
      .from("aurora_apps").select("id", { count: "exact", head: true }).eq("user_id", uid);
    if (error && isTableMissing(error)) tableMissing = true;
    else if (!error && (count ?? 0) >= AURORA_APP_LIMITS.appsPerUser) {
      return NextResponse.json({ error: `Limite de ${AURORA_APP_LIMITS.appsPerUser} apps salvos atingido. Apague um antigo para criar outro.` }, { status: 429 });
    }
  }

  const html = buildAuroraAppHtml(app);
  const forbidden = forbiddenHtmlReason(html);
  if (forbidden) {
    return NextResponse.json({ error: `O app gerado contém ${forbidden}. Ajuste os textos e tente de novo.` }, { status: 400 });
  }

  const path = existingPath ?? `app-${slugifySiteName(app.name)}-${Date.now().toString(36)}-${randomPathSuffix()}.html`;
  const { error: uploadError } = await sb.storage.from(SITES_BUCKET).upload(path, Buffer.from(html, "utf8"), {
    contentType: "text/html; charset=utf-8",
    upsert: true,
  });
  if (uploadError) {
    console.error("[aurora-app] upload falhou", { message: uploadError.message });
    return NextResponse.json({ error: "Não foi possível publicar o app agora. Tente de novo em instantes." }, { status: 502 });
  }
  const url = `${new URL(req.url).origin}/sites/${path}`;

  let saved: AuroraAppRow | null = null;
  if (!tableMissing) {
    if (editId && existingPath) {
      const { data, error } = await sb
        .from("aurora_apps")
        .update({ name: app.name, url, path, data: app, updated_at: new Date().toISOString() })
        .eq("id", editId).eq("user_id", uid)
        .select("id, name, url, path, data, created_at, updated_at")
        .single();
      if (error) console.error("[aurora-app] update falhou", { message: error.message });
      else if (data) saved = toRow(data);
    } else {
      const { data, error } = await sb
        .from("aurora_apps")
        .insert({ user_id: uid, name: app.name, url, path, data: app })
        .select("id, name, url, path, data, created_at, updated_at")
        .single();
      if (error) {
        if (isTableMissing(error)) tableMissing = true;
        else console.error("[aurora-app] insert falhou", { message: error.message });
      } else if (data) saved = toRow(data);
    }
  }

  return NextResponse.json({
    url,
    path,
    app: saved,
    recorded: saved !== null,
    tableMissing,
    ...(tableMissing
      ? { warning: "App publicado e no ar, mas a tabela aurora_apps ainda não existe no Supabase — ele não ficou salvo na lista. Peça ao dono para rodar o SQL do AURORA APP (supabase/aurora-app.sql)." }
      : {}),
  });
}

export async function DELETE(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return NextResponse.json({ error: "App inválido." }, { status: 400 });
  const { data: row, error } = await sb
    .from("aurora_apps").select("id, user_id, path").eq("id", id).single();
  if (error || !row) return NextResponse.json({ error: "App não encontrado." }, { status: 404 });
  if ((row as any).user_id !== uid) return NextResponse.json({ error: "Esse app não pertence à sua conta." }, { status: 403 });
  const { error: delError } = await sb.from("aurora_apps").delete().eq("id", id).eq("user_id", uid);
  if (delError) {
    console.error("[aurora-app] delete falhou", { message: delError.message });
    return NextResponse.json({ error: "Não foi possível apagar o app agora." }, { status: 502 });
  }
  const path = String((row as any).path ?? "");
  if (path) await sb.storage.from(SITES_BUCKET).remove([path]).catch(() => null);
  return NextResponse.json({ ok: true });
}

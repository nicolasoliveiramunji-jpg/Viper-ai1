// AURORA Digital — cardápios digitais com QR Code (pedido do dono
// 2026-12-13). GET lista os cardápios do usuário; POST publica (sobe o
// HTML no bucket público `sites`, servido por /sites/<path> como os
// sites do Studio) e grava na tabela `menus`; DELETE remove.
// Republicar o MESMO cardápio (id conhecido) reaproveita o mesmo
// caminho/URL — o QR Code já impresso na mesa continua funcionando.
// Sem a tabela `menus` (migration não rodada), a publicação ainda sobe
// o HTML e devolve a URL real com recorded:false + aviso honesto —
// nunca finge que salvou no histórico.
// Auth: login + conta aprovada (requireApprovedUser). Dono sem limite
// de publicações; usuário comum 20/hora e até 50 cardápios salvos.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { SITES_BUCKET, forbiddenHtmlReason, slugifySiteName, isUuid } from "../../../lib/sites";
import { buildMenuHtml, sanitizeMenu, MENU_LIMITS, type MenuRow } from "../../../lib/menu";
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
  return error?.code === "42P01" || error?.code === "PGRST205" || msg.includes("menus") && (msg.includes("does not exist") || msg.includes("could not find"));
}

function toRow(r: any): MenuRow {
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
    .from("menus")
    .select("id, name, url, path, data, created_at, updated_at")
    .eq("user_id", uid)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) {
    if (isTableMissing(error)) {
      return NextResponse.json({ menus: [], tableMissing: true });
    }
    console.error("[digital] listagem falhou", { message: error.message });
    return NextResponse.json({ error: "Não foi possível carregar seus cardápios agora." }, { status: 502 });
  }
  return NextResponse.json({ menus: (data ?? []).map(toRow), tableMissing: false });
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner, sb } = auth.user;
  // Paywall: publicar cardápio é recurso de plano ativo (o teste
  // grátis é 1 busca + 1 site). Listar/apagar os próprios continua
  // liberado para conta aprovada.
  if (!isOwner && !hasActivePaidPlan(auth.user)) {
    return NextResponse.json({
      error: "Publicar cardápio digital é recurso de plano ativo. Assine um plano para publicar cardápios com QR Code sem limite.",
      code: "paywall",
    }, { status: 403 });
  }

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const checked = sanitizeMenu(body?.menu);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const menu = checked.menu;
  const editId = typeof body?.id === "string" && isUuid(body.id) ? body.id : null;

  if (!isOwner && rateLimited(`user:${uid}`, RATE_USER_PER_HOUR)) {
    return NextResponse.json({ error: "Muitas publicações em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }

  // Republicação: o cardápio precisa existir e ser do usuário; o
  // caminho (e a URL/QR) é reaproveitado.
  let existingPath: string | null = null;
  let tableMissing = false;
  if (editId) {
    const { data: row, error } = await sb
      .from("menus").select("id, user_id, path").eq("id", editId).single();
    if (error && isTableMissing(error)) tableMissing = true;
    else if (error || !row) return NextResponse.json({ error: "Cardápio não encontrado." }, { status: 404 });
    else if ((row as any).user_id !== uid) return NextResponse.json({ error: "Esse cardápio não pertence à sua conta." }, { status: 403 });
    else existingPath = String((row as any).path ?? "") || null;
  } else if (!isOwner) {
    const { count, error } = await sb
      .from("menus").select("id", { count: "exact", head: true }).eq("user_id", uid);
    if (error && isTableMissing(error)) tableMissing = true;
    else if (!error && (count ?? 0) >= MENU_LIMITS.menusPerUser) {
      return NextResponse.json({ error: `Limite de ${MENU_LIMITS.menusPerUser} cardápios salvos atingido. Apague um antigo para criar outro.` }, { status: 429 });
    }
  }

  const html = buildMenuHtml(menu);
  const forbidden = forbiddenHtmlReason(html);
  if (forbidden) {
    return NextResponse.json({ error: `O cardápio gerado contém ${forbidden}. Ajuste os textos e tente de novo.` }, { status: 400 });
  }

  const path = existingPath ?? `cardapio-${slugifySiteName(menu.name)}-${Date.now().toString(36)}-${randomPathSuffix()}.html`;
  const { error: uploadError } = await sb.storage.from(SITES_BUCKET).upload(path, Buffer.from(html, "utf8"), {
    contentType: "text/html; charset=utf-8",
    upsert: true,
  });
  if (uploadError) {
    console.error("[digital] upload falhou", { message: uploadError.message });
    return NextResponse.json({ error: "Não foi possível publicar o cardápio agora. Tente de novo em instantes." }, { status: 502 });
  }
  const url = `${new URL(req.url).origin}/sites/${path}`;

  let saved: MenuRow | null = null;
  if (!tableMissing) {
    if (editId && existingPath) {
      const { data, error } = await sb
        .from("menus")
        .update({ name: menu.name, url, path, data: menu, updated_at: new Date().toISOString() })
        .eq("id", editId).eq("user_id", uid)
        .select("id, name, url, path, data, created_at, updated_at")
        .single();
      if (error) console.error("[digital] update falhou", { message: error.message });
      else if (data) saved = toRow(data);
    } else {
      const { data, error } = await sb
        .from("menus")
        .insert({ user_id: uid, name: menu.name, url, path, data: menu })
        .select("id, name, url, path, data, created_at, updated_at")
        .single();
      if (error) {
        if (isTableMissing(error)) tableMissing = true;
        else console.error("[digital] insert falhou", { message: error.message });
      } else if (data) saved = toRow(data);
    }
  }

  return NextResponse.json({
    url,
    path,
    menu: saved,
    recorded: saved !== null,
    tableMissing,
    ...(tableMissing
      ? { warning: "Cardápio publicado e no ar, mas a tabela de histórico (menus) ainda não existe no Supabase — ele não ficou salvo na lista. Peça ao dono para rodar a migration do AURORA Digital." }
      : {}),
  });
}

export async function DELETE(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, sb } = auth.user;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!isUuid(id)) return NextResponse.json({ error: "Cardápio inválido." }, { status: 400 });
  const { data: row, error } = await sb
    .from("menus").select("id, user_id, path").eq("id", id).single();
  if (error || !row) return NextResponse.json({ error: "Cardápio não encontrado." }, { status: 404 });
  if ((row as any).user_id !== uid) return NextResponse.json({ error: "Esse cardápio não pertence à sua conta." }, { status: 403 });
  const { error: delError } = await sb.from("menus").delete().eq("id", id).eq("user_id", uid);
  if (delError) {
    console.error("[digital] delete falhou", { message: delError.message });
    return NextResponse.json({ error: "Não foi possível apagar o cardápio agora." }, { status: 502 });
  }
  const path = String((row as any).path ?? "");
  if (path) await sb.storage.from(SITES_BUCKET).remove([path]).catch(() => null);
  return NextResponse.json({ ok: true });
}

// GET /api/shop/videos — histórico de vídeos do VIPER Shop do usuário.
// Autenticado (Bearer), só os próprios vídeos, mais recentes primeiro.
// Limpa os expirados do usuário antes de listar. Sem tabela ainda:
// devolve lista vazia + notConfigured (a tela mostra o aviso honesto,
// sem quebrar).
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { SHOP_BUCKET } from "../../../../lib/shop";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// CORRIGIDO (2026-12-12): histórico ficava vazio no teste ao vivo mesmo
// com o vídeo gravado. Defesas: (1) nenhuma resposta desta rota pode
// ser guardada em cache (é dado do usuário, muda a cada geração);
// (2) erro de verdade NÃO vira mais "notConfigured + lista vazia" —
// antes qualquer erro cuja mensagem citasse "shop_videos" caía nesse
// caminho silencioso. Só tabela ausente é notConfigured; o resto é
// 502 honesto, que a tela mostra com botão de tentar de novo.
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function isMissingTable(error: { code?: string; message?: string }): boolean {
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("could not find the table") ||
    (msg.includes("shop_videos") && msg.includes("does not exist"))
  );
}

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

export async function GET(req: Request) {
  const token = getBearerToken(req);
  if (!token) return json({ error: "Faça login para ver seus vídeos." }, 401);
  const anon = getSupabase();
  if (!anon) return json({ videos: [], notConfigured: true });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return json({ error: "Sessão inválida ou expirada. Faça login de novo." }, 401);
  }
  const sb = getServiceSupabase();
  if (!sb) return json({ videos: [], notConfigured: true });

  const nowIso = new Date().toISOString();
  const { data: expired, error: expiredError } = await sb
    .from("shop_videos")
    .select("id, video_path")
    .eq("user_id", uid)
    .lt("expires_at", nowIso)
    .limit(50);
  if (expiredError && !isMissingTable(expiredError)) {
    console.error("[shop/videos] limpeza de expirados falhou", { message: expiredError.message });
  }
  if (expired && expired.length > 0) {
    const paths = expired.map((r: any) => r.video_path).filter(Boolean);
    if (paths.length) await sb.storage.from(SHOP_BUCKET).remove(paths).catch(() => null);
    await sb.from("shop_videos").delete().in("id", expired.map((r: any) => r.id));
  }

  const { data, error } = await sb
    .from("shop_videos")
    .select("id, product_name, price, affiliate_link, style, voice, video_url, caption, created_at, expires_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    if (isMissingTable(error)) {
      return json({ videos: [], notConfigured: true });
    }
    console.error("[shop/videos] listagem falhou", { message: error.message });
    return json({ error: "Não foi possível carregar seus vídeos agora." }, 502);
  }
  return json({ videos: data ?? [] });
}

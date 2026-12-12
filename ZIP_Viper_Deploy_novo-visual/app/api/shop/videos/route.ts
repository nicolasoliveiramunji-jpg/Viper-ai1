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

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

export async function GET(req: Request) {
  const token = getBearerToken(req);
  if (!token) return NextResponse.json({ error: "Faça login para ver seus vídeos." }, { status: 401 });
  const anon = getSupabase();
  if (!anon) return NextResponse.json({ videos: [], notConfigured: true });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }
  const sb = getServiceSupabase();
  if (!sb) return NextResponse.json({ videos: [], notConfigured: true });

  const nowIso = new Date().toISOString();
  const { data: expired } = await sb
    .from("shop_videos")
    .select("id, video_path")
    .eq("user_id", uid)
    .lt("expires_at", nowIso)
    .limit(50);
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
    const code = String((error as any).code ?? "");
    const msg = String(error.message ?? "").toLowerCase();
    if (code === "42P01" || code === "PGRST205" || msg.includes("shop_videos")) {
      return NextResponse.json({ videos: [], notConfigured: true });
    }
    return NextResponse.json({ error: "Não foi possível carregar seus vídeos agora." }, { status: 502 });
  }
  return NextResponse.json({ videos: data ?? [] });
}

// GET /api/shop/videos — histórico de vídeos do AURORA Shop do usuário.
// Autenticado (Bearer), só os próprios vídeos, mais recentes primeiro.
// Limpa os expirados do usuário antes de listar. Sem tabela ainda:
// devolve lista vazia + notConfigured (a tela mostra o aviso honesto,
// sem quebrar).
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../../lib/supabase-server";
import { SHOP_BUCKET, SHOP_VIDEO_TTL_DAYS } from "../../../../lib/shop";

export const dynamic = "force-dynamic";
// CORRIGIDO (2026-12-12) — causa raiz do histórico vazio: no Next 14,
// force-dynamic numa rota só-GET NÃO desliga o Data Cache dos fetch
// internos (o select do PostgREST, URL constante por usuário, ficava
// cacheado com a primeira resposta vazia). fetchCache force-no-store
// desliga de verdade, inclusive o auth.getUser desta rota. O cliente
// service_role também força cache:"no-store" (lib/supabase-server.ts).
export const fetchCache = "force-no-store";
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

async function getInner(req: Request) {
  const token = getBearerToken(req);
  if (!token) return json({ error: "Faça login para ver seus vídeos." }, 401);
  const anon = getServerAnonSupabase();
  if (!anon) {
    console.error("[shop/videos] notConfigured: cliente anon ausente (NEXT_PUBLIC_SUPABASE_URL/ANON_KEY)");
    return json({ videos: [], notConfigured: true });
  }
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return json({ error: "Sessão inválida ou expirada. Faça login de novo." }, 401);
  }
  const sb = getServiceSupabase();
  if (!sb) {
    console.error("[shop/videos] notConfigured: service_role ausente (SUPABASE_SERVICE_ROLE_KEY)", {
      uid: uid.slice(0, 8),
    });
    return json({ videos: [], notConfigured: true });
  }

  // CORRIGIDO (2026-12-12, 2ª vez): histórico continuava vazio após o
  // deploy anterior, com a linha existindo logo após a geração. O
  // código de insert/listagem/RLS foi conferido e está correto; o
  // único mecanismo que apaga linhas é esta limpeza. Trava de
  // segurança: só apaga vídeo REALMENTE velho (criado há mais que o
  // TTL) E expirado — um expires_at errado/gravado no passado nunca
  // mais apaga um vídeo recém-gerado. Log conclusivo no fim (uid,
  // expirados apagados, retornados) para o próximo teste ao vivo
  // mostrar exatamente onde a linha some, se sumir.
  const nowIso = new Date().toISOString();
  const cutoffIso = new Date(Date.now() - SHOP_VIDEO_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: expired, error: expiredError } = await sb
    .from("shop_videos")
    .select("id, video_path")
    .eq("user_id", uid)
    .lt("expires_at", nowIso)
    .lt("created_at", cutoffIso)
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
  if (error || !data) {
    // Nunca 200-vazio em erro: loga code+message crus do PostgREST e
    // devolve 502 (a tela mostra tentar de novo). Só tabela ausente é
    // notConfigured.
    if (error && isMissingTable(error)) {
      console.error("[shop/videos] notConfigured: tabela shop_videos ausente", {
        uid: uid.slice(0, 8),
        code: error.code,
        message: error.message,
      });
      return json({ videos: [], notConfigured: true });
    }
    console.error("[shop/videos] listagem falhou", {
      uid: uid.slice(0, 8),
      code: error?.code ?? null,
      message: error?.message ?? "data null sem error",
      details: (error as any)?.details ?? null,
      hint: (error as any)?.hint ?? null,
    });
    return json({ error: "Não foi possível carregar seus vídeos agora." }, 502);
  }
  console.log("[shop/videos] histórico", {
    uid: uid.slice(0, 8),
    expiradosApagados: expired?.length ?? 0,
    retornados: data?.length ?? 0,
  });
  return json({ videos: data ?? [] });
}

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[shop/videos] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível carregar seus vídeos agora." }, { status: 500 });
  }
}

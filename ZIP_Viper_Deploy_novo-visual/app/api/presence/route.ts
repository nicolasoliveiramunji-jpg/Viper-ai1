// POST /api/presence — registro leve de acesso ("estou usando a AURORA").
// O app logado chama de forma espaçada (components/PresencePing.tsx:
// ao abrir e a cada ~5 min com a aba visível) e o servidor grava
// profiles.last_seen_at = agora, SÓ na linha de quem chamou (uid do
// token validado no Auth — ninguém marca presença por outra pessoa).
// É isso que alimenta "acessaram hoje / ativos na última hora" no
// Painel do Dono. Sem a coluna (migration supabase/presence.sql ainda
// não rodada), responde recorded:false e nada quebra.
import { NextResponse } from "next/server";
import { getServerAnonSupabase, getServiceSupabase } from "../../../lib/supabase-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const h = req.headers.get("authorization") ?? "";
    const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (!token) return NextResponse.json({ ok: false, error: "Faça login." }, { status: 401 });
    const anon = getServerAnonSupabase();
    if (!anon) return NextResponse.json({ ok: false, error: "Serviço indisponível." }, { status: 503 });
    const { data, error } = await anon.auth.getUser(token);
    const uid = data?.user?.id;
    if (error || !uid) {
      return NextResponse.json({ ok: false, error: "Sessão inválida ou expirada." }, { status: 401 });
    }
    const sb = getServiceSupabase();
    if (!sb) return NextResponse.json({ ok: true, recorded: false });
    const { error: updateError } = await sb
      .from("profiles")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", uid);
    if (updateError) {
      // Coluna ainda não existe (migration pendente) ou perfil ainda
      // não criado: presença é best-effort, nunca erro pro usuário.
      return NextResponse.json({ ok: true, recorded: false });
    }
    return NextResponse.json({ ok: true, recorded: true });
  } catch (e) {
    console.error("[presence] erro", e);
    return NextResponse.json({ ok: true, recorded: false });
  }
}

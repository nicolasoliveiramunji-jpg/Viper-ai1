// GET /api/admin/audit
// Histórico de auditoria das ações administrativas (últimas 100).
// Só o dono pode consultar. O registro é feito no servidor em cada ação
// (aprovação, recusa, bloqueio, desbloqueio, alteração de plano).
import { NextResponse } from "next/server";
import { AdminError, requireOwner } from "../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../lib/supabase-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const sb = getServiceSupabase();
    if (!sb) return NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });
    const { data, error } = await sb
      .from("admin_audit_log")
      .select("id, actor_id, target_user_id, action, details, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) {
      // Tabela ainda não criada no Supabase (rode o schema.sql): avisa em vez de quebrar.
      return NextResponse.json({ ok: true, entries: [], warning: "Tabela admin_audit_log não encontrada — rode o supabase/schema.sql no Supabase." });
    }
    return NextResponse.json({ ok: true, entries: data ?? [] });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/audit] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao ler o histórico." }, { status: 500 });
  }
}

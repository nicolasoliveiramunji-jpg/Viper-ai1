// GET /api/admin/audit
// Histórico de auditoria das ações administrativas (últimas 100).
// Só o dono pode consultar. O registro é feito no servidor em cada ação
// (aprovação, recusa, bloqueio, desbloqueio, alteração de plano).
import { NextResponse } from "next/server";
import { AdminError, requireOwner } from "../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../lib/supabase-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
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
    // Enriquecimento (2026-12-10, item 28): o painel mostrava só o UUID
    // truncado do alvo ("usuário 1a2b3c4d…") — o dono não sabia QUEM foi
    // aprovado/recusado/bloqueado. Resolve e-mail (Auth) e nome
    // (profiles) de cada alvo; falha aqui nunca quebra o histórico.
    const entries = data ?? [];
    let emailById = new Map<string, string>();
    let nameById = new Map<string, string>();
    try {
      const { data: authUsers } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const u of authUsers?.users ?? []) {
        if (u.email) emailById.set(u.id, u.email);
      }
    } catch { /* e-mails indisponíveis: segue só com os nomes */ }
    try {
      const { data: profiles } = await sb.from("profiles").select("id, name").limit(1000);
      for (const p of profiles ?? []) {
        if (p.name) nameById.set(p.id, p.name);
      }
    } catch { /* nomes indisponíveis: segue só com os e-mails */ }
    const enriched = entries.map((e: any) => ({
      ...e,
      target_email: e.target_user_id ? emailById.get(e.target_user_id) ?? null : null,
      target_name: e.target_user_id ? nameById.get(e.target_user_id) ?? null : null,
    }));
    return NextResponse.json({ ok: true, entries: enriched });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/audit] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao ler o histórico." }, { status: 500 });
  }
}

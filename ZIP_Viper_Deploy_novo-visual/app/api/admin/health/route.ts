// GET /api/admin/health
// Diagnóstico da chave de serviço para o Painel do Dono: responde em
// segundos se a SUPABASE_SERVICE_ROLE_KEY no servidor está válida.
// Sem ela válida, o dono ENTRA no painel (requireOwner tem fallback),
// mas não há lista nem aprovação — e o painel mostra o aviso com o
// conserto. Só o dono pode chamar (requireOwner, no servidor).
import { NextResponse } from "next/server";
import { AdminError, SERVICE_KEY_FIX_MSG, requireOwner } from "../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../lib/supabase-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const keyPresent = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
    const sb = getServiceSupabase();
    if (!sb || !keyPresent) {
      return NextResponse.json({
        ok: false,
        serviceKey: "missing",
        profilesReadable: false,
        authReadable: false,
        message: "SUPABASE_SERVICE_ROLE_KEY ausente no servidor. " + SERVICE_KEY_FIX_MSG,
      });
    }

    let profilesReadable = false;
    let profilesError = "";
    const { error: pErr } = await sb.from("profiles").select("id", { count: "exact", head: true }).limit(1);
    if (pErr) profilesError = pErr.message;
    else profilesReadable = true;

    let authReadable = false;
    let authError = "";
    try {
      const { error: aErr } = await sb.auth.admin.listUsers({ page: 1, perPage: 1 });
      if (aErr) authError = aErr.message;
      else authReadable = true;
    } catch (e: any) {
      authError = String(e?.message ?? e);
    }

    // RLS: verifica, via função SECURITY DEFINER public.rls_check()
    // (ver supabase/schema.sql — retorna t, rls, policies para profiles,
    // leads, sales, goals, sites, payments, admin_audit_log), se o RLS
    // está ligado e há políticas em cada tabela. A função pode ainda
    // não existir no banco: nesse caso rlsCheck fica "unavailable" e
    // o resto do health check NÃO falha por causa disso.
    let rlsCheck: "ok" | "warning" | "unavailable" = "unavailable";
    let rlsTables: { table: string; rls: boolean; policies: number }[] = [];
    let rlsOffTables: string[] = [];
    try {
      const { data: rlsData, error: rlsError } = await sb.rpc("rls_check");
      if (rlsError) {
        rlsCheck = "unavailable";
      } else {
        rlsTables = (rlsData ?? []).map((r: any) => ({
          table: String(r.t ?? r.table ?? ""),
          rls: !!(r.rls ?? r.row_level_security),
          policies: Number(r.policies ?? 0),
        }));
        rlsOffTables = rlsTables.filter((t) => !t.rls || t.policies === 0).map((t) => t.table);
        rlsCheck = rlsOffTables.length > 0 ? "warning" : "ok";
      }
    } catch {
      rlsCheck = "unavailable";
    }

    const ok = profilesReadable && authReadable;
    return NextResponse.json({
      ok,
      serviceKey: ok ? "ok" : "invalid",
      profilesReadable,
      authReadable,
      profilesError: profilesError || undefined,
      authError: authError || undefined,
      rlsCheck,
      rlsTables: rlsTables.length > 0 ? rlsTables : undefined,
      rlsOffTables: rlsOffTables.length > 0 ? rlsOffTables : undefined,
      message: ok
        ? "Chave de serviço válida: o painel consegue listar os usuários e aprovar."
        : `Chave de serviço inválida (${profilesError || authError || "não foi possível ler o banco"}). ` + SERVICE_KEY_FIX_MSG,
    });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/health] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao testar a conexão." }, { status: 500 });
  }
}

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

    const ok = profilesReadable && authReadable;
    return NextResponse.json({
      ok,
      serviceKey: ok ? "ok" : "invalid",
      profilesReadable,
      authReadable,
      profilesError: profilesError || undefined,
      authError: authError || undefined,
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

// GET /api/admin/users?search=&status=&plan=
// Lista usuários + estatísticas do Painel do Dono. Só o dono (role owner
// verificada no servidor) pode chamar. Sem token válido → 401; sem ser
// dono → 403. Os filtros e o status do plano são calculados no servidor.
import { NextResponse } from "next/server";
import { AdminError, listAdminUsers, requireOwner } from "../../../../lib/admin-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const url = new URL(req.url);
    const result = await listAdminUsers({
      search: url.searchParams.get("search") ?? "",
      status: url.searchParams.get("status") ?? "all",
      plan: url.searchParams.get("plan") ?? "all",
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/users] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao listar usuários." }, { status: 500 });
  }
}

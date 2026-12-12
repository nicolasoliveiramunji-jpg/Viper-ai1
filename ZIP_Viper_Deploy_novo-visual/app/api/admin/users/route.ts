// GET /api/admin/users?search=&status=&plan=
// Lista usuários + estatísticas do Painel do Dono. Só o dono (role owner
// verificada no servidor) pode chamar. Sem token válido → 401; sem ser
// dono → 403. Os filtros e o status do plano são calculados no servidor.
//
// Resiliência (2026-12-09): se a chave de serviço estiver inválida, o
// dono ainda ENTRA no painel (o requireOwner tem fallback anon+JWT),
// mas a lista completa é impossível sem service_role. Nesse caso, em
// vez de devolver 500 e deixar o painel vazio, a rota devolve ao menos
// a própria linha do dono (lida com a sessão dele) + serviceKeyInvalid
// com a mensagem de conserto — o painel mostra o aviso e o dono sabe
// exatamente o que corrigir no Vercel.
import { NextResponse } from "next/server";
import { AdminError, getBearerToken, getOwnAdminRow, listAdminUsers, requireOwner } from "../../../../lib/admin-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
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
      if (e.status === 503 && /chave de serviço/i.test(e.message)) {
        const own = await getOwnAdminRow(getBearerToken(req));
        return NextResponse.json({
          ok: true,
          users: own ? [own] : [],
          stats: null,
          emailsUnavailable: true,
          serviceKeyInvalid: true,
          warning: e.message,
        });
      }
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/users] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao listar usuários." }, { status: 500 });
  }
}

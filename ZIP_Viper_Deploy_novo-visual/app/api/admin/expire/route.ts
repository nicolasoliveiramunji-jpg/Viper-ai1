// POST /api/admin/expire
// Verificação de expiração de planos (servidor).
// O status do plano é sempre calculado na hora da leitura, com a hora do
// servidor, a partir de `plan_expires_at` — não existe estado "vencido"
// parado no banco para varrer. Esta rota só confere e devolve quem está
// vencido agora, para o dono ver (e registrar no histórico, se quiser).
// Chame de tempos em tempos (ou por um cron externo) para acompanhar.
import { NextResponse } from "next/server";
import { AdminError, auditLog, requireOwner } from "../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { planStatus } from "../../../../lib/plan-expiry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const actor = await requireOwner(req);
    const sb = getServiceSupabase();
    if (!sb) return NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });
    const now = new Date();
    const { data, error } = await sb
      .from("profiles")
      .select("id, name, plan, plan_expires_at, status")
      .not("plan", "is", null)
      .order("plan_expires_at", { ascending: true })
      .limit(500);
    if (error) return NextResponse.json({ ok: false, error: "Não foi possível conferir: " + error.message }, { status: 500 });

    const expired = (data ?? []).filter(
      (p: any) => planStatus(p.plan, p.plan_expires_at, now) === "expired"
    );
    await auditLog({
      actorId: actor.userId,
      action: "expiry_check",
      details: { checkedAt: now.toISOString(), expiredCount: expired.length },
    });
    return NextResponse.json({
      ok: true,
      checkedAt: now.toISOString(),
      expiredCount: expired.length,
      expired: expired.map((p: any) => ({ id: p.id, name: p.name, plan: p.plan, planExpiresAt: p.plan_expires_at, status: p.status })),
    });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/expire] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao conferir expirações." }, { status: 500 });
  }
}

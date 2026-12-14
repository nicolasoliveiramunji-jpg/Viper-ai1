// POST /api/mercadopago/setup-plans
// Rota de configuração do DONO (rodar 1 vez): cria os 3 modelos de assinatura
// (preapproval_plan) no Mercado Pago e devolve os IDs para colar nas
// variáveis MERCADO_PAGO_PLAN_MENSAL / _TRIMESTRAL / _ANUAL na Vercel.
// Sem os IDs, a rota de checkout cria a assinatura com a recorrência inline
// (mesmo resultado para o pagador) — os modelos são uma otimização, não um
// bloqueio.
// Proteção (auditoria 2026-12-14, F-03): só roda com
// MERCADO_PAGO_SETUP_ENABLED=true no servidor E com sessão do DONO
// (Bearer validado + profiles.role='owner', via requireOwner).
// Depois de criar, desligue essa variável.
import { NextResponse } from "next/server";
import { createPreapprovalPlan, getBaseUrl, isMercadoPagoConfigured, mpErrorMessage, RECURRING_PLANS } from "../../../../lib/mercadopago";
import { AdminError, requireOwner } from "../../../../lib/admin-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    await requireOwner(req);
  } catch (e) {
    if (e instanceof AdminError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Não foi possível verificar a sessão do dono." }, { status: 500 });
  }
  if (process.env.MERCADO_PAGO_SETUP_ENABLED !== "true") {
    return NextResponse.json({ error: "Rota de setup desligada. Para criar os modelos de assinatura, o dono define MERCADO_PAGO_SETUP_ENABLED=true na Vercel, faz redeploy, chama esta rota uma vez e depois desliga." }, { status: 403 });
  }
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ error: "MERCADO_PAGO_ACCESS_TOKEN não configurado." }, { status: 503 });
  }
  const baseUrl = getBaseUrl(req);
  const created: Record<string, string> = {};
  for (const planId of RECURRING_PLANS) {
    const { ok, status, data } = await createPreapprovalPlan(planId, baseUrl);
    if (!ok) return NextResponse.json({ error: `Falha ao criar o modelo ${planId}: ${mpErrorMessage(data, "erro do Mercado Pago")}`, created }, { status: status === 503 ? 503 : 502 });
    created[planId] = data.id;
  }
  return NextResponse.json({
    created,
    env_vars: {
      MERCADO_PAGO_PLAN_MENSAL: created.mensal,
      MERCADO_PAGO_PLAN_TRIMESTRAL: created.trimestral,
      MERCADO_PAGO_PLAN_ANUAL: created.anual,
    },
    note: "Cole esses 3 valores como variáveis de ambiente na Vercel e faça redeploy. Depois desligue MERCADO_PAGO_SETUP_ENABLED.",
  });
}

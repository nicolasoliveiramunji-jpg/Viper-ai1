// POST /api/mercadopago/checkout
// Cria o pagamento real no Mercado Pago e devolve o link do checkout.
//  - Vitalício -> preferência do Checkout Pro (pagamento único)
//  - Mensal/Trimestral/Anual -> assinatura (preapproval), redirect p/ autorizar
// Sem MERCADO_PAGO_ACCESS_TOKEN, devolve 503 e NADA é simulado: o cliente
// fica na tela de planos com a mensagem de que o pagamento não está ligado.
import { NextResponse } from "next/server";
import { PLANS, type PlanId } from "../../../../lib/plans";
import { randomToken } from "../../../../lib/server-random";
import {
  createPreapproval, createVitalicioPreference, getBaseUrl,
  isMercadoPagoConfigured, mpErrorMessage, type RecurringPlanId,
} from "../../../../lib/mercadopago";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  // Checkout MP cria cobrança de verdade na conta do dono: exige
  // login aprovado e o e-mail tem que ser o da própria conta (sem
  // isto, qualquer um criava assinaturas/preferências em nome de
  // terceiros e queimava a conta MP).
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (rateLimited(`mp-checkout:user:${auth.user.uid}`, 10, 60 * 60 * 1000) ||
      rateLimited(`mp-checkout:ip:${clientIp(req)}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Muitas tentativas de checkout. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  let body: { planId?: string; email?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const planId = body.planId as PlanId | undefined;
  const email = (body.email ?? "").trim().toLowerCase();
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return NextResponse.json({ error: "Plano inválido." }, { status: 400 });
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Informe um e-mail válido — é ele que o Mercado Pago usa para a cobrança." }, { status: 400 });
  if (!auth.user.email || email !== auth.user.email.trim().toLowerCase()) {
    return NextResponse.json({ error: "Use o e-mail da sua conta da AURORA AI para a cobrança — é ele que vincula o pagamento ao seu plano." }, { status: 403 });
  }

  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({
      configured: false,
      error: "Pagamento ainda não configurado pelo dono da AURORA AI. O Mercado Pago precisa ser ligado (variável MERCADO_PAGO_ACCESS_TOKEN na Vercel) antes de cobrar qualquer plano.",
    }, { status: 503 });
  }

  const baseUrl = getBaseUrl(req);
  if (!baseUrl) return NextResponse.json({ error: "Não foi possível determinar a URL do site." }, { status: 500 });
  const externalReference = `viper:${plan.id}:${Date.now()}:${randomToken()}`;

  if (plan.id === "vitalicio") {
    const { ok, status, data } = await createVitalicioPreference({ email, baseUrl, externalReference });
    if (!ok) return NextResponse.json({ error: mpErrorMessage(data, "O Mercado Pago recusou criar o pagamento. Tente de novo.") }, { status: status === 503 ? 503 : 502 });
    if (!data?.init_point) return NextResponse.json({ error: "O Mercado Pago não devolveu o link do checkout." }, { status: 502 });
    return NextResponse.json({ configured: true, kind: "one_time", planId: plan.id, init_point: data.init_point, preference_id: data.id, external_reference: externalReference });
  }

  const { ok, status, data } = await createPreapproval({ planId: plan.id as RecurringPlanId, email, baseUrl, externalReference });
  if (!ok) return NextResponse.json({ error: mpErrorMessage(data, "O Mercado Pago recusou criar a assinatura. Tente de novo.") }, { status: status === 503 ? 503 : 502 });
  if (!data?.init_point && data?.status !== "authorized") {
    return NextResponse.json({ error: "O Mercado Pago não devolveu o link de autorização da assinatura." }, { status: 502 });
  }
  return NextResponse.json({
    configured: true, kind: "subscription", planId: plan.id,
    init_point: data.init_point ?? null, preapproval_id: data.id,
    status: data.status ?? null, external_reference: externalReference,
  });
}

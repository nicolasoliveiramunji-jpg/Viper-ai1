// POST /api/sunize/checkout
// Devolve o link REAL do checkout Sunize do plano escolhido.
// Na Sunize não existe endpoint "criar checkout" na API v2: o produto
// já nasce com checkout e link https://pay.sunize.com.br/{slug}. O link
// de cada plano vem da variável SUNIZE_CHECKOUT_<PLANO> (cadastrada
// pela titular no painel da Sunize). Sem ela, devolve 503 e NADA é
// simulado: o cliente fica na tela de planos com a mensagem de que o
// pagamento não está ligado.
// A referência externa vai no ?callback= do link — a Sunize devolve
// esse identificador no webhook (external_id) e no redirect
// pós-pagamento. A criação de cobrança pela API v2 (POST
// /v2/transactions e POST /v2/subscriptions) NÃO é usada aqui porque
// ela exige dados do comprador que o site não coleta (nome, telefone
// e CPF/CNPJ); esses dados são coletados no checkout hospedado da
// Sunize. A API v2 é usada para conferir pedidos/assinaturas
// (rotas /api/sunize/status e cancel) e para o webhook.
import { NextResponse } from "next/server";
import { PLANS, type PlanId } from "../../../../lib/plans";
import { getSunizeCheckoutUrl, makeExternalReference } from "../../../../lib/sunize";

import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  let body: { planId?: string; email?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const planId = body.planId as PlanId | undefined;
  const email = (body.email ?? "").trim().toLowerCase();
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return NextResponse.json({ error: "Plano inválido." }, { status: 400 });
  if (rateLimited(`checkout:${clientIp(req)}`, 10, 60 * 60 * 1000) ||
      rateLimited(`checkout:email:${email}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Muitas tentativas de checkout. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Informe um e-mail válido — é ele que a cobrança usa para identificar você." }, { status: 400 });

  const checkoutUrl = getSunizeCheckoutUrl(plan.id);
  if (!checkoutUrl) {
    return NextResponse.json({
      configured: false,
      error: "Pagamento ainda não configurado pela dono da AURORA AI. O checkout da Sunize deste plano precisa ser ligado (variável SUNIZE_CHECKOUT_" + plan.id.toUpperCase() + " na Vercel) antes de cobrar qualquer plano.",
    }, { status: 503 });
  }

  const externalReference = makeExternalReference(plan.id);
  const url = new URL(checkoutUrl);
  url.searchParams.set("callback", externalReference);
  return NextResponse.json({
    configured: true,
    gateway: "sunize",
    kind: plan.id === "vitalicio" ? "one_time" : "subscription",
    planId: plan.id,
    init_point: url.toString(),
    external_reference: externalReference,
  });
}

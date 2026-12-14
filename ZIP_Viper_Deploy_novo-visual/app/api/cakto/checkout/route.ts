// POST /api/cakto/checkout
// Devolve o link REAL do checkout Cakto do plano escolhido.
// Na Cakto não existe endpoint "criar checkout": o produto já nasce com
// checkout e link https://pay.cakto.com.br/{id_da_oferta}. O link de cada
// plano vem da variável CAKTO_CHECKOUT_<PLANO> (cadastrada pela titular
// no painel da Cakto). Sem ela, devolve 503 e NADA é simulado: o cliente
// fica na tela de planos com a mensagem de que o pagamento não está ligado.
// A referência externa vai no ?callback= do link — a Cakto devolve esse
// identificador no webhook (data.callback) e no redirect pós-pagamento.
import { NextResponse } from "next/server";
import { PLANS, type PlanId } from "../../../../lib/plans";
import { getCaktoCheckoutUrl, makeExternalReference } from "../../../../lib/cakto";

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

  const checkoutUrl = getCaktoCheckoutUrl(plan.id);
  if (!checkoutUrl) {
    return NextResponse.json({
      configured: false,
      error: "Pagamento ainda não configurado pela dono da AURORA AI. O checkout da Cakto deste plano precisa ser ligado (variável CAKTO_CHECKOUT_" + plan.id.toUpperCase() + " na Vercel) antes de cobrar qualquer plano.",
    }, { status: 503 });
  }

  const externalReference = makeExternalReference(plan.id);
  const url = new URL(checkoutUrl);
  url.searchParams.set("callback", externalReference);
  return NextResponse.json({
    configured: true,
    gateway: "cakto",
    kind: plan.id === "vitalicio" ? "one_time" : "subscription",
    planId: plan.id,
    init_point: url.toString(),
    external_reference: externalReference,
  });
}

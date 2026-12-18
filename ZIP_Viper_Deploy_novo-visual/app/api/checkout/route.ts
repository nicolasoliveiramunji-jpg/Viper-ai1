// POST /api/checkout — compra DIRETA pelo site (sem afiliado).
// A cada tentativa, gira a plataforma (Sunize → Kiwify → Cakto) no
// servidor e devolve o link. A tela não mostra qual plataforma é;
// o `gateway` vai só no registro interno do pagamento pendente, pra
// verificação/webhook saberem onde conferir. Afiliado não usa isto:
// ele vende pelo link dele.
import { NextResponse } from "next/server";
import { PLANS, type PlanId } from "../../../lib/plans";
import { rotatedCheckout } from "../../../lib/checkout-rotation";
import { clientIp, rateLimited } from "../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  let body: { planId?: string; email?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const plan = PLANS.find((p) => p.id === (body.planId as PlanId | undefined));
  const email = (body.email ?? "").trim().toLowerCase();
  if (!plan) return NextResponse.json({ error: "Plano inválido." }, { status: 400 });
  if (rateLimited(`checkout:${clientIp(req)}`, 10, 60 * 60 * 1000) ||
      rateLimited(`checkout:email:${email}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Muitas tentativas de checkout. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  if (!EMAIL_RE.test(email)) return NextResponse.json({ error: "Informe um e-mail válido — é ele que a cobrança usa para identificar você." }, { status: 400 });

  const rotated = await rotatedCheckout(plan.id);
  return NextResponse.json({
    configured: true,
    gateway: rotated.gateway,
    kind: plan.id === "vitalicio" ? "one_time" : "subscription",
    planId: plan.id,
    init_point: rotated.init_point,
    external_reference: rotated.external_reference,
  });
}

// POST /api/pix/checkout — gera o Pix do plano dentro da AURORA APP.
// Segurança: exige login (conta pendente pode comprar; bloqueada não),
// o valor e o e-mail vêm do SERVIDOR (PLANS + sessão), nunca do corpo
// da requisição. A chave do Mercado Pago nunca sai do servidor.
// Sem MERCADO_PAGO_ACCESS_TOKEN na Vercel: 503 honesto, nada simulado.
// A linha pendente em `payments` (user_id = dono) é gravada ANTES de
// devolver o QR; se não gravar, o QR não aparece (fail-closed).
import { NextResponse } from "next/server";
import { PLANS, type PlanId } from "../../../../lib/plans";
import { randomToken } from "../../../../lib/server-random";
import {
  createPixPayment, getBaseUrl, isMercadoPagoConfigured, mpErrorMessage,
} from "../../../../lib/mercadopago";
import { requireLoggedUser } from "../../../../lib/server-auth";
import { recordPendingPix } from "../../../../lib/pix-server";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requireLoggedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (rateLimited(`pix-checkout:user:${auth.user.uid}`, 10, 60 * 60 * 1000) ||
      rateLimited(`pix-checkout:ip:${clientIp(req)}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Muitas tentativas de gerar Pix. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  let body: { planId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const plan = PLANS.find((p) => p.id === (body.planId as PlanId | undefined));
  if (!plan) return NextResponse.json({ error: "Plano inválido." }, { status: 400 });
  const email = auth.user.email?.trim().toLowerCase() ?? "";
  if (!email) {
    return NextResponse.json({ error: "Sua conta não tem e-mail para vincular o Pix. Fale com o dono da AURORA AI." }, { status: 403 });
  }
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({
      configured: false,
      error: "Pix ainda não ligado pelo dono da AURORA AI. Falta configurar o Mercado Pago no servidor (MERCADO_PAGO_ACCESS_TOKEN na Vercel). Nenhuma cobrança foi gerada.",
    }, { status: 503 });
  }
  const baseUrl = getBaseUrl(req);
  if (!baseUrl) return NextResponse.json({ error: "Não foi possível determinar a URL do site." }, { status: 500 });

  const externalReference = `viper:${plan.id}:${Date.now()}:${randomToken()}`;
  const { ok, status, data } = await createPixPayment({
    planId: plan.id, email, userId: auth.user.uid, baseUrl, externalReference,
  });
  if (!ok) {
    return NextResponse.json(
      { error: mpErrorMessage(data, "O Mercado Pago recusou gerar o Pix. Tente de novo.") },
      { status: status === 503 ? 503 : 502 },
    );
  }
  const tx = data?.point_of_interaction?.transaction_data ?? {};
  const paymentId = data?.id != null ? String(data.id) : "";
  if (!paymentId || typeof tx.qr_code !== "string" || !tx.qr_code) {
    return NextResponse.json({ error: "O Mercado Pago não devolveu o código Pix. Tente de novo." }, { status: 502 });
  }
  const saved = await recordPendingPix({
    userId: auth.user.uid, planId: plan.id, paymentId, externalReference, payerEmail: email, data,
  });
  if (!saved) {
    return NextResponse.json(
      { error: "Não foi possível registrar o Pix no banco com segurança. Nenhum código foi liberado — tente de novo em instantes." },
      { status: 503 },
    );
  }
  return NextResponse.json({
    configured: true,
    planId: plan.id,
    amount: plan.price,
    paymentId,
    status: String(data?.status ?? "pending"),
    qrCode: tx.qr_code,
    qrCodeBase64: typeof tx.qr_code_base64 === "string" ? tx.qr_code_base64 : null,
    ticketUrl: typeof tx.ticket_url === "string" ? tx.ticket_url : null,
    expiresAt: typeof data?.date_of_expiration === "string" ? data.date_of_expiration : null,
  });
}

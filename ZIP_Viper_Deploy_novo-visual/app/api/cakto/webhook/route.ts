// POST /api/cakto/webhook
// Recebe as notificações da Cakto. REGRA DE OURO: o corpo da notificação
// NÃO é prova de pagamento. O fluxo é:
//   1. Ler o corpo BRUTO (byte a byte) para validar o HMAC.
//   2. Verificar a origem: X-Cakto-Signature (HMAC-SHA256, chave =
//      CAKTO_WEBHOOK_SECRET) e/ou o campo `secret` do corpo. Sem
//      CAKTO_WEBHOOK_SECRET configurado, nada é registrado como pago.
//   3. Só então gravar o evento na tabela `payments` (Supabase, se
//      configurado) — e só um evento purchase_approved /
//      subscription_renewed com data.status === "paid" conta como pago.
//   4. Se a API da Cakto estiver configurada, o pedido ainda é conferido
//      na API (best-effort); se a conferência falhar, o registro do
//      webhook assinado é mantido, mas a tela de retorno revalida.
// Eventos de cancelamento/reembolso/chargeback gravam o status e NÃO
// ativam nada. A Cakto espera 2xx: devolvemos 200 mesmo sem verificar,
// mas com verified:false e sem gravar aprovação.
import { NextResponse } from "next/server";
import { getCaktoOrder, hasCaktoApiCredentials, planFromCaktoData, planFromExternalReference, verifyCaktoWebhookSignature } from "../../../../lib/cakto";
import { recordCaktoPayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import type { PlanId } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAID_EVENTS = new Set(["purchase_approved", "subscription_renewed"]);
const CANCEL_EVENTS = new Set(["subscription_canceled", "refund", "chargeback"]);

export async function POST(req: Request) {
  const rawBody = await req.text().catch(() => "");
  let body: any = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch { body = {}; }

  const event = typeof body?.event === "string" ? body.event : "";
  const data = body?.data ?? {};
  const orderId = typeof data?.id === "string" ? data.id : "";

  if (!event || !orderId) {
    console.warn("[cakto webhook] notificação sem event ou data.id");
    return NextResponse.json({ received: true, verified: false, error: "event ou data.id ausente" });
  }

  const { signatureOk, secretOk, verified } = verifyCaktoWebhookSignature({
    rawBody,
    timestamp: req.headers.get("x-cakto-timestamp"),
    signature: req.headers.get("x-cakto-signature"),
    bodySecret: typeof body?.secret === "string" ? body.secret : null,
  });
  if (!verified) {
    console.warn("[cakto webhook] origem não verificada (assinatura/secret)", { event, orderId });
    return NextResponse.json({ received: true, verified: false, error: "origem do webhook não verificada — configure CAKTO_WEBHOOK_SECRET" });
  }

  // Plano: primeiro o ?callback= (referência externa), depois produto/oferta/valor.
  const callbackRef = typeof data?.callback === "string" ? data.callback : null;
  const plan = planFromExternalReference(callbackRef) || planFromCaktoData(data) || "";
  const status = typeof data?.status === "string" ? data.status : "unknown";
  const isPaid = PAID_EVENTS.has(event) && status === "paid";
  const isCancel = CANCEL_EVENTS.has(event);

  // Conferência opcional na API da Cakto (best-effort): se a API responder
  // e disser outro status, vale o da API; se não responder, vale o do
  // webhook assinado (que já prova a origem).
  let apiStatus: string | null = null;
  if (hasCaktoApiCredentials() && (isPaid || isCancel)) {
    const { ok, data: order } = await getCaktoOrder(orderId);
    if (ok && order && typeof order?.status === "string") apiStatus = order.status;
  }
  const finalStatus = apiStatus ?? status;

  const saved = await recordCaktoPayment({
    plan: plan || "mensal",
    kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: finalStatus,
    externalReference: callbackRef,
    amountCents: typeof data?.amount === "number" ? Math.round(data.amount * 100) : null,
    paymentMethod: typeof data?.paymentMethod === "string" ? data.paymentMethod : null,
    payerEmail: data?.customer?.email ? String(data.customer.email) : null,
    raw: body,
    caktoOrderId: orderId,
    caktoProductId: data?.product?.id ? String(data.product.id) : null,
  });
  // Pagamento confirmado no webhook verificado → ativa o plano do usuário
  // (best-effort, não quebra o webhook).
  let planActivated: { ok: boolean; reason?: string } | null = null;
  if (isPaid && plan) {
    planActivated = await activatePlanForPayer(
      data?.customer?.email ? String(data.customer.email) : null,
      plan as PlanId
    );
  }
  console.log("[cakto webhook]", { event, orderId, plan, status: finalStatus, paid: isPaid, signatureOk, secretOk, saved: saved.saved, planActivated });
  return NextResponse.json({
    received: true, verified: true, signatureOk, secretOk,
    event, kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: finalStatus, paid: isPaid, cancelled: isCancel, saved: saved.saved,
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "cakto", hint: "Configure esta URL como webhook no painel da Cakto (Integrações > Webhooks)." });
}

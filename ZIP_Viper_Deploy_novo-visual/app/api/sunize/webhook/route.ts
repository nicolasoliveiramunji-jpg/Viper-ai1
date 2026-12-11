// POST /api/sunize/webhook
// Recebe as notificações da Sunize. REGRA DE OURO: o corpo da
// notificação NÃO é prova de pagamento. O fluxo é:
//   1. Ler o corpo BRUTO (byte a byte) para validar o HMAC.
//   2. Verificar a origem: X-Webhook-Signature (`t=...,v1=...`, HMAC-
//      SHA256 de `t + "." + corpo cru`, chave = SUNIZE_WEBHOOK_SECRET,
//      `whsec_…` da credencial). Sem SUNIZE_WEBHOOK_SECRET
//      configurado, nada é registrado como pago.
//   3. Só então gravar o evento na tabela `payments` (Supabase, se
//      configurado) — e só um evento pago conta como pago:
//      transação com status AUTHORIZED (SALE_APPROVED) ou assinatura
//      SUBSCRIPTION_AUTHORIZED / SUBSCRIPTION_RENEWED /
//      SUBSCRIPTION_RECOVERED com status ACTIVE.
//   4. Se a API da Sunize estiver configurada, o pedido/assinatura
//      ainda é conferido na API (best-effort); se a conferência
//      falhar, o registro do webhook assinado é mantido, mas a tela
//      de retorno revalida.
// Eventos de cancelamento/reembolso/chargeback gravam o status e NÃO
// ativam nada. A Sunize espera 2xx: devolvemos 200 mesmo sem
// verificar, mas com verified:false e sem gravar aprovação.
// Atenção: o webhook de transação da Sunize NÃO traz campo `event`
// (traz event_id, id, external_id, status); o de assinatura traz
// `event`. O evento é inferido do status + do prefixo do id quando
// o campo `event` não vem.
import { NextResponse } from "next/server";
import {
  getSunizeSubscription, getSunizeTransaction, hasSunizeApiCredentials,
  planFromExternalReference, planFromSunizeData, verifySunizeWebhookSignature,
} from "../../../../lib/sunize";
import { recordSunizePayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import type { PlanId } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAID_EVENTS = new Set([
  "SALE_APPROVED",
  "SUBSCRIPTION_AUTHORIZED",
  "SUBSCRIPTION_RENEWED",
  "SUBSCRIPTION_RECOVERED",
]);
const CANCEL_EVENTS = new Set([
  "SUBSCRIPTION_CANCELED",
  "SALE_REFUND",
  "SALE_CHARGEBACK",
]);

export async function POST(req: Request) {
  const rawBody = await req.text().catch(() => "");
  let body: any = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch { body = {}; }

  const rawEvent = typeof body?.event === "string" ? body.event : "";
  const id = typeof body?.id === "string" ? body.id : "";
  const externalId = typeof body?.external_id === "string" ? body.external_id : "";
  const status = typeof body?.status === "string" ? body.status : "unknown";

  // Webhook de transação não traz `event`: inferir do status + id.
  const event = rawEvent
    || (status === "AUTHORIZED" ? "SALE_APPROVED" : status === "REFUNDED" ? "SALE_REFUND" : status === "CHARGEBACK" ? "SALE_CHARGEBACK" : "");
  const isSubscription = id.startsWith("sub_") || rawEvent.startsWith("SUBSCRIPTION");

  if (!id) {
    console.warn("[sunize webhook] notificação sem id");
    return NextResponse.json({ received: true, verified: false, error: "id ausente" });
  }

  const { signatureOk, verified } = verifySunizeWebhookSignature({
    rawBody,
    signatureHeader: req.headers.get("x-webhook-signature"),
  });
  if (!verified) {
    console.warn("[sunize webhook] origem não verificada (assinatura)", { event, id });
    return NextResponse.json({ received: true, verified: false, error: "origem do webhook não verificada — configure SUNIZE_WEBHOOK_SECRET" });
  }

  // Plano: primeiro o external_id (referência externa ?callback=),
  // depois produto/oferta/valor.
  const plan = planFromExternalReference(externalId) || planFromSunizeData(body) || "";
  const isPaid = PAID_EVENTS.has(event) && (status === "AUTHORIZED" || status === "ACTIVE");
  const isCancel = CANCEL_EVENTS.has(event) || status === "CANCELED" || status === "REFUNDED" || status === "CHARGEBACK";

  // Conferência opcional na API da Sunize (best-effort): se a API
  // responder e disser outro status, vale o da API; se não responder,
  // vale o do webhook assinado (que já prova a origem).
  let apiStatus: string | null = null;
  if (hasSunizeApiCredentials() && (isPaid || isCancel)) {
    const { ok, data } = isSubscription
      ? await getSunizeSubscription(id)
      : await getSunizeTransaction(id);
    if (ok && data && typeof data?.status === "string") apiStatus = data.status;
  }
  const finalStatus = apiStatus ?? status;

  const saved = await recordSunizePayment({
    plan: plan || "mensal",
    kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: isPaid ? "paid" : isCancel ? "cancelled" : finalStatus,
    externalReference: externalId || null,
    amountCents: typeof body?.amount === "number" ? Math.round(body.amount * 100) : null,
    paymentMethod: typeof body?.payment_method === "string" ? body.payment_method : null,
    payerEmail: body?.customer?.email ? String(body.customer.email) : null,
    raw: body,
    sunizeTransactionId: isSubscription ? null : id,
    sunizeSubscriptionId: isSubscription ? id : null,
    sunizeProductId: body?.Product?.id ? String(body.Product.id) : body?.product?.id ? String(body.product.id) : null,
  });
  // Pagamento confirmado no webhook verificado → ativa o plano do usuário
  // (resolve o usuário pelo e-mail do pagador; início/vencimento
  // calculados no servidor). Best-effort: não quebra o webhook.
  let planActivated: { ok: boolean; reason?: string } | null = null;
  if (isPaid && plan) {
    planActivated = await activatePlanForPayer(
      body?.customer?.email ? String(body.customer.email) : null,
      plan as PlanId
    );
  }
  console.log("[sunize webhook]", { event, id, plan, status: finalStatus, paid: isPaid, signatureOk, saved: saved.saved, planActivated });
  return NextResponse.json({
    received: true, verified: true, signatureOk,
    event, kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: finalStatus, paid: isPaid, cancelled: isCancel, saved: saved.saved,
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "sunize", hint: "Configure esta URL como webhook na credencial da Sunize (Integrações > SunizeAPI > Configurar API > Webhook URL)." });
}

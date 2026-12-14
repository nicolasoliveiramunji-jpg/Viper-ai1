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
import { getServiceSupabase, recordCaktoPayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer, renewPlanForPayer } from "../../../../lib/admin-server";
import type { PlanId } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAID_EVENTS = new Set(["purchase_approved", "subscription_renewed"]);
const CANCEL_EVENTS = new Set(["subscription_canceled", "refund", "chargeback"]);

/**
 * Deduplicação por pedido+evento (a Cakto re-entrega webhooks):
 * sem isto, uma renovação re-entregue estendia o plano duas vezes.
 * O evento fica em raw.event (sem o secret — ver abaixo).
 * null = consulta falhou (fail-closed: 500 p/ re-entrega).
 */
async function alreadyRecordedPaid(orderId: string, event: string): Promise<boolean | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return false;
    const { data, error } = await sb
      .from("payments").select("id")
      .eq("gateway", "cakto").in("status", ["paid", "approved"])
      .eq("cakto_order_id", orderId)
      .filter("raw->>event", "eq", event)
      .limit(1);
    if (error) return null;
    return !!data && data.length > 0;
  } catch {
    return null;
  }
}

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

  // Plano SÓ de produto/oferta/valor. O ?callback= é montado por
  // quem gera o link: comprar o Mensal com callback de Vitalício
  // NÃO vira Vitalício. Divergência é só logada.
  const callbackRef = typeof data?.callback === "string" ? data.callback : null;
  const externalPlan = planFromExternalReference(callbackRef);
  let plan = planFromCaktoData(data) || "";
  if (externalPlan && plan && externalPlan !== plan) {
    console.warn("[cakto webhook] callback diverge do produto/valor — vale produto/valor", { event, orderId, externalPlan, plan });
  }
  const status = typeof data?.status === "string" ? data.status : "unknown";
  const webhookIsPaid = PAID_EVENTS.has(event) && status === "paid";
  const isCancel = CANCEL_EVENTS.has(event);

  // Conferência opcional na API da Cakto (best-effort): se a API responder
  // e disser outro status, vale o da API; se não responder, vale o do
  // webhook assinado (que já prova a origem).
  let apiStatus: string | null = null;
  if (hasCaktoApiCredentials() && (webhookIsPaid || isCancel)) {
    const { ok, data: order } = await getCaktoOrder(orderId);
    if (ok && order && typeof order?.status === "string") apiStatus = order.status;
    if (ok && order) {
      const apiPlan = planFromCaktoData(order);
      if (apiPlan) plan = apiPlan;
    }
  }
  const finalStatus = apiStatus ?? status;
  // Quem decide "pago" é o status FINAL (API quando respondeu): se a
  // API disser refunded/canceled depois de um webhook paid, nada é
  // gravado como pago nem ativado.
  const isPaid = PAID_EVENTS.has(event) && finalStatus === "paid";
  const finalIsCancel = isCancel || finalStatus === "canceled" || finalStatus === "refunded" || finalStatus === "chargedback";
  if (isPaid && !plan) {
    console.warn("[cakto webhook] pagamento sem plano identificável — unknown, sem ativação", { event, orderId });
  }
  if (isPaid) {
    const dup = await alreadyRecordedPaid(orderId, event);
    if (dup === null) {
      return NextResponse.json({ received: true, verified: true, signatureOk, secretOk, error: "falha ao verificar duplicidade — tente novamente" }, { status: 500 });
    }
    if (dup) {
      return NextResponse.json({ received: true, verified: true, signatureOk, secretOk, event, status: finalStatus, paid: true, duplicate: true });
    }
  }
  // NUNCA gravar o secret do webhook no raw (banco/log vazaria a chave).
  const { secret: _strippedSecret, ...safeBody } = body ?? {};

  const saved = await recordCaktoPayment({
    plan: plan || "unknown",
    kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: isPaid ? "paid" : finalIsCancel ? "cancelled" : finalStatus,
    externalReference: callbackRef,
    amountCents: typeof data?.amount === "number" ? Math.round(data.amount * 100) : null,
    paymentMethod: typeof data?.paymentMethod === "string" ? data.paymentMethod : null,
    payerEmail: data?.customer?.email ? String(data.customer.email) : null,
    raw: safeBody,
    caktoOrderId: orderId,
    caktoProductId: data?.product?.id ? String(data.product.id) : null,
  });
  // Pagamento confirmado no webhook verificado → ativa o plano do usuário
  // (best-effort, não quebra o webhook).
  let planActivated: { ok: boolean; reason?: string } | null = null;
  if (isPaid && plan) {
    const payer = data?.customer?.email ? String(data.customer.email) : null;
    planActivated = event === "subscription_renewed"
      ? await renewPlanForPayer(payer, plan as PlanId)
      : await activatePlanForPayer(payer, plan as PlanId);
  }
  console.log("[cakto webhook]", { event, orderId, plan, status: finalStatus, paid: isPaid, signatureOk, secretOk, saved: saved.saved, planActivated });
  return NextResponse.json({
    received: true, verified: true, signatureOk, secretOk,
    event, kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: finalStatus, paid: isPaid, cancelled: finalIsCancel, saved: saved.saved,
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "cakto", hint: "Configure esta URL como webhook no painel da Cakto (Integrações > Webhooks)." });
}

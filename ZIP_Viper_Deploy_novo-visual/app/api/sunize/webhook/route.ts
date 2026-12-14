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
//   5. RENOVAÇÃO (SUBSCRIPTION_RENEWED / SUBSCRIPTION_RECOVERED):
//      estende o vencimento a partir do vencimento atual quando o
//      usuário já tem o MESMO plano ainda ativo — a renovação
//      antecipada não pode comer os dias restantes. Antes, a
//      renovação caía na ativação normal (plan_started_at = hoje,
//      vence hoje + duração) e o saldo do período anterior era
//      perdido. Se o plano atual é outro, já venceu ou não tem
//      vencimento registrado, a renovação vira ativação nova.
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
import { recordSunizePayment, getServiceSupabase } from "../../../../lib/supabase-server";
import { activatePlanForPayer, renewPlanForPayer } from "../../../../lib/admin-server";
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

/**
 * Chave de deduplicação do evento pago.
 * Transação: o id da transação (único por venda).
 * Assinatura autorizada: id + evento (ativa uma vez).
 * RENOVAÇÃO/recuperação: id + evento + IDENTIFICADOR DO PERÍODO
 * (event_id, id da transação da cobrança, início/fim do período ou
 * próxima cobrança, o que o payload trouxer). Antes a chave era só
 * assinatura+evento: a 2ª renovação legítima era tratada como
 * re-entrega e NÃO estendia o plano. Sem nenhum identificador de
 * período no payload, cai para o dia (UTC) da entrega — renovação é
 * mensal/trimestral/anual, então duas no mesmo dia são re-entrega.
 */
function dedupKeyFor(body: any, id: string, event: string, isSubscription: boolean): string {
  if (!isSubscription) return `txn:${id}`;
  const isRenewal = event === "SUBSCRIPTION_RENEWED" || event === "SUBSCRIPTION_RECOVERED";
  if (!isRenewal) return `sub:${id}:${event}`;
  const period =
    body?.event_id ?? body?.transaction_id ?? body?.transaction?.id ??
    body?.current_period_start ?? body?.current_period_end ??
    body?.period_start ?? body?.period_end ?? body?.next_billing_date ??
    body?.renewal_date ?? body?.paid_at ?? body?.charged_at ?? null;
  const periodKey = period !== null && period !== undefined && String(period)
    ? String(period)
    : new Date().toISOString().slice(0, 10);
  return `sub:${id}:${event}:${periodKey}`;
}

/**
 * Deduplicação: a Sunize pode re-entregar o mesmo evento — sem isto,
 * uma renovação re-entregue estenderia o plano duas vezes. A chave
 * (dedupKeyFor) fica gravada em raw._dedup_key; linhas antigas sem a
 * chave são reconhecidas pelo id da transação. Devolve true se já
 * existe registro pago com a mesma chave, false se não, null se a
 * consulta falhou (fail-closed: 500 para a Sunize tentar de novo).
 */
async function alreadyRecordedPaid(dedupKey: string, transactionId: string | null): Promise<boolean | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return false;
    const { data, error } = await sb
      .from("payments").select("id")
      .eq("gateway", "sunize").in("status", ["paid", "approved"])
      .filter("raw->>_dedup_key", "eq", dedupKey)
      .limit(1);
    if (error) {
      console.warn("[sunize webhook] dedup: consulta falhou", error.message);
      return null;
    }
    if (data && data.length > 0) return true;
    if (transactionId) {
      const legacy = await sb
        .from("payments").select("id")
        .eq("gateway", "sunize").in("status", ["paid", "approved"])
        .eq("sunize_transaction_id", transactionId)
        .limit(1);
      if (legacy.error) return null;
      return !!legacy.data && legacy.data.length > 0;
    }
    return false;
  } catch (e) {
    console.warn("[sunize webhook] dedup: erro", e);
    return null;
  }
}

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

  // Plano: SÓ de produto/oferta/valor do payload assinado (e da API,
  // abaixo). O external_id (?callback=) é escolhido por quem monta o
  // link de checkout: comprar o Mensal com callback de Vitalício NÃO
  // pode virar Vitalício. Referência externa divergente é só logada.
  const externalPlan = planFromExternalReference(externalId);
  let plan = planFromSunizeData(body) || "";
  // Reembolso/chargeback/cancelamento: registrado apenas; o acesso é
  // mantido até o vencimento — decisão deliberada.
  const webhookIsPaid = PAID_EVENTS.has(event) && (status === "AUTHORIZED" || status === "ACTIVE");
  const webhookIsCancel = CANCEL_EVENTS.has(event) || status === "CANCELED" || status === "REFUNDED" || status === "CHARGEBACK";

  // Conferência opcional na API da Sunize (best-effort): se a API
  // responder e disser outro status, vale o da API; se não responder,
  // vale o do webhook assinado (que já prova a origem).
  let apiStatus: string | null = null;
  if (hasSunizeApiCredentials() && (webhookIsPaid || webhookIsCancel)) {
    const { ok, data } = isSubscription
      ? await getSunizeSubscription(id)
      : await getSunizeTransaction(id);
    if (ok && data && typeof data?.status === "string") apiStatus = data.status;
    // Produto/valor conferidos na API mandam no plano (fonte mais
    // forte que o corpo do webhook).
    if (ok && data) {
      const apiPlan = planFromSunizeData(data);
      if (apiPlan) plan = apiPlan;
    }
  }
  if (externalPlan && plan && externalPlan !== plan) {
    console.warn("[sunize webhook] external_id diverge do produto/valor — vale produto/valor", { event, id, externalPlan, plan });
  }
  // O status que vale é o FINAL (depois da conferência na API): se a
  // API disser REFUNDED depois de um webhook AUTHORIZED, nada é pago
  // nem ativado — o isPaid do webhook, sozinho, não basta.
  const finalStatus = apiStatus ?? status;
  const isPaid = PAID_EVENTS.has(event) && (finalStatus === "AUTHORIZED" || finalStatus === "ACTIVE");
  const isCancel = CANCEL_EVENTS.has(event) || finalStatus === "CANCELED" || finalStatus === "REFUNDED" || finalStatus === "CHARGEBACK";

  // Re-entrega do mesmo pedido + evento pago: não grava nem ativa de
  // novo (ver alreadyRecordedPaid). Falha na consulta = 500 para a
  // Sunize tentar de novo, nunca ativar sem saber.
  const dedupKey = dedupKeyFor(body, id, event, isSubscription);
  if (isPaid) {
    const dup = await alreadyRecordedPaid(dedupKey, isSubscription ? null : id);
    if (dup === null) {
      return NextResponse.json({ received: true, verified: true, signatureOk, error: "falha ao verificar duplicidade — tente novamente" }, { status: 500 });
    }
    if (dup) {
      return NextResponse.json({ received: true, verified: true, signatureOk, event, status: finalStatus, paid: true, duplicate: true });
    }
  }

  // Plano não identificado NUNCA vira "mensal": um Vitalício pago sem
  // plano identificado seria gravado como mensal e corromperia o
  // histórico (e travaria a ativação por fallback, que filtra por
  // plano). Sem plano, grava "unknown", avisa no log e não ativa.
  if (isPaid && !plan) {
    console.warn("[sunize webhook] pagamento confirmado sem plano identificável — registrado como unknown, sem ativação", { event, id, externalId });
  }

  const saved = await recordSunizePayment({
    plan: plan || "unknown",
    kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: isPaid ? "paid" : isCancel ? "cancelled" : finalStatus,
    externalReference: externalId || null,
    amountCents: typeof body?.amount === "number" ? Math.round(body.amount * 100) : null,
    paymentMethod: typeof body?.payment_method === "string" ? body.payment_method : null,
    payerEmail: body?.customer?.email ? String(body.customer.email) : null,
    raw: { ...body, _dedup_key: dedupKey },
    sunizeTransactionId: isSubscription ? null : id,
    sunizeSubscriptionId: isSubscription ? id : null,
    sunizeProductId: body?.Product?.id ? String(body.Product.id) : body?.product?.id ? String(body.product.id) : null,
  });
  // Pagamento confirmado no webhook verificado → ativa o plano do usuário
  // (resolve o usuário pelo e-mail do pagador; início/vencimento
  // calculados no servidor). Renovação (SUBSCRIPTION_RENEWED /
  // SUBSCRIPTION_RECOVERED) estende o vencimento atual em vez de
  // recomeçar do zero (renewPlanForPayer, lib/admin-server.ts).
  // Best-effort: não quebra o webhook.
  if (isPaid && plan) {
    const isRenewal = event === "SUBSCRIPTION_RENEWED" || event === "SUBSCRIPTION_RECOVERED";
    if (isRenewal) {
      await renewPlanForPayer(body?.customer?.email ? String(body.customer.email) : null, plan as PlanId);
    } else {
      await activatePlanForPayer(body?.customer?.email ? String(body.customer.email) : null, plan as PlanId);
    }
  }
  return NextResponse.json({
    received: true, verified: true, signatureOk,
    event, kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: finalStatus, paid: isPaid, renewal: event === "SUBSCRIPTION_RENEWED" || event === "SUBSCRIPTION_RECOVERED", cancelled: isCancel, saved: saved.saved,
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "sunize", hint: "Configure esta URL como webhook na credencial da Sunize (Integrações > SunizeAPI > Configurar API > Webhook URL)." });
}

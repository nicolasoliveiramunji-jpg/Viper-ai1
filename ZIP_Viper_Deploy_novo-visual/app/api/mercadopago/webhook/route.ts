// POST /api/mercadopago/webhook
// Recebe as notificações do Mercado Pago. REGRA DE OURO: o corpo da
// notificação NÃO é prova de pagamento. O fluxo é:
//   1. Se MERCADO_PAGO_WEBHOOK_SECRET estiver configurado, verificar a
//      assinatura HMAC (x-signature / x-request-id).
//   2. Buscar o pagamento/assinatura na API do Mercado Pago com o token.
//   3. Só então gravar o status na tabela `payments` (Supabase, se
//      configurado) — e só um status "approved"/"authorized" conta como pago.
// Sem token ou sem conseguir conferir na API, nada é marcado como pago.
// O Mercado Pago espera 200: devolvemos 200 mesmo quando não conseguimos
// verificar, mas com verified:false e sem gravar aprovação.
import { NextResponse } from "next/server";
import { getPayment, getPreapproval, isMercadoPagoConfigured, verifyWebhookSignature } from "../../../../lib/mercadopago";
import { recordMpPayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import type { PlanId } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function planFromExternalReference(ref: unknown): string {
  if (typeof ref === "string") {
    const m = ref.match(/^viper:(mensal|trimestral|anual|vitalicio):/);
    if (m) return m[1];
  }
  return "";
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  let body: any = {};
  try { body = await req.json(); } catch { body = {}; }

  // O Mercado Pago manda o ID na query (?type=payment&data.id=123) e/ou no corpo.
  const type = (url.searchParams.get("type") ?? url.searchParams.get("topic") ?? body?.type ?? body?.topic ?? "").toString();
  const dataId = (url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? body?.data?.id ?? body?.id ?? "").toString();

  if (!dataId) {
    console.warn("[mercadopago webhook] notificação sem data.id", { type });
    return NextResponse.json({ received: true, verified: false, error: "data.id ausente" });
  }
  if (!isMercadoPagoConfigured()) {
    console.warn("[mercadopago webhook] sem access token — nada verificado nem gravado");
    return NextResponse.json({ received: true, verified: false, error: "Mercado Pago não configurado no servidor" });
  }

  const signatureOk = verifyWebhookSignature({
    xSignature: req.headers.get("x-signature"),
    xRequestId: req.headers.get("x-request-id"),
    dataId,
  });
  const secretConfigured = !!process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  // Com segredo configurado, assinatura inválida = não confiar.
  if (secretConfigured && !signatureOk) {
    console.warn("[mercadopago webhook] assinatura x-signature inválida", { type, dataId });
    return NextResponse.json({ received: true, verified: false, error: "assinatura inválida" });
  }

  try {
    if (type === "payment" || type === "merchant_order") {
      const { ok, data } = await getPayment(dataId);
      if (!ok) return NextResponse.json({ received: true, verified: false, error: "pagamento não encontrado na API do Mercado Pago" });
      const plan = planFromExternalReference(data?.external_reference) || "";
      const saved = await recordMpPayment({
        plan, kind: plan === "vitalicio" ? "one_time" : "subscription",
        status: String(data?.status ?? "unknown"),
        mpPaymentId: String(data?.id ?? dataId),
        mpPreapprovalId: data?.preapproval_id ? String(data.preapproval_id) : null,
        externalReference: typeof data?.external_reference === "string" ? data.external_reference : null,
        amountCents: typeof data?.transaction_amount === "number" ? Math.round(data.transaction_amount * 100) : null,
        paymentMethod: data?.payment_method_id ? String(data.payment_method_id) : null,
        payerEmail: data?.payer?.email ? String(data.payer.email) : null,
        raw: data,
      });
      // Pagamento aprovado (conferido na API) → ativa o plano (best-effort).
      if (String(data?.status) === "approved" && plan) {
        const activated = await activatePlanForPayer(
          data?.payer?.email ? String(data.payer.email) : null,
          plan as PlanId
        );
        console.log("[mercadopago webhook] payment", { id: dataId, status: data?.status, signatureOk, saved: saved.saved, planActivated: activated });
        return NextResponse.json({ received: true, verified: true, signatureOk, kind: "payment", status: data?.status, saved: saved.saved, planActivated: activated.ok });
      }
      console.log("[mercadopago webhook] payment", { id: dataId, status: data?.status, signatureOk, saved: saved.saved });
      return NextResponse.json({ received: true, verified: true, signatureOk, kind: "payment", status: data?.status, saved: saved.saved });
    }

    if (type === "subscription_preapproval" || type === "subscription_authorized_payment" || type === "preapproval") {
      const { ok, data } = await getPreapproval(dataId);
      if (!ok) return NextResponse.json({ received: true, verified: false, error: "assinatura não encontrada na API do Mercado Pago" });
      const plan = planFromExternalReference(data?.external_reference) || "";
      const saved = await recordMpPayment({
        plan, kind: "subscription",
        status: String(data?.status ?? "unknown"),
        mpPreapprovalId: String(data?.id ?? dataId),
        externalReference: typeof data?.external_reference === "string" ? data.external_reference : null,
        payerEmail: data?.payer_email ? String(data.payer_email) : null,
        raw: data,
      });
      // Assinatura autorizada (conferida na API) → ativa o plano (best-effort).
      if (String(data?.status) === "authorized" && plan) {
        const activated = await activatePlanForPayer(
          data?.payer_email ? String(data.payer_email) : null,
          plan as PlanId
        );
        console.log("[mercadopago webhook] preapproval", { id: dataId, status: data?.status, signatureOk, saved: saved.saved, planActivated: activated });
        return NextResponse.json({ received: true, verified: true, signatureOk, kind: "subscription", status: data?.status, saved: saved.saved, planActivated: activated.ok });
      }
      console.log("[mercadopago webhook] preapproval", { id: dataId, status: data?.status, signatureOk, saved: saved.saved });
      return NextResponse.json({ received: true, verified: true, signatureOk, kind: "subscription", status: data?.status, saved: saved.saved });
    }

    console.log("[mercadopago webhook] tipo não tratado", { type, dataId });
    return NextResponse.json({ received: true, verified: signatureOk, note: `tipo ${type} sem ação` });
  } catch (e) {
    console.error("[mercadopago webhook] erro", e);
    return NextResponse.json({ received: true, verified: false, error: "erro interno ao conferir na API do Mercado Pago" });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "mercadopago", hint: "Configure esta URL como notification_url no Mercado Pago." });
}

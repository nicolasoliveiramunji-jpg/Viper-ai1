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
import { getServiceSupabase, recordMpPayment } from "../../../../lib/supabase-server";
import { PLANS } from "../../../../lib/plans";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import { syncPixPayment } from "../../../../lib/pix-server";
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

/**
 * Plano pelo VALOR cobrado (conferido na API do MP): os preços são
 * únicos por plano (97/147/997/297). A referência externa é montada
 * por quem chama o checkout e NÃO pode elevar o plano — divergência
 * entre referência e valor = vale o valor (logado).
 */
function planFromAmount(amount: unknown): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "";
  return PLANS.find((pl) => pl.price === Math.round(amount * 100) / 100)?.id ?? "";
}

/**
 * Reserva quando o valor não vem no payload (assinatura criada a
 * partir de preapproval_plan): o `reason`/`metadata.plan` foram
 * gravados pelo NOSSO servidor na criação e voltam da API do MP —
 * não são editáveis por quem paga. A referência externa, essa sim
 * montável por quem chama, nunca decide o plano.
 */
function planFromServerFields(data: any): string {
  const meta = data?.metadata?.plan;
  if (typeof meta === "string" && PLANS.some((pl) => pl.id === meta)) return meta;
  const reason = typeof data?.reason === "string" ? data.reason.toLowerCase() : "";
  if (reason.includes("vital")) return "vitalicio";
  if (reason.includes("trimestral")) return "trimestral";
  if (reason.includes("anual")) return "anual";
  if (reason.includes("mensal")) return "mensal";
  return "";
}

function resolvePlan(externalRef: unknown, amount: unknown, ctx: string, data?: any): string {
  const byAmount = planFromAmount(amount) || planFromServerFields(data);
  const byRef = planFromExternalReference(externalRef);
  if (byAmount && byRef && byAmount !== byRef) {
    console.warn("[mercadopago webhook] referência diverge do valor — vale o valor", { ctx, byRef, byAmount });
  }
  return byAmount;
}

/**
 * Deduplicação: o MP re-entrega notificações. Pagamento/assinatura
 * já gravado como aprovado/autorizado não ativa de novo (nem grava
 * duplicado). null = consulta falhou (fail-closed: 500 p/ retry).
 */
async function alreadyRecorded(column: "mp_payment_id" | "mp_preapproval_id", id: string): Promise<boolean | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return false;
    const { data, error } = await sb
      .from("payments").select("id")
      .eq("gateway", "mercadopago")
      .in("status", ["approved", "authorized", "paid"])
      .eq(column, id)
      .limit(1);
    if (error) return null;
    return !!data && data.length > 0;
  } catch {
    return null;
  }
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
  // FAIL-CLOSED: sem MERCADO_PAGO_WEBHOOK_SECRET não há como provar
  // a origem da notificação — nada é gravado nem ativado (antes, sem
  // segredo, qualquer POST com um data.id válido ativava plano).
  if (!secretConfigured) {
    console.warn("[mercadopago webhook] sem MERCADO_PAGO_WEBHOOK_SECRET — recusado (fail-closed)", { type, dataId });
    return NextResponse.json({ received: true, verified: false, error: "webhook sem segredo configurado no servidor" });
  }
  if (!signatureOk) {
    console.warn("[mercadopago webhook] assinatura x-signature inválida", { type, dataId });
    return NextResponse.json({ received: true, verified: false, error: "assinatura inválida" });
  }

  try {
    if (type === "payment" || type === "merchant_order") {
      const { ok, data } = await getPayment(dataId);
      if (!ok) return NextResponse.json({ received: true, verified: false, error: "pagamento não encontrado na API do Mercado Pago" });
      // Pix da AURORA APP: confirmação/ativação idempotente amarrada ao
      // user_id do metadata (gravado pelo servidor na criação).
      if (String(data?.payment_method_id) === "pix" && data?.metadata?.product === "aurora-app") {
        const synced = await syncPixPayment(data);
        console.log("[mercadopago webhook] pix aurora-app", { id: dataId, status: synced.status, activated: synced.activated, duplicate: synced.duplicate, error: synced.error ?? null });
        if (synced.error && synced.status === "approved") {
          // 500 = Mercado Pago re-entrega e tenta ativar de novo.
          return NextResponse.json({ received: true, verified: true, signatureOk, kind: "pix", status: synced.status, error: synced.error }, { status: 500 });
        }
        return NextResponse.json({ received: true, verified: true, signatureOk, kind: "pix", status: synced.status, planActivated: synced.activated || synced.duplicate });
      }
      const plan = resolvePlan(data?.external_reference, data?.transaction_amount, "payment", data);
      if (String(data?.status) === "approved") {
        const dup = await alreadyRecorded("mp_payment_id", String(data?.id ?? dataId));
        if (dup === null) return NextResponse.json({ received: true, verified: true, signatureOk, error: "falha ao verificar duplicidade" }, { status: 500 });
        if (dup) return NextResponse.json({ received: true, verified: true, signatureOk, kind: "payment", status: data?.status, duplicate: true });
        if (!plan) console.warn("[mercadopago webhook] pagamento aprovado sem plano pelo valor — registrado unknown, sem ativação", { id: dataId, amount: data?.transaction_amount });
      }
      const saved = await recordMpPayment({
        plan: plan || "unknown", kind: plan === "vitalicio" ? "one_time" : "subscription",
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
      const plan = resolvePlan(data?.external_reference, data?.auto_recurring?.transaction_amount, "preapproval", data);
      if (String(data?.status) === "authorized") {
        const dup = await alreadyRecorded("mp_preapproval_id", String(data?.id ?? dataId));
        if (dup === null) return NextResponse.json({ received: true, verified: true, signatureOk, error: "falha ao verificar duplicidade" }, { status: 500 });
        if (dup) return NextResponse.json({ received: true, verified: true, signatureOk, kind: "subscription", status: data?.status, duplicate: true });
        if (!plan) console.warn("[mercadopago webhook] assinatura autorizada sem plano pelo valor — unknown, sem ativação", { id: dataId });
      }
      const saved = await recordMpPayment({
        plan: plan || "unknown", kind: "subscription",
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

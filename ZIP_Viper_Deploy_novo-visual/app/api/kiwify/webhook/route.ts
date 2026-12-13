// POST /api/kiwify/webhook
// Recebe as notificações da Kiwify (webhook de vendedor, Apps >
// Webhooks). URL a cadastrar no painel:
//   https://viperai-tau.vercel.app/api/kiwify/webhook
// REGRA DE OURO: o corpo da notificação NÃO é prova de pagamento.
// O fluxo é:
//   1. Ler o corpo BRUTO (byte a byte) para validar o HMAC.
//   2. Verificar a origem: `?signature=` na URL (HMAC-SHA1 do corpo
//      cru, chave = token do webhook, env KIWIFY_WEBHOOK_SECRET).
//      Sem KIWIFY_WEBHOOK_SECRET configurado, nada é registrado
//      como pago.
//   3. Só então gravar o evento na tabela `payments` (Supabase, se
//      configurado) — e só um evento pago conta como pago:
//      order_approved ou subscription_renewed com order_status
//      "paid". (A tabela `payments` ainda não tem coluna própria para
//      o id do pedido Kiwify — o order_id fica preservado no `raw`.)
//   4. Pagamento confirmado no webhook verificado → ativa o plano do
//      usuário (resolve o usuário pelo e-mail do pagador; início/
//      vencimento calculados no servidor, nunca com datas do corpo).
//      RENOVAÇÃO (subscription_renewed): estende o vencimento a
//      partir do vencimento atual quando o plano ainda está ativo
//      (não perde os dias restantes); se já venceu, recomeça de hoje.
//      A Kiwify não assina timestamp, então a re-entrega do mesmo
//      evento é contida por deduplicação (order_id + evento) antes
//      de ativar — sem ela, uma renovação re-entregue estenderia o
//      plano duas vezes.
// Eventos de cancelamento/reembolso/chargeback gravam o status e NÃO
// ativam nada. A Kiwify espera 2xx: devolvemos 200 mesmo sem
// verificar, mas com verified:false e sem gravar aprovação.
// Atenção: `approved_date` vem em hora de Brasília e NUNCA é usada
// para vencimento; e o botão "Test Webhook" do painel envia dados
// fictícios sem flag de teste — o e-mail falso não ativa nenhum
// plano, mas o evento é gravado em `payments` (ver lib/kiwify.ts).
import { NextResponse } from "next/server";
import {
  planFromExternalReference,
  planFromKiwifyData,
  verifyKiwifyWebhookSignature,
} from "../../../../lib/kiwify";
import { getServiceSupabase, recordMpPayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import { computePlanExpiry } from "../../../../lib/plan-expiry";
import type { PlanId } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAID_EVENTS = new Set(["order_approved", "subscription_renewed"]);
const CANCEL_EVENTS = new Set(["subscription_canceled", "order_refunded", "chargeback"]);

function payerEmail(body: any): string | null {
  const email = body?.Customer?.email ?? body?.customer?.email ?? null;
  return typeof email === "string" && email ? email : null;
}

function chargeAmountCents(body: any): number | null {
  const v = body?.Commissions?.charge_amount ?? body?.commissions?.charge_amount ?? null;
  return typeof v === "number" ? v : null;
}

/**
 * RENOVAÇÃO (item 30, mesmo comportamento do webhook da Sunize):
 * estende o plano a partir do vencimento atual quando o usuário já
 * tem o MESMO plano ainda ativo — a renovação antecipada não pode
 * comer os dias restantes (antes, ativar do zero marcava
 * plan_started_at = hoje e vencia hoje + duração, perdendo o saldo).
 * Se o plano atual é outro, já venceu, não tem vencimento registrado
 * ou é Vitalício (sem vencimento), cai na ativação normal.
 * Só mexe no vencimento: plan_started_at original é preservado.
 * Gêmea da função no webhook da Sunize — se um dia mexer aqui,
 * mexer lá também (o lugar certo para as duas seria
 * lib/admin-server.ts, fora do escopo deste worker).
 */
async function renewPlanForPayer(email: string | null, plan: PlanId): Promise<{ ok: boolean; reason?: string }> {
  if (plan === "vitalicio") return activatePlanForPayer(email, plan);
  try {
    if (!email) return { ok: false, reason: "sem e-mail do pagador" };
    const sb = getServiceSupabase();
    if (!sb) return { ok: false, reason: "Supabase não configurado" };
    const { data: authUsers, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) return { ok: false, reason: "listUsers falhou: " + error.message };
    const found = authUsers.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (!found) return { ok: false, reason: "nenhum usuário com esse e-mail" };
    const { data: profile } = await sb
      .from("profiles")
      .select("plan, plan_expires_at")
      .eq("id", found.id)
      .single();
    const now = new Date();
    const currentExpiry = profile?.plan_expires_at ? new Date(String(profile.plan_expires_at)) : null;
    const samePlan = profile?.plan === plan;
    if (!samePlan || !currentExpiry || Number.isNaN(currentExpiry.getTime()) || currentExpiry.getTime() <= now.getTime()) {
      return activatePlanForPayer(email, plan);
    }
    const newExpiry = computePlanExpiry(plan, currentExpiry);
    if (!newExpiry) return activatePlanForPayer(email, plan);
    const { error: upsertError } = await sb.from("profiles").upsert(
      {
        id: found.id,
        plan,
        status: "active",
        plan_expires_at: newExpiry.toISOString(),
      },
      { onConflict: "id" }
    );
    if (upsertError) return { ok: false, reason: upsertError.message };
    return { ok: true };
  } catch (e: any) {
    return { ok: false, reason: String(e?.message ?? e) };
  }
}

/**
 * Deduplicação best-effort: a Kiwify re-entrega webhooks e não assina
 * timestamp, então o mesmo order_id + evento pode chegar duas vezes.
 * Sem isto, uma renovação re-entregue estenderia o plano duas vezes.
 * O order_id vive no `raw` (sem coluna própria em `payments`).
 * Se a consulta falhar, segue em frente (fail-open) e registra o erro.
 */
async function alreadyRecordedPaid(orderId: string, event: string): Promise<boolean> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return false;
    const { data, error } = await sb
      .from("payments")
      .select("id")
      .eq("gateway", "kiwify")
      .in("status", ["paid", "approved"])
      .filter("raw->>order_id", "eq", orderId)
      .filter("raw->>webhook_event_type", "eq", event)
      .limit(1);
    if (error) {
      console.warn("[kiwify webhook] dedup: consulta falhou", error.message);
      return false;
    }
    return !!data && data.length > 0;
  } catch (e) {
    console.warn("[kiwify webhook] dedup: erro", e);
    return false;
  }
}

export async function POST(req: Request) {
  const rawBody = await req.text().catch(() => "");
  let body: any = {};
  try { body = rawBody ? JSON.parse(rawBody) : {}; } catch { body = {}; }

  const event = typeof body?.webhook_event_type === "string" ? body.webhook_event_type : "";
  const orderId = typeof body?.order_id === "string" ? body.order_id : "";
  const status = typeof body?.order_status === "string" ? body.order_status : "unknown";

  if (!event || !orderId) {
    console.warn("[kiwify webhook] notificação sem webhook_event_type ou order_id");
    return NextResponse.json({ received: true, verified: false, error: "webhook_event_type ou order_id ausente" });
  }

  // A assinatura vem na query (?signature=), não em cabeçalho.
  let signature: string | null = null;
  try { signature = new URL(req.url).searchParams.get("signature"); } catch { signature = null; }
  const { signatureOk, verified } = verifyKiwifyWebhookSignature({ rawBody, signature });
  if (!verified) {
    console.warn("[kiwify webhook] origem não verificada (assinatura)", { event, orderId });
    return NextResponse.json({ received: true, verified: false, error: "origem do webhook não verificada — configure KIWIFY_WEBHOOK_SECRET" });
  }

  // Plano: primeiro a referência externa (sck/src do checkout),
  // depois produto/valor do corpo.
  const tracking = body?.TrackingParameters ?? body?.trackingParameters ?? {};
  const externalRef =
    typeof tracking?.sck === "string" ? tracking.sck
    : typeof tracking?.src === "string" ? tracking.src
    : null;
  const plan = planFromExternalReference(externalRef) || planFromKiwifyData(body) || "";
  const isPaid = PAID_EVENTS.has(event) && status === "paid";
  const isCancel =
    CANCEL_EVENTS.has(event) || status === "canceled" || status === "refunded" || status === "chargedback";
  const isRenewal = event === "subscription_renewed";

  // Re-entrega do mesmo pedido + evento pago: não ativa de novo.
  if (isPaid && (await alreadyRecordedPaid(orderId, event))) {
    console.log("[kiwify webhook] evento já registrado (re-entrega), ignorado", { event, orderId });
    return NextResponse.json({ received: true, verified: true, signatureOk, event, status, paid: true, duplicate: true });
  }

  const saved = await recordMpPayment({
    plan: plan || "mensal",
    kind: plan === "vitalicio" ? "one_time" : "subscription",
    status: isPaid ? "paid" : isCancel ? "cancelled" : status,
    externalReference: externalRef,
    amountCents: chargeAmountCents(body),
    paymentMethod: typeof body?.payment_method === "string" ? body.payment_method : null,
    payerEmail: payerEmail(body),
    raw: body,
    gateway: "kiwify",
  });
  // Pagamento confirmado no webhook verificado → ativa o plano do usuário
  // (resolve o usuário pelo e-mail do pagador). Renovação estende o
  // vencimento atual; compra nova ativa do zero. Best-effort: não quebra
  // o webhook.
  let planActivated: { ok: boolean; reason?: string } | null = null;
  if (isPaid && plan) {
    planActivated = isRenewal
      ? await renewPlanForPayer(payerEmail(body), plan as PlanId)
      : await activatePlanForPayer(payerEmail(body), plan as PlanId);
  }
  console.log("[kiwify webhook]", { event, orderId, plan, status, paid: isPaid, renewal: isRenewal, signatureOk, saved: saved.saved, planActivated });
  return NextResponse.json({
    received: true, verified: true, signatureOk,
    event, kind: plan === "vitalicio" ? "one_time" : "subscription",
    status, paid: isPaid, renewal: isRenewal, cancelled: isCancel, saved: saved.saved,
  });
}

export async function GET() {
  return NextResponse.json({ ok: true, webhook: "kiwify", hint: "Configure esta URL como webhook no painel da Kiwify (Apps > Webhooks) e copie o token do webhook para KIWIFY_WEBHOOK_SECRET no servidor." });
}

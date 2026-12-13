// GET /api/sunize/status?transaction_id=... | ?subscription_id=... | ?callback=... | ?plan=...
// Confere se um pagamento Sunize foi CONFIRMADO. Fonte de verdade,
// nesta ordem:
//   1. API v2 da Sunize (quando as credenciais estão configuradas):
//      consulta a transação (GET /v2/transactions/:id, pago quando
//      status === "AUTHORIZED") ou a assinatura (GET
//      /v2/subscriptions/:id, ativa quando status === "ACTIVE").
//   2. Tabela `payments` (Supabase): um registro gravado pelo webhook
//      VERIFICADO, com status "paid" e a mesma referência externa ou o
//      mesmo id de transação/assinatura.
// O redirecionamento do navegador, sozinho, NUNCA ativa plano nenhum:
// sem confirmação no webhook ou na API, a resposta é verified:false.
import { NextResponse } from "next/server";
import { getSunizeSubscription, getSunizeTransaction, hasSunizeApiCredentials } from "../../../../lib/sunize";
import { findConfirmedSunizePayment } from "../../../../lib/supabase-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const transactionId = url.searchParams.get("transaction_id") ?? url.searchParams.get("transactionId") ?? "";
  const subscriptionId = url.searchParams.get("subscription_id") ?? url.searchParams.get("subscriptionId") ?? "";
  const orderId = url.searchParams.get("order_id") ?? url.searchParams.get("orderId") ?? url.searchParams.get("id") ?? "";
  const callback = url.searchParams.get("callback") ?? url.searchParams.get("ref") ?? "";
  const plan = url.searchParams.get("plan") ?? "";

  const txnId = transactionId || (!subscriptionId && orderId.startsWith("tr_") ? orderId : "");
  const subId = subscriptionId || (orderId.startsWith("sub_") ? orderId : "");

  if (!txnId && !subId && !callback) {
    return NextResponse.json({ verified: false, error: "Informe transaction_id, subscription_id ou callback (referência da compra)." }, { status: 400 });
  }

  // 1) Conferência direta na API v2 da Sunize, quando possível.
  if (hasSunizeApiCredentials()) {
    if (txnId) {
      const { ok, data } = await getSunizeTransaction(txnId);
      if (ok && data && typeof data?.status === "string") {
        const status = String(data.status);
        return NextResponse.json({
          verified: true, gateway: "sunize", kind: plan === "vitalicio" ? "one_time" : "subscription",
          plan, transaction_id: txnId, status, approved: status === "AUTHORIZED", active: status === "AUTHORIZED",
          payment_method: data?.payment_method ?? null, amount: data?.amount ?? null,
        });
      }
    }
    if (subId) {
      const { ok, data } = await getSunizeSubscription(subId);
      if (ok && data && typeof data?.status === "string") {
        const status = String(data.status);
        return NextResponse.json({
          verified: true, gateway: "sunize", kind: "subscription",
          plan, subscription_id: subId, status, approved: status === "ACTIVE", active: status === "ACTIVE",
          payment_method: data?.payment_method ?? null, amount: data?.amount ?? null,
        });
      }
    }
  }

  // 2) Registro confirmado pelo webhook verificado (tabela payments).
  const found = await findConfirmedSunizePayment({
    externalReference: callback || null,
    transactionId: txnId || null,
    subscriptionId: subId || null,
    plan: plan || null,
  });
  if (found.found) {
    return NextResponse.json({
      verified: true, gateway: "sunize", source: "webhook",
      kind: plan === "vitalicio" ? "one_time" : "subscription",
      plan: found.plan ?? plan, transaction_id: found.transactionId ?? txnId, subscription_id: found.subscriptionId ?? subId,
      status: found.status, approved: true, active: true,
    });
  }

  return NextResponse.json({
    verified: false, gateway: "sunize",
    error: hasSunizeApiCredentials()
      ? "Pagamento não encontrado/confirmado na Sunize ainda."
      : "Pagamento ainda não confirmado pelo webhook da Sunize (verifique se o webhook está configurado na credencial).",
  }, { status: 404 });
}

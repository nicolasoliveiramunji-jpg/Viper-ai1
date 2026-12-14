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

import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

async function getInner(req: Request) {
  if (rateLimited(`status:${clientIp(req)}`, 30, 60 * 1000)) {
    return NextResponse.json({ verified: false, error: "Muitas consultas em pouco tempo. Aguarde um instante." }, { status: 429 });
  }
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
        // Resposta mínima: sem valor/método/ids (rota pública).
        return NextResponse.json({
          verified: true, gateway: "sunize", kind: plan === "vitalicio" ? "one_time" : "subscription",
          plan, status, approved: status === "AUTHORIZED", active: status === "AUTHORIZED",
        });
      }
    }
    if (subId) {
      const { ok, data } = await getSunizeSubscription(subId);
      if (ok && data && typeof data?.status === "string") {
        const status = String(data.status);
        return NextResponse.json({
          verified: true, gateway: "sunize", kind: "subscription",
          plan, status, approved: status === "ACTIVE", active: status === "ACTIVE",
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
      plan: found.plan ?? plan,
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

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[app/api/sunize/status/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível verificar o pagamento agora." }, { status: 500 });
  }
}

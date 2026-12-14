// GET /api/cakto/status?order_id=... | ?callback=... | ?plan=...
// Confere se um pagamento Cakto foi CONFIRMADO. Fonte de verdade, nesta
// ordem:
//   1. API da Cakto (quando as credenciais estão configuradas): consulta
//      o pedido e vale o status dela.
//   2. Tabela `payments` (Supabase): um registro gravado pelo webhook
//      VERIFICADO, com status "paid" e a mesma referência externa ou o
//      mesmo id de pedido.
// O redirecionamento do navegador, sozinho, NUNCA ativa plano nenhum:
// sem confirmação no webhook ou na API, a resposta é verified:false.
//   - Pagamento único: aprovado quando status === "paid"
//   - Assinatura: ativa quando há purchase_approved/subscription_renewed
//     com status === "paid" para aquele plano.
import { NextResponse } from "next/server";
import { getCaktoOrder, hasCaktoApiCredentials } from "../../../../lib/cakto";
import { findConfirmedCaktoPayment } from "../../../../lib/supabase-server";

import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

async function getInner(req: Request) {
  if (rateLimited(`status:${clientIp(req)}`, 30, 60 * 1000)) {
    return NextResponse.json({ verified: false, error: "Muitas consultas em pouco tempo. Aguarde um instante." }, { status: 429 });
  }
  const url = new URL(req.url);
  const orderId = url.searchParams.get("order_id") ?? url.searchParams.get("orderId") ?? url.searchParams.get("id") ?? "";
  const callback = url.searchParams.get("callback") ?? url.searchParams.get("ref") ?? "";
  const plan = url.searchParams.get("plan") ?? "";

  if (!orderId && !callback) {
    return NextResponse.json({ verified: false, error: "Informe order_id ou callback (referência da compra)." }, { status: 400 });
  }

  // 1) Conferência direta na API da Cakto, quando possível.
  if (orderId && hasCaktoApiCredentials()) {
    const { ok, data } = await getCaktoOrder(orderId);
    if (ok && data && typeof data?.status === "string") {
      const status = String(data.status);
      return NextResponse.json({
        verified: true, gateway: "cakto", kind: plan === "vitalicio" ? "one_time" : "subscription",
        plan, status, approved: status === "paid", active: status === "paid",
      });
    }
  }

  // 2) Registro confirmado pelo webhook verificado (tabela payments).
  const found = await findConfirmedCaktoPayment({ externalReference: callback || null, orderId: orderId || null, plan: plan || null });
  if (found.found) {
    return NextResponse.json({
      verified: true, gateway: "cakto", source: "webhook",
      kind: plan === "vitalicio" ? "one_time" : "subscription",
      plan: found.plan ?? plan,
      status: found.status, approved: true, active: true,
    });
  }

  return NextResponse.json({
    verified: false, gateway: "cakto",
    error: hasCaktoApiCredentials()
      ? "Pagamento não encontrado/confimado na Cakto ainda."
      : "Pagamento ainda não confirmado pelo webhook da Cakto (verifique se o webhook está configurado no painel).",
  }, { status: 404 });
}

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[app/api/cakto/status/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível verificar o pagamento agora." }, { status: 500 });
  }
}

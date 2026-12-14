// GET /api/mercadopago/status?payment_id=... | ?preapproval_id=...
// Confere o pagamento/assinatura DIRETO na API do Mercado Pago (com o token
// do servidor). É a fonte de verdade usada pelas telas de retorno:
// o redirecionamento do navegador, sozinho, NÃO ativa plano nenhum.
//  - Pagamento único: aprovado quando status === "approved"
//  - Assinatura: ativa quando status === "authorized"
import { NextResponse } from "next/server";
import { getPayment, getPreapproval, isMercadoPagoConfigured } from "../../../../lib/mercadopago";

import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

async function getInner(req: Request) {
  if (rateLimited(`status:${clientIp(req)}`, 30, 60 * 1000)) {
    return NextResponse.json({ verified: false, error: "Muitas consultas em pouco tempo. Aguarde um instante." }, { status: 429 });
  }
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ verified: false, error: "Mercado Pago não configurado no servidor." }, { status: 503 });
  }
  const url = new URL(req.url);
  const paymentId = url.searchParams.get("payment_id") ?? url.searchParams.get("collection_id") ?? "";
  const preapprovalId = url.searchParams.get("preapproval_id") ?? "";
  const plan = url.searchParams.get("plan") ?? "";

  if (preapprovalId) {
    const { ok, data } = await getPreapproval(preapprovalId);
    if (!ok) return NextResponse.json({ verified: false, error: "Não foi possível conferir a assinatura no Mercado Pago." }, { status: 502 });
    const status = String(data?.status ?? "");
    // Resposta mínima (rota pública): sem e-mail, valor nem datas.
    return NextResponse.json({
      verified: true, kind: "subscription", plan,
      status, active: status === "authorized",
    });
  }
  if (paymentId) {
    const { ok, data } = await getPayment(paymentId);
    if (!ok) return NextResponse.json({ verified: false, error: "Não foi possível conferir o pagamento no Mercado Pago." }, { status: 502 });
    const status = String(data?.status ?? "");
    return NextResponse.json({
      verified: true, kind: "one_time", plan,
      status, approved: status === "approved",
    });
  }
  return NextResponse.json({ verified: false, error: "Informe payment_id ou preapproval_id." }, { status: 400 });
}

// Erro inesperado vira JSON 500 (nunca página HTML de erro do Next).
export async function GET(req: Request) {
  try { return await getInner(req); }
  catch (e) {
    console.error("[app/api/mercadopago/status/route.ts] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível verificar o pagamento agora." }, { status: 500 });
  }
}

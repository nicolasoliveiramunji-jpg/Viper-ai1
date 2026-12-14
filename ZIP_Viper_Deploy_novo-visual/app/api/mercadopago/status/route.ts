// GET /api/mercadopago/status?payment_id=... | ?preapproval_id=...
// Confere o pagamento/assinatura DIRETO na API do Mercado Pago (com o token
// do servidor). É a fonte de verdade usada pelas telas de retorno:
// o redirecionamento do navegador, sozinho, NÃO ativa plano nenhum.
//  - Pagamento único: aprovado quando status === "approved"
//  - Assinatura: ativa quando status === "authorized"
import { NextResponse } from "next/server";
import { getPayment, getPreapproval, isMercadoPagoConfigured } from "../../../../lib/mercadopago";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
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
    return NextResponse.json({
      verified: true, kind: "subscription", plan, preapproval_id: preapprovalId,
      status, active: status === "authorized",
      next_payment_date: data?.auto_recurring?.next_payment_date ?? data?.next_payment_date ?? null,
      // payer_email NÃO é devolvido (auditoria 2026-12-14, M1): rota
      // pública de status não vaza o e-mail de quem pagou.
    });
  }
  if (paymentId) {
    const { ok, data } = await getPayment(paymentId);
    if (!ok) return NextResponse.json({ verified: false, error: "Não foi possível conferir o pagamento no Mercado Pago." }, { status: 502 });
    const status = String(data?.status ?? "");
    return NextResponse.json({
      verified: true, kind: "one_time", plan, payment_id: paymentId,
      status, approved: status === "approved",
      payment_method: data?.payment_method_id ?? data?.payment_type_id ?? null,
      amount: data?.transaction_amount ?? null,
    });
  }
  return NextResponse.json({ verified: false, error: "Informe payment_id ou preapproval_id." }, { status: 400 });
}

// POST /api/mercadopago/cancel
// Cancela uma assinatura (preapproval) no Mercado Pago.
// Corpo: { preapproval_id: string }
import { NextResponse } from "next/server";
import { cancelPreapproval, isMercadoPagoConfigured, mpErrorMessage } from "../../../../lib/mercadopago";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!isMercadoPagoConfigured()) return NextResponse.json({ error: "Mercado Pago não configurado no servidor." }, { status: 503 });
  let body: { preapproval_id?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const id = (body.preapproval_id ?? "").trim();
  if (!id) return NextResponse.json({ error: "Informe o preapproval_id." }, { status: 400 });
  const { ok, status, data } = await cancelPreapproval(id);
  if (!ok) return NextResponse.json({ error: mpErrorMessage(data, "O Mercado Pago recusou cancelar a assinatura.") }, { status: status === 503 ? 503 : 502 });
  return NextResponse.json({ cancelled: true, status: data?.status ?? "cancelled" });
}

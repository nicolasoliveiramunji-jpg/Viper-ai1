// POST /api/sunize/cancel
// Cancela uma assinatura Sunize na API v2 (POST
// /v2/subscriptions/:id/cancel). Interrompe as próximas cobranças; o
// comprador mantém o acesso até o fim do ciclo já pago. Sem as
// credenciais da API v2 (SUNIZE_API_KEY + SUNIZE_API_SECRET),
// devolve 503 — o cancelamento, então, é feito pela titular no
// painel da Sunize (Vendas > Gestão de assinaturas), e o webhook
// SUBSCRIPTION_CANCELED atualiza o status no site.
import { NextResponse } from "next/server";
import { cancelSunizeSubscription } from "../../../../lib/sunize";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: { subscription_id?: string; subscriptionId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const subscriptionId = body.subscription_id ?? body.subscriptionId ?? "";
  if (!subscriptionId) return NextResponse.json({ error: "Informe subscription_id." }, { status: 400 });
  const { ok, status, data } = await cancelSunizeSubscription(subscriptionId);
  if (!ok) {
    return NextResponse.json({ error: (data as any)?.message ?? "Não foi possível cancelar na Sunize." }, { status: status === 503 ? 503 : 502 });
  }
  return NextResponse.json({ ok: true, gateway: "sunize", subscription_id: subscriptionId, status: (data as any)?.status ?? "CANCELED" });
}

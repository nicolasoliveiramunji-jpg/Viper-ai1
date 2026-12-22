// POST /api/pix/status — a tela da AURORA APP pergunta "já caiu?".
// Segurança: exige login, busca o pagamento DIRETO na API do Mercado
// Pago com a chave do servidor e só responde/ativa se o metadata
// user_id for o da própria sessão (saber o id de um Pix alheio não
// revela nem ativa nada). A ativação é a mesma do webhook
// (lib/pix-server, idempotente): quem chegar primeiro ativa.
import { NextResponse } from "next/server";
import { getPayment, isMercadoPagoConfigured } from "../../../../lib/mercadopago";
import { requireLoggedUser } from "../../../../lib/server-auth";
import { syncPixPayment } from "../../../../lib/pix-server";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requireLoggedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (rateLimited(`pix-status:user:${auth.user.uid}`, 120, 60 * 1000) ||
      rateLimited(`pix-status:ip:${clientIp(req)}`, 240, 60 * 1000)) {
    return NextResponse.json({ error: "Muitas consultas em pouco tempo. Aguarde um instante." }, { status: 429 });
  }
  let body: { paymentId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const paymentId = typeof body.paymentId === "string" ? body.paymentId.trim() : "";
  if (!/^\d{1,32}$/.test(paymentId)) {
    return NextResponse.json({ error: "Pagamento inválido." }, { status: 400 });
  }
  if (!isMercadoPagoConfigured()) {
    return NextResponse.json({ configured: false, error: "Pix ainda não ligado no servidor." }, { status: 503 });
  }
  const { ok, data } = await getPayment(paymentId);
  if (!ok) {
    return NextResponse.json({ error: "Não foi possível conferir o Pix no Mercado Pago." }, { status: 502 });
  }
  // Dono do Pix = metadata gravado pelo servidor na criação.
  if (String(data?.metadata?.user_id ?? "") !== auth.user.uid) {
    return NextResponse.json({ error: "Pagamento não encontrado para a sua conta." }, { status: 404 });
  }
  const synced = await syncPixPayment(data);
  if (synced.error && synced.status === "approved") {
    // Aprovado mas ativação falhou: a tela continua consultando e o
    // webhook também tenta — sem fingir que ativou.
    return NextResponse.json(
      { status: synced.status, planId: synced.planId, approved: true, activated: false, error: "Pix aprovado, ativando seu plano…" },
      { status: 503 },
    );
  }
  return NextResponse.json({
    status: synced.status,
    planId: synced.planId,
    approved: synced.status === "approved",
    activated: synced.activated || synced.duplicate,
  });
}

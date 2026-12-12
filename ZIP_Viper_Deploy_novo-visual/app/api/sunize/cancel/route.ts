// POST /api/sunize/cancel
// Cancela uma assinatura Sunize na API v2 (POST
// /v2/subscriptions/:id/cancel). Interrompe as próximas cobranças; o
// comprador mantém o acesso até o fim do ciclo já pago. Sem as
// credenciais da API v2 (SUNIZE_API_KEY + SUNIZE_API_SECRET),
// devolve 503 — o cancelamento, então, é feito pela titular no
// painel da Sunize (Vendas > Gestão de assinaturas), e o webhook
// SUBSCRIPTION_CANCELED atualiza o status no site.
// SEGURANÇA: rota autenticada — exige Bearer token válido E prova de
// que a assinatura é de quem chama: a tabela `payments` (gravada pelo
// webhook Sunize verificado) liga sunize_subscription_id ao
// payer_email; só cancela quando o payer_email bate com o e-mail da
// sessão. Sem registro ligando a assinatura à sessão, só o dono
// (profiles.role = 'owner') pode cancelar. Sem token, 401;
// assinatura de outra conta, 403.
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { cancelSunizeSubscription } from "../../../../lib/sunize";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

export async function POST(req: Request) {
  // (a) Autenticação: Bearer token validado no Supabase (chave anon) —
  // mesmo padrão de /api/groups/save e /api/sites/publish.
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Faça login para cancelar a assinatura." }, { status: 401 });
  }
  const anon = getSupabase();
  if (!anon) {
    return NextResponse.json({ error: "Supabase não configurado no servidor." }, { status: 503 });
  }
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  const email = userData?.user?.email ?? null;
  if (userError || !uid) {
    return NextResponse.json({ error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });
  }

  let body: { subscription_id?: string; subscriptionId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const subscriptionId = body.subscription_id ?? body.subscriptionId ?? "";
  if (!subscriptionId) return NextResponse.json({ error: "Informe subscription_id." }, { status: 400 });

  const sb = getServiceSupabase();
  if (!sb) {
    return NextResponse.json({ error: "Supabase não configurado no servidor." }, { status: 503 });
  }

  // (b) Dono da assinatura: a tabela `payments` liga
  // sunize_subscription_id ao payer_email (webhook Sunize verificado,
  // lib/supabase-server.ts → recordSunizePayment). Qualquer status vale
  // como prova de vínculo (um registro "cancelled" continua sendo da
  // mesma pessoa); o que importa é o e-mail do pagador.
  const { data: payment } = await sb
    .from("payments")
    .select("payer_email")
    .eq("gateway", "sunize")
    .eq("sunize_subscription_id", subscriptionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const payerEmail =
    typeof (payment as any)?.payer_email === "string" ? (payment as any).payer_email : null;
  const isOwn = !!email && !!payerEmail && payerEmail.toLowerCase() === email.toLowerCase();
  if (!isOwn) {
    // Sem registro ligando a assinatura ao e-mail da sessão (sem
    // registro nenhum, ou payer_email nulo/divergente), só o dono pode
    // cancelar — ex.: compra feita com outro e-mail. Negar é o seguro:
    // um estranho com um id sub_... não cancela a assinatura de outro.
    const { data: profile } = await sb.from("profiles").select("role").eq("id", uid).single();
    if ((profile as any)?.role !== "owner") {
      return NextResponse.json({ error: "Essa assinatura não pertence à sua conta." }, { status: 403 });
    }
  }

  const { ok, status, data } = await cancelSunizeSubscription(subscriptionId);
  if (!ok) {
    return NextResponse.json({ error: (data as any)?.message ?? "Não foi possível cancelar na Sunize." }, { status: status === 503 ? 503 : 502 });
  }
  return NextResponse.json({ ok: true, gateway: "sunize", subscription_id: subscriptionId, status: (data as any)?.status ?? "CANCELED" });
}

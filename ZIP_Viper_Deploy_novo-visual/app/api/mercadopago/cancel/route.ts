// POST /api/mercadopago/cancel
// Cancela uma assinatura (preapproval) no Mercado Pago.
// Corpo: { preapproval_id: string }
// SEGURANÇA (auditoria 2026-12-14, A1/F-03): rota autenticada, mesmo
// padrão de /api/sunize/cancel — exige Bearer válido E prova de que a
// assinatura é de quem chama: a tabela `payments` (gravada pelo webhook
// verificado) liga mp_preapproval_id ao payer_email; só cancela quando
// o payer_email bate com o e-mail da sessão. Sem registro ligando a
// assinatura à sessão, só o dono (profiles.role = 'owner') pode
// cancelar. Sem token, 401; assinatura de outra conta, 403.
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { cancelPreapproval, isMercadoPagoConfigured, mpErrorMessage } from "../../../../lib/mercadopago";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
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

  if (!isMercadoPagoConfigured()) return NextResponse.json({ error: "Mercado Pago não configurado no servidor." }, { status: 503 });
  let body: { preapproval_id?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Corpo inválido." }, { status: 400 }); }
  const id = (body.preapproval_id ?? "").trim();
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return NextResponse.json({ error: "Informe o preapproval_id." }, { status: 400 });

  const sb = getServiceSupabase();
  if (!sb) {
    return NextResponse.json({ error: "Supabase não configurado no servidor." }, { status: 503 });
  }
  const { data: payment } = await sb
    .from("payments")
    .select("payer_email,user_id")
    .eq("gateway", "mercadopago")
    .eq("mp_preapproval_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const payerEmail =
    typeof (payment as any)?.payer_email === "string" ? (payment as any).payer_email : null;
  const isOwn =
    (!!email && !!payerEmail && payerEmail.toLowerCase() === email.toLowerCase()) ||
    (payment as any)?.user_id === uid;
  if (!isOwn) {
    const { data: profile } = await sb.from("profiles").select("role").eq("id", uid).single();
    if ((profile as any)?.role !== "owner") {
      return NextResponse.json({ error: "Essa assinatura não pertence à sua conta." }, { status: 403 });
    }
  }

  const { ok, status, data } = await cancelPreapproval(id);
  if (!ok) return NextResponse.json({ error: mpErrorMessage(data, "O Mercado Pago recusou cancelar a assinatura.") }, { status: status === 503 ? 503 : 502 });
  return NextResponse.json({ cancelled: true, status: data?.status ?? "cancelled" });
}

// POST /api/plan/activate
// Sincroniza o plano confirmado no gateway com o perfil do PRÓPRIO
// usuário logado. Chamado pelo retorno do pagamento (PaymentReturn) e
// pela verificação em Configurações, DEPOIS que o gateway confirma o
// pagamento no navegador.
//
// Segurança: o plano só é gravado depois de re-conferido NO SERVIDOR
// (API do gateway ou tabela `payments` gravada pelo webhook verificado).
// A resposta do navegador, sozinha, nunca ativa nada. O usuário só
// ativa o PRÓPRIO plano (id/e-mail vindos do token da sessão) e só com
// pagamento confirmado. A gravação usa activatePlanForPayer() — o mesmo
// caminho do webhook. Se o pagamento ainda não estiver confirmado, o
// webhook ativa quando a confirmação chegar.
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import { getServiceSupabase, findConfirmedCaktoPayment, findConfirmedSunizePayment } from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import { getSunizeSubscription, getSunizeTransaction, hasSunizeApiCredentials } from "../../../../lib/sunize";
import { isPlanId } from "../../../../lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) return NextResponse.json({ ok: false, error: "Faça login para ativar o plano." }, { status: 401 });
    const anon = getSupabase();
    if (!anon) return NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });
    const { data, error } = await anon.auth.getUser(token);
    if (error || !data?.user) return NextResponse.json({ ok: false, error: "Sessão inválida ou expirada. Faça login de novo." }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const plan = body?.plan;
    if (!isPlanId(plan)) return NextResponse.json({ ok: false, error: "Plano inválido." }, { status: 400 });
    const gateway = body?.gateway;
    if (gateway !== "sunize" && gateway !== "cakto" && gateway !== "mercadopago") {
      return NextResponse.json({ ok: false, error: "Gateway inválido." }, { status: 400 });
    }

    // Re-confere o pagamento no servidor, antes de gravar qualquer coisa.
    let verified = false;
    if (gateway === "sunize") {
      const txnId = typeof body?.transactionId === "string" ? body.transactionId : "";
      const subId = typeof body?.subscriptionId === "string" ? body.subscriptionId : "";
      const callback = typeof body?.callback === "string" ? body.callback : typeof body?.orderId === "string" ? body.orderId : "";
      if (hasSunizeApiCredentials()) {
        if (txnId) {
          const { ok, data: txn } = await getSunizeTransaction(txnId);
          if (ok && String((txn as any)?.status ?? "") === "AUTHORIZED") verified = true;
        }
        if (!verified && subId) {
          const { ok, data: sub } = await getSunizeSubscription(subId);
          if (ok && String((sub as any)?.status ?? "") === "ACTIVE") verified = true;
        }
      }
      if (!verified) {
        const found = await findConfirmedSunizePayment({
          externalReference: callback || null,
          transactionId: txnId || null,
          subscriptionId: subId || null,
          plan,
        });
        verified = found.found;
      }
    } else if (gateway === "cakto") {
      const found = await findConfirmedCaktoPayment({
        externalReference: typeof body?.callback === "string" ? body.callback : null,
        orderId: typeof body?.orderId === "string" ? body.orderId : null,
        plan,
      });
      verified = found.found;
    } else {
      // Mercado Pago: pagamento confirmado gravado pelo webhook verificado.
      const ref = typeof body?.preapprovalId === "string" && body.preapprovalId
        ? body.preapprovalId
        : typeof body?.paymentId === "string" ? body.paymentId
        : typeof body?.orderId === "string" ? body.orderId : "";
      if (ref) {
        const sb = getServiceSupabase();
        if (sb) {
          const { data: rows } = await sb
            .from("payments")
            .select("id")
            .eq("gateway", "mercadopago")
            .in("status", ["approved", "authorized", "paid"])
            .or(`mp_preapproval_id.eq.${ref},mp_payment_id.eq.${ref}`)
            .limit(1);
          verified = (rows?.length ?? 0) > 0;
        }
      }
    }

    if (!verified) {
      return NextResponse.json(
        { ok: false, error: "Pagamento ainda não confirmado no servidor. Aguarde a confirmação do gateway — o webhook ativa o plano automaticamente quando ela chegar." },
        { status: 409 }
      );
    }

    const activated = await activatePlanForPayer(data.user.email ?? null, plan);
    if (!activated.ok) {
      return NextResponse.json({ ok: false, error: "Não foi possível ativar o plano: " + (activated.reason ?? "erro interno") }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[plan/activate] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao ativar o plano." }, { status: 500 });
  }
}

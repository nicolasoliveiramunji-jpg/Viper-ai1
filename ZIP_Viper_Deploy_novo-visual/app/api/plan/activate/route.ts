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
import { getSunizeSubscription, getSunizeTransaction, hasSunizeApiCredentials, planFromSunizeData } from "../../../../lib/sunize";
import { isPlanId } from "../../../../lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Busca um pagamento Kiwify já confirmado na tabela `payments`
// (gravado pelo webhook verificado): pedido pago + plano igual ao
// pedido. Não há rota /api/kiwify/status — esta é a conferência.
// No nível do módulo: a declaração dentro do POST quebra o tsc (TS1252).
async function findConfirmedKiwifyPayment(opts: { orderId?: string | null; externalReference?: string | null; plan?: string | null }): Promise<boolean> {
  const sb = getServiceSupabase();
  if (!sb) return false;
  let q = sb.from("payments").select("id").eq("gateway", "kiwify").in("status", ["paid", "approved"]).order("created_at", { ascending: false }).limit(1);
  if (opts.orderId) q = q.filter("raw->>order_id", "eq", opts.orderId);
  else if (opts.externalReference) q = q.eq("external_reference", opts.externalReference);
  else return false;
  if (opts.plan) q = q.eq("plan", opts.plan);
  const { data, error } = await q;
  if (error || !data || data.length === 0) return false;
  return true;
}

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
    if (gateway !== "sunize" && gateway !== "cakto" && gateway !== "mercadopago" && gateway !== "kiwify") {
      return NextResponse.json({ ok: false, error: "Gateway inválido." }, { status: 400 });
    }

    // Re-confere o pagamento no servidor, antes de gravar qualquer coisa.
    let verified = false;
    if (gateway === "sunize") {
      const txnId = typeof body?.transactionId === "string" ? body.transactionId : "";
      const subId = typeof body?.subscriptionId === "string" ? body.subscriptionId : "";
      const callback = typeof body?.callback === "string" ? body.callback : typeof body?.orderId === "string" ? body.orderId : "";
      if (hasSunizeApiCredentials()) {
        // O status sozinho NÃO prova o plano: um comprador Mensal poderia
        // pedir Vitalício com a transação dele. O plano é derivado do
        // payload da API (produto/oferta/valor) e tem que ser igual ao
        // pedido; sem produto/valor no payload, cai para a consulta na
        // tabela `payments` (que já filtra por plano).
        if (txnId) {
          const { ok, data: txn } = await getSunizeTransaction(txnId);
          if (ok && txn) {
            const txnStatus = typeof txn.status === "string" ? txn.status : "";
            if (txnStatus === "AUTHORIZED") {
              const apiPlan = planFromSunizeData(txn);
              if (apiPlan) {
                if (apiPlan === plan) verified = true;
                else return NextResponse.json({ ok: false, error: "O pagamento confirmado na Sunize é de outro plano." }, { status: 409 });
              }
            } else {
              console.warn("[plan/activate] Sunize: status inesperado/ausente na transação", { transactionId: txnId, status: txnStatus || null });
            }
          }
        }
        if (!verified && subId) {
          const { ok, data: sub } = await getSunizeSubscription(subId);
          if (ok && sub) {
            const subStatus = typeof sub.status === "string" ? sub.status : "";
            if (subStatus === "ACTIVE") {
              const apiPlan = planFromSunizeData(sub);
              if (apiPlan) {
                if (apiPlan === plan) verified = true;
                else return NextResponse.json({ ok: false, error: "O pagamento confirmado na Sunize é de outro plano." }, { status: 409 });
              }
            } else {
              console.warn("[plan/activate] Sunize: status inesperado/ausente na assinatura", { subscriptionId: subId, status: subStatus || null });
            }
          }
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
    } else if (gateway === "kiwify") {
      // Kiwify: pagamento confirmado gravado pelo webhook verificado.
      const orderId = typeof body?.orderId === "string" ? body.orderId : typeof body?.order_id === "string" ? body.order_id : "";
      const callback = typeof body?.callback === "string" ? body.callback : "";
      verified = await findConfirmedKiwifyPayment({ orderId: orderId || null, externalReference: callback || null, plan });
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
            .eq("plan", plan)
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

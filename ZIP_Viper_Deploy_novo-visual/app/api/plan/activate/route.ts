// POST /api/plan/activate
// Sincroniza o plano confirmado no gateway com o perfil do PRÓPRIO
// usuário logado. Chamado pelo retorno do pagamento (PaymentReturn) e
// pela verificação em Configurações, DEPOIS que o gateway confirma o
// pagamento no navegador.
//
// Segurança (auditoria 2026-12-14, C1/C2 — endurecido):
//  - o plano só é gravado depois de re-conferido NO SERVIDOR (API do
//    gateway ou tabela `payments` gravada pelo webhook verificado);
//  - o pagamento é AMARRADO ao pagador: o payer_email gravado pelo
//    webhook (ou o e-mail do cliente na API da Sunize) tem que ser o
//    e-mail da sessão — saber o id de um pagamento alheio não ativa
//    nada na própria conta;
//  - referências são validadas por formato e buscadas com .eq()
//    separados (nada de interpolar input no .or() do PostgREST);
//  - pagamento consumido: na ativação, payments.user_id recebe o uid;
//    reuso por OUTRO uid é recusado e reuso pelo mesmo uid vira no-op
//    (não estende o plano de novo a cada clique em "verificar").
// A resposta do navegador, sozinha, nunca ativa nada. A gravação usa
// activatePlanForPayer() — o mesmo caminho do webhook. Se o pagamento
// ainda não estiver confirmado, o webhook ativa quando a confirmação
// chegar.
import { NextResponse } from "next/server";
import { getSupabase } from "../../../../lib/supabase";
import {
  getServiceSupabase,
  findConfirmedCaktoPayment,
  findConfirmedSunizePayment,
  type ConfirmedPayment,
} from "../../../../lib/supabase-server";
import { activatePlanForPayer } from "../../../../lib/admin-server";
import { getSunizeSubscription, getSunizeTransaction, hasSunizeApiCredentials, planFromSunizeData } from "../../../../lib/sunize";
import { isPlanId } from "../../../../lib/validation";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Formato aceito de referência/id de gateway (callback tem ":"). */
const REF_RE = /^[A-Za-z0-9_:.\-]{1,128}$/;
const cleanRef = (v: unknown): string => {
  const s = typeof v === "string" ? v.trim() : "";
  return REF_RE.test(s) ? s : "";
};

const sameEmail = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** E-mail do cliente num payload da API da Sunize (campos defensivos). */
function sunizeCustomerEmail(data: any): string | null {
  const candidates = [
    data?.customer?.email,
    data?.Customer?.email,
    data?.payer_email,
    data?.payer?.email,
    data?.email,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.includes("@")) return c;
  }
  return null;
}

// Busca um pagamento Kiwify já confirmado na tabela `payments`
// (gravado pelo webhook verificado): pedido pago + plano igual ao
// pedido. Não há rota /api/kiwify/status — esta é a conferência.
async function findConfirmedKiwifyPayment(opts: {
  orderId?: string | null;
  externalReference?: string | null;
  plan?: string | null;
}): Promise<ConfirmedPayment> {
  const sb = getServiceSupabase();
  if (!sb) return { found: false };
  let q = sb
    .from("payments")
    .select("id,plan,status,payer_email,user_id,external_reference")
    .eq("gateway", "kiwify")
    .in("status", ["paid", "approved"])
    .order("created_at", { ascending: false })
    .limit(1);
  if (opts.orderId) q = q.filter("raw->>order_id", "eq", opts.orderId);
  else if (opts.externalReference) q = q.eq("external_reference", opts.externalReference);
  else return { found: false };
  if (opts.plan) q = q.eq("plan", opts.plan);
  const { data, error } = await q;
  if (error || !data || data.length === 0) return { found: false };
  const row = data[0] as any;
  return {
    found: true,
    id: row.id ?? undefined,
    status: String(row.status),
    plan: String(row.plan),
    payerEmail: row.payer_email ?? null,
    userId: row.user_id ?? null,
  };
}

// Mercado Pago: duas consultas .eq() separadas (preapproval OU payment)
// — nunca .or() com input interpolado (injeção de filtro PostgREST).
async function findConfirmedMpPayment(ref: string, plan: string): Promise<ConfirmedPayment> {
  const sb = getServiceSupabase();
  if (!sb || !ref) return { found: false };
  for (const column of ["mp_preapproval_id", "mp_payment_id"] as const) {
    const { data, error } = await sb
      .from("payments")
      .select("id,plan,status,payer_email,user_id")
      .eq("gateway", "mercadopago")
      .eq("plan", plan)
      .in("status", ["approved", "authorized", "paid"])
      .eq(column, ref)
      .order("created_at", { ascending: false })
      .limit(1);
    if (!error && data && data.length > 0) {
      const row = data[0] as any;
      return {
        found: true,
        id: row.id ?? undefined,
        status: String(row.status),
        plan: String(row.plan),
        payerEmail: row.payer_email ?? null,
        userId: row.user_id ?? null,
      };
    }
  }
  return { found: false };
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
    const uid = data.user.id;
    const sessionEmail = data.user.email ?? null;
    if (!sessionEmail) {
      return NextResponse.json({ ok: false, error: "Sua conta não tem e-mail para vincular o pagamento. Fale com o dono da AURORA AI." }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const plan = body?.plan;
    if (!isPlanId(plan)) return NextResponse.json({ ok: false, error: "Plano inválido." }, { status: 400 });
    const gateway = body?.gateway;
    if (gateway !== "sunize" && gateway !== "cakto" && gateway !== "mercadopago" && gateway !== "kiwify") {
      return NextResponse.json({ ok: false, error: "Gateway inválido." }, { status: 400 });
    }

    // Re-confere o pagamento no servidor, antes de gravar qualquer coisa.
    // `payment` = linha confirmada em `payments` (quando existe);
    // `apiPayerEmail` = e-mail do cliente vindo da API do gateway.
    let payment: ConfirmedPayment = { found: false };
    let apiVerified = false;
    let apiPayerEmail: string | null = null;

    if (gateway === "sunize") {
      const txnId = cleanRef(body?.transactionId);
      const subId = cleanRef(body?.subscriptionId);
      const callback = cleanRef(body?.callback) || cleanRef(body?.orderId);
      if (hasSunizeApiCredentials()) {
        // O status sozinho NÃO prova o plano: um comprador Mensal poderia
        // pedir Vitalício com a transação dele. O plano é derivado do
        // payload da API (produto/oferta/valor) e tem que ser igual ao
        // pedido; sem produto/valor no payload, cai para a consulta na
        // tabela `payments` (que já filtra por plano). O e-mail do
        // cliente no payload também é conferido com o da sessão.
        if (txnId) {
          const { ok, data: txn } = await getSunizeTransaction(txnId);
          if (ok && txn) {
            const txnStatus = typeof txn.status === "string" ? txn.status : "";
            if (txnStatus === "AUTHORIZED") {
              const apiPlan = planFromSunizeData(txn);
              if (apiPlan) {
                if (apiPlan === plan) {
                  apiVerified = true;
                  apiPayerEmail = sunizeCustomerEmail(txn);
                } else return NextResponse.json({ ok: false, error: "O pagamento confirmado na Sunize é de outro plano." }, { status: 409 });
              }
            } else {
              console.warn("[plan/activate] Sunize: status inesperado/ausente na transação", { transactionId: txnId, status: txnStatus || null });
            }
          }
        }
        if (!apiVerified && subId) {
          const { ok, data: sub } = await getSunizeSubscription(subId);
          if (ok && sub) {
            const subStatus = typeof sub.status === "string" ? sub.status : "";
            if (subStatus === "ACTIVE") {
              const apiPlan = planFromSunizeData(sub);
              if (apiPlan) {
                if (apiPlan === plan) {
                  apiVerified = true;
                  apiPayerEmail = sunizeCustomerEmail(sub);
                } else return NextResponse.json({ ok: false, error: "O pagamento confirmado na Sunize é de outro plano." }, { status: 409 });
              }
            } else {
              console.warn("[plan/activate] Sunize: status inesperado/ausente na assinatura", { subscriptionId: subId, status: subStatus || null });
            }
          }
        }
      }
      // A linha do webhook (quando já chegou) é a fonte do vínculo e do
      // consumo — busca sempre, mesmo com a API tendo confirmado.
      payment = await findConfirmedSunizePayment({
        externalReference: callback || null,
        transactionId: txnId || null,
        subscriptionId: subId || null,
        plan,
      });
    } else if (gateway === "kiwify") {
      const orderId = cleanRef(body?.orderId) || cleanRef(body?.order_id);
      const callback = cleanRef(body?.callback);
      payment = await findConfirmedKiwifyPayment({ orderId: orderId || null, externalReference: callback || null, plan });
    } else if (gateway === "cakto") {
      payment = await findConfirmedCaktoPayment({
        externalReference: cleanRef(body?.callback) || null,
        orderId: cleanRef(body?.orderId) || null,
        plan,
      });
    } else {
      const ref = cleanRef(body?.preapprovalId) || cleanRef(body?.paymentId) || cleanRef(body?.orderId);
      payment = await findConfirmedMpPayment(ref, plan);
    }

    if (!payment.found && !apiVerified) {
      return NextResponse.json(
        { ok: false, error: "Pagamento ainda não confirmado no servidor. Aguarde a confirmação do gateway — o webhook ativa o plano automaticamente quando ela chegar." },
        { status: 409 }
      );
    }

    // VÍNCULO COM O PAGADOR (C2): o e-mail de quem pagou tem que ser o
    // e-mail da sessão. Vale para a linha do webhook e para o payload
    // da API. Sem e-mail de pagador em nenhuma fonte, esta rota não
    // ativa (o webhook, que conhece o pagador, ativa pelo e-mail dele;
    // sem e-mail ele também não conseguiria vincular a conta nenhuma).
    const payerEmail = (payment.found ? payment.payerEmail ?? null : null) ?? apiPayerEmail;
    if (apiPayerEmail && !sameEmail(apiPayerEmail, sessionEmail)) {
      return NextResponse.json(
        { ok: false, error: "O e-mail de quem pagou é diferente do e-mail desta conta. Entre com a conta do e-mail usado no pagamento para ativar o plano." },
        { status: 403 }
      );
    }
    if (payment.found && payment.userId && payment.userId !== uid) {
      return NextResponse.json(
        { ok: false, error: "Este pagamento já foi vinculado a outra conta. Entre com a conta que fez o pagamento ou fale com o dono da AURORA AI." },
        { status: 403 }
      );
    }
    if (payerEmail && !sameEmail(payerEmail, sessionEmail)) {
      return NextResponse.json(
        { ok: false, error: "O e-mail de quem pagou é diferente do e-mail desta conta. Entre com a conta do e-mail usado no pagamento para ativar o plano." },
        { status: 403 }
      );
    }
    if (!payerEmail && !(payment.found && payment.userId === uid)) {
      return NextResponse.json(
        { ok: false, error: "Não conseguimos vincular este pagamento ao e-mail da sua conta. Aguarde a confirmação do gateway (o webhook ativa pelo e-mail do pagador) ou fale com o dono da AURORA AI." },
        { status: 409 }
      );
    }

    // Já consumido por ESTA conta: sincronização repetida é no-op
    // (não reinicia o vencimento a cada verificação).
    if (payment.found && payment.userId === uid) {
      return NextResponse.json({ ok: true, alreadySynced: true });
    }

    const activated = await activatePlanForPayer(sessionEmail, plan);
    if (!activated.ok) {
      return NextResponse.json({ ok: false, error: "Não foi possível ativar o plano: " + (activated.reason ?? "erro interno") }, { status: 500 });
    }

    // Marca o pagamento como consumido por esta conta (user_id), só se
    // ainda estiver livre — corrida com outra conta perde aqui e a
    // ativação dela já foi recusada pelo vínculo de e-mail acima.
    if (payment.found && payment.id) {
      const sb = getServiceSupabase();
      if (sb) {
        const { error: consumeError } = await sb
          .from("payments")
          .update({ user_id: uid })
          .eq("id", payment.id)
          .is("user_id", null);
        if (consumeError) {
          console.error("[plan/activate] não foi possível marcar pagamento como consumido", { message: consumeError.message });
        }
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[plan/activate] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao ativar o plano." }, { status: 500 });
  }
}

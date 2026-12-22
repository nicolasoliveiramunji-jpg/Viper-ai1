// Servidor — Pix da AURORA APP (Mercado Pago). Nunca importar em
// componente cliente: usa service_role (bypassa RLS de propósito, só
// aqui) e é o único caminho que ativa plano por Pix.
//
// Segurança (o banco fica seguro assim):
//  - A chave secreta do Mercado Pago e a service_role vivem SÓ em
//    variáveis de servidor da Vercel (nunca NEXT_PUBLIC, nunca no app).
//  - A tabela `payments` tem RLS: usuário logado só LÊ as próprias
//    linhas (auth.uid() = user_id); escrita é só service_role
//    (supabase/pix.sql). Ninguém insere "pagamento pago" pelo navegador.
//  - A linha do Pix nasce "pending" no servidor ANTES de o QR aparecer
//    na tela, amarrada ao user_id da sessão. Sem gravar, sem QR
//    (fail-closed): não existe Pix órfão pagável sem dono.
//  - Confirmação: webhook assinado (x-signature) OU consulta de status
//    autenticada — nos dois casos o servidor busca o pagamento na API
//    do Mercado Pago e confere plano (metadata gravado pelo servidor),
//    valor exato do plano e user_id. O corpo da notificação e a tela,
//    sozinhos, não provam nada.
//  - Ativação idempotente: a transição pending -> approved é um UPDATE
//    atômico; webhook e polling disputando, só um ativa (o outro vê
//    "duplicate"). Se a ativação falhar, volta para pending e o
//    próximo webhook/consulta tenta de novo.
import { getServiceSupabase } from "./supabase-server";
import { PLANS, type PlanId } from "./plans";
import { computePlanExpiry } from "./plan-expiry";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resumo mínimo gravado em payments.raw (sem dados do pagador além do e-mail). */
function minimalRaw(data: any) {
  return {
    id: data?.id ?? null,
    status: data?.status ?? null,
    status_detail: data?.status_detail ?? null,
    payment_method_id: data?.payment_method_id ?? null,
    transaction_amount: data?.transaction_amount ?? null,
    external_reference: data?.external_reference ?? null,
    metadata: data?.metadata ?? null,
    date_approved: data?.date_approved ?? null,
    date_of_expiration: data?.date_of_expiration ?? null,
  };
}

/** Grava o Pix pendente amarrado ao dono. false = não mostrar o QR. */
export async function recordPendingPix(opts: {
  userId: string;
  planId: PlanId;
  paymentId: string;
  externalReference: string;
  payerEmail: string;
  data: any;
}): Promise<boolean> {
  const sb = getServiceSupabase();
  if (!sb) return false;
  const plan = PLANS.find((p) => p.id === opts.planId)!;
  const { error } = await sb.from("payments").insert({
    user_id: opts.userId,
    plan: plan.id,
    kind: "one_time",
    status: String(opts.data?.status ?? "pending"),
    mp_payment_id: opts.paymentId,
    external_reference: opts.externalReference,
    amount_cents: Math.round(plan.price * 100),
    payment_method: "pix",
    payer_email: opts.payerEmail,
    raw: minimalRaw(opts.data),
    gateway: "mercadopago",
  });
  if (error) {
    console.error("[pix] gravar pendente falhou", { message: error.message });
    return false;
  }
  return true;
}

/**
 * Ativa/renova o plano do user_id (renovação do mesmo plano ainda
 * ativo estende o vencimento, não come os dias restantes; Vitalício
 * não vence). Bloqueado NÃO é desbloqueado por pagamento.
 */
async function activatePlanForUserId(
  sb: NonNullable<ReturnType<typeof getServiceSupabase>>,
  userId: string,
  planId: PlanId,
): Promise<{ ok: boolean; reason?: string }> {
  const { data: current } = await sb
    .from("profiles")
    .select("status, plan, plan_expires_at")
    .eq("id", userId)
    .maybeSingle();
  const blocked = (current as any)?.status === "blocked";
  const now = new Date();
  const currentExpiry = current?.plan_expires_at ? new Date(String(current.plan_expires_at)) : null;
  const samePlanActive =
    current?.plan === planId &&
    planId !== "vitalicio" &&
    currentExpiry !== null &&
    !Number.isNaN(currentExpiry.getTime()) &&
    currentExpiry.getTime() > now.getTime();
  const row: Record<string, unknown> = { id: userId, plan: planId };
  if (samePlanActive) {
    const newExpiry = computePlanExpiry(planId, currentExpiry as Date);
    row.plan_expires_at = newExpiry ? newExpiry.toISOString() : null;
  } else {
    const expiresAt = computePlanExpiry(planId, now);
    row.plan_started_at = now.toISOString();
    row.plan_expires_at = expiresAt ? expiresAt.toISOString() : null;
  }
  if (!current) row.role = "user";
  if (!blocked) row.status = "active";
  const { error } = await sb.from("profiles").upsert(row, { onConflict: "id" });
  if (error) return { ok: false, reason: error.message };
  return blocked ? { ok: true, reason: "blocked-kept" } : { ok: true };
}

export interface PixSyncResult {
  /** status conferido na API do Mercado Pago */
  status: string;
  planId: PlanId | null;
  /** true quando ESTA chamada ativou o plano */
  activated: boolean;
  /** true quando já estava aprovado/ativado antes */
  duplicate: boolean;
  error?: string;
}

/**
 * Sincroniza um pagamento Pix JÁ BUSCADO na API do Mercado Pago pelo
 * servidor (webhook assinado ou rota de status autenticada). Confere
 * metadata (plan + user_id gravados pelo nosso servidor na criação) e
 * o valor exato; divergência = nada ativa.
 */
export async function syncPixPayment(data: any): Promise<PixSyncResult> {
  const status = String(data?.status ?? "unknown");
  const paymentId = data?.id != null ? String(data.id) : "";
  const metaPlan = typeof data?.metadata?.plan === "string" ? data.metadata.plan : "";
  const plan = PLANS.find((p) => p.id === metaPlan) ?? null;
  const userId = typeof data?.metadata?.user_id === "string" ? data.metadata.user_id : "";
  const fail = (error: string): PixSyncResult => ({
    status, planId: plan?.id ?? null, activated: false, duplicate: false, error,
  });
  if (!paymentId || !plan || !UUID_RE.test(userId)) {
    return fail("pagamento Pix sem vínculo válido (metadata)");
  }
  const amountCents =
    typeof data?.transaction_amount === "number" ? Math.round(data.transaction_amount * 100) : null;
  if (amountCents !== Math.round(plan.price * 100)) {
    return fail("valor do Pix diverge do preço do plano");
  }
  const sb = getServiceSupabase();
  if (!sb) return fail("Supabase não configurado no servidor");

  const { data: rows, error: findError } = await sb
    .from("payments")
    .select("id, status, user_id")
    .eq("gateway", "mercadopago")
    .eq("mp_payment_id", paymentId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (findError) return fail("falha ao consultar payments");
  const row = rows && rows.length > 0 ? (rows[0] as any) : null;
  if (row?.user_id && row.user_id !== userId) {
    return fail("pagamento Pix pertence a outra conta");
  }

  if (status !== "approved") {
    // Pendente/cancelado/recusado: só reflete o status na linha do dono.
    if (row && row.status !== "approved" && row.status !== "paid") {
      await sb
        .from("payments")
        .update({ status, raw: minimalRaw(data), updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .neq("status", "approved");
    }
    return { status, planId: plan.id, activated: false, duplicate: false };
  }

  // Aprovado: reivindica a transição de forma atômica (só um ativa).
  let claimedId: string | null = null;
  if (row) {
    if (row.status === "approved" || row.status === "paid") {
      return { status, planId: plan.id, activated: false, duplicate: true };
    }
    const { data: updated, error: updError } = await sb
      .from("payments")
      .update({
        status: "approved",
        user_id: userId,
        amount_cents: amountCents,
        payment_method: "pix",
        payer_email: typeof data?.payer?.email === "string" ? data.payer.email : null,
        raw: minimalRaw(data),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id)
      .neq("status", "approved")
      .neq("status", "paid")
      .select("id");
    if (updError) return fail("falha ao reivindicar pagamento");
    if (!updated || updated.length === 0) {
      return { status, planId: plan.id, activated: false, duplicate: true };
    }
    claimedId = String((updated[0] as any).id);
  } else {
    // Sem linha pendente (não deveria acontecer: o QR só aparece após
    // gravar). Insere já aprovado e ativa — registrado no log.
    console.warn("[pix] aprovado sem linha pendente", { paymentId });
    const { data: inserted, error: insError } = await sb
      .from("payments")
      .insert({
        user_id: userId,
        plan: plan.id,
        kind: "one_time",
        status: "approved",
        mp_payment_id: paymentId,
        external_reference:
          typeof data?.external_reference === "string" ? data.external_reference : null,
        amount_cents: amountCents,
        payment_method: "pix",
        payer_email: typeof data?.payer?.email === "string" ? data.payer.email : null,
        raw: minimalRaw(data),
        gateway: "mercadopago",
      })
      .select("id");
    if (insError || !inserted || inserted.length === 0) {
      return fail("falha ao gravar pagamento aprovado");
    }
    claimedId = String((inserted[0] as any).id);
  }

  const activated = await activatePlanForUserId(sb, userId, plan.id);
  if (!activated.ok) {
    // Desfaz a reivindicação: próximo webhook/consulta tenta de novo.
    await sb
      .from("payments")
      .update({ status: "pending", updated_at: new Date().toISOString() })
      .eq("id", claimedId)
      .eq("status", "approved");
    return fail(`ativação falhou: ${activated.reason ?? "erro"}`);
  }
  return { status, planId: plan.id, activated: true, duplicate: false };
}

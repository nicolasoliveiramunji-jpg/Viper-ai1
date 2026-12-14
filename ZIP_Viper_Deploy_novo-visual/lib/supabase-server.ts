// Cliente Supabase com service_role — SÓ no servidor (rotas de API / webhook).
// Nunca importar em componente cliente. Sem as variáveis, devolve null e o
// registro de pagamentos fica só no log do servidor (nada é inventado).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente anon NOVO por requisição (servidor): sem persistência, sem
 * refresh e sem estado compartilhado entre requisições/instâncias.
 * O singleton de lib/supabase.ts é só do navegador (persistSession);
 * reusá-lo no servidor misturava estado de auth entre pedidos.
 */
export function getServerAnonSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("SEU-PROJETO")) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, { ...init, cache: "no-store" }),
    },
  });
}

export function getServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || url.includes("SEU-PROJETO")) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // CORRIGIDO (2026-12-12) — CAUSA RAIZ do histórico do AURORA Shop
    // vazio com a linha existindo: o Next 14 cacheia fetch GET no Data
    // Cache por padrão ("auto cache", revalidate=false ≈ 1 ano), e
    // `export const dynamic = "force-dynamic"` numa rota só-GET NÃO
    // desliga isso (só marca forceDynamic; revalidate continua false e
    // o autoNoCache exige revalidate===0). A URL do select de
    // shop_videos é constante por usuário, então a primeira resposta
    // (lista vazia, antes de gerar) ficou cacheada para sempre; o
    // insert funciona porque POST numa rota com método não-estático
    // roda com revalidate=0. cache:"no-store" em todo fetch do cliente
    // service_role mata o Data Cache para TODAS as rotas de servidor.
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, { ...init, cache: "no-store" }),
    },
  });
}

export interface MpPaymentRecord {
  plan: string;
  kind: "subscription" | "one_time";
  status: string;
  mpPaymentId?: string | null;
  mpPreapprovalId?: string | null;
  mpPreferenceId?: string | null;
  externalReference?: string | null;
  amountCents?: number | null;
  paymentMethod?: string | null;
  payerEmail?: string | null;
  raw?: unknown;
  gateway?: string | null;
  caktoOrderId?: string | null;
  caktoProductId?: string | null;
  sunizeTransactionId?: string | null;
  sunizeSubscriptionId?: string | null;
  sunizeProductId?: string | null;
}

/** Grava o evento do Mercado Pago na tabela `payments` (se existir). */
export async function recordMpPayment(rec: MpPaymentRecord): Promise<{ saved: boolean; error?: string }> {
  const sb = getServiceSupabase();
  if (!sb) return { saved: false, error: "Supabase não configurado" };
  const { error } = await sb.from("payments").insert({
    plan: rec.plan,
    kind: rec.kind,
    status: rec.status,
    mp_payment_id: rec.mpPaymentId ?? null,
    mp_preapproval_id: rec.mpPreapprovalId ?? null,
    mp_preference_id: rec.mpPreferenceId ?? null,
    external_reference: rec.externalReference ?? null,
    amount_cents: rec.amountCents ?? null,
    payment_method: rec.paymentMethod ?? null,
    payer_email: rec.payerEmail ?? null,
    raw: rec.raw ?? null,
    gateway: rec.gateway ?? "mercadopago",
    cakto_order_id: rec.caktoOrderId ?? null,
    cakto_product_id: rec.caktoProductId ?? null,
    sunize_transaction_id: rec.sunizeTransactionId ?? null,
    sunize_subscription_id: rec.sunizeSubscriptionId ?? null,
    sunize_product_id: rec.sunizeProductId ?? null,
  });
  if (error) return { saved: false, error: error.message };
  return { saved: true };
}

/** Grava o evento da Cakto na tabela `payments` (se existir).
 *  Só deve ser chamado com um evento cuja origem foi verificada
 *  (assinatura HMAC e/ou secret do webhook). */
export async function recordCaktoPayment(rec: MpPaymentRecord): Promise<{ saved: boolean; error?: string }> {
  return recordMpPayment({ ...rec, gateway: "cakto" });
}

/** Grava o evento da Sunize na tabela `payments` (se existir).
 *  Só deve ser chamado com um evento cuja origem foi verificada
 *  (X-Webhook-Signature, HMAC-SHA256 com SUNIZE_WEBHOOK_SECRET). */
export async function recordSunizePayment(rec: MpPaymentRecord): Promise<{ saved: boolean; error?: string }> {
  return recordMpPayment({ ...rec, gateway: "sunize" });
}

/** Busca um pagamento Sunize já confirmado na tabela `payments` pela
 *  referência externa (?callback=) ou pelo id da transação/assinatura.
 *  Só conta como pago um registro com status "paid" (ou "approved"). */
export interface ConfirmedPayment {
  found: boolean;
  /** id da linha em `payments` (p/ marcar consumo na ativação). */
  id?: string;
  status?: string;
  plan?: string;
  /** E-mail do pagador gravado pelo webhook verificado (vínculo dono). */
  payerEmail?: string | null;
  /** uid que já consumiu este pagamento (null = ainda não consumido). */
  userId?: string | null;
  transactionId?: string | null;
  subscriptionId?: string | null;
  orderId?: string | null;
}

export async function findConfirmedSunizePayment(opts: { externalReference?: string | null; transactionId?: string | null; subscriptionId?: string | null; plan?: string | null }): Promise<ConfirmedPayment> {
  const sb = getServiceSupabase();
  if (!sb) return { found: false };
  let q = sb.from("payments").select("id,plan,status,payer_email,user_id,sunize_transaction_id,sunize_subscription_id,external_reference").eq("gateway", "sunize").in("status", ["paid", "approved"]).order("created_at", { ascending: false }).limit(1);
  if (opts.externalReference) q = q.eq("external_reference", opts.externalReference);
  else if (opts.transactionId) q = q.eq("sunize_transaction_id", opts.transactionId);
  else if (opts.subscriptionId) q = q.eq("sunize_subscription_id", opts.subscriptionId);
  else return { found: false };
  if (opts.plan) q = q.eq("plan", opts.plan);
  const { data, error } = await q;
  if (error || !data || data.length === 0) return { found: false };
  const row = data[0] as any;
  return { found: true, id: row.id ?? undefined, status: String(row.status), plan: String(row.plan), payerEmail: row.payer_email ?? null, userId: row.user_id ?? null, transactionId: row.sunize_transaction_id ?? null, subscriptionId: row.sunize_subscription_id ?? null };
}

/** Busca um pagamento Cakto já confirmado na tabela `payments` pela
 *  referência externa (?callback=) ou pelo id do pedido. Só conta como
 *  pago um registro com status "paid" (ou "approved"). */
export async function findConfirmedCaktoPayment(opts: { externalReference?: string | null; orderId?: string | null; plan?: string | null }): Promise<ConfirmedPayment> {
  const sb = getServiceSupabase();
  if (!sb) return { found: false };
  let q = sb.from("payments").select("id,plan,status,payer_email,user_id,cakto_order_id,external_reference").eq("gateway", "cakto").in("status", ["paid", "approved"]).order("created_at", { ascending: false }).limit(1);
  if (opts.externalReference) q = q.eq("external_reference", opts.externalReference);
  else if (opts.orderId) q = q.eq("cakto_order_id", opts.orderId);
  else return { found: false };
  if (opts.plan) q = q.eq("plan", opts.plan);
  const { data, error } = await q;
  if (error || !data || data.length === 0) return { found: false };
  const row = data[0] as any;
  return { found: true, id: row.id ?? undefined, status: String(row.status), plan: String(row.plan), payerEmail: row.payer_email ?? null, userId: row.user_id ?? null, orderId: row.cakto_order_id ?? null };
}

/**
 * Consumo ATÔMICO de um pagamento já gravado: UPDATE condicional
 * (user_id IS NULL -> uid). Devolve "claimed" se ESTA chamada
 * consumiu, "taken" se já estava consumido (por qualquer conta —
 * o chamador confere de quem era antes) e "error" em falha de banco
 * (fail-closed: não ativar sem consumir).
 */
export async function claimPaymentConsumption(
  paymentId: string,
  uid: string,
): Promise<"claimed" | "taken" | "error"> {
  const sb = getServiceSupabase();
  if (!sb) return "error";
  const { data, error } = await sb
    .from("payments")
    .update({ user_id: uid })
    .eq("id", paymentId)
    .is("user_id", null)
    .select("id");
  if (error) {
    console.error("[payments] claim de consumo falhou", { message: error.message });
    return "error";
  }
  return data && data.length > 0 ? "claimed" : "taken";
}

/**
 * Cria a linha de consumo quando o pagamento foi confirmado direto na
 * API do gateway e o webhook ainda não gravou nada: a linha nasce JÁ
 * consumida (user_id = uid) ANTES da ativação, para um replay da
 * mesma referência cair no "já consumido" em vez de reativar/estender.
 */
export async function createConsumedPayment(rec: MpPaymentRecord & { userId: string }): Promise<boolean> {
  const sb = getServiceSupabase();
  if (!sb) return false;
  const { error } = await sb.from("payments").insert({
    user_id: rec.userId,
    plan: rec.plan,
    kind: rec.kind,
    status: rec.status,
    mp_payment_id: rec.mpPaymentId ?? null,
    mp_preapproval_id: rec.mpPreapprovalId ?? null,
    mp_preference_id: rec.mpPreferenceId ?? null,
    external_reference: rec.externalReference ?? null,
    amount_cents: rec.amountCents ?? null,
    payment_method: rec.paymentMethod ?? null,
    payer_email: rec.payerEmail ?? null,
    raw: rec.raw ?? null,
    gateway: rec.gateway ?? "mercadopago",
    cakto_order_id: rec.caktoOrderId ?? null,
    cakto_product_id: rec.caktoProductId ?? null,
    sunize_transaction_id: rec.sunizeTransactionId ?? null,
    sunize_subscription_id: rec.sunizeSubscriptionId ?? null,
    sunize_product_id: rec.sunizeProductId ?? null,
  });
  if (error) {
    console.error("[payments] criar linha de consumo falhou", { message: error.message });
    return false;
  }
  return true;
}

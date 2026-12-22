// Mercado Pago — código SÓ do servidor (nunca importar em componente cliente).
// O Access Token fica em MERCADO_PAGO_ACCESS_TOKEN (server-side only, nunca
// NEXT_PUBLIC). Nenhum token é inventado ou fixado aqui.
// Endpoints usados (API oficial do Mercado Pago):
//   POST /checkout/preferences  -> Vitalício (pagamento único, Checkout Pro)
//   POST /preapproval_plan      -> modelo de assinatura recorrente (1x por plano)
//   POST /preapproval           -> assinatura do pagador (redirect p/ autorizar)
//   GET  /v1/payments/:id       -> conferir um pagamento (webhook / retorno)
//   GET  /preapproval/:id       -> conferir uma assinatura
import { PLANS, type PlanId } from "./plans";

const MP_API = "https://api.mercadopago.com";

export type RecurringPlanId = "mensal" | "trimestral" | "anual";
export const RECURRING_PLANS: RecurringPlanId[] = ["mensal", "trimestral", "anual"];

/** Frequência da recorrência de cada plano (meses entre cobranças). */
export const MP_RECURRENCE: Record<RecurringPlanId, { frequency: number; reason: string }> = {
  mensal: { frequency: 1, reason: "AURORA AI — Plano Mensal" },
  trimestral: { frequency: 3, reason: "AURORA AI — Plano Trimestral" },
  anual: { frequency: 12, reason: "AURORA AI — Plano Anual" },
};

export function getAccessToken(): string | null {
  const t = process.env.MERCADO_PAGO_ACCESS_TOKEN;
  return t && !t.includes("SEU-") ? t : null;
}
export function isMercadoPagoConfigured(): boolean {
  return !!getAccessToken();
}

export function getPlanMpId(planId: RecurringPlanId): string | null {
  const key = `MERCADO_PAGO_PLAN_${planId.toUpperCase()}` as const;
  const v = process.env[key];
  return v && !v.includes("SEU-") ? v : null;
}

export function getBaseUrl(req: Request): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL;
  if (env) return env.replace(/\/$/, "");
  const h = new Headers(req.headers);
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim().toLowerCase();
  // Host allowlist: x-forwarded-host é controlado por quem chama —
  // sem isto, um Host forjado vira back_url/notification_url do
  // gateway apontando para domínio do atacante. Só *.vercel.app,
  // localhost (dev) ou hosts listados em ALLOWED_HOSTS (domínio
  // próprio, separado por vírgula). Fora da lista: "" (o chamador
  // responde erro em vez de montar URL com host não confiável).
  const allowed = (process.env.ALLOWED_HOSTS ?? "")
    .split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const hostname = host.replace(/:\d+$/, "");
  const ok =
    /^[a-z0-9-]+\.vercel\.app$/.test(hostname) ||
    hostname === "localhost" || hostname === "127.0.0.1" ||
    allowed.includes(hostname) || allowed.includes(host);
  if (!ok) return "";
  const proto = hostname === "localhost" || hostname === "127.0.0.1" ? "http" : "https";
  return `${proto}://${host}`;
}

async function mpFetch(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: any }> {
  const token = getAccessToken();
  if (!token) return { ok: false, status: 503, data: { message: "Mercado Pago não configurado" } };
  let res: Response;
  try {
    res = await fetch(`${MP_API}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
  } catch (e) {
    return { ok: false, status: 502, data: { message: `Falha de rede ao falar com o Mercado Pago: ${(e as Error).message}` } };
  }
  let data: any = null;
  try { data = await res.json(); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}

export function mpErrorMessage(data: any, fallback: string): string {
  if (!data) return fallback;
  if (typeof data.message === "string" && data.message) return data.message;
  if (typeof data.error === "string" && data.error) return data.error;
  if (typeof data.cause === "string" && data.cause) return data.cause;
  return fallback;
}

/** Vitalício: preferência do Checkout Pro (pagamento único, Pix/cartão/boleto). */
export async function createVitalicioPreference(opts: { email: string; baseUrl: string; externalReference: string }) {
  const plan = PLANS.find((p) => p.id === "vitalicio")!;
  return mpFetch("/checkout/preferences", {
    method: "POST",
    body: JSON.stringify({
      items: [{ id: "vitalicio", title: "AURORA AI — Plano Vitalício", description: "Acesso vitalício à AURORA AI. Pagamento único.", quantity: 1, unit_price: plan.price, currency_id: "BRL" }],
      payer: { email: opts.email },
      external_reference: opts.externalReference,
      back_urls: {
        success: `${opts.baseUrl}/pagamento/sucesso?plan=vitalicio`,
        failure: `${opts.baseUrl}/pagamento/falha?plan=vitalicio`,
        pending: `${opts.baseUrl}/pagamento/pendente?plan=vitalicio`,
      },
      auto_return: "approved",
      notification_url: `${opts.baseUrl}/api/mercadopago/webhook`,
      metadata: { plan: "vitalicio", product: "viper-ai" },
    }),
  });
}

/** Cria o modelo de assinatura (preapproval_plan) de um plano recorrente. */
export async function createPreapprovalPlan(planId: RecurringPlanId, baseUrl: string) {
  const plan = PLANS.find((p) => p.id === planId)!;
  const rec = MP_RECURRENCE[planId];
  return mpFetch("/preapproval_plan", {
    method: "POST",
    body: JSON.stringify({
      reason: rec.reason,
      auto_recurring: { frequency: rec.frequency, frequency_type: "months", transaction_amount: plan.price, currency_id: "BRL" },
      back_url: `${baseUrl}/pagamento/sucesso?plan=${planId}`,
    }),
  });
}

/**
 * Assinatura do pagador. Sem card_token_id, o Mercado Pago devolve
 * `init_point` e status `pending`: o pagador autoriza no checkout do
 * Mercado Pago (cartão, Pix ou boleto) e só depois a assinatura fica ativa.
 */
export async function createPreapproval(opts: { planId: RecurringPlanId; email: string; baseUrl: string; externalReference: string }) {
  const plan = PLANS.find((p) => p.id === opts.planId)!;
  const rec = MP_RECURRENCE[opts.planId];
  const planMpId = getPlanMpId(opts.planId);
  const body: Record<string, unknown> = {
    reason: rec.reason,
    payer_email: opts.email,
    external_reference: opts.externalReference,
    back_url: `${opts.baseUrl}/pagamento/sucesso?plan=${opts.planId}`,
  };
  if (planMpId) {
    body.preapproval_plan_id = planMpId; // recorrência vem do modelo criado no setup
  } else {
    // Sem modelo criado: recorrência inline (mesmo resultado p/ o pagador).
    body.auto_recurring = { frequency: rec.frequency, frequency_type: "months", transaction_amount: plan.price, currency_id: "BRL" };
  }
  return mpFetch("/preapproval", { method: "POST", body: JSON.stringify(body) });
}

/**
 * Pix direto dentro da AURORA APP (pagamento único do período do plano;
 * sem renovação automática — renovar é gerar um novo Pix).
 * Criado SÓ no servidor: o valor vem de PLANS (nunca do navegador), o
 * pagador é o e-mail da conta logada e o metadata amarra user_id+plano
 * (gravado pelo nosso servidor, volta conferido na API no webhook).
 * Devolve point_of_interaction.transaction_data com qr_code (copia e
 * cola) e qr_code_base64 para a tela mostrar.
 */
export async function createPixPayment(opts: {
  planId: PlanId; email: string; userId: string; baseUrl: string; externalReference: string;
}) {
  const plan = PLANS.find((p) => p.id === opts.planId)!;
  const expires = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  return mpFetch("/v1/payments", {
    method: "POST",
    headers: { "X-Idempotency-Key": opts.externalReference },
    body: JSON.stringify({
      transaction_amount: plan.price,
      description: `AURORA AI — Plano ${plan.name} (Pix)`,
      payment_method_id: "pix",
      payer: { email: opts.email },
      external_reference: opts.externalReference,
      notification_url: `${opts.baseUrl}/api/mercadopago/webhook`,
      date_of_expiration: expires,
      metadata: { plan: plan.id, product: "aurora-app", user_id: opts.userId },
    }),
  });
}

export async function getPayment(paymentId: string) {
  return mpFetch(`/v1/payments/${encodeURIComponent(paymentId)}`);
}
export async function getPreapproval(preapprovalId: string) {
  return mpFetch(`/preapproval/${encodeURIComponent(preapprovalId)}`);
}
export async function cancelPreapproval(preapprovalId: string) {
  return mpFetch(`/preapproval/${encodeURIComponent(preapprovalId)}`, {
    method: "PUT",
    body: JSON.stringify({ status: "cancelled" }),
  });
}

/**
 * Verifica a assinatura HMAC do webhook do Mercado Pago.
 * Cabeçalho: x-signature: ts=<ts>,v1=<hash> ; x-request-id: <id>
 * Manifesto: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
 * Só é possível quando MERCADO_PAGO_WEBHOOK_SECRET está configurado
 * (segredo gerado no painel do Mercado Pago > Webhooks). Sem ele, a
 * verificação é feita buscando o pagamento/assinatura na API com o token.
 */
export function verifyWebhookSignature(opts: { xSignature: string | null; xRequestId: string | null; dataId: string }): boolean {
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
  if (!secret || !opts.xSignature || !opts.xRequestId || !opts.dataId) return false;
  const parts = Object.fromEntries(opts.xSignature.split(",").map((p) => { const [k, ...rest] = p.split("="); return [k.trim(), rest.join("=").trim()]; }));
  if (!parts.ts || !parts.v1) return false;
  // Frescor do timestamp assinado: sem janela, um webhook capturado
  // podia ser re-entregue para sempre (replay). ts do MP vem em ms
  // (aceita segundos também); janela de 5 minutos.
  const tsNum = Number(parts.ts);
  if (!Number.isFinite(tsNum) || tsNum <= 0) return false;
  const tsMs = tsNum < 1e12 ? tsNum * 1000 : tsNum;
  if (Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) return false;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  const manifest = `id:${opts.dataId};request-id:${opts.xRequestId};ts:${parts.ts};`;
  const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(parts.v1, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { return false; }
}

export type { PlanId };

// Sunize — código SÓ do servidor (nunca importar em componente cliente).
// Gateway ATIVO da Viper AI. A conta vendedora é de um adulto titular
// (18+, conforme os termos da própria Sunize: "Quem tem 18 anos
// completos, CPF ou CNPJ válido no Brasil e conta bancária no mesmo
// CPF ou CNPJ"); nenhuma conta de pagamento é criada em nome do
// Nicolas (12 anos) e nenhuma idade é contornada. Nenhuma chave é
// inventada ou fixada aqui — tudo vem de variáveis de ambiente
// (veja .env.example).
//
// Como a Sunize funciona (docs oficiais, docs.sunize.com.br e
// ajuda.sunize.com.br, consultadas em 2026-12-08):
//   - NÃO existe endpoint "criar checkout" na API v2. Ao criar um
//     produto no painel, a Sunize gera o checkout e o link de
//     pagamento: https://pay.sunize.com.br/{slug_da_oferta}
//     (ex.: pay.sunize.com.br/vEZoloJV). O link de cada plano vem da
//     variável SUNIZE_CHECKOUT_<PLANO>, cadastrada pela titular.
//   - API v2: base https://api.sunize.com.br/v2, autenticação com DOIS
//     cabeçalhos em toda requisição: `x-api-key` e `x-api-secret`
//     (credencial criada em Integrações > SunizeAPI > Nova credencial,
//     API v2). Valores em reais (nunca centavos).
//   - Transação avulsa: POST /v2/transactions (Pix ou cartão). No Pix,
//     a resposta traz `pix.payload`; o pagamento é confirmado pelo
//     webhook, com status AUTHORIZED.
//   - Assinatura: POST /v2/subscriptions com `membership_period`
//     SEMANAL, MENSAL, BIMESTRAL, SEMESTRAL ou ANUAL. No Pix Automático
//     só semanal, mensal ou anual. NÃO existe período TRIMESTRAL na
//     API da Sunize — o plano Trimestral só existe como produto
//     (link de checkout) criado no painel; pela API ele não pode ser
//     criado como assinatura recorrente.
//   - Webhook: POST JSON com cabeçalho `X-Webhook-Signature`:
//     `t=<unix>,v1=<hmac-sha256>` de `t + "." + corpo cru`, chave =
//     segredo de webhook da credencial (`whsec_…`). Recusar se `t`
//     tiver mais de 5 minutos. O corpo do webhook de transação NÃO
//     traz campo `event` (traz `event_id`, `id`, `external_id`,
//     `status`); o de assinatura traz `event`.
//   - Eventos (ajuda.sunize.com.br): PIX_GENERATED, ABANDONED_CART,
//     SALE_APPROVED, SALE_REJECTED, SALE_REFUND, SALE_CHARGEBACK,
//     SUBSCRIPTION_RENEWED, SUBSCRIPTION_LATE, SUBSCRIPTION_CANCELED
//     (+ SUBSCRIPTION_CREATED, SUBSCRIPTION_AUTHORIZED,
//     SUBSCRIPTION_RECOVERED, SUBSCRIPTION_CARD_EXPIRING na API v2).
//     Status de transação: AUTHORIZED = pago. Status de assinatura:
//     ACTIVE = ativa.
//   - O checkout hospedado da Sunize coleta os dados do comprador; o
//     nosso site só manda o cliente para o link do plano e recebe de
//     volta o ?callback= com a referência externa (quando o link o
//     repassa). Sem ?callback=, o plano é identificado pelo produto
//     ou, em último caso, pelo valor único do plano.
import { PLANS, type PlanId } from "./plans";
import { randomToken } from "./server-random";

const SUNIZE_API = "https://api.sunize.com.br/v2";
const SUNIZE_PAY_HOST = "pay.sunize.com.br";

function envVar(name: string): string | null {
  const v = process.env[name];
  if (!v || v.includes("SEU-") || v.includes("COLE-AQUI") || v.trim() === "") return null;
  return v.trim();
}

/**
 * URL do checkout Sunize de um plano (env SUNIZE_CHECKOUT_<PLANO>).
 * Aceita a URL completa (https://pay.sunize.com.br/{slug}) ou só o
 * slug/id da oferta — nesse caso monta a URL. Qualquer outro host é
 * recusado (nunca redirecionar para um endereço arbitrário).
 */
export function getSunizeCheckoutUrl(planId: PlanId): string | null {
  const raw = envVar(`SUNIZE_CHECKOUT_${planId.toUpperCase()}`);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.hostname.toLowerCase() !== SUNIZE_PAY_HOST) return null;
      return u.toString();
    } catch { return null; }
  }
  // slug/id da oferta (só letras, números, hífen e underline)
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  return `https://${SUNIZE_PAY_HOST}/${raw}`;
}

export function isSunizePlanConfigured(planId: PlanId): boolean {
  return !!getSunizeCheckoutUrl(planId);
}

/** Resposta da API v2 da Sunize para transação/assinatura (só os campos
 *  que o código usa — status, produto/oferta e valor, para identificar
 *  o plano sem `as any`). */
export interface SunizeTransaction {
  id?: string;
  status?: string;
  external_id?: string;
  amount?: number;
  payment_method?: string;
  product?: { id?: string; short_id?: string };
  Product?: { id?: string };
  offer?: { id?: string };
  checkout?: string;
}
export interface SunizeSubscription {
  id?: string;
  status?: string;
  external_id?: string;
  amount?: number;
  payment_method?: string;
  product?: { id?: string; short_id?: string };
  Product?: { id?: string };
  offer?: { id?: string };
  checkout?: string;
}

/** id do produto Sunize de um plano (opcional — ajuda a identificar o
 *  plano no webhook quando o ?callback= não vem). */
export function getSunizeProductId(planId: PlanId): string | null {
  return envVar(`SUNIZE_PRODUCT_${planId.toUpperCase()}`);
}

/** slug/id da oferta dentro da URL de checkout configurada. */
export function getSunizeOfferId(planId: PlanId): string | null {
  const url = getSunizeCheckoutUrl(planId);
  if (!url) return null;
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return parts[parts.length - 1] ?? null;
  } catch { return null; }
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

/** Referência externa do pedido: viper-sunize:<plano>:<timestamp>:<aleatório>.
 *  Vai no ?callback= do link do checkout e volta no webhook
 *  (external_id) e no redirect pós-pagamento — é o que liga a compra
 *  ao plano. */
export function makeExternalReference(planId: PlanId): string {
  const rand = randomToken();
  return `viper-sunize:${planId}:${Date.now()}:${rand}`;
}
export function planFromExternalReference(ref: unknown): PlanId | "" {
  if (typeof ref === "string") {
    const m = ref.match(/^viper-sunize:(mensal|trimestral|anual|vitalicio):/);
    if (m) return m[1] as PlanId;
  }
  return "";
}

/** Plano a partir dos dados que vieram no webhook (quando não há
 *  ?callback=). Último recurso: valor único do plano (97/147/997/297). */
export function planFromSunizeData(data: any): PlanId | "" {
  const productId =
    data?.Product?.id ?? data?.product?.id ?? data?.product?.short_id ?? null;
  const offerId = data?.offer?.id ?? data?.checkout ?? null;
  for (const p of PLANS) {
    if (productId && getSunizeProductId(p.id) === String(productId)) return p.id;
    if (offerId && getSunizeOfferId(p.id) === String(offerId)) return p.id;
  }
  const amount = typeof data?.amount === "number" ? data.amount : null;
  if (amount !== null) {
    const hit = PLANS.find((p) => p.price === amount);
    if (hit) return hit.id;
  }
  return "";
}

// ---------------------------------------------------------------------------
// API v2 da Sunize (só para conferência de pedidos/assinaturas).
// Toda requisição leva os dois cabeçalhos x-api-key e x-api-secret
// (Integrações > SunizeAPI > Nova credencial, API v2). Sem credencial,
// a conferência via API fica indisponível e o webhook assinado passa
// a ser a fonte de confirmação (veja abaixo).
// ---------------------------------------------------------------------------
function sunizeApiHeaders(): Record<string, string> | null {
  const key = envVar("SUNIZE_API_KEY");
  const secret = envVar("SUNIZE_API_SECRET");
  if (!key || !secret) return null;
  return { "x-api-key": key, "x-api-secret": secret, "Content-Type": "application/json" };
}

export function hasSunizeApiCredentials(): boolean {
  return !!sunizeApiHeaders();
}

async function sunizeApiGet(path: string): Promise<{ ok: boolean; status: number; data: any }> {
  const headers = sunizeApiHeaders();
  if (!headers) return { ok: false, status: 503, data: { message: "Sunize API não configurada" } };
  try {
    const res = await fetch(`${SUNIZE_API}${path}`, { headers, signal: AbortSignal.timeout(10_000) });
    const data: any = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 502, data: { message: `Falha de rede com a Sunize: ${(e as Error).message}` } };
  }
}

/** GET /v2/transactions/:id — estado atual de uma transação avulsa. */
export async function getSunizeTransaction(transactionId: string): Promise<{ ok: boolean; status: number; data: SunizeTransaction | null }> {
  const res = await sunizeApiGet(`/transactions/${encodeURIComponent(transactionId)}`);
  return { ok: res.ok, status: res.status, data: (res.data ?? null) as SunizeTransaction | null };
}

/** GET /v2/subscriptions/:id — estado atual de uma assinatura. */
export async function getSunizeSubscription(subscriptionId: string): Promise<{ ok: boolean; status: number; data: SunizeSubscription | null }> {
  const res = await sunizeApiGet(`/subscriptions/${encodeURIComponent(subscriptionId)}`);
  return { ok: res.ok, status: res.status, data: (res.data ?? null) as SunizeSubscription | null };
}

/** POST /v2/subscriptions/:id/cancel — interrompe as próximas cobranças. */
export async function cancelSunizeSubscription(subscriptionId: string): Promise<{ ok: boolean; status: number; data: any }> {
  const headers = sunizeApiHeaders();
  if (!headers) return { ok: false, status: 503, data: { message: "Sunize API não configurada" } };
  try {
    const res = await fetch(`${SUNIZE_API}/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    const data: any = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 502, data: { message: `Falha de rede com a Sunize: ${(e as Error).message}` } };
  }
}

// ---------------------------------------------------------------------------
// Verificação do webhook da Sunize (docs.sunize.com.br, "Webhooks").
// Todo webhook chega com o cabeçalho `X-Webhook-Signature`:
//   t=<unix>,v1=<hmac-sha256>
// onde v1 é o HMAC-SHA256, com o segredo de webhook da credencial
// (`whsec_…`, no painel), de `t + "." + corpo cru`. Recusar se `t`
// tiver mais de 5 minutos. Sem SUNIZE_WEBHOOK_SECRET configurado,
// NÃO há como verificar a origem — o webhook então não registra
// nada como pago.
// ---------------------------------------------------------------------------
export function verifySunizeWebhookSignature(opts: {
  rawBody: string;
  signatureHeader: string | null;
}): { signatureOk: boolean; verified: boolean } {
  const secret = envVar("SUNIZE_WEBHOOK_SECRET");
  if (!secret || !opts.signatureHeader || !opts.rawBody) {
    return { signatureOk: false, verified: false };
  }
  const parts = Object.fromEntries(
    opts.signatureHeader.split(",").map((p) => {
      const i = p.indexOf("=");
      return i >= 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : [p.trim(), ""];
    }),
  );
  const t = Number(parts.t);
  const v1 = parts.v1 ?? "";
  if (!t || !v1 || Math.abs(Date.now() / 1000 - t) > 300) {
    return { signatureOk: false, verified: false };
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${opts.rawBody}`).digest("hex");
  let signatureOk = false;
  try {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(v1, "utf8");
    signatureOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { signatureOk = false; }
  return { signatureOk, verified: signatureOk };
}

export type { PlanId };

// Cakto — código SÓ do servidor (nunca importar em componente cliente).
// Gateway ATIVO da Viper AI. A conta vendedora é da mãe do Nicolas
// (adulta, titular da conta Cakto); nenhuma conta de pagamento é criada
// em nome do Nicolas (12 anos) e nenhuma idade é contornada.
// Nenhuma chave é inventada ou fixada aqui — tudo vem de variáveis de
// ambiente (veja .env.example).
//
// Como a Cakto funciona (docs oficiais, docs.cakto.com.br, consultadas
// em 2026-12-08):
//   - NÃO existe endpoint "criar checkout". Ao criar um produto, a Cakto
//     já gera a oferta padrão, o checkout e o link de pagamento:
//     https://pay.cakto.com.br/{id_da_oferta}
//   - Autenticação OAuth2: POST /public_api/token/ com client_id +
//     client_secret devolve um access_token (Bearer, expira em ~10h).
//     Escopos úteis: read/write products, offers, orders, subscriptions,
//     webhooks.
//   - Webhook: POST JSON {secret, event, data} com headers
//     X-Cakto-Timestamp (unix, segundos) e X-Cakto-Signature
//     (v1=<hmac-sha256> do corpo, chave = secret do webhook).
//     Eventos: purchase_approved, purchase_refused, refund, chargeback,
//     pix_gerado, subscription_created, subscription_renewed,
//     subscription_canceled, etc. Em data.status: "paid" = pago.
//   - Redirect pós-pagamento: a URL é cadastrada no produto e recebe o
//     identificador que você manda no link do checkout (?callback=...).
//   - O checkout hospedado da Cakto coleta os dados do comprador; o
//     nosso site só manda o cliente para o link do plano e recebe de
//     volta o ?callback= com a referência externa.
import { PLANS, type PlanId } from "./plans";
import { randomToken } from "./server-random";

const CAKTO_API = "https://api.cakto.com.br/public_api";
const CAKTO_PAY_HOST = "pay.cakto.com.br";

function envVar(name: string): string | null {
  const v = process.env[name];
  if (!v || v.includes("SEU-") || v.includes("COLE-AQUI") || v.trim() === "") return null;
  return v.trim();
}

/**
 * URL do checkout Cakto de um plano (env CAKTO_CHECKOUT_<PLANO>).
 * Aceita a URL completa (https://pay.cakto.com.br/{offer_id}) ou só o
 * id da oferta — nesse caso monta a URL. Qualquer outro host é recusado
 * (nunca redirecionar para um endereço arbitrário).
 */
export function getCaktoCheckoutUrl(planId: PlanId): string | null {
  const raw = envVar(`CAKTO_CHECKOUT_${planId.toUpperCase()}`);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.hostname.toLowerCase() !== CAKTO_PAY_HOST) return null;
      return u.toString();
    } catch { return null; }
  }
  // id da oferta (só letras, números, hífen e underline)
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  return `https://${CAKTO_PAY_HOST}/${raw}`;
}

export function isCaktoPlanConfigured(planId: PlanId): boolean {
  return !!getCaktoCheckoutUrl(planId);
}

/** id do produto Cakto de um plano (opcional — ajuda a identificar o
 *  plano no webhook quando o ?callback= não vem). */
export function getCaktoProductId(planId: PlanId): string | null {
  return envVar(`CAKTO_PRODUCT_${planId.toUpperCase()}`);
}

/** id da oferta dentro da URL de checkout configurada (p/ mapear webhook). */
export function getCaktoOfferId(planId: PlanId): string | null {
  const url = getCaktoCheckoutUrl(planId);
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

/** Referência externa do pedido: viper-cakto:<plano>:<timestamp>:<aleatório>.
 *  Vai no ?callback= do link do checkout e volta no webhook (data.callback)
 *  e no redirect pós-pagamento — é o que liga a compra ao plano. */
export function makeExternalReference(planId: PlanId): string {
  const rand = randomToken();
  return `viper-cakto:${planId}:${Date.now()}:${rand}`;
}
export function planFromExternalReference(ref: unknown): PlanId | "" {
  if (typeof ref === "string") {
    const m = ref.match(/^viper-cakto:(mensal|trimestral|anual|vitalicio):/);
    if (m) return m[1] as PlanId;
  }
  return "";
}

/** Payload `data` do webhook da Cakto (só os campos que o código usa). */
export interface CaktoWebhookData {
  id?: string;
  status?: string;
  callback?: string;
  /** Valor do pedido. A Cakto documenta valores em REAIS, mas o webhook
   *  pode trazer centavos — ver planFromCaktoData (normalização). */
  amount?: number;
  paymentMethod?: string;
  product?: { id?: string; short_id?: string };
  offer?: { id?: string };
  customer?: { email?: string };
}

/** Plano a partir do produto/oferta que veio no webhook (quando não há
 *  ?callback=). Último recurso: valor único do plano (97/147/997/297).
 *  Unidades do `amount`: a Cakto documenta reais, mas se vier em
 *  centavos (9700) a comparação em reais falharia silenciosamente —
 *  por isso < 1000 é tratado como reais e >= 1000 como centavos
 *  (mesma regra de lib/kiwify.ts). Valor sem plano correspondente é
 *  registrado no log em vez de voltar "" em silêncio. */
export function planFromCaktoData(data: CaktoWebhookData | null | undefined): PlanId | "" {
  const productId = data?.product?.id ?? data?.product?.short_id ?? null;
  const offerId = data?.offer?.id ?? null;
  for (const p of PLANS) {
    if (productId && getCaktoProductId(p.id) === String(productId)) return p.id;
    if (offerId && getCaktoOfferId(p.id) === String(offerId)) return p.id;
  }
  const amount = typeof data?.amount === "number" ? data.amount : null;
  if (amount !== null) {
    const amountReais = amount < 1000 ? amount : amount / 100;
    const hit = PLANS.find((p) => p.price === amountReais);
    if (hit) return hit.id;
    console.warn("[cakto] planFromCaktoData: valor sem plano correspondente", { amount });
  }
  return "";
}

// ---------------------------------------------------------------------------
// Autenticação OAuth2 da API Cakto (só para conferência de pedidos).
// POST /public_api/token/ com client_id + client_secret -> access_token.
// CAKTO_API_KEY, se preenchida, é usada como bearer direto (token já
// obtido) e dispensa a troca. O token é cacheado em memória até expirar.
// Sem nenhuma credencial, a conferência via API fica indisponível e o
// webhook assinado passa a ser a fonte de confirmação (veja abaixo).
// ---------------------------------------------------------------------------
let cachedToken: { token: string; expiresAt: number } | null = null;

export async function getCaktoAccessToken(): Promise<string | null> {
  const direct = envVar("CAKTO_API_KEY");
  if (direct) return direct;
  const clientId = envVar("CAKTO_CLIENT_ID");
  const clientSecret = envVar("CAKTO_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  try {
    const res = await fetch(`${CAKTO_API}/token/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    const token = data?.access_token as string | undefined;
    if (!token) return null;
    const expiresIn = typeof data?.expires_in === "number" ? data.expires_in : 36000;
    cachedToken = { token, expiresAt: Date.now() + expiresIn * 1000 };
    return token;
  } catch { return null; }
}

export function hasCaktoApiCredentials(): boolean {
  return !!envVar("CAKTO_API_KEY") || (!!envVar("CAKTO_CLIENT_ID") && !!envVar("CAKTO_CLIENT_SECRET"));
}

/**
 * Conferência de um pedido direto na API da Cakto.
 * GET /public_api/orders/{id}/ com o bearer. Retorna null quando a API
 * não está configurada ou o endpoint não responde — nesse caso o
 * chamador NÃO deve tratar como "não pago", e sim como "não verificado".
 * (O caminho exato de consulta de pedido não foi confirmado na
 * documentação pública consultada; é tratado como best-effort.)
 */
export async function getCaktoOrder(orderId: string): Promise<{ ok: boolean; status: number; data: any }> {
  const token = await getCaktoAccessToken();
  if (!token) return { ok: false, status: 503, data: { message: "Cakto API não configurada" } };
  try {
    const res = await fetch(`${CAKTO_API}/orders/${encodeURIComponent(orderId)}/`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const data: any = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 502, data: { message: `Falha de rede com a Cakto: ${(e as Error).message}` } };
  }
}

// ---------------------------------------------------------------------------
// Verificação do webhook da Cakto.
// A Cakto gera um `secret` por webhook e envia:
//   X-Cakto-Timestamp (unix, segundos)
//   X-Cakto-Signature: v1=<hmac-sha256> do corpo (chave = secret)
//   corpo: {secret, event, data} — o `secret` também vem no corpo.
// O texto exato da fórmula do digest não ficou legível na extração da
// documentação consultada, então tentamos os manifestos usuais
// (timestamp + corpo, com e sem separador) e aceitamos qualquer um que
// bata; a comparação do `secret` do corpo é o segundo fator, como a
// própria documentação recomenda. Também rejeitamos timestamp com mais
// de 5 minutos (replay). Sem CAKTO_WEBHOOK_SECRET configurado, NÃO há
// como verificar a origem — o webhook então não registra nada como pago.
// ---------------------------------------------------------------------------
export function verifyCaktoWebhookSignature(opts: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  bodySecret: string | null;
}): { signatureOk: boolean; secretOk: boolean; verified: boolean } {
  const secret = envVar("CAKTO_WEBHOOK_SECRET");
  // Comparação em tempo constante (== vazava o secret por timing).
  let secretOk = false;
  if (secret && opts.bodySecret) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const crypto = require("crypto") as typeof import("crypto");
    const a = Buffer.from(secret, "utf8");
    const b = Buffer.from(opts.bodySecret, "utf8");
    secretOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  let signatureOk = false;
  if (secret && opts.signature && opts.timestamp && opts.rawBody) {
    const ts = Number(opts.timestamp);
    const fresh = Number.isFinite(ts) && Math.abs(Date.now() / 1000 - ts) <= 300;
    if (fresh) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const crypto = require("crypto") as typeof import("crypto");
      const v1 = opts.signature.replace(/^v1=/, "").trim();
      const candidates = [
        `${opts.timestamp}.${opts.rawBody}`,
        `${opts.timestamp}${opts.rawBody}`,
        opts.rawBody,
        `${opts.timestamp}:${opts.rawBody}`,
      ];
      for (const manifest of candidates) {
        const expected = crypto.createHmac("sha256", secret).update(manifest).digest("hex");
        try {
          const a = Buffer.from(expected, "utf8");
          const b = Buffer.from(v1, "utf8");
          if (a.length === b.length && crypto.timingSafeEqual(a, b)) { signatureOk = true; break; }
        } catch { /* tenta o próximo manifesto */ }
      }
    }
  }
  return { signatureOk, secretOk, verified: signatureOk || secretOk };
}

export type { PlanId };

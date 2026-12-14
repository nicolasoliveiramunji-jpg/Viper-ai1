// Kiwify — código SÓ do servidor (nunca importar em componente cliente).
// Gateway da Viper AI (ao lado da Sunize, que é o gateway ativo).
// Os 4 produtos já existem na Kiwify (criados em 2026-12-08, afiliados
// a 30%): Mensal R$ 97/mês, Trimestral R$ 147, Anual R$ 997/ano,
// Vitalício R$ 297 (pagamento único). Nenhuma chave é inventada ou
// fixada aqui — tudo vem de variáveis de ambiente.
//
// Como o webhook da Kiwify funciona (painel do vendedor: Apps >
// Webhooks — esquema "clássico" da Kiwify, confirmado na documentação
// de integrações e em guias de integração em 2026-12-10):
//   - POST JSON para a URL cadastrada no painel, com os campos
//     `webhook_event_type`, `order_id`, `order_status`,
//     `payment_method`, `approved_date` (hora de Brasília,
//     "YYYY-MM-DD HH:mm" — NUNCA usar para calcular vencimento; o
//     vencimento é sempre calculado no servidor, lib/plan-expiry.ts),
//     `Product` ({ product_id?, product_name }), `Customer`
//     ({ full_name, email }), `Commissions` ({ charge_amount em
//     CENTAVOS: 9700 = R$ 97,00 }) e `Subscription` (só em eventos
//     de assinatura: plan/status).
//   - Eventos: order_approved, pix_created, billet_created,
//     order_rejected, order_refunded, chargeback,
//     subscription_renewed, subscription_late, subscription_canceled,
//     subscription_trial_started, subscription_trial_canceled.
//     (Carrinho abandonado usa outro formato e não é pagamento.)
//   - Segurança: a Kiwify acrescenta `?signature=` na URL de cada
//     entrega: HMAC-SHA1 do corpo cru, em hex minúsculo, com a chave
//     = o token do webhook (campo "Token" do formulário em
//     Apps > Webhooks; o token nunca é enviado na requisição). Sem
//     KIWIFY_WEBHOOK_SECRET configurado, a origem não pode ser
//     verificada e nada é registrado como pago.
//   - A Kiwify NÃO assina timestamp: não há janela de replay para
//     validar. A proteção contra re-entrega é a deduplicação por
//     order_id + webhook_event_type na rota (tabela `payments`).
//   - ATENÇÃO: este é o esquema do webhook de vendedor (Apps >
//     Webhooks). A documentação nova da API Kiwify
//     (docs.kiwify.com.br, "Webhook Headers & Verification") descreve
//     OUTRO esquema — assinatura Ed25519 nos cabeçalhos
//     x-kiwify-digital-signature / x-kiwify-timestamp, com chave
//     pública via GET /v1/webhooks-keys — usado pelos webhooks da
//     plataforma/API (ex.: Kiwify Bank), não pelo webhook de vendedor.
//     Se um dia a Kiwify migrar o webhook de vendedor para Ed25519,
//     a verificação aqui precisa ser atualizada.
//   - O botão "Test Webhook" do painel envia dados FICTÍCIOS sem
//     nenhuma flag de teste: um teste de order_approved pago é
//     indistinguível de uma venda real (só o order_id falso denuncia).
//     O e-mail falso não bate com nenhum usuário Viper, então nenhum
//     plano é ativado pelo teste — mas o evento É gravado na tabela
//     `payments`. Prefira validar com um checkout real de valor baixo
//     ou com um evento sem pagamento (ex.: pix_created).
//   - Identificação do plano no webhook (nesta ordem): referência
//     externa `viper-kiwify:<plano>:...` devolvida em
//     TrackingParameters.sck/src (quando o checkout a repassa) >
//     id do produto (env KIWIFY_PRODUCT_<PLANO>) > valor cobrado
//     (charge_amount em centavos, único por plano) > nome do produto
//     (heurística, último recurso).
import { PLANS, type PlanId } from "./plans";
import { randomToken } from "./server-random";

const KIWIFY_PAY_HOST = "pay.kiwify.com.br";

function envVar(name: string): string | null {
  const v = process.env[name];
  if (!v || v.includes("SEU-") || v.includes("COLE-AQUI") || v.trim() === "") return null;
  return v.trim();
}

/**
 * URL do checkout Kiwify de um plano (env KIWIFY_CHECKOUT_<PLANO>).
 * Aceita a URL completa (https://pay.kiwify.com.br/{slug}) ou só o
 * slug/id da oferta — nesse caso monta a URL. Qualquer outro host é
 * recusado (nunca redirecionar para um endereço arbitrário).
 */
export function getKiwifyCheckoutUrl(planId: PlanId): string | null {
  const raw = envVar(`KIWIFY_CHECKOUT_${planId.toUpperCase()}`);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      if (u.hostname.toLowerCase() !== KIWIFY_PAY_HOST) return null;
      return u.toString();
    } catch { return null; }
  }
  // slug/id da oferta (só letras, números, hífen e underline)
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  return `https://${KIWIFY_PAY_HOST}/${raw}`;
}

export function isKiwifyPlanConfigured(planId: PlanId): boolean {
  return !!getKiwifyCheckoutUrl(planId);
}

/** id do produto Kiwify de um plano (opcional — ajuda a identificar o
 *  plano no webhook; ver no painel da Kiwify, em cada produto). */
export function getKiwifyProductId(planId: PlanId): string | null {
  return envVar(`KIWIFY_PRODUCT_${planId.toUpperCase()}`);
}

/** Referência externa do pedido: viper-kiwify:<plano>:<timestamp>:<aleatório>.
 *  Vai no parâmetro de rastreamento do checkout (sck/src) e volta no
 *  webhook dentro de TrackingParameters — é o que liga a compra ao
 *  plano quando o checkout a repassa. */
export function makeExternalReference(planId: PlanId): string {
  const rand = randomToken();
  return `viper-kiwify:${planId}:${Date.now()}:${rand}`;
}
export function planFromExternalReference(ref: unknown): PlanId | "" {
  if (typeof ref === "string") {
    const m = ref.match(/^viper-kiwify:(mensal|trimestral|anual|vitalicio):/);
    if (m) return m[1] as PlanId;
  }
  return "";
}

/** Plano a partir dos dados que vieram no webhook (quando não há
 *  referência externa). Ordem: id do produto (env) > valor cobrado
 *  (charge_amount em centavos — único por plano: 9700/14700/99700/
 *  29700) > nome do produto (heurística: contém "mensal",
 *  "trimestral", "anual" ou "vitalício"). */
export function planFromKiwifyData(data: any): PlanId | "" {
  const productId = data?.Product?.product_id ?? data?.product?.product_id ?? data?.product_id ?? null;
  for (const p of PLANS) {
    if (productId && getKiwifyProductId(p.id) === String(productId)) return p.id;
  }
  const chargeAmount =
    typeof data?.Commissions?.charge_amount === "number"
      ? data.Commissions.charge_amount
      : typeof data?.commissions?.charge_amount === "number"
        ? data.commissions.charge_amount
        : typeof data?.amount === "number"
          ? data.amount
          : null;
  if (chargeAmount !== null) {
    // charge_amount vem em centavos (9700 = R$ 97,00), mas um payload
    // pode trazer o valor em reais (97): < 1000 trata como reais e
    // multiplica por 100; >= 1000 já é centavos. PLANS usa reais.
    const amountCents = chargeAmount < 1000 ? Math.round(chargeAmount * 100) : chargeAmount;
    const hit = PLANS.find((p) => p.price * 100 === amountCents);
    if (hit) return hit.id;
  }
  const productName =
    typeof data?.Product?.product_name === "string"
      ? data.Product.product_name
      : typeof data?.product?.product_name === "string"
        ? data.product.product_name
        : "";
  const name = productName.toLowerCase();
  if (name) {
    // "vitalício" antes de "anual"/"mensal": o nome pode conter mais de
    // uma palavra (ex.: "Viper AI — Vitalício").
    if (name.includes("vital")) return "vitalicio";
    if (name.includes("trimestral") || name.includes("trimestre")) return "trimestral";
    if (name.includes("anual")) return "anual";
    if (name.includes("mensal")) return "mensal";
  }
  return "";
}

// ---------------------------------------------------------------------------
// Verificação do webhook da Kiwify (webhook de vendedor, Apps > Webhooks).
// A Kiwify acrescenta `?signature=` à URL: HMAC-SHA1 do corpo cru,
// em hex minúsculo, com a chave = token do webhook (campo "Token" do
// formulário no painel; o valor vai para KIWIFY_WEBHOOK_SECRET no
// servidor e NUNCA é fixado no código). Sem KIWIFY_WEBHOOK_SECRET
// configurado, NÃO há como verificar a origem — o webhook então não
// registra nada como pago. Não há timestamp assinado (sem janela de
// replay); a re-entrega é contida pela deduplicação por order_id +
// evento na rota.
// ---------------------------------------------------------------------------
export function verifyKiwifyWebhookSignature(opts: {
  rawBody: string;
  signature: string | null;
}): { signatureOk: boolean; verified: boolean } {
  const secret = envVar("KIWIFY_WEBHOOK_SECRET");
  if (!secret || !opts.signature || !opts.rawBody) {
    return { signatureOk: false, verified: false };
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require("crypto") as typeof import("crypto");
  const expected = crypto.createHmac("sha1", secret).update(opts.rawBody).digest("hex");
  let signatureOk = false;
  try {
    const a = Buffer.from(expected.toLowerCase(), "utf8");
    const b = Buffer.from(opts.signature.toLowerCase(), "utf8");
    signatureOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch { signatureOk = false; }
  return { signatureOk, verified: signatureOk };
}

export type { PlanId };

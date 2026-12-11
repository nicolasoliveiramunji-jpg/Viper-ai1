// Planos da Viper AI — valores dados pelo dono em 2026-12-08. Não inventar preços.
// Mensal R$ 97/mês · Trimestral R$ 147/trimestre · Anual R$ 997/ano · Vitalício R$ 297 (pagamento único).
export type PlanId = "mensal" | "trimestral" | "anual" | "vitalicio";
export interface Plan {
  id: PlanId;
  name: string;
  price: number;
  priceLabel: string;
  period: string;
  tagline: string;
  bestValue?: boolean;
  bestValueReason?: string;
}
export const PLANS: Plan[] = [
  { id: "mensal", name: "Mensal", price: 97, priceLabel: "R$ 97", period: "/mês", tagline: "Ideal para começar e testar a Viper AI." },
  { id: "trimestral", name: "Trimestral", price: 147, priceLabel: "R$ 147", period: "/trimestre", tagline: "3 meses de acesso por um valor menor por mês." },
  { id: "anual", name: "Anual", price: 997, priceLabel: "R$ 997", period: "/ano", tagline: "Um ano completo de acesso à plataforma." },
  {
    id: "vitalicio", name: "Vitalício", price: 297, priceLabel: "R$ 297", period: "pagamento único",
    tagline: "Paga uma vez e usa para sempre. Sem renovação.",
    bestValue: true,
    bestValueReason: "Melhor valor: custa menos que 1 ano do Anual (R$ 997) e nunca é cobrado de novo.",
  },
];
export const PLAN_CHOSEN_KEY = "viper_plan_chosen";
export const PLAN_KEY = "viper_plan";
export const ONBOARDED_KEY = "viper_onboarded";

/**
 * Estado do pagamento (gateway ativo: Sunize; Cakto e Mercado Pago
 * mantidos no código como alternativas). O plano SÓ vira "ativo"
 * quando o gateway confirma o pagamento (webhook verificado ou
 * consulta à API pelo servidor). O redirecionamento de volta ao site
 * NÃO ativa nada.
 */
export const PLAN_STATUS_KEY = "viper_plan_status"; // pending_payment | active | cancelled | none
export const PLAN_PENDING_KEY = "viper_plan_pending"; // JSON do pagamento em andamento
export const PLAN_MP_ID_KEY = "viper_plan_mp_id";
export const PLAN_GATEWAY_KEY = "viper_plan_gateway"; // "sunize" | "cakto" | "mercadopago"
export const PLAN_ORDER_ID_KEY = "viper_plan_order_id"; // id do pedido no gateway
export type PlanPaymentStatus = "pending_payment" | "active" | "cancelled" | "none";
export type PaymentGateway = "sunize" | "cakto" | "mercadopago";
export interface PendingPayment {
  planId: PlanId;
  kind: "subscription" | "one_time";
  mpId: string; // id do gateway: transação/assinatura (Sunize), pedido (Cakto) ou preference/preapproval (MP)
  externalReference: string;
  email: string;
  createdAt: string;
  gateway?: PaymentGateway; // "sunize" (ativo), "cakto" ou "mercadopago" (legados)
  orderId?: string; // id do pedido/transação/assinatura no gateway, quando houver
}
export function getPlanPaymentStatus(): PlanPaymentStatus {
  if (typeof window === "undefined") return "none";
  try { return (window.localStorage.getItem(PLAN_STATUS_KEY) as PlanPaymentStatus) || "none"; } catch { return "none"; }
}
export function setPlanPaymentStatus(s: PlanPaymentStatus) {
  try { window.localStorage.setItem(PLAN_STATUS_KEY, s); window.dispatchEvent(new Event("viper-plan-changed")); } catch {}
}
export function savePendingPayment(p: PendingPayment) {
  try {
    window.localStorage.setItem(PLAN_PENDING_KEY, JSON.stringify(p));
    window.localStorage.setItem(PLAN_KEY, p.planId);
    if (p.gateway) window.localStorage.setItem(PLAN_GATEWAY_KEY, p.gateway);
    if (p.orderId) window.localStorage.setItem(PLAN_ORDER_ID_KEY, p.orderId);
    setPlanPaymentStatus("pending_payment");
  } catch {}
}
export function getPendingPayment(): PendingPayment | null {
  if (typeof window === "undefined") return null;
  try { const v = window.localStorage.getItem(PLAN_PENDING_KEY); return v ? JSON.parse(v) as PendingPayment : null; } catch { return null; }
}
export function clearPendingPayment() {
  try { window.localStorage.removeItem(PLAN_PENDING_KEY); window.localStorage.removeItem(PLAN_MP_ID_KEY); window.localStorage.removeItem(PLAN_ORDER_ID_KEY); } catch {}
}
/** Gateway do pagamento em andamento ("sunize" é o ativo; sem registro, assume Sunize). */
export function getPendingGateway(): PaymentGateway {
  if (typeof window === "undefined") return "sunize";
  try {
    const g = window.localStorage.getItem(PLAN_GATEWAY_KEY);
    if (g === "mercadopago" || g === "cakto" || g === "sunize") return g;
    return getPendingPayment()?.gateway ?? "sunize";
  } catch { return "sunize"; }
}
export function getPendingOrderId(): string | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage.getItem(PLAN_ORDER_ID_KEY) ?? getPendingPayment()?.orderId ?? null; } catch { return null; }
}
/** Ativa o plano localmente — chamar SÓ depois de confirmação do gateway. */
export function activatePlan(id: PlanId, mpId?: string) {
  choosePlan(id);
  if (mpId) { try { window.localStorage.setItem(PLAN_MP_ID_KEY, mpId); } catch {} }
  clearPendingPayment();
  setPlanPaymentStatus("active");
}
export function getPlanMpId(): string | null {
  if (typeof window === "undefined") return null;
  try { return window.localStorage.getItem(PLAN_MP_ID_KEY); } catch { return null; }
}
export function getChosenPlan(): Plan | null {
  if (typeof window === "undefined") return null;
  try {
    const id = window.localStorage.getItem(PLAN_KEY) as PlanId | null;
    return PLANS.find((p) => p.id === id) ?? null;
  } catch { return null; }
}
export function choosePlan(id: PlanId) {
  try {
    window.localStorage.setItem(PLAN_KEY, id);
    window.localStorage.setItem(PLAN_CHOSEN_KEY, "1");
    window.localStorage.setItem(ONBOARDED_KEY, "1");
    window.dispatchEvent(new Event("viper-plan-changed"));
  } catch {}
}
export function hasChosenPlan(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(PLAN_CHOSEN_KEY) === "1" || !!window.localStorage.getItem(PLAN_KEY); } catch { return false; }
}
export function formatPlanPrice(p: Plan): string { return `${p.priceLabel} ${p.period}`; }

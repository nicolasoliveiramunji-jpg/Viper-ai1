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

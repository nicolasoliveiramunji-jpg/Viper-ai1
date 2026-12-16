// Teste grátis AURORA (2026-12-14): quem entra aprovado e ainda não
// tem plano pago pode fazer 1 busca de empresas (Hunter) e gerar
// 1 site com IA (Studio). Depois disso, paywall — precisa assinar.
// Dono e plano pago ativo: ilimitado. Os contadores vivem no banco
// (profiles.trial_search_used / trial_site_used) e só o servidor
// mexe neles: relogar na mesma conta NÃO zera o teste.
export type TrialKind = "search" | "site";

export interface TrialProfileFields {
  role?: string | null;
  plan?: string | null;
  plan_expires_at?: string | null;
  trial_search_used?: boolean | null;
  trial_site_used?: boolean | null;
}

const PAID_PLANS = new Set(["mensal", "trimestral", "anual", "vitalicio"]);

/** Normaliza o plano gravado (caixa/acento/espaço não podem quebrar o acesso). */
export function normalizePlanId(plan: string | null | undefined): string | null {
  if (typeof plan !== "string") return null;
  const clean = plan.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return PAID_PLANS.has(clean) ? clean : null;
}

/**
 * Plano concedido/pago ativo — REGRA ÚNICA (paywall, Hunter, Studio,
 * publicar, Shop, Digital, ORION e banner usam esta função).
 * Alinhada com planStatus() do painel do dono: plano válido SEM
 * vencimento gravado é ATIVO (concessão manual do dono / cadastro
 * antigo), não teste grátis. Antes o painel mostrava "plano ativo"
 * e o paywall tratava como sem plano — cliente com plano concedido
 * caía no "Seu teste grátis acabou". Só é inativo sem plano válido
 * ou com vencimento no passado.
 */
export function hasActivePaidPlan(p: TrialProfileFields | null | undefined): boolean {
  if (!p) return false;
  if (p.role === "owner") return true;
  const plan = normalizePlanId(p.plan);
  if (!plan) return false;
  if (plan === "vitalicio") return true;
  if (!p.plan_expires_at) return true;
  const exp = new Date(p.plan_expires_at).getTime();
  return Number.isNaN(exp) || exp > Date.now();
}

export const TRIAL_EXHAUSTED_CODE = "trial-exhausted";

export function trialExhaustedMessage(kind: TrialKind): string {
  return kind === "search"
    ? "Seu teste grátis de busca acabou — você já usou a busca de empresas gratuita. Assine um plano para buscar sem limite."
    : "Seu teste grátis de site acabou — você já gerou o site gratuito com IA. Assine um plano para gerar sem limite.";
}

/** Avisa a UI (banner do teste) para reler o perfil. */
export function notifyTrialChanged(): void {
  try {
    window.dispatchEvent(new Event("viper-trial-changed"));
  } catch {
    /* ambiente sem window: nada a avisar */
  }
}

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

/** Plano pago ativo (mesma regra das rotas Studio/Publicar). */
export function hasActivePaidPlan(p: TrialProfileFields | null | undefined): boolean {
  if (!p) return false;
  if (p.role === "owner") return true;
  if (p.plan === "vitalicio") return true;
  return (
    typeof p.plan_expires_at === "string" &&
    new Date(p.plan_expires_at).getTime() > Date.now()
  );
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

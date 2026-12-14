// Servidor — consumo atômico do teste grátis (1 busca + 1 site).
// O "claim" é um UPDATE condicional no Postgres (só marca usado se
// ainda estava livre), então duas requisições ao mesmo tempo não
// passam as duas. Se a operação falhar depois do claim (mapa fora
// do ar, IA ocupada), o servidor devolve o crédito (refund) para o
// usuário não perder o teste por erro nosso. Nunca importar no cliente.
import type { getServiceSupabase } from "./supabase-server";
import type { TrialKind } from "./trial-shared";

type ServiceSb = NonNullable<ReturnType<typeof getServiceSupabase>>;

const COLUMN: Record<TrialKind, string> = {
  search: "trial_search_used",
  site: "trial_site_used",
};

export type TrialClaim = "claimed" | "exhausted" | "unavailable";

/** Marca o crédito como usado, se ainda estiver livre. */
export async function claimTrial(sb: ServiceSb, uid: string, kind: TrialKind): Promise<TrialClaim> {
  const col = COLUMN[kind];
  const { data, error } = await sb
    .from("profiles")
    .update({ [col]: true })
    .eq("id", uid)
    .eq(col, false)
    .select("id");
  if (error) {
    // Coluna ainda não existe (migration não rodada) ou banco fora:
    // fail-closed para quem não pagou — dono/plano pago nem chega aqui.
    console.error("[trial] claim falhou", { kind, message: error.message });
    return "unavailable";
  }
  return data && data.length > 0 ? "claimed" : "exhausted";
}

/** Devolve o crédito quando a operação falhou por erro do serviço. */
export async function refundTrial(sb: ServiceSb, uid: string, kind: TrialKind): Promise<void> {
  try {
    await sb.from("profiles").update({ [COLUMN[kind]]: false }).eq("id", uid);
  } catch {
    /* best-effort: se o refund falhar, o dono pode liberar no banco */
  }
}

/** Estado do teste (colunas podem não existir: null = indisponível). */
export async function trialState(
  sb: ServiceSb,
  uid: string,
): Promise<{ searchUsed: boolean; siteUsed: boolean } | null> {
  const { data, error } = await sb
    .from("profiles")
    .select("trial_search_used, trial_site_used")
    .eq("id", uid)
    .single();
  if (error || !data) return null;
  return {
    searchUsed: (data as any).trial_search_used === true,
    siteUsed: (data as any).trial_site_used === true,
  };
}

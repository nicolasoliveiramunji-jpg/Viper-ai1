// Perfil do usuário logado (cliente, chave anon).
// O app NUNCA criava a linha `profiles` no cadastro: não há trigger no
// banco nem insert no login. Resultado: um usuário novo não tinha linha
// nenhuma — o Painel do Dono não o listava para aprovação e o /admin
// devolvia "Sem perfil". `ensureOwnProfile` fecha esse buraco: cria a
// linha do próprio usuário (role 'user', status 'pending') quando ela
// não existe, sem nunca tocar numa linha já existente (ignoreDuplicates).
// A role de dono continua sendo definida só pelo dono no Supabase.
import { useCallback, useEffect, useState } from "react";
import { getSupabase } from "./supabase";
import { clearStaleLocalPlan, type PlanId } from "./plans";
import { withTimeout, SLOW_NETWORK_MSG } from "./timeout";

export interface OwnProfile {
  id: string;
  name: string | null;
  role: string;
  status: string;
  plan: string | null;
  plan_started_at: string | null;
  plan_expires_at: string | null;
  avatar_url?: string | null;
  trial_search_used?: boolean | null;
  trial_site_used?: boolean | null;
}

/** Nome legível do usuário a partir dos metadados do Auth. */
function displayName(user: any): string | null {
  const meta = user?.user_metadata ?? {};
  const name = meta.full_name ?? meta.name ?? null;
  if (typeof name === "string" && name.trim()) return name.trim();
  const email = typeof user?.email === "string" ? user.email : "";
  const prefix = email.split("@")[0] ?? "";
  return prefix || null;
}

/**
 * Garante que o usuário logado tenha uma linha em `profiles`.
 * Best-effort e idempotente: se a linha já existe (ex.: dono criado
 * manualmente no Supabase), nada é alterado. Nunca define role 'owner'.
 *
 * CORRIGIDO (2026-12-09): antes, qualquer falha (sessão ainda não
 * pronta no retorno do OAuth, erro de rede, RLS) era engolida em
 * silêncio e o usuário NUNCA aparecia na lista do dono — ou seja,
 * nunca podia ser aprovado, sem nenhum sinal visível. Agora tenta de
 * novo uma vez (a sessão pode ainda não estar pronta) e registra o
 * motivo no console, em vez de sumir.
 */
export type EnsureProfileResult =
  | { profile: OwnProfile; reason: "ok" }
  | { profile: null; reason: "no-session" | "invalid-session" | "error" };

export async function ensureOwnProfile(): Promise<OwnProfile | null> {
  return (await ensureOwnProfileResult()).profile;
}

export async function ensureOwnProfileResult(): Promise<EnsureProfileResult> {
  const sb = getSupabase();
  if (!sb) return { profile: null, reason: "error" };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // CORRIGIDO (2026-12-09): getSession sem prazo podia travar o
      // portão de entrada para sempre numa rede instável.
      const { data: sessionData } = await withTimeout(sb.auth.getSession(), 5000, SLOW_NETWORK_MSG);
      const user = sessionData.session?.user;
      if (!user) {
        // Sessão ainda não pronta (ex.: retorno do Google OAuth):
        // espera um pouco e tenta de novo, em vez de desistir.
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      const { error } = await withTimeout(
        sb.from("profiles").upsert(
          {
            id: user.id,
            name: displayName(user),
            role: "user",
            status: "pending",
            // CORRIGIDO (2026-12-10): plano explícito null — sem isso o
            // default 'mensal' do banco se aplicava e o cadastro novo
            // nascia com plano ativo. Conta nova não tem plano até pagar.
            plan: null,
          },
          { onConflict: "id", ignoreDuplicates: true }
        ) as unknown as Promise<{ error: { message: string; code?: string } | null }>,
        8000,
        SLOW_NETWORK_MSG
      );
      if (error) {
        console.warn("[viper] ensureOwnProfile: não foi possível criar o perfil", error.message);
        // 23503 = FK: profiles.id aponta para auth.users apagado —
        // sessão fantasma de conta removida, não adianta tentar de novo.
        const code = (error as { code?: string }).code;
        if (code === "23503") return { profile: null, reason: "invalid-session" };
        return { profile: null, reason: "error" };
      }
      const loaded = await loadOwnProfile();
      return loaded
        ? { profile: loaded, reason: "ok" }
        : { profile: null, reason: "error" };
    } catch (e) {
      console.warn("[viper] ensureOwnProfile falhou", e);
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  return { profile: null, reason: "no-session" };
}

/** Lê a linha do próprio usuário (RLS "proprio perfil" permite). */
export async function loadOwnProfile(): Promise<OwnProfile | null> {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    // CORRIGIDO (2026-12-09): sessão e consulta com prazo — sem isso o
    // menu e o portão podiam ficar esperando para sempre.
    const { data: sessionData } = await withTimeout(sb.auth.getSession(), 5000, SLOW_NETWORK_MSG);
    const user = sessionData.session?.user;
    if (!user) return null;
    // avatar_url (foto de perfil, 2026-12-13) pode não existir antes
    // da migration: tenta com a coluna e cai para sem, sem quebrar.
    const read = (cols: string) =>
      withTimeout(
        sb.from("profiles").select(cols).eq("id", user.id).single() as unknown as Promise<{
          data: OwnProfile | null;
          error: { message: string } | null;
        }>,
        8000,
        SLOW_NETWORK_MSG
      );
    let { data, error } = await read(
      "id, name, role, status, plan, plan_started_at, plan_expires_at, avatar_url, trial_search_used, trial_site_used"
    );
    if (error) {
      ({ data, error } = await read(
        "id, name, role, status, plan, plan_started_at, plan_expires_at, avatar_url"
      ));
    }
    if (error) {
      ({ data, error } = await read(
        "id, name, role, status, plan, plan_started_at, plan_expires_at"
      ));
    }
    if (error || !data) return null;
    return data as OwnProfile;
  } catch {
    return null;
  }
}

/**
 * Hook do perfil do usuário logado — FONTE ÚNICA do plano exibido na
 * AURORA AI (menu, perfil, Assinatura e Planos). O plano vem SEMPRE da
 * tabela `profiles` no Supabase (campo `plan`, gravado pelo servidor
 * após pagamento confirmado via webhook ou /api/plan/activate), NUNCA
 * do localStorage sozinho: clicar num plano ou ter um pagamento
 * pendente não vira "plano atual".
 *
 * Quando o perfil carrega, limpa um plano local divergente (sobra do
 * bug antigo) — ver clearStaleLocalPlan em lib/plans.ts. Recarrega
 * quando a sessão muda ou quando um pagamento é confirmado neste
 * navegador (evento "viper-plan-changed").
 */
export function useOwnProfile(): {
  profile: OwnProfile | null;
  loading: boolean;
  refresh: () => void;
} {
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void loadOwnProfile()
      .then((p) => {
        if (!alive) return;
        setProfile(p);
        setLoading(false);
        if (p) clearStaleLocalPlan((p.plan as PlanId | null) ?? null);
      })
      .catch(() => {
        if (alive) setLoading(false);
      });
    const sb = getSupabase();
    const sub = sb?.auth.onAuthStateChange((event, session) => {
      // CORRIGIDO (2026-12-09): antes, QUALQUER evento de auth — inclusive
      // TOKEN_REFRESHED, que o Supabase dispara a cada renovação de token
      // — refazia a leitura do perfil no banco e re-renderizava o menu.
      // Agora só reage a troca real de conta (login/logout); renovação de
      // token não muda o perfil e não precisa de nova busca.
      if (event === "SIGNED_OUT" || !session) {
        if (alive) {
          setProfile(null);
          setLoading(false);
        }
        return;
      }
      if (event === "SIGNED_IN") setTick((t) => t + 1);
    });
    const onPlanChanged = () => setTick((t) => t + 1);
    window.addEventListener("viper-plan-changed", onPlanChanged);
    window.addEventListener("viper-avatar-changed", onPlanChanged);
    window.addEventListener("viper-trial-changed", onPlanChanged);
    // Plano concedido pelo dono com o app aberto (cliente internacional
    // esperando liberação): ao voltar para a aba/app, relê o perfil —
    // sem precisar deslogar para o paywall sumir.
    const onVisible = () => { if (document.visibilityState === "visible") setTick((t) => t + 1); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onPlanChanged);
    return () => {
      alive = false;
      sub?.data.subscription.unsubscribe();
      window.removeEventListener("viper-plan-changed", onPlanChanged);
      window.removeEventListener("viper-avatar-changed", onPlanChanged);
      window.removeEventListener("viper-trial-changed", onPlanChanged);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onPlanChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  return { profile, loading, refresh };
}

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

export interface OwnProfile {
  id: string;
  name: string | null;
  role: string;
  status: string;
  plan: string | null;
  plan_started_at: string | null;
  plan_expires_at: string | null;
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
export async function ensureOwnProfile(): Promise<OwnProfile | null> {
  const sb = getSupabase();
  if (!sb) return null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data: sessionData } = await sb.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        // Sessão ainda não pronta (ex.: retorno do Google OAuth):
        // espera um pouco e tenta de novo, em vez de desistir.
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      const { error } = await sb.from("profiles").upsert(
        {
          id: user.id,
          name: displayName(user),
          role: "user",
          status: "pending",
        },
        { onConflict: "id", ignoreDuplicates: true }
      );
      if (error) {
        console.warn("[viper] ensureOwnProfile: não foi possível criar o perfil", error.message);
        return null;
      }
      return await loadOwnProfile();
    } catch (e) {
      console.warn("[viper] ensureOwnProfile falhou", e);
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  return null;
}

/** Lê a linha do próprio usuário (RLS "proprio perfil" permite). */
export async function loadOwnProfile(): Promise<OwnProfile | null> {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    const { data: sessionData } = await sb.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return null;
    const { data, error } = await sb
      .from("profiles")
      .select("id, name, role, status, plan, plan_started_at, plan_expires_at")
      .eq("id", user.id)
      .single();
    if (error || !data) return null;
    return data as OwnProfile;
  } catch {
    return null;
  }
}

/**
 * Hook do perfil do usuário logado — FONTE ÚNICA do plano exibido na
 * Viper AI (menu, perfil, Assinatura e Planos). O plano vem SEMPRE da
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
    const sub = sb?.auth.onAuthStateChange((_e, session) => {
      if (!session) {
        if (alive) {
          setProfile(null);
          setLoading(false);
        }
        return;
      }
      setTick((t) => t + 1);
    });
    const onPlanChanged = () => setTick((t) => t + 1);
    window.addEventListener("viper-plan-changed", onPlanChanged);
    return () => {
      alive = false;
      sub?.data.subscription.unsubscribe();
      window.removeEventListener("viper-plan-changed", onPlanChanged);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  return { profile, loading, refresh };
}

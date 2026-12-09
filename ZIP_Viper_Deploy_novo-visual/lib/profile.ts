// Perfil do usuário logado (cliente, chave anon).
// O app NUNCA criava a linha `profiles` no cadastro: não há trigger no
// banco nem insert no login. Resultado: um usuário novo não tinha linha
// nenhuma — o Painel do Dono não o listava para aprovação e o /admin
// devolvia "Sem perfil". `ensureOwnProfile` fecha esse buraco: cria a
// linha do próprio usuário (role 'user', status 'pending') quando ela
// não existe, sem nunca tocar numa linha já existente (ignoreDuplicates).
// A role de dono continua sendo definida só pelo dono no Supabase.
import { getSupabase } from "./supabase";

export interface OwnProfile {
  id: string;
  name: string | null;
  role: string;
  status: string;
  plan: string | null;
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
      .select("id, name, role, status, plan")
      .eq("id", user.id)
      .single();
    if (error || !data) return null;
    return data as OwnProfile;
  } catch {
    return null;
  }
}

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
 */
export async function ensureOwnProfile(): Promise<OwnProfile | null> {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    const { data: sessionData } = await sb.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return null;
    const { error } = await sb.from("profiles").upsert(
      {
        id: user.id,
        name: displayName(user),
        role: "user",
        status: "pending",
      },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) return null;
    return await loadOwnProfile();
  } catch {
    return null;
  }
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

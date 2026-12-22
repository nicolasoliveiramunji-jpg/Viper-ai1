// Servidor — autenticação de rotas de conta (foto de perfil, Members).
// Bearer do usuário + perfil aprovado (status active ou dono), lido
// com service role. Nunca importar em componente cliente.
import { getServerAnonSupabase, getServiceSupabase } from "./supabase-server";

export interface ApprovedUser {
  uid: string;
  email: string | null;
  role: string;
  status: string;
  plan: string | null;
  plan_expires_at: string | null;
  isOwner: boolean;
  sb: NonNullable<ReturnType<typeof getServiceSupabase>>;
}

/**
 * Usuário LOGADO (qualquer status menos bloqueado): é quem pode COMPRAR
 * plano no Pix da AURORA APP — conta pendente/sem plano precisa pagar
 * para ativar, então exigir "active" aqui travaria a compra. Bloqueado
 * continua sem comprar (só o dono desbloqueia). Sem linha em profiles,
 * trata como pendente (a ativação cria a linha).
 */
export async function requireLoggedUser(
  req: Request,
): Promise<{ user: ApprovedUser } | { error: string; status: number }> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return { error: "Faça login para pagar com Pix.", status: 401 };
  const anon = getServerAnonSupabase();
  if (!anon) return { error: "Serviço indisponível no momento.", status: 503 };
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return { error: "Sessão inválida ou expirada. Faça login de novo.", status: 401 };
  }
  const sb = getServiceSupabase();
  if (!sb) return { error: "Serviço indisponível no momento.", status: 503 };
  const { data: profile } = await sb
    .from("profiles")
    .select("role, status, plan, plan_expires_at")
    .eq("id", uid)
    .maybeSingle();
  const status = profile?.status ?? "pending";
  if (status === "blocked") {
    return { error: "Sua conta está bloqueada. Fale com o dono da AURORA AI.", status: 403 };
  }
  return {
    user: {
      uid,
      email: userData.user?.email ?? null,
      role: profile?.role ?? "user",
      status,
      plan: profile?.plan ?? null,
      plan_expires_at: profile?.plan_expires_at ?? null,
      isOwner: profile?.role === "owner",
      sb,
    },
  };
}

export async function requireApprovedUser(
  req: Request,
): Promise<{ user: ApprovedUser } | { error: string; status: number }> {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token) return { error: "Faça login para continuar.", status: 401 };
  const anon = getServerAnonSupabase();
  if (!anon) return { error: "Serviço indisponível no momento.", status: 503 };
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const uid = userData?.user?.id;
  if (userError || !uid) {
    return { error: "Sessão inválida ou expirada. Faça login de novo.", status: 401 };
  }
  const sb = getServiceSupabase();
  if (!sb) return { error: "Serviço indisponível no momento.", status: 503 };
  const { data: profile, error } = await sb
    .from("profiles")
    .select("role, status, plan, plan_expires_at")
    .eq("id", uid)
    .single();
  if (error || !profile) {
    return { error: "Sem perfil no sistema. Fale com o dono da AURORA AI.", status: 403 };
  }
  const isOwner = profile.role === "owner";
  if (!isOwner && profile.status !== "active") {
    return { error: "Sua conta precisa estar aprovada pelo dono para usar isto.", status: 403 };
  }
  return {
    user: {
      uid,
      email: userData.user?.email ?? null,
      role: profile.role,
      status: profile.status,
      plan: profile.plan ?? null,
      plan_expires_at: profile.plan_expires_at ?? null,
      isOwner,
      sb,
    },
  };
}

// Servidor — área administrativa (Painel do Dono).
// PONTO DE SEGURANÇA: a permissão de dono é verificada AQUI, no servidor,
// lendo `profiles.role` com o service_role. NADA do que vem do navegador
// (localStorage, botão "Sou o dono", etc.) é confiado. Todas as rotas
// /api/admin/* chamam requireOwner() antes de qualquer ação.
// Nunca importar este arquivo em componente cliente (usa service_role).
import { getServerAnonSupabase, getServiceSupabase } from "./supabase-server";
import { computePlanExpiry, planStatus, type PlanStatus } from "./plan-expiry";
import type { PlanId } from "./plans";
import { cleanSearch } from "./validation";

export interface AdminProfile {
  id: string;
  name: string | null;
  role: string;
  status: string;
  plan: PlanId | null;
  plan_started_at: string | null;
  plan_expires_at: string | null;
  created_at: string | null;
}

export interface AdminUserRow {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  status: string;
  plan: PlanId | null;
  planStatus: PlanStatus;
  planStartedAt: string | null;
  planExpiresAt: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

export interface AdminStats {
  total: number;
  pending: number;
  active: number;
  blocked: number;
  plansActive: number;
  plansExpired: number;
}

export class AdminError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Mensagem acionável quando a chave de serviço está inválida/ausente.
 * A lista de usuários, as ações de aprovação e a auditoria dependem
 * 100% da service_role: sem ela válida, o dono ENTRA no painel (o
 * requireOwner tem fallback anon+JWT), mas não há ninguém para aprovar.
 * Por isso a mensagem diz exatamente como corrigir, em vez de um erro
 * genérico.
 */
export const SERVICE_KEY_FIX_MSG =
  "A chave de serviço do Supabase no servidor está inválida ou ausente. Sem ela o Painel do Dono não consegue listar os usuários nem aprovar ninguém. Para corrigir: Supabase → Settings → API Keys → copie a chave service_role (secret) → Vercel → projeto viperai → Settings → Environment Variables → SUPABASE_SERVICE_ROLE_KEY → cole e salve → Deployments → Redeploy. Depois recarregue a lista.";

/** Detecta erro de chave de serviço inválida/expirada (JWT rejeitado). */
export function isServiceKeyError(error: any): boolean {
  const msg = String(error?.message ?? error ?? "").toLowerCase();
  return msg.includes("invalid api key") || msg.includes("invalid jwt") || msg.includes("jwt expired") || msg.includes("api key");
}

/**
 * Papel (role) declarado na chave de serviço — SÓ o campo `role` do
 * payload JWT, nunca o valor da chave. Diagnóstico (2026-12-09): a API
 * devolvia só os 2 donos com a chave válida e o listUsers funcionando,
 * então é preciso saber se a chave no servidor é service_role, anon ou
 * o formato novo sb_secret_ (que não é JWT e que o supabase-js antigo
 * não entendia). Retorna "service_role" | "anon" | "nao-jwt" |
 * "sem-role" | "indecodificavel" | "ausente".
 */
export function serviceKeyRoleClaim(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!key) return "ausente";
  const parts = key.split(".");
  if (parts.length !== 3) return "nao-jwt";
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const payload = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    return typeof payload?.role === "string" ? payload.role : "sem-role";
  } catch {
    return "indecodificavel";
  }
}

/** Extrai o token Bearer de uma requisição (mesmo formato do requireOwner). */
export function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}

/**
 * Verifica quem está chamando e se é dono.
 * O token vem do header `Authorization: Bearer <access_token>` (o token
 * da sessão Supabase do navegador). O token é validado no Supabase
 * (auth.getUser) e a função (role) é lida de `profiles` com service_role.
 * Sem token, token inválido, sem perfil ou role diferente de "owner" →
 * erro 401/403. Nunca aceita role vinda do corpo da requisição.
 *
 * BUG CORRIGIDO (2026-12-08): o /admin devolvia "Sem perfil no sistema"
 * mesmo com a linha owner/active existindo no banco. A causa: a consulta
 * era feita SÓ com a chave de serviço — se a SUPABASE_SERVICE_ROLE_KEY
 * no Vercel estiver errada/rotacionada (o segredo já foi exposto e a
 * rotação nunca foi confirmada), TODA consulta com service_role falha e
 * o código tratava "erro de consulta" e "perfil inexistente" como a
 * mesma coisa. O menu (chave anon + RLS "proprio perfil") enxergava o
 * dono; o servidor, não.
 * Correção: se a consulta com service_role FALHAR (erro, não apenas
 * "sem linhas"), tenta de novo com a chave anon autenticada com o
 * próprio token do usuário — a RLS deixa cada usuário ler a PRÓPRIA
 * linha, então a role continua vindo do banco, nunca do navegador.
 * E os dois casos agora têm mensagens diferentes (e o erro real vai
 * para o log do servidor), em vez de tudo virar "Sem perfil".
 */
export async function requireOwner(req: Request): Promise<{ userId: string; email: string | null }> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) throw new AdminError(401, "Faça login para acessar o Painel do Dono.");

  const anon = getServerAnonSupabase();
  if (!anon) throw new AdminError(503, "Supabase não configurado no servidor.");
  const { data, error } = await anon.auth.getUser(token);
  if (error || !data?.user) throw new AdminError(401, "Sessão inválida ou expirada. Faça login de novo.");

  let serviceLookupFailed = false;

  // 1) Caminho principal: service_role (enxerga todas as linhas).
  // Se a chave de serviço não existe, pula direto para o fallback.
  const sb = getServiceSupabase();
  if (sb) {
    const { data: profile, error: profileError } = await sb
      .from("profiles")
      .select("id, role")
      .eq("id", data.user.id)
      .single();
    if (!profileError && profile) {
      if (profile.role !== "owner") throw new AdminError(403, "Acesso restrito: só o dono (role owner) pode usar o Painel do Dono.");
      return { userId: data.user.id, email: data.user.email ?? null };
    }
    // Erro de consulta (ex.: chave de serviço inválida) não é "sem perfil":
    // registra o motivo real no log do servidor para diagnóstico.
    if (profileError && (profileError as any).code !== "PGRST116") {
      serviceLookupFailed = true;
      console.error("[admin] requireOwner: consulta com service_role falhou", {
        code: (profileError as any).code,
        message: (profileError as any).message,
      });
    }
  } else {
    serviceLookupFailed = true;
    console.error("[admin] requireOwner: SUPABASE_SERVICE_ROLE_KEY ausente no servidor — usando fallback anon+JWT.");
  }

  // 2) Fallback: chave anon + token do próprio usuário. A RLS
  // "proprio perfil" (auth.uid() = id) deixa o usuário ler SÓ a
  // própria linha — a role continua vindo do banco, nunca do cliente.
  // Isso cobre chave de serviço errada/ausente no Vercel.
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    if (url && anonKey) {
      const { createClient } = await import("@supabase/supabase-js");
      const authed = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: ownProfile, error: ownError } = await authed
        .from("profiles")
        .select("id, role")
        .eq("id", data.user.id)
        .single();
      if (!ownError && ownProfile) {
        if (ownProfile.role !== "owner") throw new AdminError(403, "Acesso restrito: só o dono (role owner) pode usar o Painel do Dono.");
        return { userId: data.user.id, email: data.user.email ?? null };
      }
      if (ownError && (ownError as any).code !== "PGRST116") {
        console.error("[admin] requireOwner: consulta com anon+JWT falhou", {
          code: (ownError as any).code,
          message: (ownError as any).message,
        });
        throw new AdminError(
          503,
          "Não foi possível verificar seu perfil no servidor (falha ao ler o banco). Verifique a chave de serviço (SUPABASE_SERVICE_ROLE_KEY) do projeto no Vercel."
        );
      }
    }
  } catch (e) {
    if (e instanceof AdminError) throw e;
    console.error("[admin] requireOwner: fallback falhou", e);
  }

  // Chegou aqui: nenhuma das duas leituras encontrou a linha.
  // Se a consulta com service_role FALHOU (erro, ou chave ausente), o
  // problema é de configuração, não de perfil inexistente.
  if (serviceLookupFailed) {
    throw new AdminError(
      503,
      "Não foi possível verificar seu perfil no servidor (falha ao ler o banco). Verifique a chave de serviço (SUPABASE_SERVICE_ROLE_KEY) do projeto no Vercel."
    );
  }
  throw new AdminError(403, "Sem perfil no sistema. Acesso restrito ao dono.");
}

/** Registra uma ação administrativa no histórico de auditoria.
 * Retorna true quando o insert foi gravado e false quando não há
 * cliente de serviço ou o insert falhou — o chamador decide o que
 * fazer (a rota de ações DESFAZ a ação quando não há auditoria). */
export async function auditLog(entry: {
  actorId: string;
  targetUserId?: string | null;
  action: string;
  details?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return false;
    const { error } = await sb.from("admin_audit_log").insert({
      actor_id: entry.actorId,
      target_user_id: entry.targetUserId ?? null,
      action: entry.action,
      details: entry.details ?? {},
    });
    if (error) {
      console.error("[admin audit] falha ao registrar", error);
      return false;
    }
    return true;
  } catch (e) {
    console.error("[admin audit] falha ao registrar", e);
    return false;
  }
}

export interface AdminUserFilters {
  search?: string;
  status?: string;
  plan?: string;
}

/**
 * Lista usuários para o Painel do Dono (servidor).
 * Junta `profiles` (papel, status, plano, vencimento) com
 * `auth.users` (e-mail, último login) via service_role.
 * Filtros aplicados no servidor. O status do plano é calculado aqui,
 * com a hora do servidor, a partir de `plan_expires_at`.
 */
export async function listAdminUsers(filters: AdminUserFilters): Promise<{
  users: AdminUserRow[];
  stats: AdminStats;
  emailsUnavailable: boolean;
  serviceKeyRole: string;
}> {
  const sb = getServiceSupabase();
  if (!sb) throw new AdminError(503, SERVICE_KEY_FIX_MSG);

  // 2026-12-09: a consulta direta em profiles via PostgREST devolvia só
  // os 2 donos mesmo com service_role (JWT legada) válida, sem filtro no
  // código, RLS com bypass confirmado e 4 linhas no banco — causa não
  // identificada após verificar chave, RLS, regras, código e dados.
  // A lista agora usa a função SECURITY DEFINER admin_list_profiles(),
  // que roda como postgres e devolve todas as linhas, sem depender do
  // caminho PostgREST/RLS da tabela.
  const { data: profiles, error } = await sb.rpc("admin_list_profiles");
  if (error) {
    // Chave inválida é problema de configuração, não de "não há usuários":
    // a mensagem diz como corrigir (antes virava "Invalid API key" cru).
    if (isServiceKeyError(error)) throw new AdminError(503, SERVICE_KEY_FIX_MSG);
    throw new AdminError(500, "Não foi possível listar os usuários: " + error.message);
  }

  // E-mails e último login vivem no Auth (não há coluna de e-mail em profiles).
  // O listUsers devolve no máximo 1000 usuários por página: varre TODAS
  // as páginas, senão usuários além dos 1000 primeiros ficariam sem
  // e-mail/último login no painel. Trava de segurança de 100 páginas
  // (100 mil usuários) para o loop nunca rodar sem fim.
  let emailById = new Map<string, { email: string | null; lastSignInAt: string | null }>();
  let emailsUnavailable = false;
  try {
    let page = 1;
    for (;;) {
      const { data: authUsers, error: authError } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
      if (authError) throw authError;
      for (const u of authUsers.users) {
        emailById.set(u.id, { email: u.email ?? null, lastSignInAt: u.last_sign_in_at ?? null });
      }
      if (authUsers.users.length < 1000) break;
      page += 1;
      if (page > 100) {
        console.error("[admin] listUsers: mais de 100 páginas de usuários — parando a varredura");
        break;
      }
    }
  } catch (e) {
    console.error("[admin] listUsers falhou — e-mails indisponíveis", e);
    emailsUnavailable = true;
  }

  const now = new Date();
  const all: AdminUserRow[] = (profiles ?? []).map((p: any) => {
    const plan = (typeof p.plan === "string" ? p.plan : null) as PlanId | null;
    const auth = emailById.get(p.id);
    return {
      id: p.id,
      email: auth?.email ?? null,
      name: p.name ?? null,
      role: p.role ?? "user",
      status: p.status ?? "pending",
      plan,
      planStatus: planStatus(plan, p.plan_expires_at, now),
      planStartedAt: p.plan_started_at ?? null,
      planExpiresAt: p.plan_expires_at ?? null,
      createdAt: p.created_at ?? null,
      lastSignInAt: auth?.lastSignInAt ?? null,
    };
  });

  const stats: AdminStats = {
    total: all.length,
    pending: all.filter((u) => u.status === "pending").length,
    active: all.filter((u) => u.status === "active").length,
    blocked: all.filter((u) => u.status === "blocked").length,
    plansActive: all.filter((u) => u.planStatus === "active").length,
    plansExpired: all.filter((u) => u.planStatus === "expired").length,
  };

  const search = cleanSearch(filters.search).toLowerCase();
  const status = filters.status && filters.status !== "all" ? filters.status : "";
  const plan = filters.plan && filters.plan !== "all" ? filters.plan : "";
  const users = all.filter((u) => {
    if (status && u.status !== status) return false;
    if (plan && u.plan !== plan) return false;
    if (search) {
      const hay = `${u.name ?? ""} ${u.email ?? ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  return { users, stats, emailsUnavailable, serviceKeyRole: serviceKeyRoleClaim() };
}

/** Busca um perfil por id (service_role). Usado pelas ações do admin.
 * Erro de consulta (ex.: chave de serviço inválida) NÃO é "não
 * encontrado": vira 503 com a mensagem de conserto, em vez do 404
 * enganoso "Usuário não encontrado" que o botão Aprovar devolvia. */
export async function getAdminProfile(userId: string): Promise<AdminProfile | null> {
  const sb = getServiceSupabase();
  if (!sb) throw new AdminError(503, SERVICE_KEY_FIX_MSG);
  const { data, error } = await sb
    .from("profiles")
    .select("id, name, role, status, plan, plan_started_at, plan_expires_at, created_at")
    .eq("id", userId)
    .single();
  if (error) {
    if ((error as any).code === "PGRST116") return null; // sem linhas: não existe
    if (isServiceKeyError(error)) throw new AdminError(503, SERVICE_KEY_FIX_MSG);
    throw new AdminError(500, "Não foi possível ler o perfil do usuário: " + error.message);
  }
  if (!data) return null;
  return data as AdminProfile;
}

/**
 * Lê a PRÓPRIA linha do dono com a chave anon + o token da sessão
 * (a RLS "proprio perfil" permite). Fallback de diagnóstico: quando a
 * chave de serviço está inválida, a lista completa é impossível, mas o
 * painel ainda mostra ao menos a conta do dono + o aviso com o conserto,
 * em vez de uma tela vazia com stats 0.
 */
export async function getOwnAdminRow(token: string): Promise<AdminUserRow | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    if (!url || !anonKey || !token) return null;
    const { createClient } = await import("@supabase/supabase-js");
    const authed = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData } = await authed.auth.getUser(token);
    const user = userData?.user;
    if (!user) return null;
    const { data: profile, error } = await authed
      .from("profiles")
      .select("id, name, role, status, plan, plan_started_at, plan_expires_at, created_at")
      .eq("id", user.id)
      .single();
    if (error || !profile) return null;
    const p = profile as any;
    const plan = (typeof p.plan === "string" ? p.plan : null) as PlanId | null;
    return {
      id: p.id,
      email: user.email ?? null,
      name: p.name ?? null,
      role: p.role ?? "user",
      status: p.status ?? "pending",
      plan,
      planStatus: planStatus(plan, p.plan_expires_at, new Date()),
      planStartedAt: p.plan_started_at ?? null,
      planExpiresAt: p.plan_expires_at ?? null,
      createdAt: p.created_at ?? null,
      lastSignInAt: user.last_sign_in_at ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Busca um usuário do Auth pelo e-mail, paginando listUsers.
 * O listUsers devolve no máximo 1000 usuários por página: uma única
 * chamada page:1/perPage:1000 esconderia pagadores além dos 1000
 * primeiros. Percorre as páginas até achar o e-mail ou esgotá-las.
 */
async function findAuthUserByEmail(
  sb: NonNullable<ReturnType<typeof getServiceSupabase>>,
  email: string
): Promise<{ user: { id: string; email?: string | null; user_metadata?: Record<string, any> } | null; error: string | null }> {
  const wanted = email.toLowerCase();
  let page = 1;
  for (;;) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) return { user: null, error: error.message };
    const found = data.users.find((u) => (u.email ?? "").toLowerCase() === wanted);
    if (found) return { user: found as any, error: null };
    if (data.users.length < 1000) return { user: null, error: null };
    page += 1;
  }
}

/**
 * Ativa o plano de um usuário a partir de um pagamento confirmado no
 * gateway (webhook verificado). Resolve o usuário pelo e-mail do
 * pagador, grava plano + início + vencimento calculados no servidor.
 * Best-effort: nunca quebra o webhook.
 * BLOQUEADO NÃO É DESBLOQUEADO POR PAGAMENTO: se o perfil atual está
 * "blocked", o plano e as datas são atualizados, mas o status é
 * mantido bloqueado (retorna reason "blocked-kept").
 */
export async function activatePlanForPayer(email: string | null, plan: PlanId): Promise<{ ok: boolean; reason?: string }> {
  try {
    if (!email) return { ok: false, reason: "sem e-mail do pagador" };
    const sb = getServiceSupabase();
    if (!sb) return { ok: false, reason: "Supabase não configurado" };
    const { user: found, error: lookupError } = await findAuthUserByEmail(sb, email);
    if (lookupError) return { ok: false, reason: "listUsers falhou: " + lookupError };
    if (!found) return { ok: false, reason: "nenhum usuário com esse e-mail" };
    // Lê o status atual antes de escrever: um bloqueado que paga
    // continua bloqueado — só o dono desbloqueia.
    const { data: current } = await sb
      .from("profiles")
      .select("status")
      .eq("id", found.id)
      .single();
    const blocked = (current as any)?.status === "blocked";
    const startedAt = new Date();
    const expiresAt = computePlanExpiry(plan, startedAt);
    const row: Record<string, unknown> = {
      id: found.id,
      plan,
      plan_started_at: startedAt.toISOString(),
      plan_expires_at: expiresAt ? expiresAt.toISOString() : null,
    };
    if (!blocked) row.status = "active";
    if (!current) {
      // Criando a linha: preenche nome (metadata do Auth) e role, que
      // antes nasciam NULL. Linha existente mantém nome/role atuais.
      const meta = (found as any).user_metadata ?? {};
      row.name =
        typeof meta.name === "string" ? meta.name : typeof meta.full_name === "string" ? meta.full_name : null;
      row.role = "user";
    }
    const { error: upsertError } = await sb.from("profiles").upsert(row, { onConflict: "id" });
    if (upsertError) return { ok: false, reason: upsertError.message };
    return blocked ? { ok: true, reason: "blocked-kept" } : { ok: true };
  } catch (e: any) {
    return { ok: false, reason: String(e?.message ?? e) };
  }
}

/**
 * RENOVAÇÃO (item 30): estende o plano a partir do vencimento atual
 * quando o usuário já tem o MESMO plano ainda ativo — a renovação
 * antecipada não pode comer os dias restantes (a ativação normal
 * marcaria plan_started_at = hoje e venceria hoje + duração,
 * perdendo o saldo). Se o plano atual é outro, já venceu, não tem
 * vencimento registrado ou é Vitalício (sem vencimento), cai na
 * ativação normal. Só mexe no vencimento: plan_started_at original
 * é preservado. Cópia ÚNICA (antes existia uma gêmea em cada webhook
 * — Sunize e Kiwify importam esta daqui).
 * Bloqueado também não é desbloqueado pela renovação: atualiza
 * plano/vencimento, mantém o status e retorna "blocked-kept".
 */
export async function renewPlanForPayer(email: string | null, plan: PlanId): Promise<{ ok: boolean; reason?: string }> {
  if (plan === "vitalicio") return activatePlanForPayer(email, plan);
  try {
    if (!email) return { ok: false, reason: "sem e-mail do pagador" };
    const sb = getServiceSupabase();
    if (!sb) return { ok: false, reason: "Supabase não configurado" };
    const { user: found, error: lookupError } = await findAuthUserByEmail(sb, email);
    if (lookupError) return { ok: false, reason: "listUsers falhou: " + lookupError };
    if (!found) return { ok: false, reason: "nenhum usuário com esse e-mail" };
    const { data: profile } = await sb
      .from("profiles")
      .select("plan, plan_expires_at, status")
      .eq("id", found.id)
      .single();
    const now = new Date();
    const currentExpiry = profile?.plan_expires_at ? new Date(String(profile.plan_expires_at)) : null;
    const samePlan = profile?.plan === plan;
    if (!samePlan || !currentExpiry || Number.isNaN(currentExpiry.getTime()) || currentExpiry.getTime() <= now.getTime()) {
      return activatePlanForPayer(email, plan);
    }
    const newExpiry = computePlanExpiry(plan, currentExpiry);
    if (!newExpiry) return activatePlanForPayer(email, plan);
    const blocked = (profile as any)?.status === "blocked";
    const row: Record<string, unknown> = {
      id: found.id,
      plan,
      plan_expires_at: newExpiry.toISOString(),
    };
    if (!blocked) row.status = "active";
    const { error: upsertError } = await sb.from("profiles").upsert(row, { onConflict: "id" });
    if (upsertError) return { ok: false, reason: upsertError.message };
    return blocked ? { ok: true, reason: "blocked-kept" } : { ok: true };
  } catch (e: any) {
    return { ok: false, reason: String(e?.message ?? e) };
  }
}

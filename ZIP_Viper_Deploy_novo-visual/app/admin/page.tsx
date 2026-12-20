// Painel do Dono — área administrativa profissional da AURORA AI.
// SEGURANÇA: esta página NÃO decide quem é dono. O acesso é verificado
// no servidor, em cada chamada a /api/admin/*, lendo `profiles.role`
// com service_role (lib/admin-server.ts). Sem login, sem perfil ou sem
// role "owner", a API devolve 401/403 e a tela mostra o motivo — nunca
// há botão "Sou o dono" no navegador.
// O que a página faz: estatísticas, busca por nome/e-mail, filtros por
// status e plano, aprovar/recusar/bloquear/desbloquear usuários, trocar
// plano (vencimento recalculado no servidor) e histórico de auditoria.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getSupabase } from "../../lib/supabase";
import { ensureOwnProfile } from "../../lib/profile";
import { withTimeout, SLOW_NETWORK_MSG } from "../../lib/timeout";
import Toast, { type ToastData } from "../../components/Toast";
import { PLANS, type PlanId } from "../../lib/plans";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState from "../../components/ui/EmptyState";
import ActivityPanel from "../../components/admin/ActivityPanel";

type UserStatus = "pending" | "active" | "blocked";
type PlanStatus = "active" | "expired" | "none";

interface AdminUser {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  status: UserStatus;
  plan: PlanId | null;
  planStatus: PlanStatus;
  planStartedAt: string | null;
  planExpiresAt: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

interface AdminStats {
  total: number;
  pending: number;
  active: number;
  blocked: number;
  plansActive: number;
  plansExpired: number;
}

interface AuditEntry {
  id: string;
  actor_id: string;
  target_user_id: string | null;
  target_email?: string | null;
  target_name?: string | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

const STATUS_LABEL: Record<UserStatus, string> = {
  pending: "Aguardando aprovação",
  active: "Ativo",
  blocked: "Bloqueado",
};
const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  active: "Plano ativo",
  expired: "Plano expirado",
  none: "Sem plano",
};
const ACTION_LABEL: Record<string, string> = {
  approve: "Aprovou usuário",
  user_rejected: "Recusou usuário",
  block: "Bloqueou usuário",
  unblock: "Desbloqueou usuário",
  plan_changed: "Alterou o plano",
  expiry_check: "Conferiu expirações",
};

function fmtDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Iniciais para o avatar do usuário (só visual — nunca inventa nome/e-mail).
function initialsFor(u: AdminUser): string {
  const source = (u.name ?? "").trim() || (u.email ?? "").trim();
  if (!source) return "?";
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? parts[1][0] : "";
  return (first + second).toUpperCase();
}

function statusPill(status: UserStatus) {
  const cls: Record<UserStatus, string> = {
    active: "badge badge-green",
    pending: "badge badge-amber",
    blocked: "badge border-red-500/40 bg-red-500/10 text-red-300",
  };
  return <span className={cls[status]}>{STATUS_LABEL[status]}</span>;
}

function planStatusBadge(planStatus: PlanStatus) {
  return (
    <span className={`badge ${planStatus === "active" ? "badge-green" : planStatus === "expired" ? "border-red-500/40 bg-red-500/10 text-red-300" : "badge-gray"}`}>
      {PLAN_STATUS_LABEL[planStatus]}
    </span>
  );
}

export default function Admin() {
  const [phase, setPhase] = useState<"checking" | "no-supabase" | "no-session" | "ready" | "denied">("checking");
  const [denyMsg, setDenyMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditWarning, setAuditWarning] = useState("");
  const [serviceKeyInvalid, setServiceKeyInvalid] = useState(false);
  const [serviceWarning, setServiceWarning] = useState("");
  const [health, setHealth] = useState<{ ok: boolean; message: string; rlsCheck?: string; rlsOffTables?: string[] } | null>(null);
  const [healthBusy, setHealthBusy] = useState(false);
  const [rawUsers, setRawUsers] = useState<any>(null);
  const [myEmail, setMyEmail] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState("all");
  const [toast, setToast] = useState<ToastData | null>(null);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [planPick, setPlanPick] = useState<Record<string, PlanId>>({});
  const [expiryMsg, setExpiryMsg] = useState("");
  const [checkingExpiry, setCheckingExpiry] = useState(false);
  const tokenRef = useRef<string | null>(null);
  const toastId = useRef(0);

  const showToast = useCallback((kind: ToastData["kind"], message: string) => {
    toastId.current += 1;
    setToast({ id: toastId.current, kind, message });
  }, []);

  const authedFetch = useCallback(async (input: string, init?: RequestInit) => {
    // Token sempre fresco: getSession renova a sessão se o token expirou.
    // Antes o token era capturado uma vez na montagem e podia estar
    // vencido/trocado na hora da chamada, derrubando o /admin.
    // CORRIGIDO (2026-12-09): getSession com prazo de 5 s — sem ele, uma
    // rede travada deixava a lista do dono carregando para sempre.
    try {
      const sb = getSupabase();
      if (sb) {
        const { data } = await withTimeout(sb.auth.getSession(), 5000, "Sessão demorou demais.");
        if (data.session?.access_token) tokenRef.current = data.session.access_token;
      }
    } catch { /* mantém o token já capturado */ }
    const headers: Record<string, string> = { ...(init?.headers as Record<string, string> | undefined) };
    if (tokenRef.current) headers.Authorization = `Bearer ${tokenRef.current}`;
    if (init?.body) headers["Content-Type"] = "application/json";
    // CORRIGIDO (2026-12-09): fetch com prazo de 10 s — sem ele, uma
    // rede travada deixava a lista do dono carregando para sempre.
    return withTimeout(fetch(input, { ...init, headers }), 10000, SLOW_NETWORK_MSG);
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      params.set("status", statusFilter);
      params.set("plan", planFilter);
      const res = await authedFetch(`/api/admin/users?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 403) {
          setPhase("denied");
          setDenyMsg(data?.error ?? "Acesso restrito ao dono.");
        } else {
          setError(data?.error ?? "Não foi possível carregar os usuários.");
        }
        setServiceKeyInvalid(false);
        setServiceWarning("");
        setLoading(false);
        return;
      }
      setUsers(data.users ?? []);
      setStats(data.stats ?? null);
      setRawUsers(data);
      // Chave de serviço inválida: a API devolve só a própria linha do
      // dono + o aviso com o conserto (a lista completa é impossível
      // sem service_role). Mostra o aviso em destaque, em vez de stats
      // 0 e "nenhum usuário" — que pareciam "não há cadastros".
      setServiceKeyInvalid(!!data.serviceKeyInvalid);
      setServiceWarning(typeof data.warning === "string" ? data.warning : "");
      if (data.emailsUnavailable) {
        setError("Aviso: não foi possível ler os e-mails no Auth — a busca por e-mail pode não funcionar. Verifique a chave de serviço no servidor.");
      }
    } catch {
      setError("Falha de rede ao falar com o servidor. Verifique a conexão e tente de novo.");
    }
    setLoading(false);
  }, [authedFetch, search, statusFilter, planFilter]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await authedFetch("/api/admin/audit");
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setAudit(data.entries ?? []);
        setAuditWarning(data.warning ?? "");
      }
    } catch {
      // Histórico é secundário: não trava o painel.
    }
  }, [authedFetch]);

  // 1) Sessão: sem login, nem chama a API.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setPhase("no-supabase"); return; }
    sb.auth.getSession().then(({ data }) => {
      if (!data.session) { setPhase("no-session"); return; }
      tokenRef.current = data.session.access_token;
      setMyEmail(data.session.user.email ?? null);
      // Garante a linha `profiles` de quem está logado: sem ela o
      // servidor responde "Sem perfil" mesmo para o dono.
      void ensureOwnProfile().catch(() => {});
      setPhase("ready");
    }).catch(() => setPhase("no-session"));
  }, []);

  // Testa a chave de serviço no servidor: diz em segundos se ela está
  // válida. Sem ela válida, não há lista nem aprovação — o dono precisa
  // saber disso na hora, não depois de procurar usuário que não existe.
  async function testHealth() {
    setHealthBusy(true);
    setHealth(null);
    try {
      const res = await authedFetch("/api/admin/health");
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHealth({ ok: false, message: data?.error ?? "Não foi possível testar a conexão." });
      } else {
        setHealth({
          ok: !!data.ok,
          message: data.message ?? "",
          rlsCheck: typeof data.rlsCheck === "string" ? data.rlsCheck : undefined,
          rlsOffTables: Array.isArray(data.rlsOffTables) ? data.rlsOffTables : undefined,
        });
      }
    } catch {
      setHealth({ ok: false, message: "Falha de rede ao testar a conexão." });
    }
    setHealthBusy(false);
  }

  // 2) Lista (com debounce na busca).
  useEffect(() => {
    if (phase !== "ready") return;
    const t = setTimeout(() => { void loadUsers(); }, search ? 400 : 0);
    return () => clearTimeout(t);
  }, [phase, search, statusFilter, planFilter, loadUsers]);

  useEffect(() => {
    if (phase !== "ready") return;
    void loadAudit();
  }, [phase, loadAudit]);

  async function doAction(user: AdminUser, action: "approve" | "reject" | "block" | "unblock" | "set_plan", plan?: PlanId) {
    if (action === "block" && !window.confirm(`Bloquear ${user.email ?? user.name ?? "este usuário"}? Ele perde o acesso até ser desbloqueado.`)) return;
    if (action === "reject" && !window.confirm(`Recusar ${user.email ?? user.name ?? "este usuário"}? Ele ficará bloqueado.`)) return;
    // set_plan é override do dono sem pagamento: o motivo é obrigatório
    // no servidor e fica registrado na auditoria.
    let actionReason: string | undefined;
    if (action === "set_plan") {
      const typed = window.prompt("Motivo da concessão do plano (grátis, sem pagamento — fica registrado na auditoria):");
      if (typed === null) return;
      actionReason = typed.trim();
      if (!actionReason) { showToast("error", "Informe o motivo"); return; }
    }
    setBusyUser(user.id);
    try {
      const res = await authedFetch("/api/admin/users/action", {
        method: "POST",
        body: JSON.stringify({ userId: user.id, action, plan, reason: actionReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", data?.error ?? "Não foi possível executar a ação.");
      } else {
        showToast("success",
          action === "approve" ? `Usuário aprovado: ${user.email ?? user.name ?? ""}` :
          action === "reject" ? `Usuário recusado: ${user.email ?? user.name ?? ""}` :
          action === "block" ? `Usuário bloqueado: ${user.email ?? user.name ?? ""}` :
          action === "unblock" ? `Usuário desbloqueado: ${user.email ?? user.name ?? ""}` :
          `Plano ${PLANS.find((p) => p.id === plan)?.name ?? plan} concedido e conta ativada${data?.planExpiresAt ? ` — válido até ${new Date(data.planExpiresAt).toLocaleDateString("pt-BR")}` : " — sem vencimento"}. Acesso ilimitado liberado.`);
        await loadUsers();
        await loadAudit();
      }
    } catch {
      showToast("error", "Falha de rede ao executar a ação.");
    }
    setBusyUser(null);
  }

  async function checkExpiry() {
    setCheckingExpiry(true);
    setExpiryMsg("");
    try {
      const res = await authedFetch("/api/admin/expire", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast("error", data?.error ?? "Não foi possível conferir as expirações.");
      } else if (data.expiredCount === 0) {
        setExpiryMsg(`Conferido agora (${new Date().toLocaleTimeString("pt-BR")}): nenhum plano vencido.`);
      } else {
        setExpiryMsg(`Conferido agora: ${data.expiredCount} plano(s) vencido(s). Veja a lista abaixo — o status "Plano expirado" já aparece para esses usuários.`);
      }
      await loadAudit();
    } catch {
      showToast("error", "Falha de rede ao conferir as expirações.");
    }
    setCheckingExpiry(false);
  }

  if (phase === "checking") {
    return (
      <div className="space-y-5 page-enter" aria-label="Carregando painel do dono">
        <div className="card card-premium p-5 sm:p-6 space-y-3 anim-slide-up">
          <div className="flex items-center gap-3">
            <div className="skeleton h-10 w-10 rounded-full shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <div className="skeleton h-3 w-32 max-w-full" />
              <div className="skeleton h-7 w-64 max-w-full" />
            </div>
          </div>
          <div className="skeleton h-4 w-full max-w-md" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="card stat-card p-4 space-y-2">
              <div className="skeleton h-3 w-20" />
              <div className="skeleton h-8 w-12" />
              <div className="skeleton h-3 w-full" />
            </div>
          ))}
        </div>
        <div className="card p-5 space-y-3">
          <div className="skeleton h-9 w-full" />
          <div className="skeleton h-9 w-full" />
          <div className="skeleton h-9 w-full" />
        </div>
        <p className="hint text-center">Verificando sua sessão e o acesso de dono…</p>
      </div>
    );
  }

  if (phase === "no-supabase") {
    return (
      <div className="page-enter flex justify-center px-1 py-6">
        <div className="card card-premium p-6 sm:p-8 w-full max-w-lg fade-up">
          <div className="state-box state-error border-red-500/30">
            <div className="state-icon" aria-hidden="true">!</div>
            <p className="eyebrow justify-center">CONFIGURAÇÃO FALTANDO</p>
            <h1 className="text-2xl font-black">Painel do Dono</h1>
            <p className="text-sm text-zinc-300 leading-relaxed">O Supabase não está configurado neste ambiente, então o painel administrativo não pode verificar quem é dono. Configure NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY (veja o README) e recarregue.</p>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "no-session") {
    return (
      <div className="page-enter flex justify-center px-1 py-6">
        <div className="card card-premium p-6 sm:p-8 w-full max-w-lg fade-up">
          <div className="state-box">
            <div className="state-icon" aria-hidden="true">→</div>
            <p className="eyebrow justify-center">ÁREA RESTRITA</p>
            <h1 className="text-2xl font-black">Painel do Dono</h1>
            <p className="text-sm text-zinc-300 leading-relaxed">Área só para o dono. Faça login para continuar — o acesso é verificado no servidor pela função (role) do seu usuário no Supabase.</p>
            <Link href="/login" className="btn btn-shine">Ir para o login</Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "denied") {
    return (
      <div className="page-enter flex justify-center px-1 py-6">
        <div className="card card-premium p-6 sm:p-8 w-full max-w-lg fade-up">
          <div className="state-box state-error border-red-500/30">
            <div className="state-icon" aria-hidden="true">✕</div>
            <p className="eyebrow justify-center">ACESSO NEGADO</p>
            <h1 className="text-2xl font-black">Acesso restrito</h1>
            <p className="text-sm text-zinc-300 leading-relaxed">{denyMsg} Esta área é só para o dono (role <code>owner</code> na tabela <code>profiles</code> do Supabase). Se você é o dono, verifique a role do seu usuário no Supabase.</p>
            <Link href="/" className="btn-ghost">Voltar para a Central</Link>
          </div>
        </div>
      </div>
    );
  }

  const statCards: [string, number | string, string, "default" | "attention" | "danger"][] = [
    ["Total de usuários", stats ? stats.total : "—", "Todos os cadastros no sistema.", "default"],
    ["Aguardando aprovação", stats ? stats.pending : "—", "Precisam da sua decisão.", "attention"],
    ["Usuários ativos", stats ? stats.active : "—", "Aprovados e com acesso.", "default"],
    ["Usuários bloqueados", stats ? stats.blocked : "—", "Sem acesso até desbloquear.", "default"],
    ["Planos ativos", stats ? stats.plansActive : "—", "Dentro do vencimento.", "default"],
    ["Planos expirados", stats ? stats.plansExpired : "—", "Venceram — renovar ou trocar.", "danger"],
  ];

  // Ações de cada usuário (usadas na tabela do computador e nos cartões do celular).
  const renderActions = (u: AdminUser) => {
    const busy = busyUser === u.id;
    // CORRIGIDO (2026-12-10, auditoria item 6): usuário sem plano NÃO
    // pode ter o seletor pré-preenchido com "Mensal" — antes, o padrão
    // "mensal" deixava o "Aplicar plano" habilitado e um clique trocava
    // o plano de quem nunca pagou. Sem plano, o seletor começa vazio
    // ("Escolher plano…") e o botão fica desabilitado até escolher.
    const pick = planPick[u.id] ?? u.plan ?? "";
    return (
      <>
        {u.role === "owner" ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <span className="icon-chip w-6 h-6 text-[11px]" aria-hidden="true">◆</span>
            Conta do dono
          </span>
        ) : (
          <div className="flex flex-wrap gap-1.5 items-center">
            {u.status === "pending" && (
              <>
                <button className="btn btn-shine py-1.5 px-3 text-xs" disabled={busy} onClick={() => doAction(u, "approve")}>Aprovar</button>
                <button className="btn-danger py-1.5 px-3 text-xs" disabled={busy} onClick={() => doAction(u, "reject")}>Recusar</button>
              </>
            )}
            {u.status === "active" && (
              <button className="btn-danger py-1.5 px-3 text-xs" disabled={busy} onClick={() => doAction(u, "block")}>Bloquear</button>
            )}
            {u.status === "blocked" && (
              <button className="btn btn-shine py-1.5 px-3 text-xs" disabled={busy} onClick={() => doAction(u, "unblock")}>Desbloquear</button>
            )}
            <select
              aria-label={`Trocar plano de ${u.email ?? u.name ?? "usuário"}`}
              value={pick}
              disabled={busy}
              onChange={(e) => setPlanPick({ ...planPick, [u.id]: e.target.value as PlanId })}
              style={{ width: "auto", marginTop: 0, padding: ".4rem .5rem", fontSize: ".8rem", minHeight: "44px" }}
            >
              {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              {!u.plan && <option value="" disabled>Escolher plano…</option>}
            </select>
            <button className="btn-ghost py-1.5 px-3 text-xs" disabled={busy || !pick} onClick={() => { if (pick) void doAction(u, "set_plan", pick); }}>{u.plan && pick === u.plan ? "Renovar / conceder de novo" : "Conceder plano"}</button>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="space-y-5 page-enter">
      {serviceKeyInvalid && (
        <div
          className="p-5 sm:p-6 space-y-3 rounded-2xl anim-pop"
          role="alert"
          style={{ border: "2px solid rgba(255,90,90,.7)", background: "rgba(255,60,60,.10)", boxShadow: "0 0 32px -8px rgba(255,60,60,.45)" }}
        >
          <div className="flex items-start gap-3">
            <span className="icon-chip w-10 h-10 shrink-0 text-lg text-red-300 border-red-500/40 bg-red-500/10" aria-hidden="true">⛔</span>
            <div className="min-w-0">
              <p className="eyebrow text-red-300">AÇÃO NECESSÁRIA — NADA SERÁ APROVADO ATÉ CORRIGIR</p>
              <p className="font-black text-lg leading-snug text-red-300 mt-1">APROVAÇÃO IMPOSSÍVEL NO MOMENTO — CHAVE DE SERVIÇO INVÁLIDA</p>
            </div>
          </div>
          <div className="divider" aria-hidden="true" />
          <p className="text-sm text-zinc-100 leading-relaxed">
            Você entrou no painel, mas a chave de serviço do Supabase no servidor está inválida ou ausente. Sem ela, o painel <b>não consegue listar os usuários nem aprovar ninguém</b> — abaixo aparece só a sua própria conta. Não é falta de cadastro: é a chave.
          </p>
          <p className="text-sm text-zinc-200 leading-relaxed">{serviceWarning || "A chave de serviço do Supabase no servidor está inválida. Sem ela o painel não consegue listar os usuários nem aprovar ninguém."}</p>
          <p className="text-sm text-zinc-300 leading-relaxed">
            Para corrigir: Supabase → Settings → API Keys → copie a chave <b>service_role</b> (secret) → Vercel → projeto viperai → Settings → Environment Variables → <b>SUPABASE_SERVICE_ROLE_KEY</b> → cole e salve → Deployments → Redeploy. Depois volte aqui e clique em “Recarregar lista”.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button className="btn py-2" onClick={testHealth} disabled={healthBusy}>{healthBusy ? "Testando…" : "Testar conexão com o banco"}</button>
            <button className="btn-ghost py-2" onClick={() => { void loadUsers(); void loadAudit(); }} disabled={loading}>{loading ? "Carregando…" : "Recarregar lista"}</button>
          </div>
        </div>
      )}

      <PageHeader
        eyebrow="Administração · Acesso restrito ao dono"
        title="Painel do Dono"
        description="Gerencie clientes, planos e aprovações. Toda ação é verificada no servidor e registrada no histórico de auditoria."
        actions={
          <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Ações do painel">
            <button className="btn-ghost" onClick={testHealth} disabled={healthBusy}>{healthBusy ? "Testando…" : "Testar conexão"}</button>
            <button className="btn-ghost" onClick={() => { void loadUsers(); void loadAudit(); }} disabled={loading}>{loading ? "Carregando…" : "Recarregar lista"}</button>
            <Link href="/config?aba=assinatura" className="btn-ghost">Gerenciar planos</Link>
            <Link href="/central" className="btn-ghost">Central de Vendas</Link>
            <button className="btn-ghost" onClick={checkExpiry} disabled={checkingExpiry}>{checkingExpiry ? "Conferindo…" : "Verificar expirações"}</button>
          </div>
        }
      />
      {myEmail && (
        <p className="card list-row px-4 py-3 text-xs text-zinc-500 fade-up">
          <span className="avatar avatar-sm shrink-0" aria-hidden="true">{(myEmail[0] ?? "?").toUpperCase()}</span>
          <span className="min-w-0">Logado como <b className="text-zinc-300 break-all">{myEmail}</b> (dono) — as aprovações valem para os outros usuários, nunca para a sua própria conta.</span>
          <span className="badge badge-green shrink-0 ml-auto">DONO</span>
        </p>
      )}

      {/* Acessos + feed de atividades no TOPO (pedido do dono 2026-12-19:
          saber se as pessoas estão acessando e o que fazem). */}
      <ActivityPanel authedFetch={authedFetch} />

      {expiryMsg && <p className="text-sm text-cyan-200 card border-cyan-500/40 bg-cyan-500/10 p-3 fade-up" role="status">{expiryMsg}</p>}
      {error && <p className="text-sm text-red-300 card border-red-500/40 p-3 fade-up" role="alert">{error}</p>}
      {health && (
        <p className={`text-sm card p-3 fade-up ${health.ok ? "text-cyan-200 border-cyan-500/40 bg-cyan-500/10" : "text-red-300 border-red-500/40 bg-red-500/10"}`} role="status">
          {health.ok ? "✅ " : "❌ "}{health.message}
        </p>
      )}
      {health?.rlsCheck === "warning" && health.rlsOffTables && health.rlsOffTables.length > 0 && (
        <p className="text-sm card p-3 fade-up text-amber-300 border-amber-400/50 bg-amber-400/10" role="alert">
          ⚠️ RLS desligado ou sem políticas nas tabelas: {health.rlsOffTables.join(", ")}. Sem RLS, os dados dessas tabelas podem ficar expostos — revise as políticas no Supabase.
        </p>
      )}

      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 fade-up-1" aria-label="Estatísticas">
        {statCards.map(([label, value, desc, tone], i) => (
          <div
            key={label}
            className={`card stat-card hover-lift p-4 anim-slide-up ${tone === "attention" ? "border-amber-400/50" : tone === "danger" ? "border-red-500/40" : ""}`}
            style={{
              animationDelay: `${i * 50}ms`,
              ...(tone === "attention" ? { background: "rgba(255,190,60,.06)", boxShadow: "0 0 28px -10px rgba(255,190,60,.45)" } : {}),
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs text-zinc-400 leading-snug">{label}</div>
              {tone === "attention" && <span className="badge badge-amber shrink-0">Decisão</span>}
              {tone === "danger" && Number(value) > 0 && <span className="badge border-red-500/40 bg-red-500/10 text-red-300 shrink-0">Atenção</span>}
            </div>
            <div className={`mono text-3xl font-bold mt-1 ${tone === "attention" ? "text-amber-300" : tone === "danger" ? "text-red-300" : "text-cyan-400"}`}>{value}</div>
            <div className="text-[11px] text-zinc-500 mt-1 leading-snug">{desc}</div>
          </div>
        ))}
      </section>

      {rawUsers && (
        <section className="card card-premium p-4 sm:p-5 space-y-2 fade-up-2" aria-label="Diagnóstico da API">
          <p className="font-bold flex items-center gap-2"><span className="icon-chip" aria-hidden="true">◉</span>Diagnóstico da API</p>
          <p className="text-sm text-zinc-300 leading-relaxed">
            A API devolveu {Array.isArray(rawUsers.users) ? rawUsers.users.length : 0} usuário(s) · total {stats?.total ?? "—"} · pendentes {stats?.pending ?? "—"} · ativos {stats?.active ?? "—"} · bloqueados {stats?.blocked ?? "—"} · chave de serviço inválida: {serviceKeyInvalid ? "sim" : "não"} · papel da chave: {rawUsers.serviceKeyRole ?? "—"} · e-mails indisponíveis: {rawUsers.emailsUnavailable ? "sim" : "não"}
          </p>
          <details>
            <summary className="text-sm text-cyan-300 cursor-pointer flex min-h-[44px] items-center">Ver resposta bruta da API</summary>
            <pre className="text-xs whitespace-pre-wrap break-all mt-2 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-3">{JSON.stringify(rawUsers, null, 2)}</pre>
          </details>
        </section>
      )}

      <section className="card p-4 sm:p-5 space-y-4 fade-up-2">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">LISTA DE USUÁRIOS</p>
            <h2 className="section-title mt-1">Usuários</h2>
          </div>
          {!loading && users.length > 0 && (
            <p className="hint">{users.length} usuário(s) na lista</p>
          )}
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <label className="flex-1 min-w-[12rem]">
            Pesquisar por nome ou e-mail
            <input type="text" placeholder="Ex.: maria@email.com" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label className="flex-1 min-w-[10rem]">
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">Todos os status</option>
              <option value="pending">Aguardando aprovação</option>
              <option value="active">Ativos</option>
              <option value="blocked">Bloqueados</option>
            </select>
          </label>
          <label className="flex-1 min-w-[10rem]">
            Plano
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)}>
              <option value="all">Todos os planos</option>
              {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <button className="btn-ghost w-full sm:w-auto" onClick={() => { setSearch(""); setStatusFilter("all"); setPlanFilter("all"); }}>Limpar filtros</button>
        </div>

        {loading ? (
          <div className="space-y-2" role="status" aria-label="Carregando usuários">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 w-full" />)}
          </div>
        ) : users.length === 0 ? (
          <EmptyState title="Nenhum usuário encontrado" description={serviceKeyInvalid ? "Corrija a chave de serviço no aviso acima e clique em “Recarregar lista”." : "Ajuste a busca ou os filtros — ou aguarde o primeiro cadastro."} />
        ) : (
          <>
          <div className="tbl-wrap hidden md:block -mx-1">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Usuário</th>
                  <th>Plano</th>
                  <th>Status do plano</th>
                  <th>Conta</th>
                  <th>Criado em</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  return (
                    <tr key={u.id} className="align-top">
                      <td>
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="avatar avatar-sm shrink-0" aria-hidden="true">{initialsFor(u)}</span>
                          <div className="min-w-0">
                            <div className="font-bold text-white break-all leading-snug">{u.name ?? "Sem nome"}</div>
                            <div className="text-xs text-zinc-400 break-all">{u.email ?? "e-mail indisponível"}</div>
                            {u.role === "owner" && <span className="badge badge-green mt-1">DONO</span>}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap">{u.plan ? PLANS.find((p) => p.id === u.plan)?.name ?? u.plan : "—"}</td>
                      <td>
                        {planStatusBadge(u.planStatus)}
                        {u.planExpiresAt && u.planStatus !== "none" && (
                          <div className="text-[11px] text-zinc-500 mt-1 whitespace-nowrap">vence {fmtDate(u.planExpiresAt)}</div>
                        )}
                      </td>
                      <td>{statusPill(u.status)}</td>
                      <td className="text-zinc-400 whitespace-nowrap">{fmtDate(u.createdAt)}</td>
                      <td>{renderActions(u)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul className="md:hidden grid gap-3" aria-label="Usuários">
            {users.map((u, i) => (
              <li key={u.id} className="card hover-lift p-4 space-y-3 anim-slide-up" style={{ animationDelay: `${i * 50}ms` }}>
                <div className="flex items-start gap-3 min-w-0">
                  <span className="avatar shrink-0" aria-hidden="true">{initialsFor(u)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold break-words leading-snug">{u.name ?? "Sem nome"}</div>
                    <div className="text-xs text-zinc-400 break-all">{u.email ?? "e-mail indisponível"}</div>
                    {u.role === "owner" && <span className="badge badge-green mt-1">DONO</span>}
                  </div>
                  {statusPill(u.status)}
                </div>
                <div className="divider" aria-hidden="true" />
                <div className="flex flex-wrap gap-2 items-center text-sm">
                  <span className="text-zinc-300">{u.plan ? PLANS.find((p) => p.id === u.plan)?.name ?? u.plan : "Sem plano"}</span>
                  {planStatusBadge(u.planStatus)}
                </div>
                <div className="text-xs text-zinc-500">Criado em {fmtDate(u.createdAt)}{u.planExpiresAt && u.planStatus !== "none" ? ` · vence ${fmtDate(u.planExpiresAt)}` : ""}</div>
                <div className="divider" aria-hidden="true" />
                {renderActions(u)}
              </li>
            ))}
          </ul>
          </>
        )}
        <p className="hint">Você não pode alterar o próprio status ou plano, nem o de outro dono. Aprovações, recusas, bloqueios e trocas de plano ficam no histórico abaixo.</p>
      </section>

      <section className="card p-4 sm:p-5 space-y-3 fade-up-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-lg flex items-center gap-2"><span className="icon-chip" aria-hidden="true">≡</span>Histórico de auditoria</h2>
          {audit.length > 0 && <span className="badge badge-gray">{audit.length} registro(s)</span>}
        </div>
        {auditWarning && <p className="text-sm text-amber-300">{auditWarning}</p>}
        {audit.length === 0 ? (
          <EmptyState title="Histórico vazio" description="Nenhuma ação administrativa registrada ainda." />
        ) : (
          <ul className="text-sm max-h-80 overflow-y-auto">
            {audit.map((a) => (
              <li key={a.id} className="list-row flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-white/5 px-2 pb-2.5 mb-2.5 last:border-0 last:mb-0 last:pb-0">
                <span className="text-zinc-500 text-xs mono shrink-0">{fmtDate(a.created_at)}</span>
                <b className="text-white break-words min-w-0">{ACTION_LABEL[a.action] ?? a.action}</b>
                <span className="text-zinc-400 break-all">{a.target_email ?? a.target_name ?? (a.target_user_id ? `usuário ${a.target_user_id.slice(0, 8)}…` : "")}</span>
                {a.details && typeof a.details === "object" && (a.details as any).previousPlan && (
                  <span className="badge badge-gray">plano anterior: {String((a.details as any).previousPlan)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

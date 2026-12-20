"use client";
// Painel do Dono — Acessos + Feed de atividades (só o dono; a API
// /api/admin/activity verifica a role no servidor em cada chamada).
// Topo: quantos acessaram hoje / última hora / 7 dias / total, e a
// lista por pessoa com último acesso. Embaixo: feed de tudo que as
// pessoas fazem ("Fulano salvou um lead"), com filtros por tipo,
// pessoa e busca, e contadores hoje/total por tipo.
// Atualiza sozinho a cada 60s e no botão Atualizar.
import { useCallback, useEffect, useRef, useState } from "react";
import EmptyState from "../ui/EmptyState";
import { PLANS } from "../../lib/plans";

interface AccessSummary {
  totalUsers: number;
  today: number;
  lastHour: number;
  last15Min: number;
  last7Days: number;
  neverSeen: number;
}
interface ActivityUser {
  id: string;
  name: string;
  email: string | null;
  role: string;
  status: string;
  plan: string | null;
  createdAt: string | null;
  lastAccessAt: string | null;
  lastAccessSource: string | null;
  activityCount: number;
}
interface ActivityEvent {
  id: string;
  type: string;
  userId: string | null;
  userName: string;
  userEmail: string | null;
  action: string;
  detail: string;
  at: string;
}
interface Payload {
  ok: boolean;
  generatedAt: string;
  presenceAvailable: boolean;
  warnings: string[];
  access: AccessSummary;
  users: ActivityUser[];
  counts: Record<string, { total: number | null; today: number | null }>;
  totalEvents: number;
  events: ActivityEvent[];
}

const TYPE_META: Record<string, { label: string; icon: string }> = {
  cadastro: { label: "Cadastros", icon: "👋" },
  lead: { label: "Leads salvos", icon: "🎯" },
  busca: { label: "Buscas", icon: "🔎" },
  site: { label: "Sites publicados", icon: "🌐" },
  venda: { label: "Vendas registradas", icon: "💸" },
  cardapio: { label: "Cardápios", icon: "🍽️" },
  infoproduto: { label: "Infoprodutos (LAB)", icon: "🧪" },
  shop: { label: "Vídeos Shop", icon: "🎬" },
  missao: { label: "Missões", icon: "🏁" },
  pagamento: { label: "Pagamentos", icon: "💳" },
  plano: { label: "Planos ativados", icon: "⭐" },
  admin: { label: "Ações do dono", icon: "🛡️" },
  grupo: { label: "Grupos salvos", icon: "👥" },
  meta: { label: "Metas", icon: "🏆" },
};

function relativeTime(iso: string | null): string {
  if (!iso) return "nunca";
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return "—";
  if (diff < 60_000) return "agora mesmo";
  const min = Math.floor(diff / 60_000);
  if (min < 60) return `há ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `há ${hours}h${min % 60 ? ` ${min % 60}min` : ""}`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function absoluteTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

function initials(name: string): string {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[1][0] : "")).toUpperCase();
}

function presenceDot(lastAccessAt: string | null): { cls: string; label: string } {
  if (!lastAccessAt) return { cls: "bg-zinc-600", label: "sem acesso registrado" };
  const diff = Date.now() - new Date(lastAccessAt).getTime();
  if (diff <= 15 * 60_000) return { cls: "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.9)]", label: "ativo agora" };
  if (diff <= 60 * 60_000) return { cls: "bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,.8)]", label: "ativo na última hora" };
  if (diff <= 24 * 60 * 60_000) return { cls: "bg-amber-400", label: "acessou nas últimas 24h" };
  return { cls: "bg-zinc-600", label: "sumido há mais de 1 dia" };
}

export default function ActivityPanel({
  authedFetch,
}: {
  authedFetch: (input: string, init?: RequestInit) => Promise<Response>;
}) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [search, setSearch] = useState("");
  const firstLoad = useRef(true);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (userFilter !== "all") params.set("user", userFilter);
      if (search.trim()) params.set("q", search.trim());
      const res = await authedFetch(`/api/admin/activity?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error ?? "Não foi possível carregar as atividades.");
      } else {
        setData(json as Payload);
        setError("");
      }
    } catch {
      setError("Falha de rede ao carregar as atividades.");
    }
    setLoading(false);
    firstLoad.current = false;
  }, [authedFetch, typeFilter, userFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, search ? 400 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  // Atualização automática a cada 60s (só com a aba visível).
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const access = data?.access;
  const accessCards: [string, number | string, string][] = [
    ["Acessaram hoje", access ? access.today : "—", "pessoas com acesso desde meia-noite"],
    ["Ativos na última hora", access ? access.lastHour : "—", access ? `${access.last15Min} ativo(s) agora (15 min)` : ""],
    ["Acessaram em 7 dias", access ? access.last7Days : "—", "pessoas que apareceram na semana"],
    ["Total de usuários", access ? access.totalUsers : "—", access && access.neverSeen > 0 ? `${access.neverSeen} sem acesso registrado` : "todos já apareceram"],
  ];

  return (
    <section className="space-y-4 fade-up-1" aria-label="Acessos e atividades">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="eyebrow">QUEM ESTÁ USANDO A AURORA</p>
          <h2 className="section-title mt-1">Acessos e atividades</h2>
          <p className="hint mt-1">
            Último acesso de cada pessoa e tudo que elas fazem na plataforma.
            {data && <> Atualizado {relativeTime(data.generatedAt)} · atualiza sozinho a cada 1 min.</>}
          </p>
        </div>
        <button className="btn-ghost shrink-0" onClick={() => { setLoading(true); void load(); }} disabled={loading}>
          {loading ? "Atualizando…" : "↻ Atualizar"}
        </button>
      </div>

      {error && <p className="text-sm text-red-300 card border-red-500/40 p-3" role="alert">{error}</p>}

      {data && !data.presenceAvailable && (
        <p className="text-sm card p-3 text-amber-300 border-amber-400/50 bg-amber-400/10" role="status">
          ⚠️ Registro de presença ainda não ligado: por enquanto o “último acesso” usa o último login e a
          última ação de cada pessoa — quem só abriu o app sem fazer nada pode não aparecer. Para ligar de
          vez, rode o arquivo <b>supabase/presence.sql</b> no Supabase (SQL Editor → colar → Run).
        </p>
      )}
      {data && data.warnings.length > 0 && (
        <p className="text-xs text-zinc-400 card p-3" role="status">
          {data.warnings.join(" ")}
        </p>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Resumo de acessos">
        {accessCards.map(([label, value, desc], i) => (
          <div key={label} className="card stat-card hover-lift p-4 anim-slide-up" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="text-xs text-zinc-400 leading-snug">{label}</div>
            <div className="mono text-3xl font-bold mt-1 text-cyan-400">{value}</div>
            <div className="text-[11px] text-zinc-500 mt-1 leading-snug">{desc}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5 items-start">
        {/* Lista por pessoa: último acesso */}
        <div className="card p-4 sm:p-5 space-y-3 lg:col-span-2 min-w-0">
          <h3 className="font-bold flex items-center gap-2">
            <span className="icon-chip" aria-hidden="true">👀</span>Último acesso de cada pessoa
          </h3>
          {loading && !data ? (
            <div className="space-y-2" role="status" aria-label="Carregando acessos">
              {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 w-full" />)}
            </div>
          ) : !data || data.users.length === 0 ? (
            <EmptyState title="Nenhum usuário ainda" description="Quando alguém se cadastrar, o último acesso aparece aqui." />
          ) : (
            <ul className="max-h-[28rem] overflow-y-auto pr-1" aria-label="Usuários por último acesso">
              {data.users.map((u) => {
                const dot = presenceDot(u.lastAccessAt);
                return (
                  <li key={u.id} className="list-row flex-wrap items-center gap-x-3 gap-y-1 border-b border-white/5 px-1 pb-2.5 mb-2.5 last:border-0 last:mb-0 last:pb-0">
                    <span className="relative shrink-0">
                      <span className="avatar avatar-sm" aria-hidden="true">{initials(u.name)}</span>
                      <span className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0b1226] ${dot.cls}`} title={dot.label} aria-label={dot.label} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm break-words leading-snug">
                        {u.name}
                        {u.role === "owner" && <span className="badge badge-green ml-2">DONO</span>}
                        {u.status === "pending" && <span className="badge badge-amber ml-2">aguardando aprovação</span>}
                        {u.status === "blocked" && <span className="badge border-red-500/40 bg-red-500/10 text-red-300 ml-2">bloqueado</span>}
                      </div>
                      <div className="text-xs text-zinc-400 break-all">
                        {u.email ?? "e-mail indisponível"}
                        {u.plan ? ` · plano ${PLANS.find((p) => p.id === u.plan)?.name ?? u.plan}` : " · sem plano"}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-cyan-300">{relativeTime(u.lastAccessAt)}</div>
                      <div className="text-[11px] text-zinc-500">
                        {u.lastAccessAt ? `${absoluteTime(u.lastAccessAt)} · ${u.lastAccessSource ?? ""}` : "sem registro"}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="hint">
            Bolinha verde = ativo nos últimos 15 min · azul = última hora · amarela = últimas 24h.
          </p>
        </div>

        {/* Feed de atividades */}
        <div className="card p-4 sm:p-5 space-y-3 lg:col-span-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold flex items-center gap-2">
              <span className="icon-chip" aria-hidden="true">⚡</span>O que as pessoas fizeram
            </h3>
            {data && <span className="badge badge-gray">{data.totalEvents} registro(s)</span>}
          </div>

          {data && (
            <div className="flex flex-wrap gap-1.5" aria-label="Contadores por tipo">
              {Object.entries(TYPE_META).map(([type, meta]) => {
                const c = data.counts[type];
                if (!c || (c.total === 0 && typeFilter !== type)) return null;
                const active = typeFilter === type;
                return (
                  <button
                    key={type}
                    onClick={() => setTypeFilter(active ? "all" : type)}
                    className={`badge min-h-[36px] px-2.5 ${active ? "badge-green" : "badge-gray"}`}
                    title={`${meta.label}: ${c.today ?? "—"} hoje · ${c.total ?? "—"} no total. Toque para filtrar.`}
                  >
                    {meta.icon} {meta.label}: <b>{c.today ?? "—"} hoje</b> · {c.total ?? "—"} total
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap gap-3 items-end">
            <label className="flex-1 min-w-[10rem]">
              Tipo de ação
              <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                <option value="all">Tudo</option>
                {Object.entries(TYPE_META).map(([type, meta]) => (
                  <option key={type} value={type}>{meta.icon} {meta.label}</option>
                ))}
              </select>
            </label>
            <label className="flex-1 min-w-[10rem]">
              Pessoa
              <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)}>
                <option value="all">Todas as pessoas</option>
                {(data?.users ?? []).map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
            </label>
            <label className="flex-1 min-w-[10rem]">
              Buscar no feed
              <input
                type="text"
                placeholder="Ex.: pizzaria, venda, nome…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {(typeFilter !== "all" || userFilter !== "all" || search) && (
              <button className="btn-ghost w-full sm:w-auto" onClick={() => { setTypeFilter("all"); setUserFilter("all"); setSearch(""); }}>
                Limpar filtros
              </button>
            )}
          </div>

          {loading && !data ? (
            <div className="space-y-2" role="status" aria-label="Carregando atividades">
              {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12 w-full" />)}
            </div>
          ) : !data || data.events.length === 0 ? (
            <EmptyState
              title={typeFilter !== "all" || userFilter !== "all" || search ? "Nada com esse filtro" : "Nenhuma atividade registrada ainda"}
              description={
                typeFilter !== "all" || userFilter !== "all" || search
                  ? "Troca o filtro ou limpa a busca pra ver o resto do feed."
                  : "Quando alguém salvar um lead, buscar empresas, publicar um site ou registrar uma venda, aparece aqui na hora."
              }
            />
          ) : (
            <ul className="max-h-[36rem] overflow-y-auto pr-1" aria-label="Feed de atividades">
              {data.events.map((e) => (
                <li key={e.id} className="list-row items-start gap-3 border-b border-white/5 px-1 pb-3 mb-3 last:border-0 last:mb-0 last:pb-0">
                  <span className="icon-chip w-9 h-9 shrink-0 text-base" aria-hidden="true">
                    {TYPE_META[e.type]?.icon ?? "•"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug break-words">
                      <b className="text-white">{e.userName}</b>{" "}
                      <span className="text-zinc-200">{e.action}</span>
                    </p>
                    {e.detail && (
                      <p className="text-xs text-zinc-400 break-words mt-0.5">{e.detail}</p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-cyan-300 whitespace-nowrap">{relativeTime(e.at)}</div>
                    <div className="text-[11px] text-zinc-500 whitespace-nowrap">{absoluteTime(e.at)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">
            O feed mostra o que ficou gravado no banco (lead salvo, busca, site, venda, cardápio,
            infoproduto, vídeo, missão, pagamento, cadastro…). Ação sem registro no banco não
            aparece retroativamente.
          </p>
        </div>
      </div>
    </section>
  );
}

"use client";
// AURORA Members — vitrine de quem está na plataforma (só olhar).
// Dados seguros vindos de /api/members (sem e-mail/telefone/status
// para usuário comum). Busca por nome, cards em grade, claro/escuro.
import { useEffect, useMemo, useState } from "react";
import Avatar from "../../components/Avatar";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import { getSupabase } from "../../lib/supabase";

interface Member {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: "owner" | "member";
  roleLabel: string;
  planLabel: string | null;
  memberSince: string | null;
  isYou: boolean;
  status?: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  active: "Ativo",
  pending: "Aguardando aprovação",
  blocked: "Bloqueado",
};

function sinceLabel(iso: string | null): string {
  if (!iso) return "Membro AURORA AI";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Membro AURORA AI";
  return `Desde ${d.toLocaleDateString("pt-BR", { month: "short", year: "numeric" })}`;
}

export default function MembersPage() {
  const [members, setMembers] = useState<Member[] | null>(null);
  const [viewerIsOwner, setViewerIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = getSupabase();
        const { data } = sb ? await sb.auth.getSession() : { data: { session: null } };
        const token = data.session?.access_token;
        if (!token) {
          if (alive) setError("Faça login para ver os membros da AURORA AI.");
          return;
        }
        const res = await fetch("/api/members", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar os membros.");
        if (alive) {
          setMembers(Array.isArray(payload.members) ? payload.members : []);
          setViewerIsOwner(Boolean(payload.viewerIsOwner));
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Não foi possível carregar os membros.");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!members) return [];
    return q ? members.filter((m) => m.name.toLowerCase().includes(q)) : members;
  }, [members, query]);

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="Comunidade · AURORA Members"
        title="AURORA Members"
        description={<>Quem está dentro da plataforma. {members ? `${members.length} ${members.length === 1 ? "membro" : "membros"}.` : ""}{viewerIsOwner ? " Como dono, você vê todos, inclusive aguardando aprovação." : ""}</>}
        actions={members ? <span className="badge badge-green">{members.length} {members.length === 1 ? "membro" : "membros"}</span> : undefined}
      />

      <label className="block w-full max-w-md">
        <span className="sr-only">Buscar membro pelo nome</span>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar pelo nome…"
        />
      </label>

      {error ? (
        <ErrorBox message={error} />
      ) : members === null ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label="Carregando membros">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card p-5">
              <div className="skeleton h-14 w-14 rounded-full" />
              <div className="skeleton mt-4 h-4 w-2/3 rounded" />
              <div className="skeleton mt-2 h-3 w-1/2 rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="Nenhum membro encontrado" description="Tenta outro nome na busca." action={query ? <button type="button" className="btn-ghost" onClick={() => setQuery("")}>Limpar busca</button> : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((m) => (
            <article key={m.id} className="card hover-lift p-5 min-w-0 animate-rise">
              <div className="flex items-center gap-3.5">
                <Avatar name={m.name} src={m.avatarUrl} size={56} />
                <div className="min-w-0">
                  <h2 className="truncate font-bold leading-snug">
                    {m.name}
                    {m.isYou && <span className="text-cyan-300"> (você)</span>}
                  </h2>
                  <p className="hint text-xs">{sinceLabel(m.memberSince)}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <span className={`badge ${m.role === "owner" ? "badge-green" : "badge-gray"}`}>{m.roleLabel}</span>
                {m.planLabel && <span className="badge badge-gray">Plano {m.planLabel}</span>}
                {viewerIsOwner && m.status && (
                  <span className={`badge ${m.status === "active" ? "badge-green" : m.status === "blocked" ? "badge-amber" : "badge-gray"}`}>
                    {STATUS_LABELS[m.status] ?? m.status}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="hint text-xs">Só nome, foto, papel e plano aparecem aqui — e-mail e telefone de ninguém são mostrados.</p>
    </div>
  );
}

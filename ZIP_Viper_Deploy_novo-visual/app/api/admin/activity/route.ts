// GET /api/admin/activity — feed de atividades + acessos (SÓ O DONO).
// Junta os registros REAIS que já existem nas tabelas da plataforma
// (leads, searches, sites, sales, menus, infoproducts, shop_videos,
// mission_events/progress, payments, admin_audit_log, saved_groups,
// goals, profiles) num feed único "Fulano salvou um lead", ordenado do
// mais recente pro mais antigo, com filtros por tipo/usuário/busca e
// contadores hoje/total por tipo.
//
// ACESSOS (pedido do dono: saber se as pessoas estão acessando):
// último acesso de cada pessoa = o mais recente entre
//   1) profiles.last_seen_at (presença leve gravada pelo app logado —
//      coluna criada pela migration supabase/presence.sql; SEM ela o
//      sistema funciona igual e avisa honestamente que falta rodar),
//   2) auth.users.last_sign_in_at (último login no Supabase Auth),
//   3) última atividade registrada nas tabelas acima.
// A fonte usada vai junto de cada pessoa — nada é inventado.
// Ação que não grava registro no banco não aparece retroativamente.
import { NextResponse } from "next/server";
import { AdminError, requireOwner } from "../../../../lib/admin-server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { MISSION_BY_ID } from "../../../../lib/missions";
import { PLANS } from "../../../../lib/plans";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const FETCH_PER_TABLE = 300;

type EventType =
  | "cadastro" | "lead" | "busca" | "site" | "venda" | "cardapio"
  | "infoproduto" | "shop" | "missao" | "pagamento" | "plano"
  | "admin" | "grupo" | "meta";

interface ActivityEvent {
  id: string;
  type: EventType;
  userId: string | null;
  userName: string;
  userEmail: string | null;
  action: string;
  detail: string;
  at: string;
}

const PLAN_NAME: Record<string, string> = Object.fromEntries(PLANS.map((p) => [p.id, p.name]));
const ADMIN_ACTION: Record<string, string> = {
  approve: "aprovou a conta de",
  user_rejected: "recusou a conta de",
  block: "bloqueou a conta de",
  unblock: "desbloqueou a conta de",
  plan_changed: "alterou o plano de",
  expiry_check: "conferiu as expirações de planos",
};
const PAYMENT_STATUS: Record<string, string> = {
  paid: "pagamento confirmado",
  approved: "pagamento confirmado",
  authorized: "assinatura autorizada",
  pending: "pagamento pendente",
  refused: "pagamento recusado",
  cancelled: "pagamento cancelado",
  canceled: "pagamento cancelado",
  refunded: "pagamento estornado",
  chargeback: "chargeback",
};

function money(cents: unknown): string | null {
  const n = typeof cents === "number" ? cents : Number(cents);
  if (!Number.isFinite(n)) return null;
  return (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Início do dia de hoje em São Paulo (UTC-3, sem horário de verão). */
function startOfTodaySP(): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return new Date(`${parts}T00:00:00-03:00`);
}

export async function GET(req: Request) {
  try {
    await requireOwner(req);
    const sb = getServiceSupabase();
    if (!sb) return NextResponse.json({ ok: false, error: "Supabase não configurado no servidor." }, { status: 503 });

    const url = new URL(req.url);
    const typeFilter = (url.searchParams.get("type") ?? "").trim();
    const userFilter = (url.searchParams.get("user") ?? "").trim();
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
    const limitRaw = Number(url.searchParams.get("limit") ?? 200);
    const limit = Number.isFinite(limitRaw) ? Math.min(500, Math.max(20, Math.floor(limitRaw))) : 200;

    const warnings: string[] = [];
    const todayStart = startOfTodaySP();
    const todayIso = todayStart.toISOString();

    // ---------- pessoas: profiles (RPC do painel) + Auth (e-mail/login) ----------
    interface Person {
      id: string; name: string | null; email: string | null; role: string;
      status: string; plan: string | null; createdAt: string | null;
      lastSignInAt: string | null; lastSeenAt: string | null;
    }
    const people = new Map<string, Person>();
    const { data: profileRows, error: profilesError } = await sb.rpc("admin_list_profiles");
    if (profilesError) {
      warnings.push("Não consegui listar os perfis (admin_list_profiles) — nomes podem faltar no feed.");
    }
    for (const p of (profileRows ?? []) as any[]) {
      people.set(p.id, {
        id: p.id, name: p.name ?? null, email: null, role: p.role ?? "user",
        status: p.status ?? "pending", plan: p.plan ?? null,
        createdAt: p.created_at ?? null, lastSignInAt: null, lastSeenAt: null,
      });
    }
    // plan_started_at não vem na RPC: leitura direta best-effort.
    const planStarted = new Map<string, string>();
    try {
      const { data } = await sb.from("profiles").select("id, plan, plan_started_at").limit(2000);
      for (const p of (data ?? []) as any[]) {
        if (p.plan_started_at) planStarted.set(p.id, p.plan_started_at);
        const person = people.get(p.id);
        if (person && !person.plan && p.plan) person.plan = p.plan;
      }
    } catch { /* segue sem evento de plano */ }

    // Presença leve (migration supabase/presence.sql). Sem a coluna,
    // presenceAvailable=false e o painel avisa — nada quebra.
    let presenceAvailable = false;
    {
      const { data, error } = await sb.from("profiles").select("id, last_seen_at").limit(2000);
      if (!error) {
        presenceAvailable = true;
        for (const p of (data ?? []) as any[]) {
          const person = people.get(p.id);
          if (person) person.lastSeenAt = p.last_seen_at ?? null;
        }
      }
    }

    const emailToId = new Map<string, string>();
    try {
      let page = 1;
      for (;;) {
        const { data: authUsers, error: authError } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
        if (authError) throw authError;
        for (const u of authUsers.users) {
          if (u.email) emailToId.set(u.email.toLowerCase(), u.id);
          const person = people.get(u.id);
          if (person) {
            person.email = u.email ?? null;
            person.lastSignInAt = u.last_sign_in_at ?? null;
          } else {
            people.set(u.id, {
              id: u.id, name: null, email: u.email ?? null, role: "user",
              status: "pending", plan: null, createdAt: u.created_at ?? null,
              lastSignInAt: u.last_sign_in_at ?? null, lastSeenAt: null,
            });
          }
        }
        if (authUsers.users.length < 1000 || page > 100) break;
        page += 1;
      }
    } catch (e) {
      console.error("[admin/activity] listUsers falhou", e);
      warnings.push("Não consegui ler e-mails/último login no Auth — o feed segue só com os nomes.");
    }

    const displayName = (userId: string | null, fallbackEmail?: string | null): { name: string; email: string | null } => {
      const person = userId ? people.get(userId) : undefined;
      if (person) return { name: person.name?.trim() || person.email || "Usuário sem nome", email: person.email };
      if (fallbackEmail) return { name: fallbackEmail, email: fallbackEmail };
      return { name: "Alguém", email: null };
    };

    // ---------- leitura tolerante de cada tabela ----------
    const fetchRows = async (
      table: string,
      select: string,
      orderCol = "created_at",
      apply?: (query: any) => any,
    ): Promise<any[]> => {
      try {
        let query: any = sb!.from(table).select(select).order(orderCol, { ascending: false }).limit(FETCH_PER_TABLE);
        if (apply) query = apply(query);
        const { data, error } = await query;
        if (error) throw error;
        return data ?? [];
      } catch (e: any) {
        console.error(`[admin/activity] tabela ${table} indisponível`, e?.message ?? e);
        warnings.push(`Tabela ${table} indisponível agora — eventos dela não entraram no feed.`);
        return [];
      }
    };

    const countRows = async (
      table: string,
      dateCol: string,
      apply?: (query: any) => any,
    ): Promise<{ total: number | null; today: number | null }> => {
      try {
        let totalQ: any = sb!.from(table).select("id", { count: "exact", head: true });
        let todayQ: any = sb!.from(table).select("id", { count: "exact", head: true }).gte(dateCol, todayIso);
        if (apply) { totalQ = apply(totalQ); todayQ = apply(todayQ); }
        const [t, d] = await Promise.all([totalQ, todayQ]);
        if (t.error || d.error) throw t.error ?? d.error;
        return { total: t.count ?? null, today: d.count ?? null };
      } catch {
        return { total: null, today: null };
      }
    };

    const [
      leads, searches, sites, sales, menus, infoproducts, shopVideos,
      missionEvents, missionDone, payments, audit, goals,
    ] = await Promise.all([
      fetchRows("leads", "id, user_id, name, niche, city, state, stage, score, created_at"),
      fetchRows("searches", "id, user_id, niche, city, state, results_count, created_at"),
      fetchRows("sites", "id, user_id, url, created_at"),
      fetchRows("sales", "id, user_id, client_name, amount_cents, sale_date, created_at"),
      fetchRows("menus", "id, user_id, name, url, created_at, updated_at"),
      fetchRows("infoproducts", "id, user_id, title, type, created_at, updated_at"),
      fetchRows("shop_videos", "id, user_id, product_name, price, created_at"),
      fetchRows("mission_events", "id, user_id, mission_id, value, created_at"),
      fetchRows("mission_progress", "user_id, mission_id, count, completed_at", "completed_at",
        (query: any) => query.not("completed_at", "is", null)),
      fetchRows("payments", "id, user_id, plan, status, gateway, amount_cents, payer_email, created_at"),
      fetchRows("admin_audit_log", "id, actor_id, target_user_id, action, details, created_at"),
      fetchRows("goals", "id, user_id, name, value_cents, period, created_at"),
    ]);

    // saved_groups: user_id pode não existir em banco antigo — tenta com, cai sem.
    let groups = await fetchRows("saved_groups", "id, user_id, platform, name, niche, city, created_at");
    if (groups.length === 0 && warnings.some((w) => w.includes("saved_groups"))) {
      const before = warnings.length;
      groups = await fetchRows("saved_groups", "id, platform, name, niche, city, created_at");
      if (groups.length > 0) warnings.splice(before - 1, 1);
    }

    // ---------- monta os eventos ----------
    const events: ActivityEvent[] = [];
    const push = (
      type: EventType, rowId: string, userId: string | null,
      action: string, detail: string, at: string | null, fallbackEmail?: string | null,
    ) => {
      if (!at) return;
      const who = displayName(userId, fallbackEmail);
      events.push({
        id: `${type}:${rowId}`, type, userId,
        userName: who.name, userEmail: who.email,
        action, detail, at,
      });
    };
    const joinDetail = (parts: (string | null | undefined)[]) =>
      parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" · ");

    for (const p of Array.from(people.values())) {
      push("cadastro", p.id, p.id, "criou conta na AURORA",
        joinDetail([p.status === "pending" ? "aguardando aprovação" : p.status === "blocked" ? "bloqueado" : "conta ativa",
          p.plan ? `plano ${PLAN_NAME[p.plan] ?? p.plan}` : "sem plano"]),
        p.createdAt);
      const started = planStarted.get(p.id);
      if (started && p.plan) {
        push("plano", p.id, p.id, `teve o plano ${PLAN_NAME[p.plan] ?? p.plan} ativado`, "", started);
      }
    }
    for (const r of leads) {
      push("lead", r.id, r.user_id, "salvou um lead",
        joinDetail([r.name, r.niche, r.city ? `${r.city}${r.state ? "/" + r.state : ""}` : null,
          typeof r.score === "number" && r.score > 0 ? `score ${r.score}` : null, r.stage]),
        r.created_at);
    }
    for (const r of searches) {
      push("busca", r.id, r.user_id, "fez uma busca de empresas",
        joinDetail([r.niche, r.city ? `em ${r.city}${r.state ? "/" + r.state : ""}` : null,
          typeof r.results_count === "number" ? `${r.results_count} resultado(s)` : null]),
        r.created_at);
    }
    for (const r of sites) {
      push("site", r.id, r.user_id, "publicou um site", r.url ?? "", r.created_at);
    }
    for (const r of sales) {
      push("venda", r.id, r.user_id, "registrou uma venda",
        joinDetail([r.client_name, money(r.amount_cents)]), r.created_at);
    }
    for (const r of menus) {
      push("cardapio", r.id, r.user_id, "publicou um cardápio digital",
        joinDetail([r.name, r.url]), r.created_at);
      if (r.updated_at && r.created_at && new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 60_000) {
        push("cardapio", `${r.id}:upd`, r.user_id, "atualizou um cardápio digital",
          joinDetail([r.name, r.url]), r.updated_at);
      }
    }
    for (const r of infoproducts) {
      push("infoproduto", r.id, r.user_id, `criou um infoproduto no LAB`,
        joinDetail([r.title, r.type]), r.created_at);
      if (r.updated_at && r.created_at && new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 60_000) {
        push("infoproduto", `${r.id}:upd`, r.user_id, "editou um infoproduto no LAB",
          joinDetail([r.title, r.type]), r.updated_at);
      }
    }
    for (const r of shopVideos) {
      push("shop", r.id, r.user_id, "gerou um vídeo do Shop",
        joinDetail([r.product_name, r.price]), r.created_at);
    }
    for (const r of missionEvents) {
      const mission = MISSION_BY_ID[r.mission_id];
      push("missao", r.id, r.user_id, "avançou numa missão",
        joinDetail([mission?.title ?? r.mission_id,
          typeof r.value === "number" && r.value > 1 ? `+${r.value}` : null]),
        r.created_at);
    }
    for (const r of missionDone) {
      const mission = MISSION_BY_ID[r.mission_id];
      push("missao", `${r.user_id}:${r.mission_id}:${r.completed_at}`, r.user_id,
        "completou uma missão do dia", mission?.title ?? r.mission_id, r.completed_at);
    }
    for (const r of payments) {
      const payerId = r.user_id ?? (r.payer_email ? emailToId.get(String(r.payer_email).toLowerCase()) ?? null : null);
      push("pagamento", r.id, payerId,
        PAYMENT_STATUS[String(r.status ?? "").toLowerCase()] ?? `pagamento (${r.status ?? "?"})`,
        joinDetail([r.plan && r.plan !== "unknown" ? `plano ${PLAN_NAME[r.plan] ?? r.plan}` : null,
          money(r.amount_cents), r.gateway]),
        r.created_at, r.payer_email ?? null);
    }
    for (const r of audit) {
      const target = r.target_user_id ? displayName(r.target_user_id) : null;
      const label = ADMIN_ACTION[r.action] ?? `ação administrativa (${r.action})`;
      push("admin", r.id, r.actor_id,
        target ? `${label} ${target.name}` : label,
        joinDetail([target?.email,
          r.details && typeof r.details === "object" && (r.details as any).plan
            ? `plano ${PLAN_NAME[String((r.details as any).plan)] ?? (r.details as any).plan}` : null]),
        r.created_at);
    }
    for (const r of groups) {
      push("grupo", r.id, r.user_id ?? null, "salvou um grupo no diretório",
        joinDetail([r.name, r.platform, r.niche, r.city]), r.created_at);
    }
    for (const r of goals) {
      push("meta", r.id, r.user_id, "criou uma meta",
        joinDetail([r.name, money(r.value_cents), r.period]), r.created_at);
    }

    events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

    // ---------- último acesso por pessoa ----------
    const lastActivityByUser = new Map<string, string>();
    const activityCountByUser = new Map<string, number>();
    for (const e of events) {
      if (!e.userId) continue;
      activityCountByUser.set(e.userId, (activityCountByUser.get(e.userId) ?? 0) + 1);
      const prev = lastActivityByUser.get(e.userId);
      if (!prev || new Date(e.at).getTime() > new Date(prev).getTime()) {
        lastActivityByUser.set(e.userId, e.at);
      }
    }

    const now = Date.now();
    const users = Array.from(people.values()).map((p) => {
      const candidates: { at: string; source: string }[] = [];
      if (p.lastSeenAt) candidates.push({ at: p.lastSeenAt, source: "app aberto" });
      if (p.lastSignInAt) candidates.push({ at: p.lastSignInAt, source: "último login" });
      const lastAct = lastActivityByUser.get(p.id);
      if (lastAct) candidates.push({ at: lastAct, source: "última ação" });
      candidates.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
      const best = candidates[0] ?? null;
      return {
        id: p.id,
        name: p.name?.trim() || p.email || "Usuário sem nome",
        email: p.email,
        role: p.role,
        status: p.status,
        plan: p.plan,
        createdAt: p.createdAt,
        lastSignInAt: p.lastSignInAt,
        lastSeenAt: p.lastSeenAt,
        lastAccessAt: best?.at ?? null,
        lastAccessSource: best?.source ?? null,
        activityCount: activityCountByUser.get(p.id) ?? 0,
      };
    }).sort((a, b) =>
      new Date(b.lastAccessAt ?? 0).getTime() - new Date(a.lastAccessAt ?? 0).getTime());

    const accessedSince = (msAgo: number) =>
      users.filter((u) => u.lastAccessAt && now - new Date(u.lastAccessAt).getTime() <= msAgo).length;
    const access = {
      totalUsers: users.length,
      today: users.filter((u) => u.lastAccessAt && new Date(u.lastAccessAt).getTime() >= todayStart.getTime()).length,
      lastHour: accessedSince(60 * 60 * 1000),
      last15Min: accessedSince(15 * 60 * 1000),
      last7Days: accessedSince(7 * 24 * 60 * 60 * 1000),
      neverSeen: users.filter((u) => !u.lastAccessAt).length,
    };

    // ---------- contadores hoje/total por tipo (count real no banco) ----------
    const [
      cCadastro, cLead, cBusca, cSite, cVenda, cCardapio, cInfo, cShop,
      cMissaoEv, cMissaoDone, cPagamento, cAdmin, cGrupo, cMeta,
    ] = await Promise.all([
      countRows("profiles", "created_at"),
      countRows("leads", "created_at"),
      countRows("searches", "created_at"),
      countRows("sites", "created_at"),
      countRows("sales", "created_at"),
      countRows("menus", "created_at"),
      countRows("infoproducts", "created_at"),
      countRows("shop_videos", "created_at"),
      countRows("mission_events", "created_at"),
      countRows("mission_progress", "completed_at", (query: any) => query.not("completed_at", "is", null)),
      countRows("payments", "created_at"),
      countRows("admin_audit_log", "created_at"),
      countRows("saved_groups", "created_at"),
      countRows("goals", "created_at"),
    ]);
    const sumCounts = (
      a: { total: number | null; today: number | null },
      b: { total: number | null; today: number | null },
    ) => ({
      total: a.total === null && b.total === null ? null : (a.total ?? 0) + (b.total ?? 0),
      today: a.today === null && b.today === null ? null : (a.today ?? 0) + (b.today ?? 0),
    });
    const counts: Record<string, { total: number | null; today: number | null }> = {
      cadastro: cCadastro, lead: cLead, busca: cBusca, site: cSite, venda: cVenda,
      cardapio: cCardapio, infoproduto: cInfo, shop: cShop,
      missao: sumCounts(cMissaoEv, cMissaoDone), pagamento: cPagamento,
      admin: cAdmin, grupo: cGrupo, meta: cMeta,
    };

    // ---------- filtros do feed ----------
    const filtered = events.filter((e) => {
      if (typeFilter && typeFilter !== "all" && e.type !== typeFilter) return false;
      if (userFilter && userFilter !== "all" && e.userId !== userFilter) return false;
      if (q) {
        const hay = `${e.userName} ${e.userEmail ?? ""} ${e.action} ${e.detail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return NextResponse.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      presenceAvailable,
      warnings,
      access,
      users,
      counts,
      totalEvents: filtered.length,
      events: filtered.slice(0, limit),
    });
  } catch (e: any) {
    if (e instanceof AdminError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    }
    console.error("[admin/activity] erro", e);
    return NextResponse.json({ ok: false, error: "Erro interno ao ler as atividades." }, { status: 500 });
  }
}

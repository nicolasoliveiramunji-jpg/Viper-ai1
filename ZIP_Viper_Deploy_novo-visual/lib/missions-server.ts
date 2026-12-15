// Servidor — Ranking + Missões Diárias.
// Dia sempre em America/Sao_Paulo. Eventos automáticos são gravados
// pelas rotas reais (Hunter/Studio/Publicar); venda vem da tabela
// sales. Conclusão gravada uma vez por missão/dia. Tudo best-effort: se a migration
// ainda não rodou, nada aqui quebra as rotas existentes.
import { MISSIONS, MISSION_BY_ID, targetsForTier, tierFromHistory, TIER_LABEL } from "./missions";
import { getServiceSupabase } from "./supabase-server";

type SB = NonNullable<ReturnType<typeof getServiceSupabase>>;

/** Hoje em America/Sao_Paulo como YYYY-MM-DD. */
export function todaySP(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Início/fim do dia SP em ISO UTC (Brasil sem horário de verão: -03). */
export function dayBoundsSP(day: string): { start: string; end: string } {
  const start = new Date(`${day}T03:00:00.000Z`);
  return { start: start.toISOString(), end: new Date(start.getTime() + 86400000).toISOString() };
}

/** Grava evento automático de missão. Nunca lança. */
export async function recordMissionEvent(uid: string, missionId: string, value = 1): Promise<void> {
  try {
    if (!MISSION_BY_ID[missionId]) return;
    const sb = getServiceSupabase();
    if (!sb) return;
    await sb.from("mission_events").insert({ user_id: uid, mission_id: missionId, day: todaySP(), value: Math.max(1, Math.min(500, Math.round(value) || 1)) });
  } catch { /* migration pendente ou rede: missão não pode quebrar a rota */ }
}

export interface MissionState {
  id: string; count: number; target: number;
  done: boolean; kind: "auto" | "manual";
}

async function countToday(sb: SB, table: string, uid: string, day: string, extra?: (q: any) => any): Promise<number> {
  try {
    const { start, end } = dayBoundsSP(day);
    let q: any = sb.from(table).select("id", { count: "exact", head: true })
      .eq("user_id", uid).gte("created_at", start).lt("created_at", end);
    if (extra) q = extra(q);
    const { count, error } = await q;
    return error ? 0 : count ?? 0;
  } catch { return 0; }
}

/**
 * Estado das missões de hoje + total de missões feitas e streak.
 */
export async function getMissionsState(sb: SB, uid: string) {
  const day = todaySP();
  const { start, end } = dayBoundsSP(day);

  const [eventsRes, progressRes, salesToday, sitesToday] = await Promise.all([
    sb.from("mission_events").select("mission_id, value").eq("user_id", uid).eq("day", day).limit(500),
    sb.from("mission_progress").select("mission_id, count, completed_at").eq("user_id", uid).eq("day", day),
    sb.from("sales").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("sale_date", day),
    countToday(sb, "sites", uid, day),
  ]);

  const eventCounts: Record<string, number> = {};
  for (const e of eventsRes.data ?? []) eventCounts[e.mission_id] = (eventCounts[e.mission_id] ?? 0) + (e.value ?? 1);
  const saved: Record<string, { count: number; done: boolean }> = {};
  for (const p of progressRes.data ?? []) saved[p.mission_id] = { count: p.count ?? 0, done: Boolean(p.completed_at) };

  const counts: Record<string, number> = {
    prospectar: eventCounts["prospectar"] ?? 0,
    abordar: saved["abordar"]?.count ?? 0,
    gerar_site: eventCounts["gerar_site"] ?? 0,
    publicar: Math.max(eventCounts["publicar"] ?? 0, sitesToday),
    divulgar: saved["divulgar"]?.count ?? 0,
    vender: salesToday.count ?? 0,
  };

  const histRes = await sb.from("mission_progress").select("day").eq("user_id", uid).not("completed_at", "is", null).lt("day", day).limit(5000);
  const tier = tierFromHistory((histRes.data ?? []).length);
  const targets = targetsForTier(tier);
  const missions: MissionState[] = [];
  const upserts: any[] = [];
  for (const m of MISSIONS) {
    const target = targets[m.id] ?? m.target;
    const count = Math.min(counts[m.id] ?? 0, target);
    const done = count >= target;
    missions.push({ id: m.id, count, target, done, kind: m.kind });
    const prev = saved[m.id];
    if (done && !prev?.done) {
      upserts.push({ user_id: uid, day, mission_id: m.id, count, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    } else if (m.kind === "auto" && count > 0 && (prev?.count ?? 0) !== count) {
      upserts.push({ user_id: uid, day, mission_id: m.id, count, completed_at: prev?.done ? new Date().toISOString() : null, updated_at: new Date().toISOString() });
    }
  }
  if (upserts.length) {
    try { await sb.from("mission_progress").upsert(upserts, { onConflict: "user_id,day,mission_id" }); } catch { /* best-effort */ }
  }

  const daysRes = await sb.from("mission_progress").select("day, completed_at").eq("user_id", uid).not("completed_at", "is", null).limit(5000);
  const doneToday = missions.filter((m) => m.done).length;
  const totalDone = (daysRes.data ?? []).length + upserts.filter((u) => u.completed_at && !saved[u.mission_id]?.done).length;

  const activeDays = new Set((daysRes.data ?? []).map((r: any) => String(r.day)));
  if (missions.some((m) => m.done)) activeDays.add(day);
  let streak = 0;
  const cursor = new Date(`${day}T12:00:00Z`);
  if (!activeDays.has(day)) cursor.setUTCDate(cursor.getUTCDate() - 1);
  for (;;) {
    const key = cursor.toISOString().slice(0, 10);
    if (!activeDays.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  return { day, missions, totalDone, streak, doneCount: doneToday, tier, tierLabel: TIER_LABEL[tier] };
}

/** Check manual honesto: abordar (+1 até 5) ou divulgar (1). */
export async function manualCheck(sb: SB, uid: string, missionId: string): Promise<{ ok: boolean; error?: string }> {
  const def = MISSION_BY_ID[missionId];
  if (!def || def.kind !== "manual") return { ok: false, error: "Missão inválida." };
  const day = todaySP();
  const histRes = await sb.from("mission_progress").select("day").eq("user_id", uid).not("completed_at", "is", null).lt("day", day).limit(5000);
  const target = targetsForTier(tierFromHistory((histRes.data ?? []).length))[missionId] ?? def.target;
  const { data: prev } = await sb.from("mission_progress")
    .select("count, completed_at").eq("user_id", uid).eq("day", day).eq("mission_id", missionId).maybeSingle();
  const count = Math.min((prev?.count ?? 0) + 1, target);
  const done = count >= target;
  const { error } = await sb.from("mission_progress").upsert({
    user_id: uid, day, mission_id: missionId, count,
    completed_at: done ? prev?.completed_at ?? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,day,mission_id" });
  if (error) return { ok: false, error: "Não foi possível salvar agora. Tente de novo." };
  return { ok: true };
}

/** Ranking geral: missões feitas (total e hoje), vendas e sites. */
export async function getRanking(sb: SB, viewerUid: string) {
  const day = todaySP();
  const [profilesRes, doneRes, salesRes, sitesRes] = await Promise.all([
    sb.from("profiles").select("id, name, role, status, avatar_url").limit(500),
    sb.from("mission_progress").select("user_id, day").not("completed_at", "is", null).limit(20000),
    sb.from("sales").select("user_id").limit(20000),
    sb.from("sites").select("user_id").limit(20000),
  ]);
  const agg = new Map<string, { missionsDone: number; missionsToday: number; sales: number; sites: number }>();
  const get = (id: string) => { let a = agg.get(id); if (!a) { a = { missionsDone: 0, missionsToday: 0, sales: 0, sites: 0 }; agg.set(id, a); } return a; };
  for (const r of doneRes.data ?? []) { const a = get(r.user_id); a.missionsDone += 1; if (r.day === day) a.missionsToday += 1; }
  for (const r of salesRes.data ?? []) get(r.user_id).sales += 1;
  for (const r of sitesRes.data ?? []) get(r.user_id).sites += 1;

  const rows = (profilesRes.data ?? [])
    .filter((p: any) => p.status === "active" || p.role === "owner")
    .map((p: any) => {
      const a = agg.get(p.id) ?? { missionsDone: 0, missionsToday: 0, sales: 0, sites: 0 };
      return {
        id: p.id,
        name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Membro Aurora",
        avatarUrl: typeof p.avatar_url === "string" && p.avatar_url ? p.avatar_url : null,
        isOwner: p.role === "owner",
        isYou: p.id === viewerUid,
        ...a,
      };
    })
    .sort((x, y) => y.missionsDone - x.missionsDone || y.sales - x.sales || y.sites - x.sites || x.name.localeCompare(y.name))
    .map((r, i) => ({ ...r, position: i + 1 }));
  return rows;
}

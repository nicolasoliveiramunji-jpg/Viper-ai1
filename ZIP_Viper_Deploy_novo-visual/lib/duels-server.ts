// Servidor — AURORA X1: duelo entre membros, quem registrar a
// primeira venda depois do aceite ganha. Sem aposta, sem dinheiro.
// Modos de tempo (duration_minutes): null = livre (sem limite),
// 1440 = 24h, 10080 = 7 dias. Se o prazo vence sem venda de
// nenhum dos dois, termina empatado (winner_id null).
type SB = any;

export interface DuelRow {
  id: string; challenger_id: string; challenged_id: string;
  status: string; created_at: string; accepted_at: string | null;
  finished_at: string | null; winner_id: string | null;
  duration_minutes?: number | null;
}

export const X1_DURATIONS = [1440, 10080] as const;

function deadlineOf(duel: DuelRow): number | null {
  if (!duel.accepted_at || !duel.duration_minutes) return null;
  return new Date(duel.accepted_at).getTime() + duel.duration_minutes * 60000;
}

async function names(sb: SB, ids: string[]) {
  const { data } = await sb.from("profiles").select("id, name, avatar_url").in("id", Array.from(new Set(ids)));
  const map = new Map<string, { name: string; avatarUrl: string | null }>();
  for (const p of data ?? []) map.set(p.id, {
    name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Membro Aurora",
    avatarUrl: typeof p.avatar_url === "string" && p.avatar_url ? p.avatar_url : null,
  });
  return map;
}

/** Se duelo ativo já tem venda pós-aceite (dentro do prazo), encerra
 *  com o vencedor. Prazo vencido sem venda = empate. */
async function settle(sb: SB, duel: DuelRow): Promise<DuelRow> {
  if (duel.status !== "active" || !duel.accepted_at) return duel;
  const deadline = deadlineOf(duel);
  const { data: sales } = await sb.from("sales")
    .select("user_id, created_at")
    .in("user_id", [duel.challenger_id, duel.challenged_id])
    .gt("created_at", duel.accepted_at)
    .order("created_at", { ascending: true }).limit(1);
  const first = sales?.[0];
  if (first && (!deadline || new Date(first.created_at).getTime() <= deadline)) {
    const finished = { ...duel, status: "finished", winner_id: first.user_id, finished_at: first.created_at };
    await sb.from("duels").update({ status: "finished", winner_id: first.user_id, finished_at: first.created_at }).eq("id", duel.id).eq("status", "active");
    return finished;
  }
  if (deadline && Date.now() > deadline) {
    const finishedAt = new Date(deadline).toISOString();
    const drawn = { ...duel, status: "finished", winner_id: null, finished_at: finishedAt };
    await sb.from("duels").update({ status: "finished", winner_id: null, finished_at: finishedAt }).eq("id", duel.id).eq("status", "active");
    return drawn;
  }
  return duel;
}

export async function listDuels(sb: SB, uid: string) {
  const { data, error } = await sb.from("duels").select("*")
    .or(`challenger_id.eq.${uid},challenged_id.eq.${uid}`)
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  const settled: DuelRow[] = [];
  for (const d of (data ?? []) as DuelRow[]) settled.push(await settle(sb, d));
  const map = await names(sb, settled.flatMap((d) => [d.challenger_id, d.challenged_id]));
  return settled.map((d) => {
    const deadline = deadlineOf(d);
    return {
      id: d.id, status: d.status, createdAt: d.created_at, acceptedAt: d.accepted_at,
      finishedAt: d.finished_at, winnerId: d.winner_id,
      durationMinutes: d.duration_minutes ?? null,
      deadlineAt: deadline ? new Date(deadline).toISOString() : null,
      challenger: { id: d.challenger_id, ...(map.get(d.challenger_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
      challenged: { id: d.challenged_id, ...(map.get(d.challenged_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
      iChallenged: d.challenger_id === uid,
      iWon: d.winner_id === uid,
    };
  });
}

/** Desafios pendentes esperando MINHA resposta (pro aviso global + badge). */
export async function listPendingChallenges(sb: SB, uid: string) {
  const { data, error } = await sb.from("duels").select("*")
    .eq("challenged_id", uid).eq("status", "pending")
    .order("created_at", { ascending: false }).limit(10);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as DuelRow[];
  const map = await names(sb, rows.map((d) => d.challenger_id));
  return rows.map((d) => ({
    id: d.id, createdAt: d.created_at,
    durationMinutes: d.duration_minutes ?? null,
    challenger: { id: d.challenger_id, ...(map.get(d.challenger_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
  }));
}

export async function createDuel(sb: SB, uid: string, opponentId: string, durationMinutes?: number | null) {
  if (!opponentId || opponentId === uid) return { error: "Escolha outro membro pra desafiar." };
  const duration = durationMinutes && (X1_DURATIONS as readonly number[]).includes(durationMinutes)
    ? durationMinutes : null;
  const { data: opp } = await sb.from("profiles").select("id, status, role").eq("id", opponentId).maybeSingle();
  if (!opp || (opp.status !== "active" && opp.role !== "owner")) return { error: "Esse membro não está disponível pra duelo." };
  const { data: open } = await sb.from("duels").select("id")
    .or(`challenger_id.eq.${uid},challenged_id.eq.${uid}`)
    .in("status", ["pending", "active"]).limit(1);
  if (open?.length) return { error: "Você já tem um X1 aberto. Termina ele primeiro." };
  const base = { challenger_id: uid, challenged_id: opponentId, status: "pending" };
  let { error } = await sb.from("duels").insert(duration ? { ...base, duration_minutes: duration } : base);
  let modeSaved = !duration || !error;
  if (error && duration) {
    // Migration do modo de tempo ainda não rodou: cria livre e avisa,
    // nunca finge que o prazo foi salvo.
    const retry = await sb.from("duels").insert(base);
    error = retry.error;
    modeSaved = false;
  }
  if (error) return { error: "Não foi possível criar o duelo agora." };
  return { ok: true, modeSaved };
}

export async function actDuel(sb: SB, uid: string, duelId: string, action: string) {
  const { data: duel } = await sb.from("duels").select("*").eq("id", duelId).maybeSingle();
  if (!duel) return { error: "Duelo não encontrado." };
  if (action === "accept") {
    if (duel.challenged_id !== uid || duel.status !== "pending") return { error: "Só o desafiado pode aceitar um X1 pendente." };
    const { error } = await sb.from("duels").update({ status: "active", accepted_at: new Date().toISOString() }).eq("id", duelId).eq("status", "pending");
    if (error) return { error: "Não foi possível aceitar agora." };
  } else if (action === "decline") {
    if (duel.challenged_id !== uid || duel.status !== "pending") return { error: "Só o desafiado pode recusar um X1 pendente." };
    await sb.from("duels").update({ status: "declined", finished_at: new Date().toISOString() }).eq("id", duelId).eq("status", "pending");
  } else if (action === "cancel") {
    if (duel.challenger_id !== uid || duel.status !== "pending") return { error: "Só quem desafiou pode cancelar um X1 pendente." };
    await sb.from("duels").update({ status: "cancelled", finished_at: new Date().toISOString() }).eq("id", duelId).eq("status", "pending");
  } else return { error: "Ação inválida." };
  return { ok: true };
}

/** Membros ativos que podem ser desafiados no X1 (sem e-mail). */
export async function listOpponents(sb: SB, uid: string) {
  const { data } = await sb.from("profiles")
    .select("id, name, avatar_url, role, status").limit(500);
  return (data ?? [])
    .filter((p: any) => p.status === "active" || p.role === "owner")
    .map((p: any) => ({
      id: p.id,
      name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Membro Aurora",
      avatarUrl: typeof p.avatar_url === "string" && p.avatar_url ? p.avatar_url : null,
      isYou: p.id === uid,
    }))
    .sort((a: any, b: any) => a.name.localeCompare(b.name, "pt-BR"));
}

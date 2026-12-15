// Servidor — AURORA X1: duelo entre membros, quem registrar a
// primeira venda depois do aceite ganha. Sem aposta, sem XP.
// Modos: null = livre, 1440 = 24h, 10080 = 7 dias (prazo sem
// venda = empate).
//
// ANTI-CHEAT: venda durante o X1 NÃO declara vencedor na hora.
// Ela vira um "claim" em verificação (duel_claims):
// - janela de contestação de 2h pro oponente;
// - flags suspeitas (valor < R$10, venda < 5min após o aceite,
//   cliente repetido, data retroativa) seguram a vitória até o
//   dono revisar;
// - vendedor pode anexar prova: nota + lead/site vinculado;
// - oponente contesta com motivo -> fila de revisão do dono;
// - dono aprova (vendedor vence) ou rejeita (duelo reabre e
//   aquela venda não conta mais);
// - claim limpo sem contestação aprova sozinho após a janela.
// Limite honesto: sem comprovante de pagamento, a prova é nota +
// vínculo + revisão humana — reduz fraude óbvia, não prova Pix.
type SB = any;

export interface DuelRow {
  id: string; challenger_id: string; challenged_id: string;
  status: string; created_at: string; accepted_at: string | null;
  finished_at: string | null; winner_id: string | null;
  duration_minutes?: number | null;
}

export const X1_DURATIONS = [1440, 10080] as const;
export const CONTEST_WINDOW_MS = 2 * 3600 * 1000;
const HARD_FLAGS = ["valor-muito-baixo", "venda-instantanea", "cliente-repetido", "data-retroativa"];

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

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

async function computeFlags(sb: SB, duel: DuelRow, sale: any): Promise<string[]> {
  const flags: string[] = [];
  if ((sale.amount_cents ?? 0) < 1000) flags.push("valor-muito-baixo");
  const acceptedMs = new Date(duel.accepted_at as string).getTime();
  if (new Date(sale.created_at).getTime() - acceptedMs < 5 * 60000) flags.push("venda-instantanea");
  const acceptedDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
    .format(new Date(acceptedMs));
  if (sale.sale_date && String(sale.sale_date) < acceptedDay) flags.push("data-retroativa");
  const { data: prior } = await sb.from("sales")
    .select("client_name").eq("user_id", sale.user_id)
    .lt("created_at", sale.created_at).limit(200);
  if ((prior ?? []).some((p: any) => norm(String(p.client_name ?? "")) === norm(String(sale.client_name ?? "")) && norm(String(sale.client_name ?? ""))))
    flags.push("cliente-repetido");
  if (!sale.lead_id) flags.push("sem-vinculo");
  return flags;
}

async function finishWithClaim(sb: SB, duel: DuelRow, claim: any): Promise<DuelRow> {
  await sb.from("duel_claims")
    .update({ status: "approved", decided_at: new Date().toISOString() })
    .eq("id", claim.id).in("status", ["pending", "contested"]);
  const { data: sale } = await sb.from("sales").select("created_at").eq("id", claim.sale_id).maybeSingle();
  const finishedAt = sale?.created_at ?? new Date().toISOString();
  await sb.from("duels")
    .update({ status: "finished", winner_id: claim.seller_id, finished_at: finishedAt })
    .eq("id", duel.id).eq("status", "verifying");
  return { ...duel, status: "finished", winner_id: claim.seller_id, finished_at: finishedAt };
}

/** Avança o duelo: venda pós-aceite vira claim em verificação;
 *  claim limpo sem contestação aprova após a janela; prazo
 *  vencido sem venda válida = empate. */
async function settle(sb: SB, duel: DuelRow): Promise<DuelRow> {
  if (duel.status === "verifying") {
    const { data: claim } = await sb.from("duel_claims").select("*")
      .eq("duel_id", duel.id).in("status", ["pending", "contested"])
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!claim) return duel;
    const hard = (claim.flags ?? []).some((f: string) => HARD_FLAGS.includes(f));
    if (claim.status === "pending" && !hard &&
        Date.now() > new Date(claim.contest_deadline_at).getTime()) {
      return finishWithClaim(sb, duel, claim);
    }
    return duel;
  }
  if (duel.status !== "active" || !duel.accepted_at) return duel;
  const deadline = deadlineOf(duel);
  const { data: sales } = await sb.from("sales")
    .select("id, user_id, client_name, amount_cents, sale_date, lead_id, created_at")
    .in("user_id", [duel.challenger_id, duel.challenged_id])
    .gt("created_at", duel.accepted_at)
    .order("created_at", { ascending: true }).limit(20);
  const { data: rejected } = await sb.from("duel_claims")
    .select("sale_id").eq("duel_id", duel.id).eq("status", "rejected");
  const rejectedIds = new Set((rejected ?? []).map((r: any) => r.sale_id));
  const first = (sales ?? []).find((s: any) =>
    !rejectedIds.has(s.id) && (!deadline || new Date(s.created_at).getTime() <= deadline));
  if (first) {
    const opponentId = first.user_id === duel.challenger_id ? duel.challenged_id : duel.challenger_id;
    const flags = await computeFlags(sb, duel, first);
    const { error } = await sb.from("duel_claims").insert({
      duel_id: duel.id, sale_id: first.id, seller_id: first.user_id, opponent_id: opponentId,
      status: "pending", flags,
      linked_lead_id: first.lead_id ?? null,
      contest_deadline_at: new Date(Date.now() + CONTEST_WINDOW_MS).toISOString(),
    });
    if (!error) {
      await sb.from("duels").update({ status: "verifying" }).eq("id", duel.id).eq("status", "active");
      return { ...duel, status: "verifying" };
    }
    // Migration anti-cheat ainda não rodou: comportamento antigo,
    // sem fingir verificação que não existe.
    console.error("[x1] duel_claims indisponível, vencendo sem verificação", error.message);
    await sb.from("duels")
      .update({ status: "finished", winner_id: first.user_id, finished_at: first.created_at })
      .eq("id", duel.id).eq("status", "active");
    return { ...duel, status: "finished", winner_id: first.user_id, finished_at: first.created_at };
  }
  if (deadline && Date.now() > deadline) {
    const finishedAt = new Date(deadline).toISOString();
    await sb.from("duels")
      .update({ status: "finished", winner_id: null, finished_at: finishedAt })
      .eq("id", duel.id).eq("status", "active");
    return { ...duel, status: "finished", winner_id: null, finished_at: finishedAt };
  }
  return duel;
}

function claimPayload(claim: any, sale: any, uid: string) {
  if (!claim) return null;
  return {
    id: claim.id, status: claim.status, sellerId: claim.seller_id,
    iAmSeller: claim.seller_id === uid,
    clientName: sale?.client_name ?? "Cliente",
    amountCents: sale?.amount_cents ?? 0,
    saleCreatedAt: sale?.created_at ?? claim.created_at,
    flags: claim.flags ?? [],
    proofNote: claim.proof_note ?? null,
    linkedLeadId: claim.linked_lead_id ?? null,
    linkedSiteId: claim.linked_site_id ?? null,
    contestReason: claim.contest_reason ?? null,
    contestDeadlineAt: claim.contest_deadline_at,
    decidedAt: claim.decided_at ?? null,
    reviewNote: claim.review_note ?? null,
  };
}

export async function listDuels(sb: SB, uid: string) {
  const { data, error } = await sb.from("duels").select("*")
    .or(`challenger_id.eq.${uid},challenged_id.eq.${uid}`)
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  const settled: DuelRow[] = [];
  for (const d of (data ?? []) as DuelRow[]) settled.push(await settle(sb, d));
  const map = await names(sb, settled.flatMap((d) => [d.challenger_id, d.challenged_id]));
  const { data: claims } = settled.length
    ? await sb.from("duel_claims").select("*")
        .in("duel_id", settled.map((d) => d.id))
        .order("created_at", { ascending: false })
    : { data: [] };
  const latestClaim = new Map<string, any>();
  for (const c of claims ?? []) if (!latestClaim.has(c.duel_id)) latestClaim.set(c.duel_id, c);
  const saleIds = Array.from(latestClaim.values()).map((c) => c.sale_id);
  const { data: claimSales } = saleIds.length
    ? await sb.from("sales").select("id, client_name, amount_cents, created_at").in("id", saleIds)
    : { data: [] };
  const saleMap = new Map<string, any>((claimSales ?? []).map((s: any) => [s.id, s]));
  return settled.map((d) => {
    const deadline = deadlineOf(d);
    const claim = latestClaim.get(d.id);
    return {
      id: d.id, status: d.status, createdAt: d.created_at, acceptedAt: d.accepted_at,
      finishedAt: d.finished_at, winnerId: d.winner_id,
      durationMinutes: d.duration_minutes ?? null,
      deadlineAt: deadline ? new Date(deadline).toISOString() : null,
      challenger: { id: d.challenger_id, ...(map.get(d.challenger_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
      challenged: { id: d.challenged_id, ...(map.get(d.challenged_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
      iChallenged: d.challenger_id === uid,
      iWon: d.winner_id === uid,
      claim: claimPayload(claim, claim ? saleMap.get(claim.sale_id) : null, uid),
    };
  });
}

/** Fila de revisão do dono: claims contestados ou com flag dura. */
export async function listReviewQueue(sb: SB, uid: string, isOwner: boolean) {
  if (!isOwner) return [];
  const { data: claims } = await sb.from("duel_claims").select("*")
    .in("status", ["pending", "contested"]).order("created_at", { ascending: true }).limit(50);
  const rows = (claims ?? []).filter((c: any) =>
    c.status === "contested" || (c.flags ?? []).some((f: string) => HARD_FLAGS.includes(f)));
  if (!rows.length) return [];
  const map = await names(sb, rows.flatMap((c: any) => [c.seller_id, c.opponent_id]));
  const { data: sales } = await sb.from("sales")
    .select("id, client_name, amount_cents, created_at").in("id", rows.map((c: any) => c.sale_id));
  const saleMap = new Map<string, any>((sales ?? []).map((s: any) => [s.id, s]));
  const { data: leads } = await sb.from("leads").select("id, name")
    .in("id", rows.map((c: any) => c.linked_lead_id).filter(Boolean));
  const leadMap = new Map((leads ?? []).map((l: any) => [l.id, l.name]));
  const { data: sites } = await sb.from("sites").select("id, url")
    .in("id", rows.map((c: any) => c.linked_site_id).filter(Boolean));
  const siteMap = new Map((sites ?? []).map((s: any) => [s.id, s.url]));
  return rows.map((c: any) => ({
    ...claimPayload(c, saleMap.get(c.sale_id), uid),
    duelId: c.duel_id,
    sellerName: map.get(c.seller_id)?.name ?? "Membro Aurora",
    opponentName: map.get(c.opponent_id)?.name ?? "Membro Aurora",
    linkedLeadName: c.linked_lead_id ? leadMap.get(c.linked_lead_id) ?? null : null,
    linkedSiteUrl: c.linked_site_id ? siteMap.get(c.linked_site_id) ?? null : null,
  }));
}

/** Meus leads/sites pra vincular como prova da venda do X1. */
export async function listProofOptions(sb: SB, uid: string) {
  const [{ data: leads }, { data: sites }] = await Promise.all([
    sb.from("leads").select("id, name").eq("user_id", uid)
      .order("created_at", { ascending: false }).limit(100),
    sb.from("sites").select("id, url").eq("user_id", uid)
      .order("created_at", { ascending: false }).limit(100),
  ]);
  return {
    leads: (leads ?? []).map((l: any) => ({ id: l.id, name: l.name })),
    sites: (sites ?? []).map((s: any) => ({ id: s.id, url: s.url })),
  };
}

/** Ações do anti-cheat: proof (vendedor), contest (oponente),
 *  review (dono aprova/rejeita). */
export async function actClaim(sb: SB, uid: string, isOwner: boolean, body: any) {
  const claimId = String(body?.claimId ?? "");
  const action = String(body?.action ?? "");
  const { data: claim } = await sb.from("duel_claims").select("*").eq("id", claimId).maybeSingle();
  if (!claim) return { error: "Verificação não encontrada." };
  if (!["pending", "contested"].includes(claim.status))
    return { error: "Essa verificação já foi decidida." };

  if (action === "proof") {
    if (claim.seller_id !== uid) return { error: "Só quem vendeu pode anexar prova." };
    const note = String(body?.proofNote ?? "").trim().slice(0, 500);
    const leadId = body?.leadId ? String(body.leadId) : null;
    const siteId = body?.siteId ? String(body.siteId) : null;
    if (leadId) {
      const { data: lead } = await sb.from("leads").select("id")
        .eq("id", leadId).eq("user_id", uid).maybeSingle();
      if (!lead) return { error: "Lead vinculado não é seu." };
    }
    if (siteId) {
      const { data: site } = await sb.from("sites").select("id")
        .eq("id", siteId).eq("user_id", uid).maybeSingle();
      if (!site) return { error: "Site vinculado não é seu." };
    }
    const flags = (claim.flags ?? []).filter((f: string) =>
      !(f === "sem-vinculo" && (leadId || siteId)));
    const { error } = await sb.from("duel_claims").update({
      proof_note: note || claim.proof_note,
      linked_lead_id: leadId ?? claim.linked_lead_id,
      linked_site_id: siteId ?? claim.linked_site_id,
      flags,
    }).eq("id", claimId);
    if (error) return { error: "Não foi possível salvar a prova." };
    if (leadId) await sb.from("sales").update({ lead_id: leadId }).eq("id", claim.sale_id);
    return { ok: true };
  }

  if (action === "contest") {
    if (claim.opponent_id !== uid) return { error: "Só o oponente pode contestar." };
    const reason = String(body?.reason ?? "").trim().slice(0, 500);
    if (reason.length < 3) return { error: "Escreve o motivo da contestação." };
    const { error } = await sb.from("duel_claims").update({
      status: "contested", contest_reason: reason, contested_by: uid,
    }).eq("id", claimId).eq("status", "pending");
    if (error) return { error: "Não foi possível contestar agora." };
    return { ok: true };
  }

  if (action === "review") {
    if (!isOwner) return { error: "Só o dono revisa verificação do X1." };
    const decision = String(body?.decision ?? "");
    const note = String(body?.note ?? "").trim().slice(0, 500) || null;
    const { data: duel } = await sb.from("duels").select("*").eq("id", claim.duel_id).maybeSingle();
    if (!duel) return { error: "Duelo não encontrado." };
    if (decision === "approve") {
      await sb.from("duel_claims").update({
        reviewed_by: uid, review_note: note,
      }).eq("id", claimId);
      await finishWithClaim(sb, duel as DuelRow, claim);
      return { ok: true };
    }
    if (decision === "reject") {
      await sb.from("duel_claims").update({
        status: "rejected", reviewed_by: uid, review_note: note,
        decided_at: new Date().toISOString(),
      }).eq("id", claimId);
      // Duelo reabre: aquela venda não conta, próxima venda decide.
      await sb.from("duels").update({ status: "active", winner_id: null, finished_at: null })
        .eq("id", duel.id).eq("status", "verifying");
      return { ok: true };
    }
    return { error: "Decisão inválida." };
  }
  return { error: "Ação inválida." };
}

/** Desafios pendentes esperando MINHA resposta (aviso global + badge). */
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

/** Vendas em verificação esperando MINHA contestação (aviso global). */
export async function listVerifyingForMe(sb: SB, uid: string) {
  const { data } = await sb.from("duel_claims").select("*")
    .eq("opponent_id", uid).eq("status", "pending")
    .order("created_at", { ascending: false }).limit(10);
  const rows = data ?? [];
  if (!rows.length) return [];
  const map = await names(sb, rows.map((c: any) => c.seller_id));
  const { data: sales } = await sb.from("sales")
    .select("id, client_name, amount_cents").in("id", rows.map((c: any) => c.sale_id));
  const saleMap = new Map<string, any>((sales ?? []).map((s: any) => [s.id, s]));
  return rows.map((c: any) => ({
    id: c.id, duelId: c.duel_id, contestDeadlineAt: c.contest_deadline_at,
    flags: c.flags ?? [],
    clientName: saleMap.get(c.sale_id)?.client_name ?? "Cliente",
    amountCents: saleMap.get(c.sale_id)?.amount_cents ?? 0,
    seller: { id: c.seller_id, ...(map.get(c.seller_id) ?? { name: "Membro Aurora", avatarUrl: null }) },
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
    .in("status", ["pending", "active", "verifying"]).limit(1);
  if (open?.length) return { error: "Você já tem um X1 aberto. Termina ele primeiro." };
  const base = { challenger_id: uid, challenged_id: opponentId, status: "pending" };
  let { error } = await sb.from("duels").insert(duration ? { ...base, duration_minutes: duration } : base);
  let modeSaved = !duration || !error;
  if (error && duration) {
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

// /api/duels — AURORA X1 (desafio, aceite/recusa, status, histórico).
// GET ?light=1 = só desafios pendentes pra mim (aviso global + badge).
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { actDuel, createDuel, listDuels, listOpponents, listPendingChallenges } from "../../../lib/duels-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (new URL(req.url).searchParams.get("light") === "1") {
      const pending = await listPendingChallenges(auth.user.sb, auth.user.uid);
      return NextResponse.json({ pending, pendingCount: pending.length });
    }
    const [duels, opponents, pending] = await Promise.all([
      listDuels(auth.user.sb, auth.user.uid),
      listOpponents(auth.user.sb, auth.user.uid),
      listPendingChallenges(auth.user.sb, auth.user.uid),
    ]);
    return NextResponse.json({ duels, opponents, pendingCount: pending.length });
  } catch (e) {
    console.error("[api/duels] erro", e);
    return NextResponse.json({ error: "Não foi possível carregar os duelos agora." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await req.json().catch(() => ({}));
    const res = body?.action
      ? await actDuel(auth.user.sb, auth.user.uid, String(body.duelId ?? ""), String(body.action))
      : await createDuel(
          auth.user.sb, auth.user.uid, String(body?.opponentId ?? ""),
          typeof body?.durationMinutes === "number" ? body.durationMinutes : null,
        );
    if ("error" in res && res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    const [duels, opponents, pending] = await Promise.all([
      listDuels(auth.user.sb, auth.user.uid),
      listOpponents(auth.user.sb, auth.user.uid),
      listPendingChallenges(auth.user.sb, auth.user.uid),
    ]);
    return NextResponse.json({
      duels, opponents, pendingCount: pending.length,
      ...("modeSaved" in res && res.modeSaved === false
        ? { warning: "Desafio criado no modo livre: o prazo ainda não está ativo no banco." }
        : {}),
    });
  } catch (e) {
    console.error("[api/duels] erro", e);
    return NextResponse.json({ error: "Não foi possível salvar o duelo agora." }, { status: 500 });
  }
}

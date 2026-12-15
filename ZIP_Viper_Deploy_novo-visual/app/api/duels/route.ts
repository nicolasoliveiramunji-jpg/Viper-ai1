// /api/duels — AURORA X1 (desafio, aceite/recusa, status, histórico,
// anti-cheat: prova/contestação/revisão do dono).
// GET ?light=1 = só desafios pendentes pra mim (aviso global + badge).
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import {
  actClaim, actDuel, createDuel, listDuels, listOpponents,
  listPendingChallenges, listProofOptions, listReviewQueue, listVerifyingForMe,
} from "../../../lib/duels-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

async function payload(sb: any, uid: string, isOwner: boolean) {
  const [duels, opponents, pending, reviewQueue, proofOptions, verifying] = await Promise.all([
    listDuels(sb, uid),
    listOpponents(sb, uid),
    listPendingChallenges(sb, uid),
    listReviewQueue(sb, uid, isOwner),
    listProofOptions(sb, uid),
    listVerifyingForMe(sb, uid),
  ]);
  return {
    duels, opponents, verifying, reviewQueue, proofOptions, isOwner,
    pendingCount: pending.length + verifying.length,
  };
}

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (new URL(req.url).searchParams.get("light") === "1") {
      const [pending, verifying] = await Promise.all([
        listPendingChallenges(auth.user.sb, auth.user.uid),
        listVerifyingForMe(auth.user.sb, auth.user.uid),
      ]);
      return NextResponse.json({ pending, verifying, pendingCount: pending.length + verifying.length });
    }
    return NextResponse.json(await payload(auth.user.sb, auth.user.uid, auth.user.isOwner));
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
    const action = String(body?.action ?? "");
    const res = ["proof", "contest", "review"].includes(action)
      ? await actClaim(auth.user.sb, auth.user.uid, auth.user.isOwner, body)
      : action
        ? await actDuel(auth.user.sb, auth.user.uid, String(body.duelId ?? ""), action)
        : await createDuel(
            auth.user.sb, auth.user.uid, String(body?.opponentId ?? ""),
            typeof body?.durationMinutes === "number" ? body.durationMinutes : null,
          );
    if ("error" in res && res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json({
      ...(await payload(auth.user.sb, auth.user.uid, auth.user.isOwner)),
      ...("modeSaved" in res && res.modeSaved === false
        ? { warning: "Desafio criado no modo livre: o prazo ainda não está ativo no banco." }
        : {}),
    });
  } catch (e) {
    console.error("[api/duels] erro", e);
    return NextResponse.json({ error: "Não foi possível salvar o duelo agora." }, { status: 500 });
  }
}

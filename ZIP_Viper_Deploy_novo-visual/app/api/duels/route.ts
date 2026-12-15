// /api/duels — AURORA X1 (desafio, aceite/recusa, status, histórico).
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { actDuel, createDuel, listDuels, listOpponents } from "../../../lib/duels-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const [duels, opponents] = await Promise.all([
      listDuels(auth.user.sb, auth.user.uid),
      listOpponents(auth.user.sb, auth.user.uid),
    ]);
    return NextResponse.json({ duels, opponents });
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
      : await createDuel(auth.user.sb, auth.user.uid, String(body?.opponentId ?? ""));
    if ("error" in res && res.error) return NextResponse.json({ error: res.error }, { status: 400 });
    const [duels, opponents] = await Promise.all([
      listDuels(auth.user.sb, auth.user.uid),
      listOpponents(auth.user.sb, auth.user.uid),
    ]);
    return NextResponse.json({ duels, opponents });
  } catch (e) {
    console.error("[api/duels] erro", e);
    return NextResponse.json({ error: "Não foi possível salvar o duelo agora." }, { status: 500 });
  }
}

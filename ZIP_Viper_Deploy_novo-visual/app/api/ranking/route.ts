// GET /api/ranking — missões de hoje + streak + ranking geral.
// POST /api/ranking — check manual honesto { mission: "abordar"|"divulgar" }.
// Privacidade: ranking só nome/avatar/missões/vendas/sites — nunca e-mail.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { getMissionsState, getRanking, manualCheck } from "../../../lib/missions-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

async function payload(uid: string, sb: any) {
  const [state, ranking] = await Promise.all([getMissionsState(sb, uid), getRanking(sb, uid)]);
  const me = ranking.find((r) => r.isYou) ?? null;
  return { ...state, ranking, myPosition: me?.position ?? null };
}

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    return NextResponse.json(await payload(auth.user.uid, auth.user.sb));
  } catch (e) {
    console.error("[api/ranking] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível carregar o ranking agora." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await req.json().catch(() => ({}));
    const mission = typeof body?.mission === "string" ? body.mission : "";
    const res = await manualCheck(auth.user.sb, auth.user.uid, mission);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json(await payload(auth.user.uid, auth.user.sb));
  } catch (e) {
    console.error("[api/ranking] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível salvar agora." }, { status: 500 });
  }
}

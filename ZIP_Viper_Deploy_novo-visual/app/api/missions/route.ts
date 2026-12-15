// GET /api/missions — missões de hoje + streak (card da Central).
// POST /api/missions — check manual honesto { mission: "abordar"|"divulgar" }.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { getMissionsState, manualCheck } from "../../../lib/missions-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    return NextResponse.json(await getMissionsState(auth.user.sb, auth.user.uid));
  } catch (e) {
    console.error("[api/missions] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível carregar as missões agora." }, { status: 500 });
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
    return NextResponse.json(await getMissionsState(auth.user.sb, auth.user.uid));
  } catch (e) {
    console.error("[api/missions] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível salvar agora." }, { status: 500 });
  }
}

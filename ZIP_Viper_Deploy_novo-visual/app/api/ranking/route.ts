// GET /api/ranking — SOMENTE ranking de vendas do mês atual.
// Missões: /api/missions. X1: /api/duels.
// Privacidade: nome/avatar/vendas do mês (qtd. e valor) — nunca e-mail.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../lib/server-auth";
import { getRanking } from "../../../lib/missions-server";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    const auth = await requireApprovedUser(req);
    if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const monthly = await getRanking(auth.user.sb, auth.user.uid);
    const me = monthly.rows.find((r) => r.isYou) ?? null;
    return NextResponse.json({
      ranking: monthly.rows,
      rankingMonth: monthly.month,
      rankingMonthLabel: monthly.monthLabel,
      myPosition: me?.position ?? null,
    });
  } catch (e) {
    console.error("[api/ranking] erro inesperado", e);
    return NextResponse.json({ error: "Não foi possível carregar o ranking agora." }, { status: 500 });
  }
}

// POST /api/hunter/approach — IA gera a abordagem perfeita de
// WhatsApp para um lead do Hunter (pedido do dono 2026-12-15).
// Body: { lead: { name, niche, city, state, hasSite, instagram,
// rating, reviews, hasWhatsappButton }, tone, goal, sellerName,
// variation }. Auth: login + conta aprovada (mesma regra do Hunter;
// sem paywall extra — abordar faz parte de prospectar, inclusive no
// teste). Limite: 60 gerações/dia por usuário (dono sem limite).
// Se a IA falhar ou não estiver configurada, devolve o modelo de
// reserva com source "modelo" — a tela avisa honestamente, nunca
// finge que o modelo foi escrito pela IA.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat } from "../../../../lib/ai-chat";
import {
  approachPrompt,
  fallbackApproach,
  isApproachGoal,
  isApproachTone,
  sanitizeApproachLead,
} from "../../../../lib/approach";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const RATE_PER_DAY = 60;
const rateHits = new Map<string, number>();
function rateLimited(uid: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  for (const k of Array.from(rateHits.keys())) if (!k.endsWith(`:${today}`)) rateHits.delete(k);
  const key = `${uid}:${today}`;
  const hits = rateHits.get(key) ?? 0;
  if (hits >= RATE_PER_DAY) return true;
  rateHits.set(key, hits + 1);
  return false;
}

/** Limpa a resposta da IA: sem aspas em volta, sem título, teto de tamanho. */
function cleanMessage(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^```(?:\w+)?\s*/i, "").replace(/\s*```$/, "").trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("“") && text.endsWith("”"))) {
    text = text.slice(1, -1).trim();
  }
  return text.slice(0, 1200).trim();
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner } = auth.user;

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const lead = sanitizeApproachLead(body?.lead);
  if (!lead) return NextResponse.json({ error: "Lead sem nome — não dá para gerar a abordagem." }, { status: 400 });
  const tone = isApproachTone(body?.tone) ? body.tone : "direto";
  const goal = isApproachGoal(body?.goal) ? body.goal : "primeira";
  const sellerName = typeof body?.sellerName === "string"
    ? body.sellerName.replace(/\s+/g, " ").trim().slice(0, 60)
    : "";
  const variation = Number.isFinite(body?.variation) ? Math.max(0, Math.min(20, Math.floor(body.variation))) : 0;

  const fallback = fallbackApproach(lead, tone, goal, sellerName);

  if (!isOwner && rateLimited(uid)) {
    return NextResponse.json({
      message: fallback,
      source: "modelo",
      note: `Você já gerou ${RATE_PER_DAY} abordagens com IA hoje — esta é do modelo pronto. Amanhã a IA libera de novo.`,
    });
  }

  try {
    const { reply } = await orionChat([
      { role: "user", content: approachPrompt(lead, tone, goal, sellerName, variation) },
    ]);
    const message = cleanMessage(reply);
    if (message.length < 20) throw new Error("short");
    return NextResponse.json({ message, source: "ia" });
  } catch (err) {
    console.error("[approach] IA falhou, usando modelo", {
      message: err instanceof Error ? err.message : "erro",
    });
    return NextResponse.json({
      message: fallback,
      source: "modelo",
      note: "A IA não respondeu agora — esta abordagem é do modelo pronto da AURORA. Você pode editar antes de enviar.",
    });
  }
}

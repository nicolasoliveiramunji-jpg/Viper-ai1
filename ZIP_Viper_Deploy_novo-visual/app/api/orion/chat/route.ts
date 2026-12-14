// POST /api/orion/chat — ORION AI, o chat de IA da AURORA AI.
// Body: { messages: [{ role: "user"|"assistant", content }] } (últimas
// 20 mensagens, cada uma até 4000 caracteres). Auth: login + conta
// aprovada. Limite: 30 mensagens/dia por usuário (dono sem limite).
// Erros honestos em PT-BR: 503 sem chave configurada, 502 se a IA
// estiver fora do ar — nunca resposta inventada.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat, type ChatMessage } from "../../../../lib/ai-chat";
import { hasActivePaidPlan } from "../../../../lib/trial-shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;
const RATE_PER_DAY = 30;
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

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner } = auth.user;
  // Paywall: ORION é recurso de plano ativo (teste grátis = 1 busca
  // + 1 site). Mensagem amigável, sem gastar o teto diário.
  if (!isOwner && !hasActivePaidPlan(auth.user)) {
    return NextResponse.json({
      error: "O ORION AI é recurso de plano ativo. Assine um plano para conversar com ele e tirar dúvidas de venda a qualquer hora.",
      code: "paywall",
    }, { status: 403 });
  }

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const raw = Array.isArray(body?.messages) ? body.messages : [];
  const messages: ChatMessage[] = raw
    .filter((m: any) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string" && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m: any) => ({ role: m.role, content: String(m.content).trim().slice(0, MAX_CHARS) }));
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Escreva uma pergunta para o ORION AI." }, { status: 400 });
  }

  if (!isOwner && rateLimited(uid)) {
    return NextResponse.json(
      { error: `Você já usou as ${RATE_PER_DAY} mensagens de hoje no ORION AI. Amanhã libera de novo.` },
      { status: 429 },
    );
  }

  try {
    const { reply, model } = await orionChat(messages);
    return NextResponse.json({ reply, model });
  } catch (err) {
    if (err instanceof Error && err.message === "not-configured") {
      return NextResponse.json(
        { error: "O ORION AI ainda não foi configurado pelo dono (chave da IA). Tente de novo mais tarde." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "O ORION AI não conseguiu responder agora — a IA pode estar fora do ar. Tente de novo em instantes." },
      { status: 502 },
    );
  }
}

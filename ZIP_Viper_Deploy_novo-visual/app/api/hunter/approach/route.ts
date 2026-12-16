// POST /api/hunter/approach — IA gera a abordagem perfeita de
// WhatsApp para um lead do Hunter (pedido do dono 2026-12-15).
// Body: { lead: { name, niche, city, state, hasSite, instagram,
// rating, reviews, hasWhatsappButton }, tone, goal, sellerName,
// variation }. Auth: login + conta aprovada (mesma regra do Hunter;
// sem paywall extra — abordar faz parte de prospectar, inclusive no
// teste). Limite: 60 gerações/dia por usuário (dono sem limite).
// Se a IA falhar, não estiver configurada ou gerar mensagem longa/
// spam/promessa (rejectionReason), devolve o modelo de
// reserva com source "modelo" — a tela avisa honestamente, nunca
// finge que o modelo foi escrito pela IA.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat } from "../../../../lib/ai-chat";
import {
  approachPrompt,
  type ApproachLead,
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

/** Limpa a resposta da IA: sem aspas em volta, sem bloco de código,
 *  linhas aparadas e sem linhas em branco (formato WhatsApp curto). */
function cleanMessage(raw: string): string {
  let text = raw.trim();
  text = text.replace(/^```(?:\w+)?\s*/i, "").replace(/\s*```$/, "").trim();
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("“") && text.endsWith("”"))) {
    text = text.slice(1, -1).trim();
  }
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 1200)
    .trim();
}

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Portão de qualidade da IA: devolve o motivo da rejeição ou null.
 * Mensagem longa, parede de texto, spam, urgência, promessa, preço,
 * abertura genérica de vendedor ou fato inventado NÃO vai pra tela —
 * cai no modelo de reserva (curto, com gancho, só fatos reais).
 */
function rejectionReason(message: string, lead: ApproachLead): string | null {
  const lines = message.split("\n").filter(Boolean);
  const flat = norm(message);

  if (message.length < 40) return "curta demais";
  if (message.length > 520) return "longa demais";
  if (lines.length > 5) return "linhas demais";
  if (lines.length < 2 && message.length > 160) return "parede de texto sem quebras";
  if (lines.some((l) => l.length > 150)) return "linha longa demais";
  if (!lines[lines.length - 1]?.includes("?")) return "sem pergunta de sim fácil no fim";
  if (lines.some((l) => /^(#{1,6}\s|[-*•]\s)/.test(l))) return "formatação de lista/título";

  // Específica de verdade: precisa citar a empresa pelo nome.
  const nameTokens = norm(lead.name).split(/[^a-z0-9]+/).filter((t) => t.length >= 4);
  const citesName = flat.includes(norm(lead.name)) || nameTokens.some((t) => flat.includes(t));
  if (!citesName) return "não cita a empresa";

  // Fatos inventados: avaliação sem fonte ou número diferente do real,
  // certeza absoluta de "não têm site", ou "não encontrei" tendo site.
  const decimals = message.match(/\b[0-5][,.]\d\b/g) ?? [];
  if (typeof lead.rating !== "number" && decimals.length > 0) return "avaliação inventada";
  if (typeof lead.rating === "number" && decimals.some((d) => Math.abs(parseFloat(d.replace(",", ".")) - lead.rating!) > 0.05)) {
    return "avaliação diferente da real";
  }
  if (/(voces|voce|a empresa|ela) nao (tem|possui|possuem) (um )?site/.test(flat)) return "certeza absoluta sem fonte";
  if (lead.hasSite === true && /nao encontrei (um )?site/.test(flat)) return "diz que não encontrou site que existe";

  const banned: [RegExp, string][] = [
    [/trabalho com (criacao de )?sites?|venho apresentar|gostaria de apresentar|espero que esteja bem|somos uma (empresa|agencia)|oferecemos servicos/, "abertura genérica de vendedor"],
    [/ultima chance|so hoje|imperdivel|promocao|desconto|gratis|gratuito|clique aqui|aproveite|corra|vagas limitadas|oferta especial|tempo limitado/, "spam/urgência"],
    [/garant|mais clientes|vender mais|mais vendas|dobrar|triplicar|primeiro lugar|topo do google|lucrar|faturar mais/, "promessa"],
    [/r\$|\d+\s*%|em \d+\s*(dias|horas)|\b24h\b|prazo de/, "preço/prazo"],
    [/https?:\/\/|www\.|\(\d{2}\)\s?\d{4,5}-\d{4}/, "link/telefone"],
  ];
  for (const [re, reason] of banned) if (re.test(flat)) return reason;

  if ((message.match(/!/g) ?? []).length > 2 || message.includes("!!")) return "exclamação demais";
  if ((message.match(/#/g) ?? []).length > 1) return "hashtag demais";
  if ((message.match(/[\u2600-\u27BF\uD83C-\uDBFF][\uDC00-\uDFFF]?/g) ?? []).length > 2) return "emoji demais";
  const capsWords = message.split(/\s+/).filter((w) => w.length >= 4 && /[A-ZÀ-Ú]/.test(w) && w === w.toUpperCase());
  if (capsWords.length >= 3) return "caixa alta de spam";

  return null;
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
    const rejected = rejectionReason(message, lead);
    if (rejected) {
      console.warn("[approach] IA fora do padrão, usando modelo", { rejected });
      return NextResponse.json({
        message: fallback,
        source: "modelo",
        note: "A IA gerou uma mensagem fora do padrão (longa ou com cara de spam) — esta é do modelo pronto da AURORA. Você pode editar antes de enviar.",
      });
    }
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

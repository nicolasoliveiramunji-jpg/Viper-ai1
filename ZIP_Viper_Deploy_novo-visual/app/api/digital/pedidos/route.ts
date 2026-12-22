// POST /api/digital/pedidos — IA gera os pedidos personalizados de
// cada item do cardápio (ex.: "Sem cebola", "Extra queijo", "Ponto
// da carne: mal passado"). Cada opção vira um botão no cardápio
// publicado que abre o WhatsApp com o pedido já montado.
// Body: { items: [{ id, name, description }] } (só itens com nome).
// Auth: login + conta aprovada. Limite: 30 gerações/dia por usuário.
// Se a IA falhar/não estiver configurada, devolve opções de reserva
// por palavra-chave com source "modelo" — nunca finge que foi a IA.
// Opção é preferência do cliente, nunca adicional com preço inventado.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat } from "../../../../lib/ai-chat";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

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

interface InItem { id: string; name: string; description: string }

function cleanOption(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const s = raw.replace(/\s+/g, " ").trim().slice(0, 40);
  // Sem preço, sem promessa, sem link: opção é só preferência.
  if (/r\$|\d+[.,]\d{2}|https?:|www\.|gr[aá]tis|promo/i.test(s)) return "";
  return s;
}

function cleanOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.map(cleanOption).filter(Boolean))).slice(0, 4);
}

/** Reserva honesta por palavra-chave quando a IA não responde. */
function fallbackOptions(item: InItem): string[] {
  const t = `${item.name} ${item.description}`.toLowerCase();
  if (/pizza/.test(t)) return ["Sem cebola", "Borda recheada", "Extra queijo", "Meio a meio"];
  if (/burger|hamb[uú]rguer|lanche|sandu[ií]che/.test(t)) return ["Sem cebola", "Sem salada", "Ponto da carne: ao ponto", "Extra queijo"];
  if (/a[çc]a[ií]|sorvete|milk/.test(t)) return ["Sem granola", "Com leite ninho", "Com morango", "Menos doce"];
  if (/sushi|temaki|japon/.test(t)) return ["Sem cebolinha", "Com cream cheese", "Sem shoyu", "Apimentado"];
  if (/caf[eé]|cappuccino|latte/.test(t)) return ["Sem açúcar", "Com leite", "Extra forte", "Gelado"];
  if (/marmita|prato|almo[çc]o|frango|carne|peixe/.test(t)) return ["Sem cebola", "Sem pimenta", "Ponto da carne: ao ponto", "Porção maior"];
  if (/suco|bebida|refrigerante|vitamina/.test(t)) return ["Sem açúcar", "Com gelo", "Sem gelo", "Menos doce"];
  return ["Sem cebola", "Sem pimenta", "Porção maior"];
}

export async function POST(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { uid, isOwner } = auth.user;

  let body: any = null;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const items: InItem[] = (Array.isArray(body?.items) ? body.items : [])
    .slice(0, 40)
    .map((i: any) => ({
      id: typeof i?.id === "string" ? i.id.slice(0, 60) : "",
      name: typeof i?.name === "string" ? i.name.replace(/\s+/g, " ").trim().slice(0, 90) : "",
      description: typeof i?.description === "string" ? i.description.replace(/\s+/g, " ").trim().slice(0, 240) : "",
    }))
    .filter((i: InItem) => i.id && i.name);
  if (items.length === 0) {
    return NextResponse.json({ error: "Coloque pelo menos um item com nome antes de gerar os pedidos personalizados." }, { status: 400 });
  }
  if (!isOwner && rateLimited(uid)) {
    return NextResponse.json({ error: "Limite de gerações de hoje atingido. Tente de novo amanhã ou escreva as opções à mão." }, { status: 429 });
  }

  const fallback = () => items.map((i) => ({ id: i.id, options: fallbackOptions(i) }));

  try {
    const list = items.map((i, n) => `${n + 1}. ${i.name}${i.description ? ` — ${i.description}` : ""}`).join("\n");
    const { reply } = await orionChat([{
      role: "user",
      content:
        `Para cada item de cardápio abaixo, crie de 2 a 4 opções curtas de pedido personalizado que o cliente pode escolher ` +
        `(preferências reais daquele prato, ex.: "Sem cebola", "Extra queijo", "Ponto da carne: mal passado").\n` +
        `Regras: português brasileiro, no máximo 40 caracteres por opção, sem preço, sem promoção, sem inventar ingrediente que não combina com o item.\n` +
        `Responda SOMENTE com JSON válido neste formato, na mesma ordem dos itens:\n` +
        `{"items":[{"options":["...","..."]}]}\n\nItens:\n${list}`,
    }], { maxTokens: 2048 });
    const jsonText = reply.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed = JSON.parse(jsonText);
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const result = items.map((i, n) => {
      const options = cleanOptions(rawItems[n]?.options);
      return { id: i.id, options: options.length > 0 ? options : fallbackOptions(i) };
    });
    const usedAi = result.some((r, n) => cleanOptions(rawItems[n]?.options).length > 0);
    return NextResponse.json({ items: result, source: usedAi ? "ia" : "modelo" });
  } catch {
    return NextResponse.json({ items: fallback(), source: "modelo" });
  }
}

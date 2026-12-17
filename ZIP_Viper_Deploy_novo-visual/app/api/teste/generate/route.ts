// POST /api/teste/generate — teste grátis SEM cadastro: prévia de site.
// Anti-abuso (auditoria): valida o corpo ANTES de contar no limite
// (pedido inválido não queima o teste de ninguém nem vira oráculo),
// limite por IP/dia, teto global diário em memória (por instância —
// freio de custo, não garantia absoluta) e caminho de IA BARATO:
// 1 modelo rápido, orçamento curto, sem reserva OpenRouter. Se a IA
// falhar/estourar, modelo pronto honesto. Nada é salvo/publicado.
import { NextResponse } from "next/server";
import { AI_MODEL_CHAIN, generateSiteHtml } from "../../../../lib/ai-generate";
import { renderTemplateSite } from "../../../../lib/site-templates";
import { rateLimited, clientIp } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const PER_IP_PER_DAY = 3;
const GLOBAL_PER_DAY = 300;
let globalDay = "";
let globalCount = 0;

function globalCapReached(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (globalDay !== today) {
    globalDay = today;
    globalCount = 0;
  }
  if (globalCount >= GLOBAL_PER_DAY) return true;
  globalCount += 1;
  return false;
}

export async function POST(req: Request) {
  // 1) Validar primeiro: corpo inválido não conta em limite nenhum.
  let body: any = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "Informe o nome da empresa." }, { status: 400 });
  const niche = typeof body?.niche === "string" ? body.niche.trim().slice(0, 60) : undefined;
  const city = typeof body?.city === "string" ? body.city.trim().slice(0, 80) : undefined;
  const whatsappRaw = typeof body?.whatsapp === "string" ? body.whatsapp.replace(/\D/g, "").slice(0, 15) : "";
  const whatsapp =
    whatsappRaw.length >= 10 && whatsappRaw.length <= 15
      ? whatsappRaw.startsWith("55")
        ? whatsappRaw
        : `55${whatsappRaw}`
      : undefined;

  // 2) Limites: por IP e teto global diário (em memória).
  if (rateLimited(`teste:${clientIp(req)}`, PER_IP_PER_DAY, 24 * 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Você já fez o teste grátis hoje. Cadastre-se para criar sites sem limite do teste." },
      { status: 429 },
    );
  }
  const overGlobalCap = globalCapReached();

  // 3) IA barata: só o modelo rápido, 45 s de orçamento, sem reserva.
  // Acima do teto global, nem chama a IA — modelo pronto direto.
  if (!overGlobalCap) {
    try {
      const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
      if (!apiKey) throw new Error("no-key");
      const r = await generateSiteHtml(
        apiKey,
        { name, niche, city, country: "Brasil", whatsapp },
        undefined,
        { budgetMs: 40_000, models: AI_MODEL_CHAIN.slice(0, 2) },
      );
      if (r?.html) return NextResponse.json({ html: r.html, source: "ia" });
      throw new Error("empty");
    } catch {
      /* cai para o modelo pronto abaixo */
    }
  }
  const html = renderTemplateSite("dark-premium", { name, niche, city, whatsapp });
  return NextResponse.json({
    html,
    source: "modelo",
    note: "A IA está ocupada agora, então montamos com um modelo pronto — no cadastro você gera com IA e publica.",
  });
}

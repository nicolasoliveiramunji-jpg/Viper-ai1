// POST /api/teste/generate — teste grátis SEM cadastro: 1 prévia por IP/dia.
// IA se houver quota; senão modelo pronto honesto. Nada é salvo/publicado.
import { NextResponse } from "next/server";
import { generateSiteHtml } from "../../../../lib/ai-generate";
import { renderTemplateSite } from "../../../../lib/site-templates";
import { rateLimited, clientIp } from "../../../../lib/rate-limit";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(req: Request) {
  if (rateLimited(`teste:${clientIp(req)}`, 3, 24 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Você já fez o teste grátis hoje. Cadastre-se para criar sites sem limite do teste." }, { status: 429 });
  }
  let body: any = null;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Dados inválidos." }, { status: 400 }); }
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 120) : "";
  if (!name) return NextResponse.json({ error: "Informe o nome da empresa." }, { status: 400 });
  const niche = typeof body?.niche === "string" ? body.niche.trim().slice(0, 60) : undefined;
  const city = typeof body?.city === "string" ? body.city.trim().slice(0, 80) : undefined;
  const whatsappRaw = typeof body?.whatsapp === "string" ? body.whatsapp.replace(/\D/g, "") : "";
  const whatsapp = whatsappRaw.length >= 10 && whatsappRaw.length <= 15 ? (whatsappRaw.startsWith("55") ? whatsappRaw : `55${whatsappRaw}`) : undefined;
  try {
    const apiKey = process.env.GEMINI_API_KEY ?? "";
    if (!apiKey) throw new Error("no-key");
    const r: any = await generateSiteHtml(apiKey, { name, niche, city, country: "Brasil", whatsapp }, process.env.OPENROUTER_API_KEY);
    const html = typeof r === "string" ? r : r?.html;
    if (html) return NextResponse.json({ html, source: "ia" });
    throw new Error("empty");
  } catch {
    const html = renderTemplateSite("dark-premium", { name, niche, city, whatsapp });
    return NextResponse.json({ html, source: "modelo", note: "A IA está ocupada agora, então montamos com um modelo pronto — no cadastro você gera com IA e publica." });
  }
}

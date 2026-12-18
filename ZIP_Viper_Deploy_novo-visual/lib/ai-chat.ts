// ORION AI — chat de IA da AURORA AI (pedido do dono 2026-12-13).
// Servidor apenas: usa a mesma chave Gemini do Studio
// (GEMINI_API_KEY) e a reserva OpenRouter quando configurada.
// Cadeia rápida para chat (resposta em segundos, não minutos):
// Flash-Lite → 3.8 Flash → Hydrogen → OpenRouter :free.
// A chave nunca aparece em resposta nem em log.
import { AI_MODEL_CHAIN, OPENROUTER_BACKUP_MODELS } from "./ai-generate";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const ORION_SYSTEM_PROMPT = `Você é o ORION AI, a inteligência artificial da plataforma AURORA AI.
Responda em português brasileiro, de forma direta, prática e útil — como um sócio experiente em vendas e negócios digitais.
Você ajuda principalmente com: vender sites e cardápios digitais para empresas locais, abordar clientes no WhatsApp, responder objeções, definir preço, criar roteiros e legendas para TikTok/Instagram, ideias de vídeo, tráfego pago, afiliados e como usar a AURORA AI (Hunter, Leads, Studio, AURORA Shop, AURORA Digital, CRM, Central de Vendas).
Regras:
- Seja prático: entregue texto pronto para copiar quando pedirem roteiro, mensagem ou legenda.
- Nunca prometa ganhos, resultados ou renda garantida.
- Nunca invente dados de empresas, clientes ou números reais.
- Não ajude com fraude, spam em massa, contas falsas, burlar regras de plataformas ou qualquer coisa ilegal — recuse com educação e ofereça a alternativa certa.
- Se não souber, diga que não sabe em vez de inventar.
- Respostas enxutas: parágrafos curtos e listas quando ajudar. Só alongue se pedirem detalhe.`;

const CHAT_MODELS: { model: string; thinkingLevel?: "MINIMAL" | "LOW"; timeoutMs: number }[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: "MINIMAL", timeoutMs: 30_000 },
  { model: "gemini-3.1-flash-lite", thinkingLevel: "MINIMAL", timeoutMs: 30_000 },
  { model: "gemini-3.8-flash", thinkingLevel: "LOW", timeoutMs: 35_000 },
];
// Garante que só modelos conhecidos da cadeia do Studio são usados.
const KNOWN = new Set<string>(AI_MODEL_CHAIN);

async function callGeminiChat(
  apiKey: string,
  model: string,
  thinking: { thinkingLevel?: "MINIMAL" | "LOW" },
  timeoutMs: number,
  messages: ChatMessage[],
  maxTokens = 2048,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  let data: any;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: ORION_SYSTEM_PROMPT }] },
          contents: messages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          generationConfig: {
            temperature: 0.7,
            topP: 0.9,
            maxOutputTokens: maxTokens,
            thinkingConfig: { thinkingLevel: thinking.thinkingLevel ?? "LOW" },
          },
        }),
        signal: controller.signal,
      },
    );
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    // Timer só desliga depois do corpo lido: resposta longa (ebook)
    // pode demorar no corpo, e sem isso a leitura fica sem teto.
    data = await res.json().catch(() => null);
  } finally {
    clearTimeout(timer);
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.filter((p: any) => p?.thought !== true).map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("").trim()
    : "";
  if (!text) throw new Error("gemini empty");
  return text;
}

async function callOpenRouterChat(apiKey: string, model: string, messages: ChatMessage[], maxTokens = 2048): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://viperai-tau.vercel.app",
        "X-Title": "AURORA AI — ORION AI",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: ORION_SYSTEM_PROMPT },
          ...messages.map((m) => ({ role: m.role, content: m.content })),
        ],
        temperature: 0.7,
        max_tokens: maxTokens,
        reasoning: { effort: "low", exclude: true },
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`openrouter ${res.status}`);
  const data: any = await res.json().catch(() => null);
  if (data?.error) throw new Error("openrouter error");
  const content = data?.choices?.[0]?.message?.content;
  const text = typeof content === "string" ? content.trim() : "";
  if (!text) throw new Error("openrouter empty");
  return text;
}

/**
 * Responde a conversa. Lança Error("not-configured") sem nenhuma chave,
 * ou Error("provider") se todos os modelos falharem — a rota traduz
 * para mensagem honesta em PT-BR, sem detalhes do provedor.
 */
export async function orionChat(messages: ChatMessage[], opts?: { maxTokens?: number }): Promise<{ reply: string; model: string }> {
  const geminiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const openRouterKey = (process.env.OPENROUTER_API_KEY ?? "").trim();
  if (!geminiKey && !openRouterKey) throw new Error("not-configured");

  if (geminiKey) {
    for (const step of CHAT_MODELS) {
      if (!KNOWN.has(step.model)) continue;
      try {
        // Saída longa (ebook 8192 tokens) precisa do teto repassado e de
        // mais tempo por modelo; sem isso o Gemini truncava em 2048 e o
        // JSON do ebook caía no modelo honesto.
        const longOutput = (opts?.maxTokens ?? 0) > 2048;
        const reply = await callGeminiChat(
          geminiKey,
          step.model,
          step,
          longOutput ? Math.max(step.timeoutMs, 75_000) : step.timeoutMs,
          messages,
          opts?.maxTokens,
        );
        return { reply, model: step.model };
      } catch (err) {
        console.error("[orion] modelo falhou", { model: step.model, message: err instanceof Error ? err.message : "erro" });
      }
    }
  }
  if (openRouterKey) {
    for (const model of OPENROUTER_BACKUP_MODELS) {
      try {
        const reply = await callOpenRouterChat(openRouterKey, model, messages, opts?.maxTokens);
        return { reply, model };
      } catch (err) {
        console.error("[orion] reserva falhou", { model, message: err instanceof Error ? err.message : "erro" });
      }
    }
  }
  throw new Error("provider");
}

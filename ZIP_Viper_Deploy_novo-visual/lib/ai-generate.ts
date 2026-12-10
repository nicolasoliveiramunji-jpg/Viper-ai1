// Geração REAL de sites com IA (Google Gemini, plano gratuito) —
// SÓ no servidor. Este módulo NÃO tem template de fallback: se o
// provedor falhar ou o HTML vier com conteúdo proibido nas 2 tentativas,
// ele lança um erro honesto — nunca devolve um site inventado.
// A chave (GEMINI_API_KEY) nunca aparece em nenhuma resposta nem em
// nenhum log: os erros do provedor são resumidos a tipo + status HTTP,
// sem o corpo da resposta e sem a chave.
// Validação de conteúdo: usa as MESMAS regras de lib/sites.ts
// (FORBIDDEN_HTML / forbiddenHtmlReason) da rota de publicação.
import { forbiddenHtmlReason } from "./sites";

// Modelo primário + cadeia de fallback (verificado na web em 2026-12-10):
// a URL /v1beta/models/<model>:generateContent está CERTA — a causa do
// 404 é o ID do modelo. "gemini-2.5-flash" foi encerrado para chaves
// novas em 2026-12-01 ("no longer available to new users", retorno do
// Google: usar gemini-3.5-flash-lite); "gemini-2.0-flash" e a família
// 1.5 foram encerrados antes (2026-06-01 e antes). Modelos atuais
// estáveis, confirmados em fontes independentes: gemini-3.5-flash-lite
// (substituto oficial do 2.5-flash) e gemini-3.8-flash; gemini-3.6-flash
// é o substituto nomeado da família 2.0. O 2.5-flash fica por último:
// para chaves antigas ainda pode responder, e para chaves novas o 404
// chega em ~60 ms, então tentar não custa nada.
export const AI_MODEL = "gemini-3.5-flash-lite";
export const AI_MODEL_CHAIN: readonly string[] = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-2.5-flash",
];
export const AI_GENERATE_TIMEOUT_MS = 45_000;
/** Orçamento TOTAL da geração (todos os modelos somados): a rota é
 *  serverless, então o pior caso fica abaixo de ~50 s. */
export const AI_GENERATE_TOTAL_BUDGET_MS = 50_000;
export const MAX_GENERATED_HTML_BYTES = 1_000_000;

export interface AiGenerateTheme {
  bg?: string;
  fg?: string;
  ac?: string;
}

export interface AiGenerateInput {
  name: string;
  niche?: string;
  city?: string;
  uf?: string;
  whatsapp?: string;
  services?: string[];
  headline?: string;
  about?: string;
  theme?: AiGenerateTheme;
}

/** Erro tipado do provedor — nunca carrega o corpo da resposta nem a chave. */
export class GeminiError extends Error {
  readonly kind: "provider" | "timeout" | "validation";
  readonly status?: number;
  constructor(kind: "provider" | "timeout" | "validation", message: string, status?: number) {
    super(message);
    this.name = "GeminiError";
    this.kind = kind;
    this.status = status;
  }
}

const DEFAULT_THEME = { bg: "#0B0F0C", fg: "#F5F7F2", ac: "#22C55E" };

function cleanThemeColor(value: string | undefined, fallback: string): string {
  const v = (value ?? "").trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : fallback;
}

function cleanLine(value: string | undefined): string {
  return (value ?? "").trim();
}

/**
 * Monta o prompt de geração. Regras duras exigidas do modelo:
 * - UMA página HTML completa, em UM único arquivo;
 * - <style> inline apenas — NENHUM <script>, <iframe>, manipulador de
 *   evento (on*), link javascript: ou meta refresh;
 * - NENHUMA imagem ou fonte externa (o CSP de quem serve o site bloqueia
 *   fontes externas) — design só com CSS puro e gradientes;
 * - textos em PT-BR, reais e específicos do negócio — NADA de lorem
 *   ipsum nem texto de placeholder;
 * - responsivo; seções reais (hero, sobre, serviços com preços quando
 *   conhecidos, depoimentos, horários, contato com botão WhatsApp, rodapé);
 * - paleta = as cores do tema (fundo, texto, destaque);
 * - devolver SÓ o código HTML, sem cercas de markdown nem explicações.
 */
export function buildAiPrompt(input: AiGenerateInput): string {
  const theme = {
    bg: cleanThemeColor(input.theme?.bg, DEFAULT_THEME.bg),
    fg: cleanThemeColor(input.theme?.fg, DEFAULT_THEME.fg),
    ac: cleanThemeColor(input.theme?.ac, DEFAULT_THEME.ac),
  };
  const name = cleanLine(input.name);
  const niche = cleanLine(input.niche) || "negócio local";
  const city = cleanLine(input.city);
  const uf = cleanLine(input.uf);
  const location = [city, uf].filter(Boolean).join(" / ") || "Brasil";
  const whatsappDigits = (input.whatsapp ?? "").replace(/\D/g, "");
  const whatsapp = cleanLine(input.whatsapp);
  const services = (input.services ?? []).map((s) => s.trim()).filter(Boolean);
  const headline = cleanLine(input.headline);
  const about = cleanLine(input.about);

  const servicesBlock =
    services.length > 0
      ? services.map((s) => `- ${s}`).join("\n")
      : "(serviços não informados — crie serviços plausíveis e genéricos para o nicho, sem inventar preços exatos: use valores como \"a partir de R$ --\" apenas se não houver preço conhecido; nunca invente um preço exato que pareça real)";

  return [
    `Você é um designer e redator web. Crie o site completo de um negócio real, em português brasileiro (PT-BR).`,
    ``,
    `DADOS DO NEGÓCIO (use exatamente estes dados; não invente outro nome, outra cidade ou outro WhatsApp):`,
    `- Nome: ${name}`,
    `- Nicho/segmento: ${niche}`,
    `- Cidade/UF: ${location}`,
    `- WhatsApp: ${whatsapp || "(não informado — se não houver número, o botão de contato deve ser apenas um link de WhatsApp genérico sem número, ou omitido)"}`,
    ...(whatsappDigits ? [`- Link do WhatsApp (use este link exato): https://wa.me/${whatsappDigits}`] : []),
    `- Serviços / produtos:`,
    servicesBlock,
    ...(headline ? [`- Título principal sugerido: ${headline}`] : []),
    ...(about ? [`- Sobre o negócio: ${about}`] : []),
    ``,
    `PALETA DO SITE (use estas cores como base de toda a página):`,
    `- Fundo principal: ${theme.bg}`,
    `- Texto principal: ${theme.fg}`,
    `- Cor de destaque (botões, títulos, detalhes): ${theme.ac}`,
    ``,
    `REGRAS OBRIGATÓRIAS — desobedecer qualquer uma invalida a resposta:`,
    `1. Devolva UMA ÚNICA página HTML completa, em um só arquivo, começando com <!doctype html> e terminando com </html>.`,
    `2. Todo o CSS vai dentro de UMA tag <style> no <head>. NÃO use <script> em hipótese alguma. NÃO use <iframe>. NÃO use manipuladores de evento (onclick, onload, onmouseover ou qualquer atributo on*). NÃO use links javascript:. NÃO use <meta http-equiv="refresh">.`,
    `3. NÃO use nenhuma imagem externa, nenhum <img> com URL externa, nenhuma fonte externa (nada de Google Fonts, CDN ou link externo). O design é só CSS puro: gradientes, cores, bordas, sombras e tipografia do sistema. Se precisar de um elemento visual, desenhe com CSS.`,
    `4. Textos em PT-BR, reais e específicos deste negócio e deste nicho (barbearia, salão, restaurante, oficina, clínica, loja, etc. — adapte o visual e o tom ao nicho). NUNCA escreva lorem ipsum, "texto de exemplo", "seu texto aqui" ou qualquer placeholder.`,
    `5. A página é responsiva (celular e computador) e tem estas seções, nesta ordem: hero com o nome do negócio e o título principal e um botão de WhatsApp; sobre; serviços (com preços quando conhecidos, senão sem preço inventado); depoimentos de clientes (escreva depoimentos plausíveis e genéricos, com nomes comuns, sem afirmar que são reais); horários de funcionamento; contato com botão de WhatsApp; rodapé com nome, cidade e ano atual.`,
    `6. Qualidade visual de site profissional: hierarquia clara, espaçamento generoso, botões grandes, contraste legível com a paleta acima.`,
    `7. Devolva SOMENTE o código HTML. Sem cercas de markdown (\`\`\`html), sem explicações antes ou depois, sem comentários sobre o que você fez.`,
  ].join("\n");
}

const RETRY_INSTRUCTION =
  "ATENÇÃO: sua resposta anterior continha conteúdo proibido — gere novamente SEM scripts, SEM iframes, SEM manipuladores de evento, SEM links javascript: e SEM meta refresh, apenas HTML + CSS inline";

/**
 * Chama o Gemini (fetch puro, sem dependência nova). A chave vai como
 * query param, conforme a API do Gemini. Timeout via AbortController.
 * O modelo é parâmetro: a cadeia de fallback tenta vários IDs em
 * sequência. Lança GeminiError tipado — a mensagem NUNCA inclui o corpo
 * da resposta do provedor nem a chave.
 */
export async function callGemini(
  apiKey: string,
  prompt: string,
  model: string = AI_MODEL,
  timeoutMs: number = AI_GENERATE_TIMEOUT_MS
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 8192 },
        }),
        signal: controller.signal,
      }
    );
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new GeminiError("timeout", "A IA demorou demais para responder.");
    }
    throw new GeminiError("provider", "Não foi possível falar com a IA agora.");
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // Só o status é registrado — o corpo da resposta do provedor pode
    // conter detalhes internos e nunca é repassado nem logado.
    throw new GeminiError("provider", "A IA devolveu um erro ao gerar o site.", res.status);
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new GeminiError("provider", "A IA devolveu uma resposta inválida.");
  }
  const parts = data?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.map((p: any) => (typeof p?.text === "string" ? p.text : "")).join("")
    : "";
  if (!text.trim()) {
    throw new GeminiError("provider", "A IA devolveu uma resposta vazia.");
  }
  return text;
}

/**
 * Extrai o HTML de uma resposta do modelo: remove cercas ```html / ```
 * e recorta do primeiro <!doctype html> ou <html até o último </html>.
 * Devolve null quando não há <html na resposta.
 */
export function extractHtml(raw: string): string | null {
  let text = (raw ?? "").trim();
  // Remove cercas de markdown (```html ... ``` ou ``` ... ```).
  text = text.replace(/^```(?:html)?\s*/i, "").replace(/\s*```\s*$/i, "").trim();
  const startDoctype = text.search(/<!doctype html>/i);
  const startHtml = text.search(/<html[\s>]/i);
  let start = -1;
  if (startDoctype >= 0 && (startHtml < 0 || startDoctype < startHtml)) start = startDoctype;
  else if (startHtml >= 0) start = startHtml;
  if (start < 0) return null;
  const end = text.toLowerCase().lastIndexOf("</html>");
  if (end < 0) return null;
  return text.slice(start, end + "</html>".length).trim();
}

/**
 * Gera o HTML do site com a IA e devolve { html, model } com o modelo
 * que realmente respondeu. Cadeia de fallback: tenta cada modelo de
 * AI_MODEL_CHAIN em sequência — um ID aposentado (404 em ~60 ms) nunca
 * mais mata a geração sozinho. Dentro de cada modelo, máximo 2
 * tentativas: se a primeira vier com conteúdo proibido (ou sem HTML
 * extraível), tenta de novo com uma instrução extra. Orçamento TOTAL
 * compartilhado (AI_GENERATE_TOTAL_BUDGET_MS): cada chamada usa no
 * máximo o menor entre 45 s e o tempo restante, então o pior caso fica
 * abaixo de ~50 s. Se tudo falhar, lança um erro honesto de
 * validação/provedor — NUNCA devolve o modelo padrão em silêncio (não
 * há template neste módulo; o fallback é decisão da UI, não daqui).
 * Também impõe o teto de 1 MB no HTML gerado (mesmo limite da publicação).
 */
export async function generateSiteHtml(
  apiKey: string,
  input: AiGenerateInput
): Promise<{ html: string; model: string }> {
  const basePrompt = buildAiPrompt(input);
  const deadline = Date.now() + AI_GENERATE_TOTAL_BUDGET_MS;
  let lastError: GeminiError | null = null;

  outer: for (const model of AI_MODEL_CHAIN) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break outer; // orçamento total esgotado
      const prompt = attempt === 0 ? basePrompt : `${basePrompt}\n\n${RETRY_INSTRUCTION}`;
      let raw: string;
      try {
        raw = await callGemini(apiKey, prompt, model, Math.min(AI_GENERATE_TIMEOUT_MS, remaining));
      } catch (err) {
        if (err instanceof GeminiError) {
          // Erro do provedor/timeout/404: não há o que corrigir com retry
          // de conteúdo neste modelo — anota e tenta o próximo modelo.
          lastError = err;
          break;
        }
        lastError = new GeminiError("provider", "Não foi possível falar com a IA agora.");
        break;
      }

      const html = extractHtml(raw);
      if (!html) {
        lastError = new GeminiError("validation", "A IA não devolveu um site válido.");
        continue; // segunda tentativa com a instrução extra
      }
      if (Buffer.byteLength(html, "utf8") > MAX_GENERATED_HTML_BYTES) {
        throw new GeminiError("validation", "O site gerado pela IA ficou grande demais (limite de 1 MB).");
      }
      const forbidden = forbiddenHtmlReason(html);
      if (forbidden) {
        lastError = new GeminiError(
          "validation",
          `A IA gerou um site com conteúdo proibido (${forbidden}).`
        );
        continue; // segunda tentativa com a instrução extra
      }
      return { html, model };
    }
  }

  throw lastError ?? new GeminiError("validation", "A IA não conseguiu gerar um site válido.");
}

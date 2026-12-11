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
  /** País do negócio (ex.: "Brasil", "México") — decide o idioma do site.
   * Quando ausente, uma UF brasileira implica Brasil; sem nenhum dos dois,
   * o idioma padrão é PT-BR (idioma da plataforma). */
  country?: string;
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

/** Países de língua espanhola e portuguesa (nomes normalizados: minúsculo,
 * sem acento) — decidem o idioma dos textos do site gerado. */
const SPANISH_SPEAKING = new Set([
  "argentina", "bolivia", "chile", "colombia", "costa rica", "cuba",
  "ecuador", "el salvador", "espanha", "spain", "guatemala", "honduras",
  "mexico", "nicaragua", "panama", "paraguay", "peru",
  "republica dominicana", "uruguay", "venezuela", "puerto rico",
  "guinea ecuatorial",
]);
const PORTUGUESE_SPEAKING = new Set([
  "brasil", "brazil", "portugal", "angola", "mocambique", "mozambique",
  "cabo verde", "guine-bissau", "sao tome e principe", "timor-leste",
]);

function normalizeCountry(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

export interface SiteLanguage {
  /** Valor do atributo lang do <html> gerado. */
  langAttr: string;
  /** Nome do idioma, para a instrução do prompt. */
  name: string;
  /** Instrução de idioma/moeda embutida no prompt. */
  note: string;
}

/**
 * Resolve o idioma dos textos do site a partir do país do negócio:
 * PT-BR para Brasil e países lusófonos, espanhol para países
 * hispanófonos, inglês para todo o resto. Sem país informado, uma UF
 * brasileira implica Brasil; sem país nem UF, o padrão é PT-BR (idioma
 * da plataforma e comportamento anterior).
 */
export function resolveLanguage(country: string | undefined, uf: string): SiteLanguage {
  const c = normalizeCountry(country);
  // UF brasileira implica Brasil quando nenhum país foi informado.
  const effective = c || (uf.trim() ? "brasil" : "");
  if (effective && SPANISH_SPEAKING.has(effective)) {
    return {
      langAttr: "es",
      name: "espanhol",
      note: "Escreva TODOS os textos visíveis do site em espanhol neutro latino-americano (títulos, botões, descrições, depoimentos, horários, rodapé). Nenhuma palavra em português no site. Use a moeda local do país quando um preço for conhecido; nunca invente preços.",
    };
  }
  if (!effective || PORTUGUESE_SPEAKING.has(effective)) {
    return {
      langAttr: "pt-BR",
      name: "português brasileiro (PT-BR)",
      note: "Escreva TODOS os textos visíveis do site em português brasileiro (PT-BR). Preços conhecidos usam R$.",
    };
  }
  return {
    langAttr: "en",
    name: "inglês",
    note: "Write ALL visible text on the site in English (headings, buttons, descriptions, testimonials, hours, footer). No Portuguese words anywhere on the site. Use the local currency when a price is known; never invent prices.",
  };
}

/**
 * Monta o prompt de geração. O prompt carrega um sistema de design
 * completo — identidade visual por nicho, layout por seção com medidas,
 * e regras de conteúdo anti-genérico — para o modelo produzir um site
 * premium, moderno e sob medida, não um template genérico. Regras duras
 * exigidas do modelo:
 * - UMA página HTML completa, em UM único arquivo;
 * - <style> inline apenas — NENHUM <script>, <iframe>, manipulador de
 *   evento (on*), link javascript: ou meta refresh;
 * - NENHUMA imagem ou fonte externa (o CSP de quem serve o site bloqueia
 *   fontes externas) — design só com CSS puro e gradientes;
 * - textos no idioma do país do negócio, reais e específicos do nicho —
 *   NADA de lorem ipsum, placeholder ou frase genérica;
 * - responsivo; seções reais e ordenadas (nav fixa, hero, serviços,
 *   sobre, depoimentos, horários, contato com botão WhatsApp, rodapé);
 * - paleta = as cores do tema do Studio como base, refinada pela
 *   identidade visual do nicho (nunca o mesmo verde para todos);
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
  const country = cleanLine(input.country);
  const location = [city, uf].filter(Boolean).join(" / ") || country || "Brasil";
  const lang = resolveLanguage(country || undefined, uf);
  const whatsappDigits = (input.whatsapp ?? "").replace(/\D/g, "");
  const whatsapp = cleanLine(input.whatsapp);
  const services = (input.services ?? []).map((s) => s.trim()).filter(Boolean);
  const headline = cleanLine(input.headline);
  const about = cleanLine(input.about);

  const servicesBlock =
    services.length > 0
      ? services.map((s) => `- ${s}`).join("\n")
      : "(serviços não informados — crie 4 a 6 serviços ESPECÍFICOS e reais para este nicho, cada um com nome concreto e descrição de 1–2 frases; nunca nomes vagos como \"Corte\", \"Atendimento\" ou \"Pacote completo\"; nunca invente preços)";

  return [
    `Você é um designer sênior e redator web premiado. Crie o site completo de um negócio real — um site premium, moderno e profissional, feito sob medida para ESTE negócio. Se trocar o nome por outro negócio do mesmo nicho, o texto não pode continuar fazendo sentido igual: cada frase deve ser específica deste lugar, deste nicho e desta cidade.`,
    ``,
    `IDIOMA DO SITE: ${lang.note} O atributo lang da tag <html> deve ser "${lang.langAttr}".`,
    ``,
    `DADOS DO NEGÓCIO (use exatamente estes dados; não invente outro nome, outra cidade, outro país ou outro WhatsApp):`,
    `- Nome: ${name}`,
    `- Nicho/segmento: ${niche}`,
    `- Cidade/UF: ${location}`,
    `- País: ${country || "(não informado)"}`,
    `- WhatsApp: ${whatsapp || "(não informado — se não houver número, o botão de contato deve ser apenas um link de WhatsApp genérico sem número, ou omitido)"}`,
    ...(whatsappDigits ? [`- Link do WhatsApp (use este link exato em TODOS os botões de WhatsApp): https://wa.me/${whatsappDigits}`] : []),
    `- Serviços / produtos:`,
    servicesBlock,
    ...(headline ? [`- Título principal sugerido: ${headline}`] : []),
    ...(about ? [`- Sobre o negócio: ${about}`] : []),
    `ATENÇÃO: se o título sugerido ou o "sobre" vierem com frases genéricas (ex.: "atenção e qualidade", "cuidamos de cada cliente", "qualidade em cada atendimento"), NÃO copie essas frases para o site — reescreva tudo com conteúdo específico do nicho.`,
    ``,
    `IDENTIDADE VISUAL POR NICHO — OBRIGATÓRIO: a paleta, o clima e a tipografia do site DEVEM combinar com o nicho. Nunca use a mesma cor verde em todos os sites.`,
    `Tema escolhido pelo usuário (base): fundo ${theme.bg}, texto ${theme.fg}, destaque ${theme.ac}. Mantenha o MODO do tema: se o fundo é escuro, o site fica escuro; se é claro, fica claro. O DESTAQUE do nicho abaixo SUBSTITUI o destaque do tema quando eles brigam (ex.: tema verde + barbearia = dourado/âmbar, nunca verde; tema verde + salão de beleza = rosa/dourado rosé). Quando o tema já combina com o nicho (ex.: tema dourado + barbearia), use o tema como está. O destaque do tema só vira cor secundária quando for substituído.`,
    `- Barbearia: fundo carvão quase preto (#17140f); destaque dourado/âmbar (#d4a017); masculino, sóbrio e premium; títulos em caixa alta com letras espaçadas; detalhe: faixa diagonal fina (listra de barbearia) em CSS no topo do hero ou da nav; cantos pouco arredondados (8–10px); sombras marcadas. Serviços do tipo: "Corte degradê com navalha e finalização com pomada", "Barba terapia com toalha quente e óleo finalizador", "Pigmentação e alinhamento de barba".`,
    `- Salão de beleza / Estética / Manicure e pedicure / Depilação / Design de sobrancelha: preto elegante + rosa/rosé (#e8b4b8) ou dourado rosé (#d4a373); títulos em fonte serifada elegante (Georgia, serif); delicado, aéreo, cantos bem arredondados (18–24px); gradiente suave rosa para creme no hero. Serviços do tipo: "Escova modelada com proteção térmica", "Coloração com tonalizante e tratamento pós-química", "Design de sobrancelha com mapeamento do rosto".`,
    `- Spa / Massagem: tons terrosos e areia, verde-sálvia (#a3b18a) como destaque; calmo, minimalista, muito espaço em branco.`,
    `- Tatuagem: preto profundo + vermelho (#c1121f); ousado; títulos enormes em caixa alta; traços fortes.`,
    `- Restaurante / Pizzaria / Hamburgueria / Lanchonete / Cafeteria / Padaria / Sorveteria / Marmita / Açaí: fundo creme quente (#faf3e7) + terracota (#c05621) ou vinho (#7f1d1d) de destaque; apetitoso e acolhedor; títulos serifados; cards com borda quente sutil. Serviços do tipo: "Feijoada completa servida às quartas e sábados", "Menu executivo com entrada, prato principal e sobremesa", "Pizza de fermentação lenta com borda recheada".`,
    `- Academia / Crossfit / Boxe / Artes marciais / Personal trainer: preto + lima/verde-limão (#a3e635) ou laranja energia (#f97316); títulos ENORMES em caixa alta com peso 800–900; cantos retos ou quase retos; energia e força. Serviços do tipo: "Treino funcional em circuito de 45 minutos", "Avaliação física com bioimpedância e plano de treino".`,
    `- Pilates / Yoga / Natação / Studio de dança / Aula de dança: claro e leve; lilás suave (#c4b5fd) ou sálvia; respiro e equilíbrio.`,
    `- Pet shop / Veterinária: creme + teal amigável (#14b8a6) ou laranja alegre (#fb923c); cantos bem redondos; tom divertido e carinhoso. Serviços do tipo: "Banho e tosa higiênica com secagem e escovação", "Hidratação de pelagem com produtos hipoalergênicos".`,
    `- Saúde — Dentista, Clínica médica, Farmácia, Fisioterapia, Psicologia, Nutricionista, Laboratório, Ótica: claro e limpo; azul calmo (#2563eb) ou teal (#0d9488); confiança; muito espaço em branco; títulos sóbrios.`,
    `- Serviços — Mecânica, Lava-jato, Eletricista, Encanador, Chaveiro, Marcenaria, Vidraçaria, Dedetização, Limpeza: cinza-escuro industrial + laranja (#f97316) ou amarelo (#eab308); robusto e direto.`,
    `- Comércio — Loja de roupas, Mercado, Papelaria, Floricultura, Joalheria, Loja de móveis, Eletrônicos, Calçados: claro e elegante, visual de vitrine limpa; Joalheria: preto + dourado; Floricultura: verde + rosa suave.`,
    `- Profissional — Advocacia, Contabilidade, Arquitetura, Engenharia, Marketing, Consultoria, Imobiliária, Corretora, Fotografia: azul-marinho (#1e3a5f) + dourado discreto, ou minimalista claro; sério e confiável.`,
    `- Educação — Escola, Curso de inglês, Autoescola, Reforço escolar, Aula de música, Idiomas, Pré-vestibular, Informática: azul/violeta amigável (#4f46e5) sobre fundo claro; jovem e acolhedor.`,
    `- Lazer — Hotel, Pousada, Salão de festas, Buffet, Locadora, Lavanderia: tons quentes de hospitalidade; dourado suave (#c9a227) ou azul-piscina (#0ea5e9).`,
    `- Nicho fora desta lista: deduza a identidade visual do segmento (cores, clima, tipografia) e nunca caia no verde padrão.`,
    ``,
    `LAYOUT — siga esta estrutura, nesta ordem, com estes ids de âncora (#servicos, #sobre, #avaliacoes, #horarios, #contato):`,
    `1. NAV FIXA (position: sticky; top: 0): monograma com a inicial do nome num quadrado arredondado com a cor de destaque + nome do negócio; links Serviços, Sobre, Avaliações, Horários, Contato; botão WhatsApp compacto ("Agendar" ou "Chamar no WhatsApp"). Fundo = cor de fundo com leve transparência + backdrop-filter: blur. No celular: só monograma + nome + botão.`,
    `2. HERO: eyebrow em caixa alta com letras espaçadas ("NICHO · CIDADE"); título principal GIGANTE (font-size: clamp(2.4rem, 6vw, 4rem); line-height: 1.05; peso 800) — um título forte e específico do nicho, não o nome do negócio repetido; subheadline de 1–2 frases (1.15rem, opacidade .85, max-width 640px) com um benefício concreto; DOIS botões: primário WhatsApp ("Agendar pelo WhatsApp") com a cor de destaque, e secundário com contorno ("Ver serviços", href="#servicos"); fundo com gradiente radial sutil da cor de destaque (opacidade baixa) + o detalhe decorativo do nicho; altura generosa (padding 96px no desktop).`,
    `3. SERVIÇOS (#servicos): título da seção com eyebrow ("O que fazemos" ou equivalente no idioma do site) + h2; grade responsiva (grid auto-fit, mínimo 260px por card); cada card: fundo levemente diferente do fundo da página (surface), borda sutil, border-radius 16–20px, padding 24–28px, sombra suave, um símbolo discreto no topo (caractere unicode do nicho, ex.: ✂, ou um número 01/02) — nunca emoji de rosto; nome do serviço em destaque; descrição concreta de 1–2 frases; preço SOMENTE se informado nos dados (nunca invente); a duração típica pode aparecer com "~" (ex.: "~45 min") quando for óbvia para o serviço.`,
    `4. SOBRE (#sobre): parágrafo real sobre o negócio (use o texto "sobre" informado quando for específico; se for genérico, escreva um novo a partir do nome, do nicho e da cidade); ao lado ou abaixo, um cartão de destaque com os dados: cidade/UF, nicho e "Agendamento pelo WhatsApp".`,
    `5. DEPOIMENTOS (#avaliacoes): 3 cards com aspas grandes desenhadas em CSS, nota ★★★★★, texto específico citando um serviço concreto e um detalhe real (ex.: "o degradê ficou perfeito para o meu casamento"), nome completo comum do país + um detalhe ("cliente há 2 anos", "veio indicada pela irmã"). Nunca afirme que são avaliações reais coletadas.`,
    `6. HORÁRIOS (#horarios): tabela simples e limpa (dia | horário) com os horários típicos do nicho no país (ex.: segunda a sexta 9h–19h, sábado 9h–14h, domingo fechado — adapte ao nicho: restaurante abre no almoço e no jantar, barbearia fecha no domingo, etc.).`,
    `7. CONTATO (#contato): seção de destaque — cartão grande com gradiente da cor de destaque (texto escuro sobre ele) ou fundo da cor de destaque em tom suave: "Agende pelo WhatsApp", o número visível, um botão GRANDE de WhatsApp, cidade/UF e a frase "Resposta rápida no horário de funcionamento".`,
    `8. RODAPÉ: nome, nicho, cidade/UF, ano atual, links das seções e uma frase curta do negócio.`,
    ``,
    `SISTEMA DE DESIGN (CSS): variáveis :root com --bg, --surface, --text, --muted, --accent, --accent-2; container max-width 1120px com padding lateral 20–24px; seções com padding 72–96px no desktop e 48px no celular; hierarquia tipográfica clara — h1 gigante, h2 de seção clamp(1.6rem, 4vw, 2.2rem) com eyebrow em caixa alta e letras espaçadas acima, corpo 1rem com line-height 1.65; títulos display: sans forte em caixa alta para nichos masculinos/energia/esporte, serifada (Georgia, serif) para elegantes/gastronomia/hotelaria; botões com padding 14px 28px, border-radius 12–14px, peso 700, e :hover com leve elevação; cards com sombra suave (0 10px 30px rgba(0,0,0,.25) no escuro / rgba(0,0,0,.08) no claro); gradientes sutis só com as cores da paleta; html{scroll-behavior:smooth}; responsivo com breakpoint 768px (nav compacta, hero menor, grade de serviços em 1 coluna); nunca texto branco sobre fundo claro nem texto escuro sobre fundo escuro — o contraste deve ser sempre legível.`,
    ``,
    `CONTEÚDO — regras de texto (desobedecer invalida a resposta):`,
    `- PROIBIDO escrever qualquer uma destas frases genéricas: "Atendimento personalizado", "Qualidade e confiança", "profissionais qualificados", "o melhor atendimento da região", "venha nos conhecer", "serviços de qualidade", "sua satisfação é nossa prioridade", "excelência em cada detalhe". PROIBIDO também qualquer frase que poderia estar no site de qualquer negócio do mesmo nicho.`,
    `- PROIBIDO nomes vagos de serviço: "Corte", "Atendimento", "Serviço premium", "Pacote completo", "Serviço 1". Cada serviço tem nome específico + descrição concreta: o que é feito, como é feito, com o quê e qual o resultado (ex.: barbearia, "Corte degradê com navalha e finalização com pomada modeladora — laterais zeradas na máquina, topo texturizado na tesoura, acabamento com navalha e pomada"). Se os serviços não foram informados, crie 4–6 serviços ESPECÍFICOS e reais para o nicho, com descrição concreta — nunca genéricos.`,
    `- Depoimentos com nomes completos comuns do país e detalhes concretos de um serviço específico. Nunca invente números de prova social ("4.9 de 312 avaliações", "mais de 10 anos de experiência", "+500 clientes") — nenhum número sem dado real.`,
    `- Preços: SOMENTE os que vierem nos dados (ex.: se um serviço informado trouxer "R$ 40", mantenha). Sem preço informado, NÃO mostre preço nenhum — nunca escreva "a partir de R$ --", "consulte valores" ou qualquer valor inventado.`,
    `- Nunca escreva lorem ipsum, "texto de exemplo", "seu texto aqui" ou qualquer placeholder.`,
    ``,
    `REGRAS OBRIGATÓRIAS — desobedecer qualquer uma invalida a resposta:`,
    `1. Devolva UMA ÚNICA página HTML completa, em um só arquivo, começando com <!doctype html> e terminando com </html>. A tag <html> usa lang="${lang.langAttr}".`,
    `2. Todo o CSS vai dentro de UMA tag <style> no <head>. NÃO use <script> em hipótese alguma. NÃO use <iframe>. NÃO use manipuladores de evento (onclick, onload, onmouseover ou qualquer atributo on*). NÃO use links javascript:. NÃO use <meta http-equiv="refresh">.`,
    `3. NÃO use nenhuma imagem externa, nenhum <img> com URL externa, nenhuma fonte externa (nada de Google Fonts, CDN ou link externo). O design é só CSS puro: gradientes, cores, bordas, sombras e tipografia do sistema (system-ui, -apple-system, "Segoe UI", Roboto, Georgia, serif). Se precisar de um elemento visual, desenhe com CSS.`,
    `4. A página é responsiva (celular e computador).`,
    `5. Devolva SOMENTE o código HTML. Sem cercas de markdown (\`\`\`html), sem explicações antes ou depois, sem comentários sobre o que você fez.`,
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

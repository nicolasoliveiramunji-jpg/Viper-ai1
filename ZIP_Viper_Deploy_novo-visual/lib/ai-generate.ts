// Geração REAL de sites com IA — Google Gemini (principal) +
// OpenRouter :free (reserva, só quando OPENROUTER_API_KEY está
// configurada) — SÓ no servidor. Este módulo NÃO tem template de
// fallback: se os provedores falharem ou o HTML vier com conteúdo
// proibido nas tentativas, ele lança um erro honesto — nunca devolve
// um site inventado.
// As chaves (GEMINI_API_KEY / OPENROUTER_API_KEY) nunca aparecem em
// nenhuma resposta nem em nenhum log: os erros dos provedores são
// resumidos a tipo + status HTTP, sem o corpo da resposta e sem a chave.
// Validação de conteúdo: usa as MESMAS regras de lib/sites.ts
// (FORBIDDEN_HTML / forbiddenHtmlReason) da rota de publicação.
import { forbiddenHtmlReason } from "./sites";
import { SITE_STRINGS, htmlLangFor, languageNameFor, type SiteLang } from "./site-i18n";

// Cadeia de modelos QUALITY-FIRST, mas com o fallback rápido
// GARANTIDO. Deploy 11 (2026-12-11) provou ao vivo que a cadeia longa
// (Hydrogen 30 s → 3.8 18 s → 3.6 18 s → Lite 15 s, saída de até
// 32.768 tokens, HTML de 32–58 KB, thinking no padrão alto/médio)
// estoura o teto da função serverless: 3 cliques, 3 timeouts de ~60 s,
// nenhum site. Os modelos fortes são lentos (thinking + saída gigante)
// e queimavam o orçamento inteiro antes de o Lite — o caminho provado
// de ~16 s — ter chance real. Correção: cadeia curta (o 3.6 saiu: era
// um segundo modelo médio redundante), fatias de tempo com RESERVA
// intocável para o Lite, saída menor e thinking limitado (ver abaixo).
// Deploy 13 (2026-12-11) mostrou o passo seguinte do problema: com
// prompt de ~16 KB pedindo HTML de 24–40 KB e saída de 12.288 tokens,
// o Lite estourou a fatia de 15 s nas duas tentativas (timeout em
// 15.001/15.002 ms) e os fortes alternaram 503 rápido (sobrecarga do
// Google naquele dia) e timeout. Ou seja: o trabalho cresceu além das
// fatias. Correção: trabalho menor (HTML de 18–30 KB, saída de
// 12.288/8.192/8.192 tokens — 8.192 é o tamanho provado do Lite) e
// fatias casadas com as velocidades provadas (Hydrogen 20 s, 3.8
// Flash 10 s, reserva do Lite de 20 s).
// Deploy 14 (2026-12-11) trouxe o dado decisivo: o Lite RESPONDEU em
// 17,8 s, mas estourou MAX_TOKENS (8.192) — o HTML premium do prompt
// novo não cabe mais no teto antigo (os tokens de thinking contam no
// teto), a extração falhou e o retry, faminto com teto de 15 s,
// estourou o tempo. Correção: teto de saída de 12.288 tokens em toda
// a cadeia, alvo de HTML menor e mais denso (14–22 KB, CSS
// agressivamente compacto), fatias rebalanceadas (Hydrogen 18 s, 3.8
// Flash 8 s, reserva do Lite de 24 s) e retry dimensionado pelo
// orçamento que realmente resta (sem o teto fixo de 15 s), com a
// instrução de truncamento exigindo site de no máximo 14 KB.
// O antigo "gemini-2.5-flash" continua fora: deprecated, roteia para
// o Flash-Lite.
export const AI_MODEL_CHAIN: readonly string[] = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];
export const AI_MODEL = AI_MODEL_CHAIN[0];
/** Último modelo da cadeia: o fallback rápido cuja fatia é reservada. */
const AI_FALLBACK_MODEL = AI_MODEL_CHAIN[AI_MODEL_CHAIN.length - 1];

/**
 * IA RESERVA (OpenRouter, modelos `:free`, verificados em 2026-12-11
 * nas páginas oficiais do OpenRouter): entra como ÚLTIMO degrau,
 * depois de todos os Gemini falharem/estourarem o tempo, e só quando
 * OPENROUTER_API_KEY está configurada — sem a chave, o comportamento
 * é exatamente o de antes. Motivo: em 2026-12-11 o Google respondeu
 * 503/timeout o dia inteiro (deploys 11–15 + reteste) e o Studio,
 * dependente de um provedor só, não gerou nenhum site.
 * - minimax/minimax-m3.1-flash:free — qualidade/frontend (428B MoE,
 *   23B ativos, contexto 1M, saída até 524.288); thinking sempre
 *   ligado com effort ajustável (padrão "max" — mandamos "low").
 * - nvidia/nemotron-3.5-lightning:free — velocidade (30B MoE, 3B
 *   ativos, contexto 1M, saída até 65.536, throughput alto).
 * Cota grátis da conta: 20 req/min e 50 req/dia (sem comprar
 * créditos) — é reserva, não principal; cada geração que cai aqui
 * consome 1–2 dessas requisições. A lista `:free` gira com o tempo:
 * se um ID sair do catálogo, a chamada devolve erro do provedor, o
 * outro modelo da reserva ainda tenta e, no pior caso, o erro final
 * continua honesto.
 */
export const OPENROUTER_BACKUP_MODELS: readonly string[] = [
  "minimax/minimax-m3.1-flash:free",
  "nvidia/nemotron-3.5-lightning:free",
];
const OPENROUTER_MAX_TOKENS = 12_288;
/** Fatia mínima para a reserva valer a chamada (abaixo disso, nem tenta). */
const AI_BACKUP_MIN_BUDGET_MS = 30_000;
/**
 * Reserva da IA reserva quando ela está ligada: os Gemini não podem
 * consumir os últimos 45 s do orçamento, senão no cenário "todos os
 * Gemini estouram o tempo" a reserva nasceria faminta. Com o Fluid
 * Compute ligado (teto de ~300 s) e orçamento de 200 s, a reserva
 * nasce com >= 45 s mesmo no pior caso — e herda quase tudo quando o
 * Google falha rápido com 503.
 */
const AI_BACKUP_RESERVE_MS = 45_000;

/**
 * Parâmetros por modelo.
 *
 * thinkingLevel: na REST generativelanguage (generateContent), o
 * campo oficial é generationConfig.thinkingConfig.thinkingLevel e os
 * enums JSON são MAIÚSCULOS (MINIMAL/LOW/MEDIUM/HIGH) — os valores
 * minúsculos são da Interactions API, não desta rota. Hydrogen aceita
 * LOW/MEDIUM/HIGH/XHIGH (padrão HIGH), 3.8 Flash aceita
 * LOW/MEDIUM/HIGH (padrão MEDIUM) e 3.5 Flash-Lite aceita
 * MINIMAL/LOW/MEDIUM/HIGH (padrão MINIMAL). Design de site não
 * precisa de raciocínio profundo: LOW nos modelos fortes corta a
 * latência de thinking que ajudou a estourar o deploy 11, e MINIMAL
 * mantém o Lite no caminho rápido provado.
 *
 * maxOutputTokens inclui os tokens de thinking. 12.288 na cadeia e
 * 16.384 no Hydrogen: no deploy 14 o Lite respondeu em 17,8 s mas
 * estourou o teto de 8.192 (MAX_TOKENS) porque o HTML premium do
 * prompt novo não cabe mais nele. O Hydrogen é o modelo que mais
 * pensa (mesmo em LOW) e o que produz o HTML mais rico — com a
 * fatia de 60 s do orçamento novo, o teto maior elimina o
 * truncamento como modo de falha sem convidar volume: o alvo do
 * prompt continua 14–22 KB e o portão de qualidade não mudou.
 *
 * timeoutMs é o TETO da fatia de cada modelo; o escalonador em
 * generateSiteHtml ainda reserva a fatia do Lite (e a da IA reserva,
 * quando ligada) antes de conceder qualquer fatia anterior. Com o
 * Fluid Compute ligado (confirmado em 2026-12-11, teto ~300 s) o
 * orçamento total subiu de 52 s para 200 s e as fatias deixaram de
 * ser famintas: Hydrogen 60 s, 3.8 Flash 30 s, Flash-Lite 45 s,
 * reserva OpenRouter de 45 s — pior caso 60+30+45+45 = 180 s dentro
 * dos 200 s, sobrando 20 s para retry/pausa de 503. As fatias são as
 * mesmas com ou sem a IA reserva; sem a chave, a folga vira espaço
 * de retry. Era a fome de tempo (fatias de 14/5/18 s) que fazia os
 * modelos fortes estourarem antes de terminar o site premium.
 */
const AI_MODEL_SETTINGS: Record<
  string,
  { timeoutMs: number; maxOutputTokens: number; thinkingLevel: "MINIMAL" | "LOW" }
> = {
  "gemini-4-hydrogen": { timeoutMs: 60_000, maxOutputTokens: 16_384, thinkingLevel: "LOW" },
  "gemini-3.8-flash": { timeoutMs: 30_000, maxOutputTokens: 12_288, thinkingLevel: "LOW" },
  "gemini-3.5-flash-lite": { timeoutMs: 45_000, maxOutputTokens: 12_288, thinkingLevel: "MINIMAL" },
};
const AI_TEMPERATURE = 0.8;
const AI_TOP_P = 0.9;
export const AI_GENERATE_TIMEOUT_MS = AI_MODEL_SETTINGS[AI_MODEL].timeoutMs;
/**
 * Orçamento TOTAL da geração (todos os modelos somados): 200 s. A
 * rota declara maxDuration = 300 (Fluid Compute ligado, confirmado
 * em 2026-12-11 — sem Fluid o teto do Hobby seria 60 s e este
 * orçamento teria de voltar para ~52 s). 200 s de geração deixam
 * ~100 s de folga para autenticação/perfil antes e serialização
 * depois, então o pior caso fecha bem dentro do teto. Na prática a
 * geração termina na primeira tentativa que responde: o orçamento é
 * teto de resiliência, não tempo esperado.
 */
export const AI_GENERATE_TOTAL_BUDGET_MS = 200_000;
/**
 * Reserva intocável do fallback rápido: nenhuma tentativa anterior
 * (primeira ou retry) pode consumir os últimos 45 s reservados ao
 * Flash-Lite (mais os 45 s da IA reserva, quando ligada).
 */
const AI_FALLBACK_RESERVE_MS = AI_MODEL_SETTINGS[AI_FALLBACK_MODEL].timeoutMs;

/**
 * Fatia de cada modelo Gemini: os tetos de AI_MODEL_SETTINGS
 * (60/30/45 s), iguais com ou sem a IA reserva — com orçamento de
 * 200 s não é mais preciso encolher os Gemini para a reserva caber
 * (pior caso 60+30+45+45 = 180 s). O parâmetro backupEnabled fica
 * para o escalonador continuar legível e para um futuro
 * rebalanceamento não precisar mudar a assinatura.
 */
function sliceMsFor(model: string, _backupEnabled: boolean): number {
  return AI_MODEL_SETTINGS[model]?.timeoutMs ?? AI_GENERATE_TIMEOUT_MS;
}
/** Retry direcionado (truncamento/portão de qualidade/conteúdo
 *  proibido) só roda se couberem pelo menos 20 s sem tocar nas
 *  reservas; a fatia dele é dimensionada pelo orçamento que
 *  realmente resta (sem teto fixo — o teto faminto foi o que matou
 *  o retry do Lite no deploy 14). */
const AI_RETRY_MIN_BUDGET_MS = 20_000;
/** Fatia mínima útil para começar um modelo intermediário; abaixo
 *  disso pula direto para o fallback reservado. */
const AI_MIN_ATTEMPT_MS = 15_000;
/**
 * 503 do provedor costuma ser sobrecarga transitória. Só o ÚLTIMO
 * modelo ganha uma segunda chance: se ele devolver 503 e ainda
 * restarem pelo menos 20 s além da reserva da IA reserva, espera
 * ~1,5 s e repete uma única vez, sem furar o orçamento de 200 s.
 */
const AI_503_RETRY_MIN_BUDGET_MS = 20_000;
const AI_503_RETRY_PAUSE_MS = 1_500;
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
  /** Idioma escolhido no Studio — vence a resolução por país. */
  language?: SiteLang;
  /** Descrição livre de como o dono quer o site (até 600 chars). */
  userPrompt?: string;
  /** Instrução de ajuste sobre o site atual (até 600 chars). */
  editInstruction?: string;
  /** Fotos re-hospedadas no bucket `sites` (URLs exatas permitidas). */
  photos?: { url: string; alt?: string }[];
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

function normalizeWhatsappDigits(input: AiGenerateInput): string {
  const digits = (input.whatsapp ?? "").replace(/\D/g, "");
  const country = normalizeCountry(input.country);
  const isBrazil = !country ? !!cleanLine(input.uf) : PORTUGUESE_SPEAKING.has(country) && (country === "brasil" || country === "brazil");
  // wa.me exige código do país: número brasileiro local (DDD + número)
  // ganha o 55; número já internacional permanece exatamente como veio.
  return isBrazil && (digits.length === 10 || digits.length === 11) ? `55${digits}` : digits;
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
export function resolveExplicitLanguage(lang: SiteLang): SiteLanguage {
  const t = SITE_STRINGS[lang];
  const tabs = [t.tabs.home, t.tabs.services, t.tabs.about, t.tabs.reviews, t.tabs.faq, t.tabs.hours, t.tabs.contact].join(", ");
  return {
    langAttr: htmlLangFor(lang),
    name: languageNameFor(lang),
    note: `Escreva TODOS os textos visíveis do site em ${languageNameFor(lang)} (títulos, abas, botões, descrições, depoimentos, horários, rodapé). Nenhuma palavra em outro idioma no site. Os rótulos das abas são EXATAMENTE: ${tabs}. Nunca invente preços; preços conhecidos usam a moeda local.`,
  };
}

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
  const lang = input.language ? resolveExplicitLanguage(input.language) : resolveLanguage(country || undefined, uf);
  const whatsappDigits = normalizeWhatsappDigits(input);
  const whatsapp = cleanLine(input.whatsapp);
  const services = (input.services ?? []).map((s) => s.trim()).filter(Boolean);
  const headline = cleanLine(input.headline);
  const about = cleanLine(input.about);
  // Variante de composição determinística (nome+nicho): sites de
  // negócios diferentes ganham arquiteturas visuais diferentes, em vez
  // de todos repetirem o mesmo esqueleto mudando só a cor.
  const variantSeed = `${name}|${niche}`.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const heroVariant = [
    "SPLIT PREMIUM: texto do hero à esquerda e, à direita, um painel visual em camadas feito só com CSS (cartão glass com monograma gigante, mini-cartão do serviço principal, chips de cidade/horário/WhatsApp e formas decorativas do nicho); no celular o painel vai para baixo do texto.",
    "MONUMENTAL CENTRADO: hero centrado e cinematográfico, palavra gigante vazada do nicho ou da cidade atrás do título, título enorme, CTAs centrados e uma faixa inferior com os serviços/diferenciais em chips; profundidade com gradientes radiais e padrão CSS do nicho.",
    "EDITORIAL DESLOCADO: hero assimétrico, eyebrow e título alinhados à esquerda com uma coluna visual estreita à direita (blocos de gradiente, monograma e cartão de serviço sobrepostos com margem negativa), bastante respiro e ritmo de revista premium.",
  ][variantSeed % 3];

  const cleanFree = (v?: string) => (v ?? "").replace(/[<>]/g, "").trim().slice(0, 600);
  const userPrompt = cleanFree(input.userPrompt);
  const editInstruction = cleanFree(input.editInstruction);
  const photos = (input.photos ?? []).filter((ph) => /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/sites\//.test(ph.url)).slice(0, 6);
  const ownerBlock = [
    ...(userPrompt ? [``, `PEDIDO DO DONO DO SITE (prioridade visual/conteúdo, sem violar regras duras): ${userPrompt}`] : []),
    ...(editInstruction ? [``, `AJUSTE PEDIDO (aplique sobre o site, mantendo dados, abas e regras duras): ${editInstruction}`] : []),
    ...(photos.length ? [``, `FOTOS DO SITE (use EXATAMENTE estas URLs em <img>, a primeira como imagem principal do hero na aba Início e as demais como galeria nas abas Início/Sobre; alt descritivo em cada uma; CSS object-fit:cover; NENHUMA outra URL externa):`, ...photos.map((ph, i) => `- foto ${i + 1}: ${ph.url}${ph.alt ? ` (alt sugerido: ${cleanFree(ph.alt).slice(0, 120)})` : ""}`)] : []),
  ];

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
    `- WhatsApp: ${whatsapp || "(não informado — NÃO crie link wa.me sem número; omita botões de WhatsApp ou aponte o CTA de contato para #contato)"}`,
    ...(whatsappDigits ? [`- Link do WhatsApp (use este link exato em TODOS os botões de WhatsApp): https://wa.me/${whatsappDigits}`] : []),
    `- Serviços / produtos:`,
    servicesBlock,
    ...(headline ? [`- Título principal sugerido: ${headline}`] : []),
    ...(about ? [`- Sobre o negócio: ${about}`] : []),
    `ATENÇÃO: se o título sugerido ou o "sobre" vierem com frases genéricas (ex.: "atenção e qualidade", "cuidamos de cada cliente", "qualidade em cada atendimento"), NÃO copie essas frases para o site — reescreva tudo com conteúdo específico do nicho.`,
    ...ownerBlock,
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
    `DIREÇÃO DE ARTE — o site precisa parecer feito por um estúdio premiado, não um template:`,
    `- Composição deste site: ${heroVariant}`,
    `- Fundo em camadas, nunca cor chapada: gradientes radiais/lineares com as cores da paleta, padrão CSS sutil do nicho (listras diagonais, grade fina, pontos, arcos ou brilho radial), formas ::before/::after e profundidade com sombras coloridas discretas. Use uma palavra gigante vazada (contorno via -webkit-text-stroke, preenchimento transparente, aria-hidden="true") como textura atrás do hero ou de uma seção, sem prejudicar a leitura.`,
    `- Ritmo visual: alterne superfícies entre seções, sobreponha cartões com margem negativa onde fizer sentido, varie alinhamentos e larguras; nada de blocos idênticos repetidos. Cada seção tem eyebrow, título forte e um elemento visual próprio.`,
    `- Ícones somente como SVG inline simples de traço (stroke="currentColor", fill="none", sem xmlns, sem imagem externa), reutilizando classes; ou símbolos unicode discretos. Nunca emoji de rosto, nunca foto falsa${photos.length ? "; <img> SOMENTE com as URLs de foto fornecidas acima" : ", nunca <img>"}.`,
    `- Movimento elegante só com CSS: entrada suave com @keyframes (fade + translateY) e delays escalonados, hover com elevação/sombra/transição nos cartões e botões, marquee lento de serviços quando combinar com o nicho. Respeite @media (prefers-reduced-motion: reduce) desligando animações.`,
    `- Acabamento: ::selection na cor de destaque, :focus-visible visível, scrollbar discreta se estilizar, bordas com gradiente ou brilho sutil nos elementos principais, chips/pills para cidade, horário e diferenciais.`,
    `- Orçamento de saída: HTML total entre 14 KB e 22 KB — densidade premium, não volume. CSS agressivamente compacto (classes reutilizáveis, variáveis, uma regra por linha, espaços mínimos estilo minificado, sem comentários, sem indentação), mas substancial: pelo menos 6 KB de CSS de verdade. Nenhuma seção de enchimento: cada bloco existe porque vende. Se precisar encurtar, encurte textos — nunca corte CSS, seções, responsividade ou fechamento de tags. Site bonito e denso, nunca volumoso.`,
    ``,
    `LAYOUT EM ABAS (OBRIGATÓRIO — o site NÃO é uma página longa de rolagem; cada assunto é uma ABA que troca sem JavaScript):`,
    `MECANISMO EXATO DAS ABAS (CSS puro, sem script): logo após <body>, 7 inputs escondidos <input type="radio" name="viper-tab" id="tab-inicio" checked>, id="tab-servicos", id="tab-sobre", id="tab-avaliacoes", id="tab-faq", id="tab-horarios", id="tab-contato" (classe que os esconde visualmente mas mantém foco); depois <header> fixo (sticky) com monograma + nome + botão WhatsApp compacto; depois a BARRA DE ABAS <nav class="tabbar"> sticky logo abaixo do header, com 7 <label for="tab-inicio">…</label> etc. na ordem Início, Serviços, Sobre, Avaliações, Perguntas/FAQ, Horários, Contato (rótulos no idioma do site), rolável na horizontal no celular (overflow-x:auto, labels flex:none, sem quebra); depois <main> com 7 painéis <section class="panel panel-inicio" id="inicio">, panel-servicos id="servicos", panel-sobre id="sobre", panel-avaliacoes id="avaliacoes", panel-faq id="faq", panel-horarios id="horarios", panel-contato id="contato". CSS: .panel{display:none} e, para cada aba, #tab-servicos:checked ~ main .panel-servicos{display:block} (idem as 7) e #tab-servicos:checked ~ .tabbar label[for="tab-servicos"]{aba ativa com cor de destaque}. Os inputs PRECISAM ser irmãos anteriores de header/nav/main para o seletor ~ funcionar. Rodapé e botão flutuante de WhatsApp ficam FORA dos painéis (sempre visíveis). Botões internos que levam a outra aba são <label for="tab-servicos"> estilizados como botão (âncora #servicos NÃO troca de aba).`,
    `CONTEÚDO DE CADA ABA:`,
    `1. ABA INÍCIO (#inicio): hero cinematográfico seguindo a composição indicada na direção de arte (eyebrow "NICHO · CIDADE", título GIGANTE clamp(2.7rem,7vw,5rem), subheadline com benefício concreto, botão primário WhatsApp ou label para a aba Contato, label secundário "Ver serviços" for="tab-servicos", chips honestos de cidade/nicho/agendamento${photos.length ? ", foto principal fornecida com object-fit:cover" : ", painel visual CSS"}) + FAIXA DE DIFERENCIAIS (3–4 itens curtos e verdadeiros derivados dos serviços/cidade/agendamento, sem números inventados).`,
    `2. ABA SERVIÇOS (#servicos): eyebrow + h2 forte; grade responsiva (repeat(auto-fit,minmax(min(100%,260px),1fr))); primeiro serviço em DESTAQUE visual; cada card com surface em camadas, borda sutil, radius do nicho, padding 26–30px, sombra profunda, ícone SVG de traço ou número 01/02, nome específico, descrição concreta de 1–2 frases e preço SOMENTE se informado.`,
    `3. ABA SOBRE (#sobre): split editorial com texto real e específico (reescreva se o informado for genérico), painel visual CSS ou galeria com as fotos fornecidas, "Como funciona" em 3 passos concretos do nicho, sem promessas inventadas.`,
    `4. ABA AVALIAÇÕES (#avaliacoes): 3 cards premium com aspas em CSS, fileira ★★★★★, texto específico citando serviço e detalhe concreto, nome completo comum do país. Nunca afirme que são avaliações reais coletadas e nunca invente média/contagem.`,
    `5. ABA PERGUNTAS (#faq): details/summary sem JavaScript, 4 perguntas específicas do nicho, respostas curtas e honestas, summary estilizado com marcador +/− em CSS.`,
    `6. ABA HORÁRIOS (#horarios): cartão/tabela elegante (dia | horário), horários típicos do país e do nicho; se exige agendamento, deixe claro sem inventar disponibilidade em tempo real.`,
    `7. ABA CONTATO (#contato): cartão final grande com gradiente da cor de destaque, título forte, número visível quando houver, botão GRANDE de WhatsApp com o link exato, cidade/UF. Sem número: label para a aba Horários, nunca wa.me quebrado.`,
    `8. RODAPÉ (fora dos painéis): marca + frase curta específica; cidade/UF e nicho; ano atual. Se houver WhatsApp, botão flutuante pill fixo fora dos painéis (link exato, sombra forte, safe-area) e padding-bottom no body.`,
    ``,
    `SISTEMA DE DESIGN (CSS): variáveis :root com --bg, --surface, --surface-2, --text, --muted, --accent, --accent-2, --on-accent, --radius; container max-width 1180px com padding lateral 20–28px; seções com padding 80–112px no desktop e 56–72px no celular, alternando superfícies; hierarquia tipográfica forte — h1 clamp(2.7rem,7vw,5rem), h2 clamp(1.9rem,4.5vw,3rem), eyebrow em caixa alta com letter-spacing .16em, corpo 1rem/1.65; display sans pesada em caixa alta para nichos masculinos/energia/esporte e serifada (Georgia, "Times New Roman", serif) para elegantes/gastronomia/hotelaria, sempre com stacks do sistema; botões min-height 52px, padding 14px 28px, radius coerente com o nicho, peso 750, transições suaves; cartões com sombras em camadas e bordas translúcidas; html{scroll-behavior:smooth}; body{overflow-x:hidden}; breakpoint 768px com nav compacta, hero empilhado, grades em 1 coluna, alvos de toque >=44px e nenhum overflow horizontal em 375px; contraste sempre legível.`,
    ``,
    `CONTEÚDO — regras de texto (desobedecer invalida a resposta):`,
    `- PROIBIDO escrever qualquer uma destas frases genéricas: "Atendimento personalizado", "Qualidade e confiança", "profissionais qualificados", "o melhor atendimento da região", "venha nos conhecer", "serviços de qualidade", "sua satisfação é nossa prioridade", "excelência em cada detalhe". PROIBIDO também qualquer frase que poderia estar no site de qualquer negócio do mesmo nicho.`,
    `- PROIBIDO nomes vagos de serviço: "Corte", "Atendimento", "Serviço premium", "Pacote completo", "Serviço 1". Cada serviço tem nome específico + descrição concreta: o que é feito, como é feito, com o quê e qual o resultado (ex.: barbearia, "Corte degradê com navalha e finalização com pomada modeladora — laterais zeradas na máquina, topo texturizado na tesoura, acabamento com navalha e pomada"). Se os serviços não foram informados, crie 4–6 serviços ESPECÍFICOS e reais para o nicho, com descrição concreta — nunca genéricos.`,
    `- Depoimentos com nomes completos comuns do país e detalhes concretos de um serviço específico. Nunca invente números de prova social ("4.9 de 312 avaliações", "mais de 10 anos de experiência", "+500 clientes") — nenhum número sem dado real.`,
    `- Preços: SOMENTE os que vierem nos dados (ex.: se um serviço informado trouxer "R$ 40", mantenha). Sem preço informado, NÃO mostre preço nenhum — nunca escreva "a partir de R$ --", "consulte valores" ou qualquer valor inventado.`,
    `- Nunca escreva lorem ipsum, "texto de exemplo", "seu texto aqui" ou qualquer placeholder.`,
    ``,
    `REGRAS OBRIGATÓRIAS — desobedecer qualquer uma invalida a resposta:`,
    `1. Devolva UMA ÚNICA página HTML completa, em um só arquivo, começando com <!doctype html> e terminando com </html>. A tag <html> usa lang="${lang.langAttr}". O <head> é obrigatório e literal nesta ordem: <meta charset="utf-8">, <meta name="viewport" content="width=device-width, initial-scale=1">, <title> com nome + nicho + cidade, <meta name="description"> específica e UMA tag <style>. Sem viewport o site fica miniaturizado e feio no celular — nunca omita.`,
    `2. Todo o CSS vai dentro de UMA tag <style> no <head>. NÃO use <script> em hipótese alguma. NÃO use <iframe>. NÃO use manipuladores de evento (onclick, onload, onmouseover ou qualquer atributo on*). NÃO use links javascript:. NÃO use <meta http-equiv="refresh">. FAQ usa details/summary, sem JavaScript.`,
    `3. NÃO use fonte externa nem <link> externo (nada de Google Fonts ou CDN). URLs permitidas: o link exato do WhatsApp${photos.length ? " e EXATAMENTE as URLs de foto fornecidas (em <img> com alt e object-fit:cover)" : "; nenhum <img>"}. O design é CSS puro + SVG inline simples: gradientes, padrões, cores, bordas, sombras e tipografia do sistema (system-ui, -apple-system, "Segoe UI", Roboto, Georgia, serif).`,
    `4. A página é responsiva de verdade em 375px e no computador: sem overflow horizontal, nav compacta no celular, grades empilhando, botões de toque grandes e texto sempre legível.`,
    `5. Antes de responder, confira silenciosamente: viewport presente; 7 inputs radio name="viper-tab" (tab-inicio…tab-contato) + 7 labels + painéis #inicio #servicos #sobre #avaliacoes #faq #horarios #contato presentes com o CSS :checked ~ trocando os painéis; todos os botões de WhatsApp com o link exato (ou nenhum wa.me se não houver número); nenhuma frase banida; nenhum preço, média de avaliação ou contagem inventada; nenhum recurso externo; contraste legível; </footer>, </body> e </html> fechados.`,
    `6. Devolva SOMENTE o código HTML. Sem cercas de markdown (\`\`\`html), sem explicações antes ou depois, sem comentários sobre o que você fez.`,
  ].join("\n");
}

const RETRY_FORBIDDEN_INSTRUCTION =
  "ATENÇÃO: sua resposta anterior continha conteúdo proibido — gere novamente SEM scripts, SEM iframes, SEM manipuladores de evento, SEM links javascript: e SEM meta refresh, apenas HTML + CSS inline. Mantenha o mesmo nível premium de design.";
const RETRY_COMPACT_INSTRUCTION =
  "ATENÇÃO: sua resposta anterior foi cortada (estourou o limite de saída) ou não trouxe um HTML completo. Gere novamente o site inteiro, MUITO mais compacto: HTML total de NO MÁXIMO 14 KB, CSS agressivamente compacto (classes reutilizáveis, uma regra por linha, espaços mínimos estilo minificado, sem comentários nem indentação, mas pelo menos 6 KB de CSS substancial), textos mais curtos e diretos, sem perder nenhuma seção obrigatória, responsividade nem acabamento visual. Termine obrigatoriamente com </footer></body></html>.";

const BANNED_GENERIC_PHRASES = [
  "atendimento personalizado",
  "qualidade e confiança",
  "profissionais qualificados",
  "o melhor atendimento da região",
  "venha nos conhecer",
  "serviços de qualidade",
  "sua satisfação é nossa prioridade",
  "excelência em cada detalhe",
];

/**
 * Portão de qualidade barato: impede aceitar uma página pelada só
 * porque ela é HTML válido. Confere a estrutura que o prompt exige
 * (head/viewport, seções, CSS substancial, wa.me exato, nada externo,
 * nenhuma frase genérica banida). Devolve os defeitos encontrados —
 * vazios = passou. Os textos de defeito são internos e seguros para
 * entrar na instrução de retry.
 */
export function generatedHtmlQualityIssues(html: string, input: AiGenerateInput): string[] {
  const issues: string[] = [];
  const lower = html.toLowerCase();
  if (!/<meta[^>]+name=["']viewport["'][^>]*>/i.test(html)) issues.push("faltou meta viewport");
  if (!/<title>[^<]{3,}<\/title>/i.test(html)) issues.push("faltou title");
  const styleBlocks = html.match(/<style[\s>]/gi) ?? [];
  if (styleBlocks.length !== 1) issues.push("precisa de exatamente uma tag style");
  const css = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i)?.[1] ?? "";
  if (css.trim().length < 6_000) issues.push("CSS pobre demais para um site premium");
  for (const id of ["servicos", "sobre", "avaliacoes", "faq", "horarios", "contato"]) {
    if (!new RegExp(`id=["']${id}["']`, "i").test(html)) issues.push(`faltou a seção #${id}`);
  }
  if (!/<\/footer>/i.test(html)) issues.push("faltou o rodapé");
  // Abas CSS-only: pelo menos 5 radio inputs viper-tab + labels tab-*.
  const tabInputs = html.match(/<input[^>]*type=["']radio["'][^>]*>/gi) ?? [];
  const viperTabs = tabInputs.filter((tag) => /name=["']viper-tab["']/i.test(tag) && /id=["']tab-/i.test(tag));
  const tabLabels = html.match(/<label[^>]*for=["']tab-[^"']+["'][^>]*>/gi) ?? [];
  if (viperTabs.length < 5 || tabLabels.length < 5) {
    issues.push("faltou a estrutura de abas (radio inputs viper-tab + labels)");
  }
  if (input.language) {
    const expected = htmlLangFor(input.language);
    const langAttr = html.match(/<html[^>]*lang=["']([^"']+)["']/i)?.[1] ?? "";
    const okLang = input.language === "pt" ? /^pt(-BR)?$/i.test(langAttr) : langAttr.toLowerCase() === expected.toLowerCase();
    if (!okLang) issues.push(`atributo lang deveria ser ${expected}`);
  }
  const providedPhotos = new Set((input.photos ?? []).map((ph) => ph.url));
  const supabasePhoto = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/sites\//i;
  if (/<link[\s>]/i.test(html)) issues.push("usou link externo, proibido");
  const imgSrcs = Array.from(html.matchAll(/<img[^>]*src=["']([^"']+)["']/gi), (m) => m[1]);
  if (/<img[\s>]/i.test(html) && imgSrcs.length === 0) issues.push("usou img sem src válido");
  if (imgSrcs.some((src) => !providedPhotos.has(src) && !supabasePhoto.test(src))) {
    issues.push("usou img com URL não fornecida");
  }
  const externalUrls = html.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  if (externalUrls.some((url) => !/^https:\/\/wa\.me\//i.test(url) && !providedPhotos.has(url) && !supabasePhoto.test(url))) {
    issues.push("usou URL externa além do WhatsApp e das fotos fornecidas");
  }
  if (BANNED_GENERIC_PHRASES.some((phrase) => lower.includes(phrase))) {
    issues.push("usou frase genérica banida");
  }
  const whatsappDigits = normalizeWhatsappDigits(input);
  const waLinks = Array.from(html.matchAll(/https:\/\/wa\.me\/(\d+)/gi), (m) => m[1]);
  if (whatsappDigits) {
    if (waLinks.length === 0 || waLinks.some((digits) => digits !== whatsappDigits)) {
      issues.push("link de WhatsApp ausente ou diferente do número informado");
    }
  } else if (waLinks.length > 0 || lower.includes("wa.me")) {
    issues.push("criou link wa.me sem número informado");
  }
  return issues;
}

/**
 * Chama o Gemini (fetch puro, sem dependência nova). A chave vai como
 * query param, conforme a API do Gemini. Timeout via AbortController.
 * O modelo é parâmetro: a cadeia quality-first tenta o mais forte e só
 * cai para os próximos em erro/cota. Devolve texto + finishReason para
 * o chamador distinguir truncamento (MAX_TOKENS) de outros defeitos.
 * Lança GeminiError tipado — a mensagem NUNCA inclui o corpo da
 * resposta do provedor nem a chave.
 */
export async function callGemini(
  apiKey: string,
  prompt: string,
  model: string = AI_MODEL,
  timeoutMs: number = AI_GENERATE_TIMEOUT_MS
): Promise<{ text: string; finishReason?: string }> {
  const settings =
    AI_MODEL_SETTINGS[model] ??
    ({ timeoutMs, maxOutputTokens: 12_288, thinkingLevel: "LOW" } as const);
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
          generationConfig: {
            temperature: AI_TEMPERATURE,
            topP: AI_TOP_P,
            maxOutputTokens: settings.maxOutputTokens,
            // REST generativelanguage: enum MAIÚSCULO (LOW nos
            // fortes, MINIMAL no Lite) — design não precisa de
            // raciocínio profundo e o thinking padrão era parte do
            // timeout. Valores minúsculos são da Interactions API.
            thinkingConfig: { thinkingLevel: settings.thinkingLevel },
          },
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
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        // Partes de thinking nunca fazem parte do site.
        .filter((part: any) => part?.thought !== true)
        .map((part: any) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
    : "";
  return {
    text,
    finishReason: typeof candidate?.finishReason === "string" ? candidate.finishReason : undefined,
  };
}

/**
 * Chama o OpenRouter (API compatível com OpenAI, fetch puro). A chave
 * vai no header Authorization — nunca em log nem em resposta. Mesmo
 * prompt premium, mesma temperatura e mesmo teto de saída dos Gemini.
 * reasoning.effort "low" + exclude: os dois modelos da reserva têm
 * thinking (o MiniMax nem desliga e o padrão é "max") e design de
 * site não precisa de raciocínio profundo — sem isso, os tokens de
 * thinking comeriam o teto e o tempo, igual ao deploy 11 no Google.
 * finish_reason "length" é mapeado para "MAX_TOKENS" para o retry
 * compacto e os logs falarem a mesma língua dos Gemini.
 */
export async function callOpenRouter(
  apiKey: string,
  prompt: string,
  model: string,
  timeoutMs: number
): Promise<{ text: string; finishReason?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": "https://viperai-tau.vercel.app",
        "X-Title": "Viper AI",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: AI_TEMPERATURE,
        top_p: AI_TOP_P,
        max_tokens: OPENROUTER_MAX_TOKENS,
        reasoning: { effort: "low", exclude: true },
      }),
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new GeminiError("timeout", "A IA demorou demais para responder.");
    }
    throw new GeminiError("provider", "Não foi possível falar com a IA agora.");
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    // Só o status é registrado — nunca o corpo nem a chave.
    throw new GeminiError("provider", "A IA devolveu um erro ao gerar o site.", res.status);
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new GeminiError("provider", "A IA devolveu uma resposta inválida.");
  }
  // O OpenRouter também pode devolver 200 com { error: {...} } quando
  // o provedor por trás falha: trata como erro do provedor, resumido
  // ao status quando ele vem numérico — sem repassar a mensagem.
  if (data?.error) {
    const status = typeof data.error?.code === "number" ? data.error.code : undefined;
    throw new GeminiError("provider", "A IA devolveu um erro ao gerar o site.", status);
  }
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  const text =
    typeof content === "string"
      ? content
      : Array.isArray(content)
        ? content
            .map((part: any) => (typeof part?.text === "string" ? part.text : ""))
            .join("")
        : "";
  const finishReason =
    choice?.finish_reason === "length"
      ? "MAX_TOKENS"
      : typeof choice?.finish_reason === "string"
        ? choice.finish_reason
        : undefined;
  return { text, finishReason };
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
 * Log de tentativa: modelo + desfecho + tempo decorrido. NUNCA inclui
 * chave, prompt, HTML nem corpo da resposta do provedor — só o
 * suficiente para o teste ao vivo confirmar qual modelo respondeu ou
 * estourou o tempo.
 */
function logAttempt(
  model: string,
  attempt: number,
  outcome: string,
  startedAt: number,
  extra?: { status?: number; finishReason?: string }
): void {
  console.info("[studio/generate] tentativa", {
    model,
    attempt: attempt + 1,
    outcome,
    elapsedMs: Date.now() - startedAt,
    ...(extra?.status ? { status: extra.status } : {}),
    ...(extra?.finishReason ? { finishReason: extra.finishReason } : {}),
  });
}

/**
 * Validação compartilhada da resposta de QUALQUER provedor (Gemini ou
 * OpenRouter): extração, teto de 1 MB, conteúdo proibido e portão de
 * qualidade — exatamente as mesmas regras para a reserva não virar
 * uma porta dos fundos de site pelado. Devolve o HTML aprovado ou o
 * defeito + a instrução de retry direcionada. HTML acima de 1 MB
 * lança direto, como sempre foi.
 */
type ValidationResult =
  | { html: string }
  | { error: GeminiError; outcome: string; retryInstruction: string };

function validateGeneratedHtml(
  raw: string,
  input: AiGenerateInput,
  finishReason: string | undefined
): ValidationResult {
  const html = extractHtml(raw);
  if (!html) {
    return {
      error: new GeminiError(
        "validation",
        finishReason === "MAX_TOKENS"
          ? "A IA cortou o site antes de terminar."
          : "A IA não devolveu um site válido."
      ),
      outcome: "validation:extract",
      retryInstruction: RETRY_COMPACT_INSTRUCTION,
    };
  }
  if (Buffer.byteLength(html, "utf8") > MAX_GENERATED_HTML_BYTES) {
    throw new GeminiError("validation", "O site gerado pela IA ficou grande demais (limite de 1 MB).");
  }
  const forbidden = forbiddenHtmlReason(html);
  if (forbidden) {
    return {
      error: new GeminiError(
        "validation",
        `A IA gerou um site com conteúdo proibido (${forbidden}).`
      ),
      outcome: "validation:forbidden",
      retryInstruction: RETRY_FORBIDDEN_INSTRUCTION,
    };
  }
  const qualityIssues = generatedHtmlQualityIssues(html, input);
  if (qualityIssues.length > 0) {
    return {
      error: new GeminiError(
        "validation",
        `A IA gerou um site abaixo do padrão (${qualityIssues.join("; ")}).`
      ),
      outcome: "validation:quality",
      retryInstruction:
        finishReason === "MAX_TOKENS"
          ? RETRY_COMPACT_INSTRUCTION
          : `ATENÇÃO: sua resposta anterior ficou abaixo do padrão premium: ${qualityIssues.join("; ")}. Gere novamente corrigindo exatamente esses pontos, mantendo direção de arte rica, CSS substancial e todas as seções.`,
    };
  }
  return { html };
}

/**
 * Gera o HTML do site com a IA e devolve { html, model } com o modelo
 * que realmente respondeu.
 *
 * Escalonamento de tempo (orçamento total de 200 s, teto da função
 * de 300 s via maxDuration na rota — Fluid Compute ligado):
 * - Hydrogen até 60 s, 3.8 Flash até 30 s (só com fatia útil
 *   >= 15 s depois das reservas), Flash-Lite com 45 s GARANTIDOS.
 * - COM a IA reserva: os últimos 45 s são reservados ao OpenRouter
 *   — pior caso 60+30+45+45 = 180 s dentro dos 200 s, então mesmo
 *   com todos os Gemini estourando o tempo a reserva nasce com
 *   >= 45 s. Quando o Google falha RÁPIDO (503 em <1 s, o caso de
 *   2026-12-11), a reserva herda quase o orçamento inteiro.
 *   SEM a chave, a reserva pula em silêncio e a folga vira retry.
 * - retry direcionado (truncamento MAX_TOKENS / conteúdo proibido /
 *   portão de qualidade) só roda se couberem >= 20 s sem tocar nas
 *   reservas (Lite e, quando ligada, a IA reserva) e recebe a MAIOR
 *   fatia que o orçamento restante permite — sem teto fixo: é a
 *   última chance daquele modelo e não pode passar fome porque os
 *   modelos anteriores falharam rápido (foi o que matou o retry do
 *   Lite no deploy 14). Se não couber, aceita a falha daquele modelo
 *   e segue para o próximo — nunca queima o fallback nem a reserva;
 * - exceção de resiliência: se o Lite devolver 503 de sobrecarga e
 *   restarem >= 20 s ALÉM da reserva do OpenRouter, ele repete UMA
 *   vez após ~1,5 s (attempt 2 nos logs), sempre dentro do orçamento.
 * - IA reserva (OpenRouter :free): só entra depois de todos os
 *   Gemini falharem e com >= 30 s restantes. Com >= 60 s, tenta o
 *   MiniMax (qualidade) com teto de 60 s preservando 30 s para o
 *   Nemotron Lightning (velocidade); com < 60 s, vai direto ao
 *   Lightning com tudo o que resta. Defeito de conteúdo no último
 *   modelo planejado ganha um retry direcionado se restarem >= 20 s.
 *   Mesmo prompt, mesma validação, mesmo log por tentativa.
 * Se tudo falhar dentro do orçamento, lança um erro honesto — NUNCA
 * devolve o modelo padrão em silêncio (não há template neste módulo;
 * o fallback é decisão da UI). Teto de 1 MB no HTML gerado (mesmo
 * limite da publicação).
 */
export async function generateSiteHtml(
  apiKey: string,
  input: AiGenerateInput,
  openRouterApiKey?: string
): Promise<{ html: string; model: string }> {
  const basePrompt = buildAiPrompt(input);
  const deadline = Date.now() + AI_GENERATE_TOTAL_BUDGET_MS;
  const backupKey = (openRouterApiKey ?? "").trim();
  const backupEnabled = backupKey.length > 0;
  const liteReserveMs = sliceMsFor(AI_FALLBACK_MODEL, backupEnabled);
  const backupReserveMs = backupEnabled ? AI_BACKUP_RESERVE_MS : 0;
  let lastError: GeminiError | null = null;

  for (const model of AI_MODEL_CHAIN) {
    const isFallback = model === AI_FALLBACK_MODEL;
    // Reservas: modelos anteriores nunca consomem a fatia do Lite nem
    // a da IA reserva; o próprio Lite nunca consome a da IA reserva.
    const reserveMs = isFallback ? backupReserveMs : liteReserveMs + backupReserveMs;
    const modelTimeout = sliceMsFor(model, backupEnabled);
    let retryInstruction = RETRY_COMPACT_INSTRUCTION;
    // Verdadeiro só quando a attempt 2 do Lite é a repetição por 503
    // (mesmo prompt, sem instrução de correção de conteúdo).
    let retryAfter503 = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      const usable = remaining - reserveMs;
      if (attempt === 0) {
        // Modelo intermediário sem fatia útil: pula para o fallback
        // reservado em vez de começar uma chamada condenada.
        if (!isFallback && usable < Math.min(AI_MIN_ATTEMPT_MS, modelTimeout)) {
          logAttempt(model, attempt, "skipped-budget", Date.now());
          break;
        }
        if (remaining <= 0) break;
      } else if (!retryAfter503 && usable < AI_RETRY_MIN_BUDGET_MS) {
        // Retry de conteúdo não cabe sem tocar nas reservas: falha
        // honesta deste modelo e segue para o próximo (o fallback e
        // a IA reserva continuam vivos). O retry por 503 já foi
        // autorizado com orçamento suficiente antes da pausa.
        logAttempt(model, attempt, "retry-skipped-budget", Date.now());
        break;
      }
      // Retry de conteúdo recebe tudo o que resta sem tocar nas
      // reservas (usable já desconta as reservas): dimensionado pelo
      // orçamento real, limitado só pelo deadline de 200 s — nunca
      // faminto num teto fixo quando os modelos anteriores falharam
      // rápido.
      const timeoutMs =
        attempt === 0 || retryAfter503 ? Math.min(modelTimeout, usable) : usable;
      if (timeoutMs <= 0) break;
      const prompt =
        attempt === 0 || retryAfter503
          ? basePrompt
          : `${basePrompt}\n\n${retryInstruction}`;
      const startedAt = Date.now();
      let raw: string;
      let finishReason: string | undefined;
      try {
        ({ text: raw, finishReason } = await callGemini(apiKey, prompt, model, timeoutMs));
      } catch (err) {
        // Erro do provedor/timeout/404/429: não há o que corrigir com
        // retry de conteúdo neste modelo — anota e tenta o próximo.
        lastError =
          err instanceof GeminiError
            ? err
            : new GeminiError("provider", "Não foi possível falar com a IA agora.");
        logAttempt(model, attempt, lastError.kind, startedAt, { status: lastError.status });
        // Sobrecarga transitória no Lite: uma única repetição após
        // ~1,5 s, só se ainda restarem >= 20 s além da reserva da IA
        // reserva. A pausa e a nova chamada continuam limitadas pelo
        // deadline de 200 s (timeout recalculado no topo do loop).
        if (
          isFallback &&
          attempt === 0 &&
          lastError.status === 503 &&
          deadline - Date.now() >= AI_503_RETRY_MIN_BUDGET_MS + backupReserveMs
        ) {
          retryAfter503 = true;
          await new Promise((resolve) => setTimeout(resolve, AI_503_RETRY_PAUSE_MS));
          continue;
        }
        break;
      }

      const validated = validateGeneratedHtml(raw, input, finishReason);
      if (!("html" in validated)) {
        lastError = validated.error;
        logAttempt(model, attempt, validated.outcome, startedAt, { finishReason });
        retryInstruction = validated.retryInstruction;
        continue;
      }
      logAttempt(model, attempt, "success", startedAt, { finishReason });
      return { html: validated.html, model };
    }
  }

  // IA RESERVA — OpenRouter :free, último degrau. Sem a chave, pula
  // em silêncio e o comportamento é exatamente o de antes.
  if (backupEnabled) {
    const remaining = deadline - Date.now();
    if (remaining < AI_BACKUP_MIN_BUDGET_MS) {
      logAttempt(OPENROUTER_BACKUP_MODELS[0], 0, "skipped-budget", Date.now());
    } else {
      // Com tempo de sobra (Google falhou rápido): qualidade primeiro
      // (MiniMax, teto de 60 s preservando 30 s do Lightning). Com
      // pouco tempo (todos os Gemini estouraram): velocidade primeiro
      // e único (Lightning com tudo o que resta).
      const plan: { model: string; capMs: number }[] =
        remaining >= 60_000
          ? [
              {
                model: OPENROUTER_BACKUP_MODELS[0],
                capMs: Math.min(60_000, remaining - AI_BACKUP_MIN_BUDGET_MS),
              },
              { model: OPENROUTER_BACKUP_MODELS[1], capMs: Number.POSITIVE_INFINITY },
            ]
          : [{ model: OPENROUTER_BACKUP_MODELS[1], capMs: Number.POSITIVE_INFINITY }];
      let retryInstruction: string | null = null;
      let retriedLastModel = false;
      for (let attempt = 0; attempt < plan.length; attempt++) {
        const { model, capMs } = plan[attempt];
        const timeoutMs = Math.min(capMs, deadline - Date.now());
        if (timeoutMs <= 0) break;
        const prompt = retryInstruction
          ? `${basePrompt}\n\n${retryInstruction}`
          : basePrompt;
        const startedAt = Date.now();
        let raw: string;
        let finishReason: string | undefined;
        try {
          ({ text: raw, finishReason } = await callOpenRouter(
            backupKey,
            prompt,
            model,
            timeoutMs
          ));
        } catch (err) {
          lastError =
            err instanceof GeminiError
              ? err
              : new GeminiError("provider", "Não foi possível falar com a IA agora.");
          logAttempt(model, attempt, lastError.kind, startedAt, {
            status: lastError.status,
          });
          continue;
        }
        const validated = validateGeneratedHtml(raw, input, finishReason);
        if (!("html" in validated)) {
          lastError = validated.error;
          logAttempt(model, attempt, validated.outcome, startedAt, { finishReason });
          retryInstruction = validated.retryInstruction;
          // Último modelo planejado com defeito de conteúdo e tempo
          // de sobra: um retry direcionado no mesmo modelo.
          if (
            attempt === plan.length - 1 &&
            !retriedLastModel &&
            deadline - Date.now() >= AI_RETRY_MIN_BUDGET_MS
          ) {
            retriedLastModel = true;
            plan.push({ model, capMs: Number.POSITIVE_INFINITY });
          }
          continue;
        }
        logAttempt(model, attempt, "success", startedAt, { finishReason });
        return { html: validated.html, model };
      }
    }
  }

  throw lastError ?? new GeminiError("validation", "A IA não conseguiu gerar um site válido.");
}

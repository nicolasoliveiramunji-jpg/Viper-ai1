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

// Cadeia de modelos QUALITY-FIRST (verificado em fontes oficiais do
// Google em 2026-12-11): o modelo gratuito mais forte é o Gemini 4
// Hydrogen ("gemini-4-hydrogen", free tier, saída até 65.536 tokens);
// acima dele, Carbon/Neon/Argon e o Pro não estão no free tier. Depois
// vêm os Flash estáveis 3.8 e 3.6; o 3.5 Flash-Lite fica por último
// como fallback de volume (cota diária muito maior). O antigo
// "gemini-2.5-flash" saiu da cadeia: está deprecated e roteia para o
// Flash-Lite, ou seja, era só um duplicado do modelo mais fraco.
// Começar pelo Lite fazia o prompt de design ser executado pelo modelo
// menos capaz — um site medíocre, mas válido, nunca escalava.
export const AI_MODEL_CHAIN: readonly string[] = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
];
export const AI_MODEL = AI_MODEL_CHAIN[0];

/**
 * Parâmetros por modelo. maxOutputTokens inclui os tokens de thinking:
 * os antigos 8.192 podiam ser consumidos pelo raciocínio e truncar o
 * HTML. 32.768 dá folga para um site rico (o tamanho real é controlado
 * pelo prompt, que pede HTML enxuto); o Lite usa 24.576 por ser o
 * fallback rápido/de volume. Timeouts distribuem o orçamento total:
 * o primário tem tempo de gerar com qualidade; se ele falhar rápido
 * (429/404), os fallbacks ainda cabem no orçamento.
 */
const AI_MODEL_SETTINGS: Record<string, { timeoutMs: number; maxOutputTokens: number }> = {
  "gemini-4-hydrogen": { timeoutMs: 30_000, maxOutputTokens: 32_768 },
  "gemini-3.8-flash": { timeoutMs: 18_000, maxOutputTokens: 32_768 },
  "gemini-3.6-flash": { timeoutMs: 18_000, maxOutputTokens: 32_768 },
  "gemini-3.5-flash-lite": { timeoutMs: 15_000, maxOutputTokens: 24_576 },
};
const AI_TEMPERATURE = 0.8;
const AI_TOP_P = 0.9;
export const AI_GENERATE_TIMEOUT_MS = AI_MODEL_SETTINGS[AI_MODEL].timeoutMs;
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
    `- Ícones somente como SVG inline simples de traço (stroke="currentColor", fill="none", sem xmlns, sem imagem externa), reutilizando classes; ou símbolos unicode discretos. Nunca emoji de rosto, nunca foto falsa, nunca <img>.`,
    `- Movimento elegante só com CSS: entrada suave com @keyframes (fade + translateY) e delays escalonados, hover com elevação/sombra/transição nos cartões e botões, marquee lento de serviços quando combinar com o nicho. Respeite @media (prefers-reduced-motion: reduce) desligando animações.`,
    `- Acabamento: ::selection na cor de destaque, :focus-visible visível, scrollbar discreta se estilizar, bordas com gradiente ou brilho sutil nos elementos principais, chips/pills para cidade, horário e diferenciais.`,
    `- Orçamento de saída: HTML total entre 32 KB e 58 KB. CSS compacto e reutilizável (classes, variáveis, uma regra por linha, sem comentários e sem indentação profunda). Se precisar encurtar, encurte textos — nunca corte CSS, seções, responsividade ou fechamento de tags.`,
    ``,
    `LAYOUT — siga esta estrutura, nesta ordem, com estes ids de âncora (#servicos, #sobre, #avaliacoes, #horarios, #contato):`,
    `1. NAV FIXA (position: sticky; top: 0; z-index alto): monograma com a inicial do nome num quadrado arredondado com gradiente da cor de destaque + nome do negócio; links Serviços, Sobre, Avaliações, Horários, Contato; botão WhatsApp compacto ("Agendar" ou "Chamar no WhatsApp") quando houver número. Fundo semitransparente da cor da página + backdrop-filter: blur(14px) + borda inferior sutil. No celular: só monograma + nome + botão, links ocultos com display:none.`,
    `2. HERO cinematográfico seguindo a composição indicada na direção de arte: eyebrow em caixa alta com letras espaçadas ("NICHO · CIDADE"); título principal GIGANTE (font-size: clamp(2.7rem, 7vw, 5rem); line-height: .98; peso 850; letter-spacing ajustado ao nicho) — forte e específico, não o nome repetido; subheadline de 1–2 frases (1.15rem, opacidade .86, max-width 640px) com benefício concreto; DOIS botões grandes: primário WhatsApp ("Agendar pelo WhatsApp") ou #contato se não houver número, e secundário glass/contorno ("Ver serviços", href="#servicos"); chips honestos de cidade, nicho e agendamento; fundo em camadas com padrão do nicho, brilhos radiais, palavra vazada e painel/cartão visual CSS. Padding generoso (104px desktop / 64px celular), sem texto encostado nas bordas.`,
    `3. FAIXA DE DIFERENCIAIS logo após o hero: 3 ou 4 itens curtos e verdadeiros derivados dos serviços/cidade/agendamento (sem números inventados), com ícone SVG/unicode, título curto e frase concreta; pode ser marquee CSS lento ou grade de mini-cartões glass.`,
    `4. SERVIÇOS (#servicos): eyebrow + h2 forte; grade responsiva (repeat(auto-fit,minmax(min(100%,260px),1fr))); o primeiro serviço vira DESTAQUE visual (borda/brilho da cor de destaque, selo discreto como "Mais pedido" somente como destaque de layout, ou ocupa 2 colunas no desktop se couber); cada card com surface em camadas, borda sutil, radius do nicho, padding 26–30px, sombra profunda, ícone SVG de traço ou número 01/02, nome em destaque, descrição concreta de 1–2 frases, duração típica com "~" quando óbvia e preço SOMENTE se informado. Hover apenas em dispositivos com hover: translateY(-4px), sombra maior e borda de destaque.`,
    `5. EXPERIÊNCIA/GALERIA CSS: 3 ou 4 blocos visuais em gradientes da paleta com padrão do nicho, monograma/símbolo grande e legenda específica do serviço/ambiente (ex.: "Navalha e acabamento", "Toalha quente", "Degradê na régua") — são ilustrações CSS assumidas, nunca fotos falsas nem <img>.`,
    `6. SOBRE (#sobre) em split editorial: texto real e específico (reescreva se o informado for genérico), painel visual CSS com monograma gigante/padrão do nicho e cartão glass sobreposto com cidade/UF, nicho e forma de agendamento. Inclua "Como funciona" em 3 passos concretos do nicho (ex.: escolher serviço → chamar no WhatsApp → chegar no horário), sem promessas inventadas.`,
    `7. DEPOIMENTOS (#avaliacoes): 3 cards premium com aspas grandes em CSS, fileira ★★★★★, texto específico citando serviço e detalhe concreto, nome completo comum do país + detalhe plausível. Nunca afirme que são avaliações reais coletadas e nunca invente média/contagem de avaliações.`,
    `8. FAQ (#faq) com details/summary (sem JavaScript): 4 perguntas específicas do nicho (agendamento, pagamento somente se óbvio/sem inventar condição, localização/cidade, preparo/tempo), respostas curtas e honestas; summary estilizado como botão, com marcador +/− em CSS e foco visível.`,
    `9. HORÁRIOS (#horarios): cartão/tabela elegante (dia | horário), destaque para sábado/domingo conforme o nicho e horários típicos do país; se o nicho normalmente exige agendamento, deixe isso claro sem inventar disponibilidade em tempo real.`,
    `10. CONTATO (#contato): cartão final grande com gradiente rico da cor de destaque, padrão sutil, título forte, número visível quando houver, botão GRANDE de WhatsApp com o link exato, cidade/UF e frase de resposta no horário de funcionamento. Sem número: CTA para #horarios/#servicos, nunca wa.me quebrado.`,
    `11. RODAPÉ em colunas: marca + frase curta específica; links das seções; cidade/UF e nicho; ano atual. Se houver WhatsApp, botão flutuante pill fixo no canto inferior (link exato, sombra forte, safe-area) e padding-bottom no body para nunca cobrir conteúdo.`,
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
    `3. NÃO use nenhuma imagem, nenhum <img>, nenhuma fonte externa, nenhum <link> externo (nada de Google Fonts, CDN ou URL externa; a única URL permitida é o link exato do WhatsApp quando houver número). O design é só CSS puro + SVG inline simples: gradientes, padrões, cores, bordas, sombras e tipografia do sistema (system-ui, -apple-system, "Segoe UI", Roboto, Georgia, serif).`,
    `4. A página é responsiva de verdade em 375px e no computador: sem overflow horizontal, nav compacta no celular, grades empilhando, botões de toque grandes e texto sempre legível.`,
    `5. Antes de responder, confira silenciosamente: viewport presente; ids #servicos #sobre #avaliacoes #faq #horarios #contato presentes; todos os botões de WhatsApp com o link exato (ou nenhum wa.me se não houver número); nenhuma frase banida; nenhum preço, média de avaliação ou contagem inventada; nenhum recurso externo; contraste legível; </footer>, </body> e </html> fechados.`,
    `6. Devolva SOMENTE o código HTML. Sem cercas de markdown (\`\`\`html), sem explicações antes ou depois, sem comentários sobre o que você fez.`,
  ].join("\n");
}

const RETRY_FORBIDDEN_INSTRUCTION =
  "ATENÇÃO: sua resposta anterior continha conteúdo proibido — gere novamente SEM scripts, SEM iframes, SEM manipuladores de evento, SEM links javascript: e SEM meta refresh, apenas HTML + CSS inline. Mantenha o mesmo nível premium de design.";
const RETRY_COMPACT_INSTRUCTION =
  "ATENÇÃO: sua resposta anterior foi cortada ou não trouxe um HTML completo. Gere novamente o site inteiro, mais compacto (CSS reutilizável, uma regra por linha, textos um pouco mais curtos), mas sem perder seções, responsividade nem acabamento visual. Termine obrigatoriamente com </footer></body></html>.";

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
  if (/<img[\s>]/i.test(html) || /<link[\s>]/i.test(html)) {
    issues.push("usou img/link externo, proibido");
  }
  const externalUrls = html.match(/https?:\/\/[^\s"'<>]+/gi) ?? [];
  if (externalUrls.some((url) => !/^https:\/\/wa\.me\//i.test(url))) {
    issues.push("usou URL externa além do WhatsApp");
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
  const settings = AI_MODEL_SETTINGS[model] ?? { timeoutMs, maxOutputTokens: 32_768 };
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
 * que realmente respondeu. Cadeia QUALITY-FIRST: Gemini 4 Hydrogen
 * primeiro; 429/404/5xx/timeout caem para o próximo modelo. Dentro de
 * cada modelo, máximo 2 tentativas — a segunda usa instrução
 * DIRECIONADA ao defeito (conteúdo proibido, truncamento ou defeitos
 * do portão de qualidade), nunca repete o prompt idêntico. Orçamento
 * TOTAL compartilhado de ~50 s, com timeout por modelo (primário 30 s;
 * retry no máximo 20 s para ainda caber fallback). Se tudo falhar,
 * lança um erro honesto — NUNCA devolve o modelo padrão em silêncio
 * (não há template neste módulo; o fallback é decisão da UI).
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
    let retryInstruction = RETRY_COMPACT_INSTRUCTION;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break outer; // orçamento total esgotado
      const modelTimeout = AI_MODEL_SETTINGS[model]?.timeoutMs ?? AI_GENERATE_TIMEOUT_MS;
      const timeoutMs =
        attempt === 0 ? Math.min(modelTimeout, remaining) : Math.min(20_000, remaining);
      const prompt = attempt === 0 ? basePrompt : `${basePrompt}\n\n${retryInstruction}`;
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
        break;
      }

      const html = extractHtml(raw);
      if (!html) {
        lastError = new GeminiError(
          "validation",
          finishReason === "MAX_TOKENS"
            ? "A IA cortou o site antes de terminar."
            : "A IA não devolveu um site válido."
        );
        retryInstruction = RETRY_COMPACT_INSTRUCTION;
        continue;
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
        retryInstruction = RETRY_FORBIDDEN_INSTRUCTION;
        continue;
      }
      const qualityIssues = generatedHtmlQualityIssues(html, input);
      if (qualityIssues.length > 0) {
        lastError = new GeminiError(
          "validation",
          `A IA gerou um site abaixo do padrão (${qualityIssues.join("; ")}).`
        );
        retryInstruction =
          finishReason === "MAX_TOKENS"
            ? RETRY_COMPACT_INSTRUCTION
            : `ATENÇÃO: sua resposta anterior ficou abaixo do padrão premium: ${qualityIssues.join("; ")}. Gere novamente corrigindo exatamente esses pontos, mantendo direção de arte rica, CSS substancial e todas as seções.`;
        continue;
      }
      return { html, model };
    }
  }

  throw lastError ?? new GeminiError("validation", "A IA não conseguiu gerar um site válido.");
}

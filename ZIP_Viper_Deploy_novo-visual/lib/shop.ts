// AURORA Shop — tipos e regras compartilhadas (cliente + servidor) do
// gerador de vídeo de divulgação para afiliados do TikTok Shop.
// HONESTIDADE (relatório de viabilidade 2026-12-11): o Aurora NÃO é
// integração oficial com o TikTok — não busca dados do produto pelo
// link, não cadastra afiliado e não posta no TikTok. O usuário cola o
// link de afiliado dele (guardado sem alteração), sobe a foto, digita
// nome e preço, e o Aurora gera o vídeo vertical pronto para baixar e
// postar manualmente marcando o produto no app do TikTok.
// Afiliado do TikTok Shop exige 18+ verificado por documento e conta
// de afiliado aprovada no app do TikTok — o aviso fica na tela.

export const SHOP_BUCKET = "shop-videos";
/** Vídeos expiram (Storage free é pequeno): 14 dias para baixar/postar. */
export const SHOP_VIDEO_TTL_DAYS = 14;
/** Teto diário por usuário (protege CPU do Hobby + Storage). Dono: sem teto. */
export const SHOP_DAILY_CAP = 5;
/** Vídeo próprio (pessoa vestindo/usando o produto): teto do upload. */
export const SHOP_MAX_OWN_VIDEO_BYTES = 50_000_000;

export const SHOP_NOT_CONFIGURED_MSG =
  "O AURORA Shop ainda não foi configurado pelo dono (tabela/bucket de vídeos). Tente de novo depois que ele liberar.";

export type ShopStyleId = "venom" | "clean" | "promo";
export type ShopVoiceId = "feminina" | "masculina";
/** Quem aparece vestindo/usando o produto (pedido do dono 2026-12-13). */
export type ShopPersonId = "any" | "man" | "woman";
/** Cenário das cenas (pedido do dono: casa, quarto, banheiro...). */
export type ShopScenarioId =
  | "any" | "home" | "bedroom" | "bathroom" | "street" | "gym"
  | "beach" | "store" | "office" | "kitchen" | "nature";

export const SHOP_PEOPLE: { id: ShopPersonId; label: string; en: string; enAlt: string; pt: string }[] = [
  { id: "any", label: "Qualquer pessoa", en: "", enAlt: "", pt: "uma pessoa" },
  { id: "man", label: "Homem", en: "man", enAlt: "guy", pt: "um homem" },
  { id: "woman", label: "Menina/Mulher", en: "woman", enAlt: "girl", pt: "uma menina/mulher" },
];

export const SHOP_SCENARIOS: { id: ShopScenarioId; label: string; en: string; pt: string; synonyms: string[] }[] = [
  { id: "any", label: "Qualquer cenário", en: "", pt: "no dia a dia", synonyms: [] },
  { id: "home", label: "Em casa", en: "home", pt: "em casa", synonyms: ["home", "house", "indoors", "indoor", "living room", "apartment", "room"] },
  { id: "bedroom", label: "Quarto", en: "bedroom", pt: "no quarto", synonyms: ["bedroom", "bed", "sleeping", "waking up"] },
  { id: "bathroom", label: "Banheiro", en: "bathroom", pt: "no banheiro", synonyms: ["bathroom", "sink", "shower", "mirror", "washing hands"] },
  { id: "street", label: "Rua", en: "street", pt: "na rua", synonyms: ["street", "urban", "city", "outdoors", "outdoor", "road", "walking"] },
  { id: "gym", label: "Academia", en: "gym", pt: "na academia", synonyms: ["gym", "workout", "fitness", "training", "exercise"] },
  { id: "beach", label: "Praia", en: "beach", pt: "na praia", synonyms: ["beach", "ocean", "sea", "sand", "summer"] },
  { id: "store", label: "Loja", en: "store", pt: "numa loja", synonyms: ["store", "shop", "shopping", "mall", "retail"] },
  { id: "office", label: "Escritório", en: "office", pt: "no escritório", synonyms: ["office", "desk", "workplace", "working", "computer"] },
  { id: "kitchen", label: "Cozinha", en: "kitchen", pt: "na cozinha", synonyms: ["kitchen", "cooking", "chef", "food"] },
  { id: "nature", label: "Natureza", en: "nature", pt: "na natureza", synonyms: ["nature", "park", "forest", "garden", "outdoors", "green"] },
];

export function shopPerson(id: unknown) {
  return SHOP_PEOPLE.find((p) => p.id === id) ?? SHOP_PEOPLE[0];
}
export function shopScenario(id: unknown) {
  return SHOP_SCENARIOS.find((s) => s.id === id) ?? SHOP_SCENARIOS[0];
}
export function isShopPersonId(id: unknown): id is ShopPersonId {
  return SHOP_PEOPLE.some((p) => p.id === id);
}
export function isShopScenarioId(id: unknown): id is ShopScenarioId {
  return SHOP_SCENARIOS.some((s) => s.id === id);
}

export interface ShopStyle {
  id: ShopStyleId;
  label: string;
  description: string;
  /** Cores do vídeo (ffmpeg): fundo, texto principal, destaque/preço. */
  bg: string;
  fg: string;
  accent: string;
  priceBg: string;
  priceFg: string;
  captionBg: string;
}

export const SHOP_STYLES: ShopStyle[] = [
  {
    id: "venom",
    label: "Aurora",
    description: "Preto premium + verde neon, identidade Aurora",
    bg: "0x030504",
    fg: "white",
    accent: "0x2bf09a",
    priceBg: "0x2bf09a",
    priceFg: "0x02140b",
    captionBg: "black@0.55",
  },
  {
    id: "clean",
    label: "Clean",
    description: "Claro e minimalista, leitura fácil",
    bg: "0xf4f6f5",
    fg: "0x0b1510",
    accent: "0x00b36b",
    priceBg: "0x0b1510",
    priceFg: "white",
    captionBg: "white@0.75",
  },
  {
    id: "promo",
    label: "Promo",
    description: "Rosa choque + amarelo, energia de oferta",
    bg: "0x160409",
    fg: "white",
    accent: "0xffcf3f",
    priceBg: "0xff2e63",
    priceFg: "white",
    captionBg: "black@0.55",
  },
];

/**
 * Vozes da narração (Edge TTS, sem chave). Conferido em 2026-12-13
 * via getVoices() do msedge-tts: pt-BR tem ThalitaMultilingualNeural,
 * AntonioNeural e FranciscaNeural. Padrão novo (pedido do dono:
 * "muda a voz"): Thalita animada (+12% ritmo, +8Hz) — se ela recusar
 * no servidor, cai para a Francisca com o mesmo ritmo e depois para
 * o Gemini TTS. Nunca finge narração.
 */
export const SHOP_VOICES: {
  id: ShopVoiceId;
  label: string;
  edgeVoice: string;
  edgeFallbackVoice?: string;
  rate: string;
  pitch: string;
  geminiVoice: string;
}[] = [
  {
    id: "feminina",
    label: "Animada feminina",
    edgeVoice: "pt-BR-ThalitaMultilingualNeural",
    edgeFallbackVoice: "pt-BR-FranciscaNeural",
    rate: "+12%",
    pitch: "+8Hz",
    geminiVoice: "Kore",
  },
  {
    id: "masculina",
    label: "Animada masculina",
    edgeVoice: "pt-BR-AntonioNeural",
    rate: "+10%",
    pitch: "+4Hz",
    geminiVoice: "Puck",
  },
];

export function shopStyle(id: unknown): ShopStyle {
  return SHOP_STYLES.find((s) => s.id === id) ?? SHOP_STYLES[0];
}
export function shopVoice(id: unknown) {
  return SHOP_VOICES.find((v) => v.id === id) ?? SHOP_VOICES[0];
}

export interface ShopVideoRow {
  id: string;
  product_name: string;
  price: string;
  affiliate_link: string;
  style: string;
  voice: string;
  video_url: string;
  caption: string;
  created_at: string;
  expires_at: string;
}

/** "49,9" / "49.90" / "R$ 49,90" -> "R$ 49,90" (null se inválido). */
export function formatPriceBRL(raw: string): string | null {
  const cleaned = String(raw ?? "").replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;
  // Aceita "1.299,90" (milhar com ponto) e "49.90" (decimal com ponto).
  let normalized = cleaned;
  if (cleaned.includes(",")) normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) return null;
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Preço falado para a narração: "R$ 49,90" -> "49 reais e 90 centavos". */
export function spokenPrice(formatted: string): string {
  const m = formatted.replace(/[^\d,]/g, "").split(",");
  const reais = Number(m[0] || "0");
  const centavos = Number((m[1] ?? "0").padEnd(2, "0").slice(0, 2));
  if (reais > 0 && centavos > 0) return `${reais} reais e ${centavos} centavos`;
  if (reais > 0) return `${reais} reais`;
  return `${centavos} centavos`;
}

/**
 * Roteiro curto da narração (template — NÃO inventa benefício nem
 * característica do produto: só nome, preço e a chamada que o usuário
 * escreveu, se escreveu).
 */
export function buildShopScript(opts: { name: string; priceFormatted: string; hook?: string }): string {
  const hook = (opts.hook ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
  // Linhas amarradas ao que aparece na tela, cena a cena (pedido do
  // dono 2026-12-13: nada de "pessoa falando sem sentido"): gancho
  // com a pessoa usando -> apresentação -> uso no dia a dia ->
  // preço no cartão final -> chamada apontando pra bio/comentários.
  const lines = [
    hook || "Para tudo! Olha esse achado!",
    `Olha só esse ${opts.name} sendo usado de verdade!`,
    "No dia a dia, do jeitinho que você tá vendo no vídeo.",
    `E o preço? Só ${spokenPrice(opts.priceFormatted)}!`,
    "Link na bio e nos comentários. Corre, antes que acabe!",
  ];
  return lines.join(" ");
}

/**
 * Conserta legenda antiga gravada com escape literal (\\uD83D\\uDC47
 * aparecia como texto na tela — bug visto ao vivo 2026-12-13).
 */
export function normalizeShopCaption(caption: string): string {
  return String(caption ?? "").replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}

/** Legenda pronta para colar no TikTok (sem inventar link). */
export function buildShopCaption(opts: { name: string; priceFormatted: string }): string {
  const shocked = String.fromCodePoint(0x1f631);
  const pointingDown = String.fromCodePoint(0x1f447);
  return normalizeShopCaption(
    [
      `${opts.name} por ${opts.priceFormatted} ${shocked}`,
      `Link na bio e nos comentários ${pointingDown}`,
      "[Ao postar, anexe o produto de afiliado no app do TikTok]",
      "#tiktokshop #achadinhos #oferta #promocao #comprinhas",
    ].join("\n")
  );
}

/** Quebra o roteiro em frases para as legendas queimadas no vídeo. */
export function captionPhrases(script: string): string[] {
  const parts = script
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const phrases: string[] = [];
  for (const part of parts) {
    if (part.length <= 42) {
      phrases.push(part);
    } else {
      // Frase longa: quebra no meio, perto de um espaço.
      const mid = Math.floor(part.length / 2);
      const cut = part.lastIndexOf(" ", mid + 12);
      if (cut > 8) {
        phrases.push(part.slice(0, cut).trim());
        phrases.push(part.slice(cut + 1).trim());
      } else {
        phrases.push(part);
      }
    }
  }
  return phrases.slice(0, 8);
}

/** Quebra texto em linhas de no máximo `max` caracteres (overlay ASS). */
export function wrapText(text: string, max: number, maxLines: number): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= max) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.join("\n");
}

/** Opções de gancho quando o usuário não escreve a chamada. */
export function shopHookOptions(name: string): string[] {
  const clean = name.trim() || "esse produto";
  return [
    "Para tudo! Olha esse achado!",
    `Você precisa ver esse ${clean}!`,
    "Gente, olha isso aqui!",
    "Achei o queridinho do momento!",
  ];
}

const SHOP_STYLE_DIRECTION: Record<ShopStyleId, { pt: string; en: string }> = {
  venom: {
    pt: "visual escuro premium, preto com verde neon, luz dramática, cara de oferta forte",
    en: "dark premium look, black with neon green accents, dramatic lighting, strong offer vibe",
  },
  clean: {
    pt: "visual claro e limpo, luz natural, fundo simples, leitura fácil",
    en: "bright clean look, natural light, simple background, easy to read",
  },
  promo: {
    pt: "visual de promoção, rosa choque e amarelo, energia alta, urgência de oferta",
    en: "promotion look, hot pink and yellow, high energy, deal urgency",
  },
};

/**
 * Roteiro completo para colar em outra IA de vídeo (Veo, Kling,
 * Runway, CapCut etc.) — pedido do dono em 2026-12-13. Template a
 * partir das informações do produto, SEM chamada de IA e sem inventar
 * benefício/característica: só nome, preço, chamada e link do usuário.
 */
export function buildShopExternalScript(opts: {
  name: string;
  priceFormatted: string;
  hook?: string;
  styleId: ShopStyleId;
  affiliateLink?: string;
  personId?: ShopPersonId;
  scenarioId?: ShopScenarioId;
}): string {
  const person = shopPerson(opts.personId);
  const scenario = shopScenario(opts.scenarioId);
  const personPt = person.id === "any" ? "Pessoa" : person.id === "man" ? "Homem" : "Menina/mulher";
  const personEn = person.id === "any" ? "A happy Brazilian person" : person.id === "man" ? "A happy Brazilian man" : "A happy Brazilian woman";
  const scenarioPt = scenario.id === "any" ? "no dia a dia" : scenario.pt;
  const scenarioEn = scenario.id === "any" ? "in daily life" : `in a ${scenario.en} setting`;
  const name = opts.name.trim() || "Produto";
  const hook = (opts.hook ?? "").trim() || shopHookOptions(name)[0];
  const style = shopStyle(opts.styleId);
  const direction = SHOP_STYLE_DIRECTION[style.id];
  const narration = buildShopScript({ name, priceFormatted: opts.priceFormatted, hook })
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const caption = buildShopCaption({ name, priceFormatted: opts.priceFormatted });
  const scenes = [
    {
      time: "0–3s · GANCHO",
      visual: `${personPt} segurando/usando o ${name} ${scenarioPt}, bem perto da câmera, reação de surpresa e alegria, produto em destaque logo no primeiro segundo.`,
      camera: "Close rápido, leve zoom-in, corte seco. Nada de abertura lenta.",
      onScreen: hook,
      voice: narration[0] ?? hook,
    },
    {
      time: "3–7s · APRESENTAÇÃO",
      visual: `${personPt} usando o ${name} de verdade ${scenarioPt}, sorrindo, produto sempre visível e em foco.`,
      camera: "Plano médio, câmera na mão com movimento suave, luz natural.",
      onScreen: name,
      voice: narration[1] ?? `Esse é o ${name}.`,
    },
    {
      time: "7–11s · USO REAL",
      visual: `Outro ângulo: ${person.pt} usando o ${name} ${scenarioPt}, momento de benefício e satisfação, sem encenação exagerada.`,
      camera: "Ângulo diferente da cena anterior, pan lento acompanhando o uso.",
      onScreen: "Prático no dia a dia",
      voice: narration[2] ?? "Prático e bonito, do jeitinho que você tá vendo.",
    },
    {
      time: "11–15s · PREÇO",
      visual: `Close hero do ${name} sobre superfície limpa, luz bonita, foto real do produto se a IA aceitar imagem de referência.`,
      camera: "Zoom-in lento no produto, fundo desfocado.",
      onScreen: opts.priceFormatted,
      voice: narration[3] ?? `E tá saindo por apenas ${spokenPrice(opts.priceFormatted)}.`,
    },
    {
      time: "15–18s · CHAMADA FINAL",
      visual: `${personPt} com o ${name} ${scenarioPt}, apontando para baixo (para os comentários/bio), sorrindo e acenando.`,
      camera: "Plano médio parado, gesto claro apontando para baixo.",
      onScreen: "Link na bio e nos comentários",
      voice: narration[4] ?? "O link tá na bio e nos comentários. Corre antes que acabe!",
    },
  ];
  const sceneText = scenes
    .map(
      (s, i) =>
        `CENA ${i + 1} (${s.time})\n` +
        `Visual: ${s.visual}\n` +
        `Câmera/movimento: ${s.camera}\n` +
        `Texto na tela: "${s.onScreen}"\n` +
        `Narração: "${s.voice}"`
    )
    .join("\n\n");
  const hookOptions = (opts.hook ?? "").trim()
    ? ""
    : `\nOPÇÕES DE GANCHO (escolha uma se quiser trocar a primeira frase):\n${shopHookOptions(name)
        .map((h) => `- ${h}`)
        .join("\n")}\n`;
  const promptPt =
    `Vídeo vertical 9:16, 15 a 18 segundos, estilo TikTok Shop, ${direction.pt}. ` +
    `${person.id === "any" ? "Uma pessoa brasileira feliz" : person.id === "man" ? "Um homem brasileiro feliz" : "Uma menina/mulher brasileira feliz"} usando de verdade o produto "${name}" ${scenarioPt} (use a foto de referência do produto para ele parecer o real), ` +
    `começando com close de impacto nos 3 primeiros segundos, depois uso real no dia a dia em dois ângulos, ` +
    `close hero do produto e final com a pessoa apontando para baixo. Luz natural, movimento de câmera suave, cortes rápidos. ` +
    `Narração em português brasileiro animada: "${narration.join(" ")}" ` +
    `Sem texto queimado no vídeo, sem logo, sem marca, sem preço escrito na imagem (preço e legendas eu adiciono no editor). ` +
    `Pessoa fictícia, não é celebridade nem cliente real.`;
  const promptEn =
    `Vertical 9:16 video, 15 to 18 seconds, TikTok Shop style, ${direction.en}. ` +
    `${personEn} actually using the product "${name}" ${scenarioEn} (use the product reference photo so it looks like the real product), ` +
    `starting with an impactful close-up in the first 3 seconds, then real daily-life use from two angles, ` +
    `a hero close-up of the product, and ending with the person pointing down. Natural light, smooth camera movement, fast cuts. ` +
    `Upbeat Brazilian Portuguese voiceover: "${narration.join(" ")}" ` +
    `No burned-in text, no logos, no brand marks, no written price in the image (price and captions will be added in the editor). ` +
    `Fictional person, not a celebrity or a real customer.`;
  return [
    `ROTEIRO DE VÍDEO — ${name}`,
    `Preço: ${opts.priceFormatted} · Estilo: ${style.label} (${direction.pt})`,
    `Pessoa: ${person.label} · Cenário: ${scenario.label}`,
    opts.affiliateLink?.trim()
      ? `Link de afiliado (não queimar no vídeo; vai na bio/comentários): ${opts.affiliateLink.trim()}`
      : "Link de afiliado: cole o seu na bio/comentários ao postar (não queimar no vídeo).",
    "Formato: vertical 9:16 · 15–18s · narração PT-BR + legendas grandes",
    hookOptions.trimEnd(),
    "",
    sceneText,
    "",
    "LEGENDA PRONTA PRA POSTAR:",
    caption,
    "",
    "PROMPT PRONTO PRA COLAR NA IA DE VÍDEO (PT-BR):",
    promptPt,
    "",
    "READY-TO-PASTE PROMPT FOR VIDEO AI (EN):",
    promptEn,
    "",
    "Dicas: envie a foto real do produto como referência na IA; confira se o produto gerado parece o real antes de postar; adicione preço e legendas no editor (CapCut); poste marcando o produto de afiliado no app do TikTok. Pessoa do vídeo é ilustrativa.",
  ]
    .filter((line, i, arr) => line !== "" || arr[i - 1] !== "")
    .join("\n");
}

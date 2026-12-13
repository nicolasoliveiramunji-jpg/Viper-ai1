// VIPER Shop — tipos e regras compartilhadas (cliente + servidor) do
// gerador de vídeo de divulgação para afiliados do TikTok Shop.
// HONESTIDADE (relatório de viabilidade 2026-12-11): o Viper NÃO é
// integração oficial com o TikTok — não busca dados do produto pelo
// link, não cadastra afiliado e não posta no TikTok. O usuário cola o
// link de afiliado dele (guardado sem alteração), sobe a foto, digita
// nome e preço, e o Viper gera o vídeo vertical pronto para baixar e
// postar manualmente marcando o produto no app do TikTok.
// Afiliado do TikTok Shop exige 18+ verificado por documento e conta
// de afiliado aprovada no app do TikTok — o aviso fica na tela.

export const SHOP_BUCKET = "shop-videos";
/** Vídeos expiram (Storage free é pequeno): 14 dias para baixar/postar. */
export const SHOP_VIDEO_TTL_DAYS = 14;
/** Teto diário por usuário (protege CPU do Hobby + Storage). Dono: sem teto. */
export const SHOP_DAILY_CAP = 5;

export const SHOP_NOT_CONFIGURED_MSG =
  "O VIPER Shop ainda não foi configurado pelo dono (tabela/bucket de vídeos). Tente de novo depois que ele liberar.";

export type ShopStyleId = "venom" | "clean" | "promo";
export type ShopVoiceId = "feminina" | "masculina";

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
    label: "Venom",
    description: "Preto + verde veneno, identidade Viper",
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
    description: "Fundo claro, leitura fácil",
    bg: "0xf4f6f5",
    fg: "0x0b1510",
    accent: "0x0a9d63",
    priceBg: "0x0b1510",
    priceFg: "white",
    captionBg: "white@0.75",
  },
  {
    id: "promo",
    label: "Promo",
    description: "Vermelho + amarelo, cara de oferta",
    bg: "0x1a0505",
    fg: "white",
    accent: "0xffd23f",
    priceBg: "0xffd23f",
    priceFg: "0x1a0505",
    captionBg: "black@0.55",
  },
];

export const SHOP_VOICES: { id: ShopVoiceId; label: string; edgeVoice: string; geminiVoice: string }[] = [
  { id: "feminina", label: "Feminina", edgeVoice: "pt-BR-FranciscaNeural", geminiVoice: "Kore" },
  { id: "masculina", label: "Masculina", edgeVoice: "pt-BR-AntonioNeural", geminiVoice: "Puck" },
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
  const lines = [
    hook || "Gente, olha esse achado!",
    `Esse é o ${opts.name}, e ele tá fazendo sucesso.`,
    "Prático, bonito e do jeitinho que você tá vendo no vídeo.",
    `E tá saindo por apenas ${spokenPrice(opts.priceFormatted)}.`,
    "O link tá na bio e nos comentários. Corre antes que acabe!",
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

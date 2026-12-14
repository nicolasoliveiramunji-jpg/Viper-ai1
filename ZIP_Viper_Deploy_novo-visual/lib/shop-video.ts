// AURORA Shop — geração do vídeo no servidor (SÓ rotas de API).
// Narração: Edge TTS (vozes neurais PT-BR, sem chave) com reserva
// Gemini TTS (chave que o Aurora já tem). Cenas com pessoa, nesta
// ordem honesta: 1) Gemini image (gemini-3.1-flash-image, reserva
// gemini-2.5-flash-image) — MAS diagnóstico 2026-12-13: modelos de
// imagem do Gemini NÃO têm quota no free tier (pricing docs +
// fórum oficial: "not available for use on the Free Tier", erro
// 429 limit: 0), e a chave do Aurora é free; a tentativa continua
// (se um dia houver billing/quota, funciona) com log do motivo e
// corte rápido ao detectar limit: 0. 2) Fotos ilustrativas de
// pessoa usando a categoria do produto via Openverse (licenças
// comerciais cc0/pdm/by/by-sa, sem chave; crédito no vídeo quando
// a licença pede). 3) A própria foto enviada. A UI diz qual fonte
// foi usada — nunca finge IA.
// Vídeo: ffmpeg-static monta 720x1280 (9:16) por cenas com xfade,
// Ken Burns, gancho grande, preço em pílula na cena final com a
// foto real do produto em cartão, legendas queimadas e marca AURORA.
// Texto vai por ASS/libass (filtro `ass` + fontsdir com as fontes do
// repo): o spike de 2026-12-12 provou que o binário do ffmpeg-static
// (7.0.2) NÃO tem o filtro drawtext ("Filter not found") — a primeira
// versão deste arquivo usava drawtext e quebraria 100% em produção.
// NUNCA inventa vídeo: se narração ou encode falharem, lança
// ShopVideoError e a rota devolve erro honesto em PT-BR.
import { execFile } from "child_process";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import {
  captionPhrases, shopPerson, shopScenario, shopStyle, shopVoice, wrapText,
  type ShopPersonId, type ShopScenarioId, type ShopStyleId, type ShopVoiceId,
} from "./shop";

export class ShopVideoError extends Error {
  kind: "tts" | "encode" | "config";
  constructor(kind: "tts" | "encode" | "config", message: string) {
    super(message);
    this.kind = kind;
  }
}

const TTS_TIMEOUT_MS = 30_000;
const ENCODE_TIMEOUT_MS = 150_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${label} timeout`)), ms)),
  ]);
}

interface Narration {
  buffer: Buffer;
  /** mp3 (Edge) ou pcm cru s16le 24kHz mono (Gemini). */
  format: "mp3" | "pcm";
  provider: "edge" | "gemini";
}

async function edgeTts(text: string, voiceId: ShopVoiceId, voiceOverride?: string): Promise<Narration> {
  // Import dinâmico + any: a lib é CommonJS e os tipos variam por versão.
  const mod: any = await import("msedge-tts");
  const MsEdgeTTS = mod.MsEdgeTTS ?? mod.default?.MsEdgeTTS;
  const OUTPUT_FORMAT = mod.OUTPUT_FORMAT ?? mod.default?.OUTPUT_FORMAT;
  if (!MsEdgeTTS || !OUTPUT_FORMAT) throw new Error("msedge-tts indisponível");
  const tts = new MsEdgeTTS({
    // O padrão de conexão da lib é 10 s e o spike de 2026-12-12 viu
    // um timeout de conexão transitório; 20 s + close() no fim (o
    // socket aberto segurava o processo por ~35 s no spike).
    connectionTimeoutMs: 20_000,
    synthesisTimeoutMs: 45_000,
  });
  try {
    const voice = shopVoice(voiceId);
    await withTimeout(
      tts.setMetadata(voiceOverride ?? voice.edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3),
      TTS_TIMEOUT_MS,
      "edge-tts metadata"
    );
    // Ritmo/pitch animados (prosody SSML via msedge-tts): voz de
    // anúncio de TikTok, não leitura calma. Pedido do dono 2026-12-13.
    const { audioStream } = tts.toStream(text, { rate: voice.rate, pitch: voice.pitch });
    const chunks: Buffer[] = [];
    await withTimeout(
      new Promise<void>((resolve, reject) => {
        audioStream.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
        audioStream.on("end", () => resolve());
        audioStream.on("error", (err: Error) => reject(err));
      }),
      TTS_TIMEOUT_MS,
      "edge-tts stream"
    );
    const buffer = Buffer.concat(chunks);
    if (buffer.length < 1000) throw new Error("edge-tts devolveu áudio vazio");
    return { buffer, format: "mp3", provider: "edge" };
  } finally {
    try {
      tts.close?.();
    } catch {
      /* socket já fechado */
    }
  }
}

async function geminiTts(text: string, voiceId: ShopVoiceId): Promise<Narration> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY ausente");
  const res = await withTimeout(
    fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: shopVoice(voiceId).geminiVoice } },
            },
          },
        }),
      }
    ),
    TTS_TIMEOUT_MS,
    "gemini-tts"
  );
  if (!res.ok) throw new Error(`gemini-tts status ${res.status}`);
  const json: any = await res.json().catch(() => null);
  const data = json?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (typeof data !== "string" || !data) throw new Error("gemini-tts sem áudio na resposta");
  const buffer = Buffer.from(data, "base64");
  if (buffer.length < 1000) throw new Error("gemini-tts devolveu áudio vazio");
  return { buffer, format: "pcm", provider: "gemini" };
}

async function synthesizeNarration(text: string, voiceId: ShopVoiceId): Promise<Narration> {
  try {
    return await edgeTts(text, voiceId);
  } catch (edgeErr) {
    console.error("[shop] Edge TTS falhou", {
      voice: shopVoice(voiceId).edgeVoice,
      message: edgeErr instanceof Error ? edgeErr.message : "erro",
    });
    // Voz principal nova (Thalita) recusou? Tenta a reserva Edge
    // (Francisca, mesmo ritmo) antes do Gemini.
    const fallbackVoice = shopVoice(voiceId).edgeFallbackVoice;
    if (fallbackVoice) {
      try {
        return await edgeTts(text, voiceId, fallbackVoice);
      } catch (fallbackErr) {
        console.error("[shop] Edge TTS reserva falhou, tentando Gemini TTS", {
          voice: fallbackVoice,
          message: fallbackErr instanceof Error ? fallbackErr.message : "erro",
        });
      }
    }
    try {
      return await geminiTts(text, voiceId);
    } catch (geminiErr) {
      console.error("[shop] Gemini TTS também falhou", {
        message: geminiErr instanceof Error ? geminiErr.message : "erro",
      });
      throw new ShopVideoError("tts", "A narração não respondeu agora.");
    }
  }
}


/** Modelos de imagem (docs ai.google.dev, conferido 2026-12-13). */
const IMAGE_MODELS = ["gemini-3.1-flash-image", "gemini-2.5-flash-image"];
const IMAGE_TIMEOUT_MS = 70_000;

export type ShopScenesSource = "upload" | "stock-video" | "ai" | "stock" | "photo";

function scenePrompts(name: string, _hook?: string, personId: ShopPersonId = "any", scenarioId: ShopScenarioId = "any"): string[] {
  const person = shopPerson(personId);
  const scenario = shopScenario(scenarioId);
  const who = person.id === "man" ? "A happy young Brazilian man" : person.id === "woman" ? "A happy young Brazilian woman" : "A happy young Brazilian person";
  const where = scenario.id === "any" ? "in daily life" : `in a ${scenario.en} setting`;
  const clean = name.replace(/[\n\r"]/g, " ").slice(0, 80);
  const base =
    "Vertical 9:16 photorealistic advertising photo, bright natural light, " +
    "no text, no words, no letters, no logos, no brand marks, no price tags, " +
    "no watermark, generic unbranded product, fictional person who is not a celebrity. ";
  return [
    base +
      `${who} naturally using/wearing/holding this product: "${clean}", ${where}. ` +
      "Lifestyle scene, smiling at camera, product clearly visible and in focus, " +
      "use the reference photo to keep the product looking like the real one.",
    base +
      `Dramatic hero close-up of this product: "${clean}", on a clean surface, ` +
      "cinematic rim light, shallow depth of field, premium product photography, " +
      "use the reference photo to keep the product looking like the real one.",
    base +
      `${who} enjoying the benefit of this product ${where}: "${clean}". ` +
      "Different angle and setting from a studio shot, candid joyful moment, product visible, " +
      "use the reference photo to keep the product looking like the real one.",
  ];
}

interface SceneAttempt {
  buffer: Buffer | null;
  /** true quando o erro é quota zero do free tier (não adianta repetir). */
  quotaZero: boolean;
}

async function geminiSceneImage(
  prompt: string,
  photoBuffer: Buffer,
  photoExt: string
): Promise<SceneAttempt> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("[shop] cena IA sem GEMINI_API_KEY no servidor");
    return { buffer: null, quotaZero: false };
  }
  const mime = photoExt === "png" ? "image/png" : photoExt === "webp" ? "image/webp" : "image/jpeg";
  // Variantes documentadas do generateContent: TEXT+IMAGE com
  // imageConfig (docs atuais) e, se o modelo recusar o shape,
  // TEXT+IMAGE sem imageConfig. Quota zero corta na hora.
  const variants: Record<string, unknown>[] = [
    { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "9:16" } },
    { responseModalities: ["TEXT", "IMAGE"] },
  ];
  for (const model of IMAGE_MODELS) {
    for (const generationConfig of variants) {
      try {
        const res = await withTimeout(
          fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    { inlineData: { mimeType: mime, data: photoBuffer.toString("base64") } },
                  ],
                },
              ],
              generationConfig,
            }),
          }),
          IMAGE_TIMEOUT_MS,
          "gemini-image"
        );
        if (!res.ok) {
          const bodyText = await res.text().catch(() => "");
          let detail = bodyText.slice(0, 300);
          try {
            const parsed = JSON.parse(bodyText);
            detail = String(parsed?.error?.message ?? parsed?.error?.status ?? detail).slice(0, 300);
          } catch { /* corpo não-JSON: fica o trecho cru truncado */ }
          const quotaZero = res.status === 429 && /limit:\s*0|free tier/i.test(detail + bodyText);
          console.error("[shop] cena IA recusada", { model, status: res.status, quotaZero, detail });
          if (quotaZero) return { buffer: null, quotaZero: true };
          continue;
        }
        const json: any = await res.json().catch(() => null);
        const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
        for (const part of parts) {
          const data = part?.inlineData?.data ?? part?.inline_data?.data;
          if (typeof data === "string" && data.length > 1000) {
            const buf = Buffer.from(data, "base64");
            if (buf.length > 10_000) return { buffer: buf, quotaZero: false };
          }
        }
        console.error("[shop] cena IA sem imagem na resposta", {
          model,
          finishReason: json?.candidates?.[0]?.finishReason ?? null,
        });
      } catch (err) {
        console.error("[shop] cena IA falhou", {
          model,
          message: err instanceof Error ? err.message : "erro",
        });
      }
    }
  }
  return { buffer: null, quotaZero: false };
}

/**
 * Cenas IA: testa a primeira; quota zero do free tier aborta as
 * outras na hora (sem queimar tempo/quota), sucesso gera o resto
 * em paralelo. Retorna 0..3 buffers.
 */
async function generateAiScenes(input: RenderShopVideoInput): Promise<Buffer[]> {
  if (!input.aiScenes) return [];
  const prompts = scenePrompts(input.name, input.hook, input.personId ?? "any", input.scenarioId ?? "any");
  const first = await geminiSceneImage(prompts[0], input.photoBuffer, input.photoExt);
  if (!first.buffer) return [];
  const rest = await Promise.all(
    prompts.slice(1).map((prompt) => geminiSceneImage(prompt, input.photoBuffer, input.photoExt))
  );
  return [first.buffer, ...rest.map((r) => r.buffer).filter((b): b is Buffer => Boolean(b))];
}

/** PT -> busca EN de pessoa usando a categoria (Openverse é em inglês). */
const STOCK_KEYWORD_MAP: [RegExp, string][] = [
  [/fone|headphone|earbud|airpod/i, "young person wearing wireless headphones smiling"],
  [/smartwatch|rel[oó]gio inteligente/i, "person wearing smartwatch"],
  [/rel[oó]gio/i, "person wearing watch"],
  [/[oó]culos de sol|sunglasses/i, "person wearing sunglasses"],
  [/[oó]culos/i, "person wearing glasses"],
  [/t[eê]nis|sapato|sapatilha|sand[aá]lia|chinelo/i, "person wearing sneakers"],
  [/mochila|bolsa/i, "person with backpack"],
  [/perfume|col[oô]nia/i, "person applying perfume"],
  [/maquiagem|batom|base|blush|r[ií]mel/i, "woman applying makeup"],
  [/skincare|hidratante|protetor solar|s[eé]rum|creme facial/i, "woman skincare routine"],
  [/escova|secador|chapinha|babyliss|cabelo/i, "woman styling hair"],
  [/barbeador|aparador|barba/i, "man shaving beard"],
  [/massageador|massagem/i, "person massage relaxation"],
  [/garrafa|squeeze|copo|caneca/i, "person drinking water bottle"],
  [/celular|smartphone|iphone/i, "person holding smartphone"],
  [/camiseta|blusa|camisa/i, "person wearing t-shirt"],
  [/vestido/i, "dress"],
  [/cal[çc]a|short|bermuda/i, "person wearing jeans"],
  [/air ?fryer|fritadeira/i, "person cooking kitchen"],
  [/aspirador/i, "person vacuuming home"],
  [/lumin[aá]ria|abajur|l[aâ]mpada/i, "person reading lamp home"],
  [/cadeira/i, "person sitting chair home office"],
  [/teclado|mouse|gamer/i, "person gaming computer"],
  [/brinquedo|boneca|pel[uú]cia/i, "child playing toy"],
  [/pet|cachorro|gato|coleira/i, "person with dog"],
  [/bicicleta|bike/i, "person riding bicycle"],
  [/academia|halter|muscula|treino|fitness/i, "person working out gym"],
  [/cozinha|panela|frigideira|liquidificador|mixer/i, "person cooking kitchen"],
  [/limpeza|mop|esfreg[aã]o/i, "person cleaning home"],
  [/organizador|caixa organizadora/i, "organized home storage"],
];

/**
 * Pessoa + cenário escolhidos pelo usuário (pedido do dono
 * 2026-12-13: "a pessoa escolhe homem ou menina, o cenário tipo em
 * casa, no quarto, banheiro"). A busca combina categoria do produto
 * + pessoa + cenário e AMPLIA em etapas honestas quando o banco
 * grátis não tem a combinação exata:
 *   exata -> sem cenário (pessoa+categoria)
 *         -> sem pessoa (cenário+categoria) -> só categoria.
 * O resultado diz se ampliou — nunca finge que achou o exato.
 */
export interface SceneChoice {
  personId: ShopPersonId;
  scenarioId: ShopScenarioId;
}

interface QueryLevel {
  /** 0 = combinação exata; >0 = busca ampliada. */
  level: number;
  /** O que foi relaxado nesta etapa (para a nota honesta). */
  dropped: string;
  queries: string[];
}

function queryLevels(category: string, personId: ShopPersonId, scenarioId: ShopScenarioId): QueryLevel[] {
  const person = shopPerson(personId);
  const scenario = shopScenario(scenarioId);
  const cat = category.trim();
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ").trim();
  const levels: QueryLevel[] = [];
  const exact = join(person.en, scenario.en, cat);
  levels.push({
    level: 0,
    dropped: "",
    queries: Array.from(new Set([
      exact,
      join(person.en, cat, scenario.en),
      join(person.enAlt, scenario.en, cat),
      join(scenario.en, person.en, cat),
    ].filter(Boolean))),
  });
  if (person.id !== "any" && scenario.id !== "any") {
    levels.push({
      level: 1,
      dropped: "sem o cenário exato",
      queries: Array.from(new Set([join(person.en, cat), join(person.enAlt, cat), join(cat, person.en)])),
    });
    levels.push({
      level: 2,
      dropped: "sem a pessoa exata",
      queries: Array.from(new Set([join(scenario.en, cat), join(cat, scenario.en)])),
    });
  }
  if (person.id !== "any" || scenario.id !== "any") {
    levels.push({ level: 3, dropped: "só pela categoria do produto", queries: [cat] });
  }
  return levels;
}

const PERSON_SYNONYMS: Record<string, string[]> = {
  man: ["man", "male", "guy", "boy", "men"],
  woman: ["woman", "girl", "female", "lady", "women"],
};

function textHasAny(text: string, terms: string[]): boolean {
  return terms.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text));
}

/**
 * Pontua um clipe/foto pelo quanto combina com a escolha: categoria
 * e pessoa/cenário pesam mais; vertical, duração boa e visual claro/
 * moderno sobem; noite/escuro/vintage/P&B descem (o dono achou o
 * clipe noturno "um coco").
 */
function sceneScore(
  text: string,
  category: string,
  personId: ShopPersonId,
  scenarioId: ShopScenarioId,
  opts: { vertical?: boolean; duration?: number; height?: number; title?: string } = {}
): number {
  const t = ` ${text.toLowerCase()} `;
  let score = 0;
  for (const token of category.toLowerCase().split(/\s+/).filter((w) => w.length > 2)) {
    if (t.includes(token)) score += 22;
  }
  if (personId !== "any") {
    const mine = PERSON_SYNONYMS[personId] ?? [];
    const other = PERSON_SYNONYMS[personId === "man" ? "woman" : "man"] ?? [];
    if (textHasAny(t, mine)) score += 34;
    // "man"/"woman" explícito vale mais que boy/girl/guy genérico.
    if (textHasAny(t, [personId])) score += 12;
    else if (textHasAny(t, other)) score -= 34;
  }
  if (scenarioId !== "any") {
    const scenario = shopScenario(scenarioId);
    if (textHasAny(t, scenario.synonyms)) score += 30;
  }
  if (opts.vertical) score += 16;
  if (opts.duration !== undefined) {
    if (opts.duration >= 8 && opts.duration <= 28) score += 10;
    else if (opts.duration < 5 || opts.duration > 45) score -= 8;
  }
  if (opts.height !== undefined && opts.height >= 720) score += 6;
  if (/\b(bright|sunlit|sunny|daytime|natural light|modern|young|smiling|happy|colorful)\b/.test(t)) score += 9;
  if (/\b(night|dark|evening|dusk|twilight|midnight)\b/.test(t)) score -= 45;
  if (/\b(vintage|retro|black and white|monochrome|old film|archive)\b/.test(t)) score -= 28;
  if (/\b(still shot|static shot)\b/.test(t)) score -= 6;
  // Anúncio de produto adulto: criança/adolescente/escola não serve
  // como "homem/mulher" (teste 2026-12-13: man+street+headphones
  // ranqueava "Teenager/Boy walks to school" no topo).
  if (/\b(child|children|kid|kids|teen|teenager|school|pupil|pupils|baby|toddler)\b/.test(t)) score -= 45;
  // Título pesa mais que tag: "Cold Evening"/"at Night" no título é
  // cena noturna de verdade; categoria/pessoa no título é o assunto.
  const title = ` ${(opts.title ?? "").toLowerCase()} `;
  if (/\b(night|dark|evening|dusk|twilight|midnight)\b/.test(title)) score -= 30;
  for (const token of category.toLowerCase().split(/\s+/).filter((w) => w.length > 2)) {
    if (title.includes(token)) score += 8;
  }
  if (personId !== "any" && textHasAny(title, [personId])) score += 8;
  return score;
}

function matchedChoice(text: string, personId: ShopPersonId, scenarioId: ShopScenarioId) {
  return {
    matchedPerson: personId === "any" || textHasAny(text.toLowerCase(), PERSON_SYNONYMS[personId] ?? []),
    matchedScenario:
      scenarioId === "any" || textHasAny(text.toLowerCase(), shopScenario(scenarioId).synonyms),
  };
}

function stockQueries(name: string): string[] {
  const queries: string[] = [];
  for (const [pattern, query] of STOCK_KEYWORD_MAP) {
    if (pattern.test(name)) queries.push(query);
  }
  const words = name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(teste|novo|nova|kit|pro|max|plus|mini|premium)$/i.test(w))
    .slice(0, 3)
    .join(" ");
  if (words) queries.push(`person using ${words}`, `${words} lifestyle`);
  queries.push("happy person shopping product");
  return Array.from(new Set(queries)).slice(0, 4);
}

export interface StockScenes {
  buffers: Buffer[];
  /** Créditos das licenças by/by-sa (vazio se só cc0/pdm). */
  credits: string[];
  /** true quando a busca precisou ampliar além da combinação exata. */
  widened: boolean;
  dropped: string;
  matchedPerson: boolean;
  matchedScenario: boolean;
}

/**
 * Fallback gratuito de "pessoa usando o produto": fotos
 * ilustrativas do Openverse (sem chave, licenças comerciais),
 * filtradas pela pessoa/cenário escolhidos com ampliação honesta.
 * Baixa os bytes direto (vão embutidos no vídeo; nada de hotlink).
 * Nunca apresentadas como o produto real nem cliente real.
 */
async function fetchStockScenes(
  name: string,
  personId: ShopPersonId = "any",
  scenarioId: ShopScenarioId = "any"
): Promise<StockScenes> {
  const buffers: Buffer[] = [];
  const credits: string[] = [];
  const seen = new Set<string>();
  const category = stockVideoCategory(name);
  const levels: QueryLevel[] = [
    ...queryLevels(category, personId, scenarioId),
    { level: 4, dropped: "busca geral do nicho", queries: stockQueries(name) },
  ];
  let widened = false;
  let dropped = "";
  let matchedPerson = personId === "any";
  let matchedScenario = scenarioId === "any";
  for (const { level, dropped: levelDropped, queries } of levels) {
    if (buffers.length >= 3) break;
    // Já tem foto boa da combinação exata: não polui com ampliada.
    if (buffers.length >= 2 && level > 0) break;
    const candidates: { r: any; score: number; text: string }[] = [];
    for (const query of queries) {
      let results: any[] = [];
      try {
        const api =
          `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
          `&page_size=20&license_type=commercial&license=cc0,pdm,by,by-sa&filter_dead=false`;
        const res = await fetch(api, {
          headers: { "User-Agent": "ViperAI-Shop/1.0 (promo video; illustrative photos)" },
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok) {
          console.error("[shop] openverse recusou", { query, status: res.status });
          continue;
        }
        const data: any = await res.json().catch(() => null);
        results = Array.isArray(data?.results) ? data.results : [];
      } catch (err) {
        console.error("[shop] openverse falhou", { query, message: err instanceof Error ? err.message : "erro" });
        continue;
      }
      for (const r of results) {
        if (
          typeof r?.url !== "string" ||
          !/^https?:\/\//.test(r.url) ||
          !["cc0", "pdm", "by", "by-sa"].includes(String(r?.license ?? "").toLowerCase()) ||
          Number(r?.height ?? 0) < 600 ||
          seen.has(r.url)
        ) continue;
        const text = [r.title, r.creator, r.source, ...(Array.isArray(r.tags) ? r.tags.map((x: any) => x?.name ?? x) : [])]
          .filter(Boolean).join(" ");
        const portrait = Number(r.height) >= Number(r.width);
        const modern = ["flickr", "pexels", "pixabay", "stocksnap", "rawpixel", "burst", "kaboompics"]
          .includes(String(r?.source ?? "").toLowerCase());
        candidates.push({
          r,
          text,
          score:
            sceneScore(text, category, personId, scenarioId, { vertical: portrait, height: Number(r.height), title: String(r.title ?? "") }) +
            (modern ? 8 : 0),
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    for (const { r, text } of candidates) {
      if (buffers.length >= 3) break;
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      try {
        const res = await fetch(r.url, {
          headers: { "User-Agent": "ViperAI-Shop/1.0 (promo video; illustrative photos)" },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (!contentType.startsWith("image/") || contentType.includes("gif") || contentType.includes("svg")) continue;
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 15_000 || buf.length > 4_000_000) continue;
        buffers.push(buf);
        if (level > 0) { widened = true; dropped = levelDropped; }
        const m = matchedChoice(text, personId, scenarioId);
        matchedPerson = matchedPerson || m.matchedPerson;
        matchedScenario = matchedScenario || m.matchedScenario;
        const license = String(r.license).toLowerCase();
        if (license === "by" || license === "by-sa") {
          const creator = typeof r.creator === "string" && r.creator.trim() ? r.creator.trim().slice(0, 40) : "autor desconhecido";
          credits.push(`${creator} (${license.toUpperCase()}) via Openverse`);
        }
      } catch { /* foto individual falhou: pula */ }
    }
  }
  console.log("[shop] cenas stock", { encontradas: buffers.length, creditos: credits.length, widened, dropped });
  return { buffers, credits, widened, dropped, matchedPerson, matchedScenario };
}


/**
 * VÍDEO REAL de pessoa vestindo/usando a categoria (pedido do dono
 * 2026-12-13: "faz um VÍDEO, não só uma tela parada"). Fonte: Coverr
 * (coverr.co) — API pública sem chave testada ao vivo em 2026-12-13
 * (GET coverr.co/api/videos?query=... devolve hits com base_filename;
 * MP4 em cdn.coverr.co/videos/<base_filename>/720p.mp4, ex.: fone
 * 1280x720 13,2s 4,2MB). Licença Coverr: gratuito p/ uso pessoal e
 * comercial, sem atribuição obrigatória, sem marca d'água nos
 * gratuitos; proibido revender/redistribuir o arquivo cru — aqui ele
 * entra editado no anúncio, com crédito queimado por transparência.
 * Só clipes NÃO premium. Veo/Gemini vídeo: free tier "Not available"
 * na pricing do Google (pago por segundo) — sem quota grátis, igual
 * imagem; Pexels/Pixabay exigem chave de API (401 sem chave).
 * Wikimedia/Internet Archive testados: relevância fraca p/ produto.
 */
const STOCK_VIDEO_KEYWORD_MAP: [RegExp, string][] = [
  [/fone|headphone|earbud|airpod/i, "headphones music"],
  [/vestido/i, "dress"],
  [/blusa|camiseta|camisa|roupa/i, "fashion clothes"],
  [/cal[çc]a|short|bermuda|jeans/i, "jeans fashion"],
  [/bola|futebol|futsal|chuteira/i, "soccer ball"],
  [/t[eê]nis|sapato|sapatilha|sand[aá]lia|chinelo/i, "sneakers"],
  [/[oó]culos/i, "sunglasses"],
  [/smartwatch|rel[oó]gio/i, "watch wrist"],
  [/bolsa|mochila/i, "handbag"],
  [/perfume|col[oô]nia/i, "perfume"],
  [/maquiagem|batom|blush|r[ií]mel|base/i, "makeup"],
  [/skincare|hidratante|protetor solar|s[eé]rum|creme/i, "skincare"],
  [/escova|secador|chapinha|babyliss|cabelo/i, "hair styling"],
  [/barbeador|aparador|barba/i, "barber"],
  [/massageador|massagem/i, "massage relaxation"],
  [/garrafa|squeeze|copo|caneca/i, "drinking water bottle"],
  [/celular|smartphone|iphone/i, "person smartphone"],
  [/air ?fryer|fritadeira|panela|frigideira|liquidificador|mixer|cozinha/i, "cooking kitchen"],
  [/aspirador|limpeza|mop/i, "cleaning home"],
  [/lumin[aá]ria|abajur|l[aâ]mpada/i, "lamp home"],
  [/cadeira/i, "home office chair"],
  [/teclado|mouse|gamer|jogo/i, "gaming"],
  [/brinquedo|boneca|pel[uú]cia/i, "child playing"],
  [/pet|cachorro|gato|coleira/i, "dog playing"],
  [/bicicleta|bike/i, "bicycle riding"],
  [/academia|halter|muscula|treino|fitness/i, "gym workout"],
  [/organizador/i, "organized home"],
];

function stockVideoCategory(name: string): string {
  for (const [pattern, query] of STOCK_VIDEO_KEYWORD_MAP) {
    if (pattern.test(name)) return query;
  }
  const words = name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(teste|novo|nova|kit|pro|max|plus|mini|premium)$/i.test(w))
    .slice(0, 3)
    .join(" ");
  return words || "happy person lifestyle";
}

export interface StockVideos {
  buffers: Buffer[];
  titles: string[];
  /** true quando a busca precisou ampliar além da combinação exata. */
  widened: boolean;
  dropped: string;
  matchedPerson: boolean;
  matchedScenario: boolean;
}

const STOCK_VIDEO_MAX_BYTES = 14_000_000;

/**
 * Baixa clipes reais (MP4 720p) de pessoa vestindo/usando a
 * categoria, filtrados por pessoa + cenário escolhidos. Para na
 * primeira etapa que entrega clipe (relevância > variedade: um
 * clipe exato segmentado vale mais que três fora do pedido) e
 * registra se precisou ampliar a busca.
 */
async function fetchStockVideos(
  name: string,
  personId: ShopPersonId = "any",
  scenarioId: ShopScenarioId = "any"
): Promise<StockVideos> {
  const buffers: Buffer[] = [];
  const titles: string[] = [];
  const seen = new Set<string>();
  const category = stockVideoCategory(name);
  let widened = false;
  let dropped = "";
  let matchedPerson = personId === "any";
  let matchedScenario = scenarioId === "any";
  for (const { level, dropped: levelDropped, queries } of queryLevels(category, personId, scenarioId)) {
    const candidates: { hit: any; score: number; text: string }[] = [];
    for (const query of queries) {
      let hits: any[] = [];
      try {
        const res = await fetch(`https://coverr.co/api/videos?query=${encodeURIComponent(query)}`, {
          headers: { "User-Agent": "Mozilla/5.0 ViperAI-Shop/1.0" },
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok) {
          console.error("[shop] coverr recusou", { query, status: res.status });
          continue;
        }
        const data: any = await res.json().catch(() => null);
        hits = Array.isArray(data?.hits) ? data.hits : [];
      } catch (err) {
        console.error("[shop] coverr falhou", { query, message: err instanceof Error ? err.message : "erro" });
        continue;
      }
      for (const hit of hits) {
        if (
          !hit || hit.is_premium ||
          typeof hit.base_filename !== "string" ||
          !/^[a-z0-9-]+$/i.test(hit.base_filename) ||
          Number(hit.duration) < 4 || Number(hit.duration) > 60 ||
          seen.has(hit.base_filename)
        ) continue;
        seen.add(hit.base_filename);
        const text = [hit.title, hit.description, ...(Array.isArray(hit.tags) ? hit.tags : [])]
          .filter(Boolean).join(" ");
        candidates.push({
          hit,
          text,
          score: sceneScore(text, category, personId, scenarioId, {
            vertical: Boolean(hit.is_vertical),
            duration: Number(hit.duration),
            height: Number(hit.max_height ?? 0),
            title: String(hit.title ?? ""),
          }),
        });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    let attempts = 0;
    for (const { hit, text } of candidates) {
      if (buffers.length >= 3 || attempts >= 8) break;
      attempts++;
      for (const quality of ["720p.mp4", "540p.mp4"]) {
        try {
          const res = await fetch(`https://cdn.coverr.co/videos/${hit.base_filename}/${quality}`, {
            headers: { "User-Agent": "Mozilla/5.0 ViperAI-Shop/1.0" },
            signal: AbortSignal.timeout(25_000),
          });
          if (!res.ok) continue;
          const len = Number(res.headers.get("content-length") ?? 0);
          if (len > STOCK_VIDEO_MAX_BYTES) continue;
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length < 100_000 || buf.length > STOCK_VIDEO_MAX_BYTES) continue;
          buffers.push(buf);
          titles.push(String(hit.title ?? hit.base_filename).slice(0, 60));
          const m = matchedChoice(text, personId, scenarioId);
          matchedPerson = matchedPerson || m.matchedPerson;
          matchedScenario = matchedScenario || m.matchedScenario;
          break;
        } catch { /* clipe individual falhou: próximo */ }
      }
    }
    if (buffers.length >= 1) {
      widened = level > 0;
      dropped = levelDropped;
      break;
    }
  }
  console.log("[shop] clipes stock-video", { encontrados: buffers.length, titulos: titles, widened, dropped, matchedPerson, matchedScenario });
  return { buffers, titles, widened, dropped, matchedPerson, matchedScenario };
}

async function resolveFfmpegPath(): Promise<string> {
  try {
    const mod: any = await import("ffmpeg-static");
    const candidate = (mod?.default ?? mod) as unknown;
    if (typeof candidate === "string" && candidate) {
      try {
        await fs.access(candidate);
        return candidate;
      } catch {
        /* binário não veio no bundle — cai para o ffmpeg do sistema */
      }
    }
  } catch {
    /* idem */
  }
  return "ffmpeg";
}

function runFfmpeg(ffmpegPath: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, _stdout, stderr) => {
      if (err) {
        const tail = String(stderr ?? "").split("\n").filter(Boolean).slice(-3).join(" | ");
        reject(new Error(`ffmpeg falhou: ${tail || err.message}`));
      } else {
        resolve(String(stderr ?? ""));
      }
    });
  });
}

/** Duração do áudio em segundos (parse do stderr do ffmpeg -i). */
async function probeDurationSec(ffmpegPath: string, audioPath: string, narration: Narration): Promise<number> {
  if (narration.format === "pcm") {
    // PCM cru s16le 24kHz mono: 48000 bytes por segundo.
    return Math.max(4, narration.buffer.length / 48000);
  }
  const stderr = await new Promise<string>((resolve) => {
    execFile(ffmpegPath, ["-i", audioPath], { timeout: 15_000 }, (_err, _stdout, errOut) => {
      resolve(String(errOut ?? ""));
    });
  });
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return 18;
  const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number.isFinite(sec) && sec > 2 ? sec : 18;
}

/** Cor do estilo (ffmpeg: "0x2bf09a" | "white" | "black@0.55") -> ASS &HAABBGGRR. */
function assColor(color: string, opacity = 1): string {
  const [c, a] = String(color).split("@");
  const named: Record<string, string> = { white: "ffffff", black: "000000" };
  const hex = (named[c] ?? c.replace(/^0x/i, "")).padStart(6, "0");
  const r = hex.slice(0, 2);
  const g = hex.slice(2, 4);
  const b = hex.slice(4, 6);
  const alpha = Math.round((1 - (a !== undefined ? parseFloat(a) : opacity)) * 255);
  return `&H${alpha.toString(16).padStart(2, "0")}${b}${g}${r}`.toUpperCase();
}

/** Texto do usuário seguro para ASS (sem códigos de override injetados). */
function escapeAss(text: string): string {
  return text
    .replace(/\\/g, "/")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/\n/g, "\\N");
}

function assTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
}

/** Escape de caminho dentro do filtergraph (ass=filename/fontsdir). */
function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

/**
 * Overlay ASS 720x1280 estilo anúncio moderno de TikTok (reforma
 * 2026-12-13, pedido do dono "deixa mais moderno"): Montserrat
 * Black/ExtraBold/SemiBold (OFL, assets/fonts), gancho gigante com
 * pop-in e palavra de destaque na cor do estilo, legendas karaokê
 * palavra a palavra (\kf, palavra atual na cor de destaque), nome
 * em chip no topo, barra de progresso animada, selo OFERTA girado,
 * preço com pop+brilho e botão CTA na cena final, marca AURORA.
 * Sem emoji no ASS (fonte não tem; viraria tofu).
 */
export function buildAssOverlay(opts: {
  style: ReturnType<typeof shopStyle>;
  name: string;
  hook: string;
  priceFormatted: string;
  phrases: string[];
  audioSec: number;
  durationSec: number;
  finalSceneStart: number;
  credits?: string[];
}): string {
  const { style, durationSec } = opts;
  const accent = assColor(style.accent);
  const fg = assColor(style.fg);
  const dark = style.id === "clean" ? assColor("0x0b1510") : assColor("black");
  // Legendas karaokê: cada frase ganha tempo proporcional aos
  // caracteres; dentro da frase, cada palavra acende (\kf) em tempo
  // proporcional ao tamanho dela. Primary = palavra cantada (cor de
  // destaque), Secondary = palavra ainda não cantada (texto normal).
  const totalChars = opts.phrases.reduce((sum, p) => sum + p.length, 0) || 1;
  let cursor = 0;
  const captionEvents = opts.phrases.map((phrase, i) => {
    const span = (phrase.length / totalChars) * opts.audioSec;
    const start = cursor;
    cursor += span;
    const end = i === opts.phrases.length - 1 ? durationSec : cursor;
    const words = phrase.split(/\s+/).filter(Boolean);
    const wordChars = words.reduce((sum, w) => sum + w.length + 1, 0) || 1;
    const karaoke = words
      .map((word) => `{\\kf${Math.max(8, Math.round(((word.length + 1) / wordChars) * span * 100))}}${escapeAss(word)}`)
      .join(" ");
    return (
      `Dialogue: 2,${assTime(start)},${assTime(end)},Caption,,0,0,0,,` +
      `{\\pos(360,1108)\\fad(60,60)}${karaoke}`
    );
  });
  // Gancho: caixa alta, pop-in com overshoot, última palavra (ou a
  // palavra com "!") na cor de destaque.
  const hookRaw = (opts.hook || "Para tudo! Olha esse achado!").toUpperCase();
  const hookLines = wrapText(hookRaw, 15, 3).split("\n");
  const hookAss = hookLines
    .map((line, li) => {
      const words = line.split(" ");
      return words
        .map((word, wi) => {
          const isLast = li === hookLines.length - 1 && wi === words.length - 1;
          return isLast || word.includes("!") ? `{\\c${accent}}${escapeAss(word)}{\\c${fg}}` : escapeAss(word);
        })
        .join(" ");
    })
    .join("\\N");
  const hookEnd = Math.min(3.2, durationSec * 0.25);
  const pop = "\\fscx55\\fscy55\\t(0,170,\\fscx109\\fscy109)\\t(170,330,\\fscx100\\fscy100)";
  // Barra de progresso: retângulos ASS a cada 0,2 s (determinístico,
  // sem depender de expressão por frame do drawbox).
  const progressEvents: string[] = [];
  for (let t = 0; t < durationSec; t += 0.2) {
    const w = Math.max(6, Math.round((Math.min(t + 0.2, durationSec) / durationSec) * 720));
    progressEvents.push(
      `Dialogue: 3,${assTime(t)},${assTime(Math.min(t + 0.21, durationSec))},Progress,,0,0,0,,` +
        `{\\pos(0,0)\\p1}m 0 0 l ${w} 0 l ${w} 9 l 0 9{\\p0}`
    );
  }
  const finalStart = Math.max(0, opts.finalSceneStart);
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 720",
    "PlayResY: 1280",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Hook,Montserrat Black,78,${fg},${fg},${dark},${assColor("black@0.35")},0,0,0,0,100,100,0,0,1,5,3,8,36,36,0,1`,
    `Style: Chip,Montserrat SemiBold,31,${fg},${fg},${assColor("black@0.55")},${assColor("black@0.55")},0,0,0,0,100,100,0,0,3,12,0,7,0,0,0,1`,
    `Style: Price,Montserrat Black,96,${fg},${fg},${accent},${assColor(style.accent, 0.55)},0,0,0,0,100,100,0,0,1,4,6,5,0,0,0,1`,
    `Style: PriceLabel,Montserrat SemiBold,34,${accent},${accent},${dark},${assColor("black@0.35")},0,0,0,0,100,100,2,0,1,3,2,8,0,0,0,1`,
    `Style: Cta,Montserrat ExtraBold,42,${assColor(style.priceFg)},${assColor(style.priceFg)},${assColor(style.priceBg)},${assColor(style.priceBg)},0,0,0,0,100,100,0,0,3,20,0,8,0,0,0,1`,
    `Style: Badge,Montserrat Black,44,${assColor(style.priceFg)},${assColor(style.priceFg)},${assColor(style.priceBg)},${assColor(style.priceBg)},0,0,0,0,100,100,0,0,3,16,0,5,0,0,0,1`,
    `Style: Mark,Montserrat ExtraBold,24,${assColor(style.fg, 0.75)},${assColor(style.fg, 0.75)},${dark},${assColor("black@0.3")},0,0,0,0,100,100,3,0,1,2,1,9,0,24,0,1`,
    `Style: Credit,Montserrat SemiBold,19,${assColor(style.fg, 0.8)},${assColor(style.fg, 0.8)},${dark},${assColor("black@0.35")},0,0,0,0,100,100,0,0,1,2,1,8,20,20,0,1`,
    `Style: Caption,Montserrat ExtraBold,43,${accent},${fg},${dark},${assColor("black@0.4")},0,0,0,0,100,100,0,0,1,4,2,8,44,44,0,1`,
    `Style: Progress,Montserrat,20,${accent},${accent},&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...progressEvents,
    `Dialogue: 2,${assTime(0)},${assTime(hookEnd)},Hook,,0,0,0,,{\\pos(360,150)\\fad(60,140)${pop}}${hookAss}`,
    `Dialogue: 2,${assTime(hookEnd)},${assTime(durationSec)},Chip,,0,0,0,,{\\pos(28,34)\\fad(150,0)}${escapeAss(wrapText(opts.name.toUpperCase(), 26, 1))}`,
    `Dialogue: 2,${assTime(finalStart)},${assTime(durationSec)},Badge,,0,0,0,,{\\pos(598,238)\\frz-12\\fad(80,0)${pop}}OFERTA!`,
    `Dialogue: 2,${assTime(finalStart)},${assTime(durationSec)},PriceLabel,,0,0,0,,{\\pos(360,742)\\fad(120,0)}POR APENAS`,
    `Dialogue: 2,${assTime(finalStart)},${assTime(durationSec)},Price,,0,0,0,,{\\pos(360,838)${pop}}${escapeAss(opts.priceFormatted)}`,
    `Dialogue: 2,${assTime(finalStart)},${assTime(durationSec)},Cta,,0,0,0,,{\\pos(360,948)\\fad(160,0)}LINK NA BIO E NOS COMENTÁRIOS`,
    `Dialogue: 2,${assTime(0)},${assTime(durationSec)},Mark,,0,0,0,,{\\pos(696,26)}AURORA`,
    ...(opts.credits && opts.credits.length
      ? [
          `Dialogue: 2,${assTime(finalStart)},${assTime(durationSec)},Credit,,0,0,0,,{\\pos(360,1248)}${escapeAss(wrapText("Cenas ilustrativas: " + opts.credits.join(" · "), 54, 2))}`,
        ]
      : []),
    ...captionEvents,
    "",
  ].join("\n");
}
export interface RenderShopVideoInput {
  photoBuffer: Buffer;
  photoExt: "jpg" | "png" | "webp";
  name: string;
  priceFormatted: string;
  script: string;
  hook?: string;
  styleId: ShopStyleId;
  voiceId: ShopVoiceId;
  /** Cenas com pessoa usando o produto geradas por IA (padrão: ligado). */
  aiScenes?: boolean;
  /** Vídeo próprio enviado pelo usuário (pessoa vestindo/usando o produto real). */
  ownVideoBuffer?: Buffer;
  /** Pessoa escolhida nas cenas (homem / menina-mulher / qualquer). */
  personId?: ShopPersonId;
  /** Cenário escolhido nas cenas (casa, quarto, banheiro...). */
  scenarioId?: ShopScenarioId;
  ownVideoExt?: "mp4" | "mov" | "webm";
}

export interface RenderShopVideoResult {
  mp4: Buffer;
  durationSec: number;
  narrationProvider: "edge" | "gemini";
  scenesSource: ShopScenesSource;
  /** Nota honesta: pessoa/cenário escolhidos e se a busca ampliou. */
  scenesNote: string;
  sceneCount: number;
}

export async function renderShopVideo(input: RenderShopVideoInput): Promise<RenderShopVideoResult> {
  const style = shopStyle(input.styleId);
  // Cadeia honesta de cenas (pedido do dono 2026-12-13: VÍDEO de
  // pessoa vestindo/usando, não tela parada): vídeo próprio enviado
  // -> clipes reais gratuitos (Coverr) -> cenas IA (quota free zero
  // hoje) -> fotos ilustrativas -> própria foto. Narração e busca de
  // clipes em paralelo.
  const [narration, stockVideos] = await Promise.all([
    synthesizeNarration(input.script, input.voiceId),
    input.ownVideoBuffer || !input.aiScenes
      ? Promise.resolve<StockVideos>({ buffers: [], titles: [], widened: false, dropped: "", matchedPerson: true, matchedScenario: true })
      : fetchStockVideos(input.name, input.personId ?? "any", input.scenarioId ?? "any").catch(() => ({
          buffers: [], titles: [], widened: false, dropped: "", matchedPerson: false, matchedScenario: false,
        })),
  ]);
  let aiScenes: Buffer[] = [];
  let stockScenes: StockScenes = { buffers: [], credits: [], widened: false, dropped: "", matchedPerson: true, matchedScenario: true };
  if (!input.ownVideoBuffer && stockVideos.buffers.length < 1 && input.aiScenes) {
    aiScenes = await generateAiScenes(input).catch(() => [] as Buffer[]);
    if (aiScenes.length < 2) {
      stockScenes = await fetchStockScenes(input.name, input.personId ?? "any", input.scenarioId ?? "any").catch(() => ({
        buffers: [], credits: [], widened: false, dropped: "", matchedPerson: false, matchedScenario: false,
      }));
    }
  }
  const ffmpegPath = await resolveFfmpegPath();
  const scenesSource: ShopScenesSource = input.ownVideoBuffer
    ? "upload"
    : stockVideos.buffers.length >= 1
      ? "stock-video"
      : aiScenes.length >= 2
        ? "ai"
        : stockScenes.buffers.length >= 2
          ? "stock"
          : "photo";
  const motionScenes = scenesSource === "upload" || scenesSource === "stock-video";

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "viper-shop-"));
  try {
    const photoPath = path.join(dir, `photo.${input.photoExt}`);
    const audioPath = path.join(dir, narration.format === "mp3" ? "narration.mp3" : "narration.pcm");
    const outPath = path.join(dir, "video.mp4");
    await fs.writeFile(photoPath, input.photoBuffer);
    await fs.writeFile(audioPath, narration.buffer);

    const audioSec = await probeDurationSec(ffmpegPath, audioPath, narration);
    const durationSec = Math.min(30, Math.max(12, audioSec + 0.8));

    // Cortes rápidos estilo TikTok (reforma moderna 2026-12-13):
    // 6 cortes de imagem (~2,5-3 s cada, crops/zooms diferentes das
    // mesmas fotos) + cena final de preço com fundo desfocado e a
    // foto real em cartão. Transições xfade curtas (0,25 s).
    const fps = 30;
    const totalDur = durationSec;
    const finalDur = Math.max(3.4, totalDur * 0.2);
    // Segmentos de movimento (vídeo próprio ou clipes Coverr): 5
    // cortes reais da pessoa usando/vestindo, trechos diferentes de
    // cada clipe (loop se o clipe for curto), áudio original mutado.
    interface MotionSegment { file: string; start: number }
    const motionSegments: MotionSegment[] = [];
    let cutBuffers: Buffer[] = [];
    const cutPaths: string[] = [];
    if (motionScenes) {
      const clipBuffers = input.ownVideoBuffer ? [input.ownVideoBuffer] : stockVideos.buffers;
      const clipPaths: string[] = [];
      const clipDurs: number[] = [];
      for (let i = 0; i < clipBuffers.length; i++) {
        const cp = path.join(dir, `clip${i}.${input.ownVideoBuffer ? input.ownVideoExt ?? "mp4" : "mp4"}`);
        await fs.writeFile(cp, clipBuffers[i]);
        clipPaths.push(cp);
        clipDurs.push(Math.min(25, await probeDurationSec(ffmpegPath, cp, { buffer: clipBuffers[i], format: "mp3", provider: "edge" })));
      }
      const segCount = 5;
      for (let i = 0; i < segCount; i++) {
        const ci = i % clipPaths.length;
        const usable = Math.max(1, clipDurs[ci] - 0.5);
        const frac = clipPaths.length === 1 ? i / segCount : (Math.floor(i / clipPaths.length) * 0.45 + 0.05);
        motionSegments.push({ file: clipPaths[ci], start: Math.max(0, Math.min(usable - 0.5, usable * frac)) });
      }
    } else {
      const personScenes = scenesSource === "ai" ? aiScenes : stockScenes.buffers;
      const p0 = scenesSource !== "photo" ? personScenes[0] : input.photoBuffer;
      const p1 = scenesSource !== "photo" ? personScenes[1] : input.photoBuffer;
      const p2 = scenesSource !== "photo" ? personScenes[2] ?? personScenes[0] : input.photoBuffer;
      cutBuffers = [p0, p1, p2, p0, input.photoBuffer, p1];
      for (let i = 0; i < cutBuffers.length; i++) {
        const sp = path.join(dir, `cut${i}.img`);
        await fs.writeFile(sp, cutBuffers[i]);
        cutPaths.push(sp);
      }
    }
    const cutCount = motionScenes ? motionSegments.length : cutBuffers.length;
    const cutDur = (totalDur - finalDur) / cutCount;
    const sceneDur = [...Array.from({ length: cutCount }, () => cutDur), finalDur];
    const XFADE = 0.25;
    // Início visível da cena final (desconta as transições).
    const finalSceneStart =
      sceneDur.slice(0, -1).reduce((a, b) => a + b, 0) - XFADE * (sceneDur.length - 1);

    const fontsDir = path.join(process.cwd(), "assets", "fonts");
    const hasFonts = await fs
      .access(path.join(fontsDir, "Montserrat-ExtraBold.ttf"))
      .then(() => true)
      .catch(() => false);
    const assPath = path.join(dir, "overlay.ass");
    await fs.writeFile(
      assPath,
      buildAssOverlay({
        style,
        name: input.name,
        hook: (input.hook ?? "").trim(),
        priceFormatted: input.priceFormatted,
        phrases: captionPhrases(input.script),
        audioSec,
        durationSec: totalDur,
        finalSceneStart: Math.max(0, finalSceneStart),
        credits: scenesSource === "stock" ? stockScenes.credits : scenesSource === "stock-video" ? ["Coverr"] : [],
      }),
      "utf8"
    );
    const assFilter =
      `ass=filename='${escapeFilterPath(assPath)}'` +
      (hasFonts ? `:fontsdir='${escapeFilterPath(fontsDir)}'` : "");

    // Gradiente topo/base (legibilidade do texto) gerado em 1 frame:
    // preto nos estilos escuros, branco no Clean.
    const gradPath = path.join(dir, "gradient.png");
    const gradRgb = style.id === "clean" ? "255" : "0";
    const gradTop = style.id === "clean" ? 150 : 165;
    const gradBottom = style.id === "clean" ? 175 : 205;
    await runFfmpeg(
      ffmpegPath,
      [
        "-y", "-f", "lavfi", "-i", "color=black:s=720x1280",
        "-vf",
        `format=rgba,geq=r=${gradRgb}:g=${gradRgb}:b=${gradRgb}:` +
          `a='if(lt(Y,360),${gradTop}*(1-Y/360),if(gt(Y,860),${gradBottom}*(Y-860)/420,0))'`,
        "-frames:v", "1", gradPath,
      ],
      20_000
    ).catch(() => {
      /* sem gradiente o vídeo ainda sai (texto tem contorno/sombra) */
    });
    const hasGradient = await fs.access(gradPath).then(() => true).catch(() => false);

    // Grade cinematográfico por estilo + vinheta discreta.
    const grade =
      style.id === "clean"
        ? ",eq=contrast=1.06:saturation=1.12:brightness=0.02,vignette=PI/6"
        : style.id === "promo"
          ? ",eq=contrast=1.14:saturation=1.32:brightness=-0.02,vignette=PI/5"
          : ",eq=contrast=1.13:saturation=1.24:brightness=-0.02,vignette=PI/5";
    const zooms = [
      "zoompan=z='min(1.18,1+0.0022*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
      "zoompan=z='max(1.03,1.2-0.0022*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
      "zoompan=z='1.12':x='(iw-iw/zoom)*on/75':y='ih/2-(ih/zoom/2)'",
      "zoompan=z='min(1.22,1.06+0.0022*on)':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.3'",
      "zoompan=z='max(1.04,1.22-0.0022*on)':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.65'",
      "zoompan=z='1.14':x='(iw-iw/zoom)*(1-on/75)':y='ih/2-(ih/zoom/2)'",
    ];
    // Enquadramentos diferentes dos mesmos cortes (crop deslocado).
    const cropFocus = ["0.5", "0.5", "0.32", "0.68", "0.5", "0.4"];
    const sceneFilters: string[] = [];
    for (let i = 0; i < sceneDur.length; i++) {
      const frames = Math.max(30, Math.round(sceneDur[i] * fps));
      if (motionScenes && i < cutCount) {
        // Clipe real: crop central 9:16 (pessoa em quadro), grade
        // moderno, sem zoompan — o movimento é o do vídeo de verdade.
        sceneFilters.push(
          `[${i}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,` +
            `fps=${fps}${grade},setsar=1,format=yuv420p[v${i}]`
        );
      } else if (i < cutBuffers.length) {
        sceneFilters.push(
          `[${i}:v]scale=1000:1778:force_original_aspect_ratio=increase,` +
            `crop=900:1600:x='(in_w-900)*${cropFocus[i]}':y='(in_h-1600)/2',` +
            `${zooms[i]}:d=${frames}:s=720x1280:fps=${fps}${grade},setsar=1,format=yuv420p[v${i}]`
        );
      } else {
        // Cena final: foto real desfocada e escurecida de fundo.
        sceneFilters.push(
          `[${i}:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,` +
            `boxblur=18:2,eq=brightness=-0.16:saturation=1.15,zoompan=z='min(1.1,1+0.0012*on)':` +
            `x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=${fps},` +
            `setsar=1,format=yuv420p[v${i}]`
        );
      }
    }
    // xfade encadeado rápido (0,25 s), alternando slide/zoom/fade.
    const transitions = ["slideleft", "fade", "slideright", "fade", "slideleft", "fade"];
    let chain = "";
    let acc = 0;
    for (let i = 0; i < sceneDur.length - 1; i++) {
      acc += sceneDur[i];
      const offset = acc - XFADE * (i + 1);
      const left = i === 0 ? "[v0]" : `[x${i}]`;
      chain += `${left}[v${i + 1}]xfade=transition=${transitions[i]}:duration=${XFADE}:offset=${offset.toFixed(2)}[x${i + 1}];`;
    }
    const lastX = `[x${sceneDur.length - 1}]`;
    // Índices de entrada: cortes 0..5, fundo final 6, cartão 7,
    // gradiente 8 (se gerado), áudio por último.
    const cardIdx = sceneDur.length;
    const gradIdx = cardIdx + 1;
    const audioIdx = hasGradient ? gradIdx + 1 : gradIdx;
    const finalEnable = `enable='gte(t,${Math.max(0, finalSceneStart).toFixed(2)})'`;
    // Cartão "glass" da foto real: borda fina na cor de destaque +
    // sombra deslocada. Preço/CTA/badge vão no ASS (pop animado).
    const card =
      `[${cardIdx}:v]scale=430:430:force_original_aspect_ratio=increase,crop=430:430,` +
      `pad=442:442:6:6:color=${style.accent},setsar=1[card];` +
      `${lastX}drawbox=x=152:y=308:w=442:h=442:color=black@0.45:t=fill:${finalEnable}[xsh];` +
      `[xsh][card]overlay=x=(W-w)/2:y=296:${finalEnable}[xc]`;
    const gradient = hasGradient
      ? `;[${gradIdx}:v]format=rgba[grad];[xc][grad]overlay=x=0:y=0[xg];[xg]${assFilter}[vout]`
      : `;[xc]${assFilter}[vout]`;
    const filter = [...sceneFilters, chain.replace(/;$/, ""), card].join(";") + gradient;

    const audioInputArgs =
      narration.format === "pcm" ? ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", audioPath] : ["-i", audioPath];
    const cutInputArgs = motionScenes
      ? motionSegments.flatMap((seg) => [
          "-stream_loop", "-1",
          "-ss", seg.start.toFixed(2),
          "-t", (cutDur + 0.6).toFixed(2),
          "-i", seg.file,
        ])
      : cutPaths.flatMap((sp) => ["-loop", "1", "-framerate", String(fps), "-i", sp]);
    const args = [
      "-y",
      ...cutInputArgs,
      "-loop", "1", "-framerate", String(fps), "-i", photoPath,
      "-loop", "1", "-framerate", String(fps), "-i", photoPath,
      ...(hasGradient ? ["-loop", "1", "-framerate", String(fps), "-i", gradPath] : []),
      ...audioInputArgs,
      "-filter_complex", filter,
      "-map", "[vout]",
      "-map", `${audioIdx}:a`,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "22",
      "-pix_fmt", "yuv420p",
      "-r", String(fps),
      "-c:a", "aac",
      "-b:a", "128k",
      "-t", totalDur.toFixed(2),
      "-movflags", "+faststart",
      outPath,
    ];

    try {
      await runFfmpeg(ffmpegPath, args, ENCODE_TIMEOUT_MS);
    } catch (err) {
      console.error("[shop] encode falhou", { message: err instanceof Error ? err.message : "erro" });
      throw new ShopVideoError("encode", "A montagem do vídeo falhou agora.");
    }

    const mp4 = await fs.readFile(outPath);
    if (mp4.length < 10_000) throw new ShopVideoError("encode", "O vídeo gerado veio vazio.");
    const person = shopPerson(input.personId);
    const scenario = shopScenario(input.scenarioId);
    const choice = `Pessoa: ${person.label} · Cenário: ${scenario.label}.`;
    const widenNote = (widened: boolean, dropped: string, matchedPerson: boolean, matchedScenario: boolean) => {
      const parts: string[] = [];
      if (widened) parts.push(`Não achei a combinação exata no banco grátis, então ampliei a busca (${dropped}) — confira se combina com o que você pediu.`);
      if (person.id !== "any" && !matchedPerson) parts.push("A pessoa do clipe pode diferir da escolhida.");
      if (scenario.id !== "any" && !matchedScenario) parts.push("O cenário do clipe pode diferir do escolhido.");
      return parts.join(" ");
    };
    const scenesNote =
      scenesSource === "upload"
        ? `Feito com o SEU vídeo da pessoa usando o produto real. ${choice} (a escolha não altera o seu vídeo).`
        : scenesSource === "stock-video"
          ? `Clipe real gratuito de pessoa vestindo/usando esse tipo de produto (ilustrativo — não é o produto real nem cliente real). ${choice} ${widenNote(stockVideos.widened, stockVideos.dropped, stockVideos.matchedPerson, stockVideos.matchedScenario)} A foto real está no cartão de preço.`.trim()
          : scenesSource === "ai"
            ? `Cenas geradas por IA com a pessoa e o cenário escolhidos (pessoa ilustrativa). ${choice} Confira se o produto da cena parece com o real.`
            : scenesSource === "stock"
              ? `Fotos ilustrativas gratuitas de pessoa usando esse tipo de produto. ${choice} ${widenNote(stockScenes.widened, stockScenes.dropped, stockScenes.matchedPerson, stockScenes.matchedScenario)} A foto real está no cartão de preço.`.trim()
              : `Cenas montadas com a sua foto (os clipes gratuitos não responderam desta vez). ${choice}`;
    console.log("[shop] vídeo pronto", { scenesSource, stockVideos: stockVideos.buffers.length, aiScenes: aiScenes.length, stockScenes: stockScenes.buffers.length });
    return {
      mp4,
      durationSec: totalDur,
      narrationProvider: narration.provider,
      scenesSource,
      scenesNote,
      sceneCount: sceneDur.length,
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

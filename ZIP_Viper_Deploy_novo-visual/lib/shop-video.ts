// VIPER Shop — geração do vídeo no servidor (SÓ rotas de API).
// Narração: Edge TTS (vozes neurais PT-BR, sem chave) com reserva
// Gemini TTS (chave que o Viper já tem). Cenas com pessoa, nesta
// ordem honesta: 1) Gemini image (gemini-3.1-flash-image, reserva
// gemini-2.5-flash-image) — MAS diagnóstico 2026-12-13: modelos de
// imagem do Gemini NÃO têm quota no free tier (pricing docs +
// fórum oficial: "not available for use on the Free Tier", erro
// 429 limit: 0), e a chave do Viper é free; a tentativa continua
// (se um dia houver billing/quota, funciona) com log do motivo e
// corte rápido ao detectar limit: 0. 2) Fotos ilustrativas de
// pessoa usando a categoria do produto via Openverse (licenças
// comerciais cc0/pdm/by/by-sa, sem chave; crédito no vídeo quando
// a licença pede). 3) A própria foto enviada. A UI diz qual fonte
// foi usada — nunca finge IA.
// Vídeo: ffmpeg-static monta 720x1280 (9:16) por cenas com xfade,
// Ken Burns, gancho grande, preço em pílula na cena final com a
// foto real do produto em cartão, legendas queimadas e marca VIPER.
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
import { captionPhrases, shopStyle, shopVoice, wrapText, type ShopStyleId, type ShopVoiceId } from "./shop";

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

async function edgeTts(text: string, voiceId: ShopVoiceId): Promise<Narration> {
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
    await withTimeout(
      tts.setMetadata(shopVoice(voiceId).edgeVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3),
      TTS_TIMEOUT_MS,
      "edge-tts metadata"
    );
    const { audioStream } = tts.toStream(text);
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
    console.error("[shop] Edge TTS falhou, tentando Gemini TTS", {
      message: edgeErr instanceof Error ? edgeErr.message : "erro",
    });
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

export type ShopScenesSource = "ai" | "stock" | "photo";

function scenePrompts(name: string, hook?: string): string[] {
  const clean = name.replace(/[\n\r"]/g, " ").slice(0, 80);
  const base =
    "Vertical 9:16 photorealistic advertising photo, bright natural light, " +
    "no text, no words, no letters, no logos, no brand marks, no price tags, " +
    "no watermark, generic unbranded product, fictional person who is not a celebrity. ";
  return [
    base +
      `A happy young Brazilian person naturally using/wearing/holding this product: "${clean}". ` +
      "Lifestyle scene at home, smiling at camera, product clearly visible and in focus, " +
      "use the reference photo to keep the product looking like the real one.",
    base +
      `Dramatic hero close-up of this product: "${clean}", on a clean surface, ` +
      "cinematic rim light, shallow depth of field, premium product photography, " +
      "use the reference photo to keep the product looking like the real one.",
    base +
      `A person enjoying the benefit of this product in daily life: "${clean}". ` +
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
  const prompts = scenePrompts(input.name, input.hook);
  const first = await geminiSceneImage(prompts[0], input.photoBuffer, input.photoExt);
  if (!first.buffer) return [];
  const rest = await Promise.all(
    prompts.slice(1).map((prompt) => geminiSceneImage(prompt, input.photoBuffer, input.photoExt))
  );
  return [first.buffer, ...rest.map((r) => r.buffer).filter((b): b is Buffer => Boolean(b))];
}

/** PT -> busca EN de pessoa usando a categoria (Openverse é em inglês). */
const STOCK_KEYWORD_MAP: [RegExp, string][] = [
  [/fone|headphone|earbud|airpod/i, "person wearing headphones"],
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
  [/vestido/i, "woman wearing dress"],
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
}

/**
 * Fallback gratuito de "pessoa usando o produto": fotos
 * ilustrativas do Openverse (sem chave, licenças comerciais).
 * Baixa os bytes direto (vão embutidos no vídeo; nada de hotlink).
 * Nunca apresentadas como o produto real nem cliente real.
 */
async function fetchStockScenes(name: string): Promise<StockScenes> {
  const buffers: Buffer[] = [];
  const credits: string[] = [];
  const seen = new Set<string>();
  for (const query of stockQueries(name)) {
    if (buffers.length >= 3) break;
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
    const candidates = results
      .filter(
        (r) =>
          typeof r?.url === "string" &&
          /^https?:\/\//.test(r.url) &&
          ["cc0", "pdm", "by", "by-sa"].includes(String(r?.license ?? "").toLowerCase()) &&
          Number(r?.height ?? 0) >= 600
      )
      // Retrato primeiro (vídeo 9:16), depois maior altura.
      .sort((a, b) => {
        const portrait = (r: any) => (Number(r.height) >= Number(r.width) ? 1 : 0);
        return portrait(b) - portrait(a) || Number(b.height) - Number(a.height);
      });
    for (const r of candidates) {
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
        const license = String(r.license).toLowerCase();
        if (license === "by" || license === "by-sa") {
          const creator = typeof r.creator === "string" && r.creator.trim() ? r.creator.trim().slice(0, 40) : "autor desconhecido";
          credits.push(`${creator} (${license.toUpperCase()}) via Openverse`);
        }
      } catch { /* foto individual falhou: pula */ }
    }
  }
  console.log("[shop] cenas stock", { encontradas: buffers.length, creditos: credits.length });
  return { buffers, credits };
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
 * Overlay ASS 720x1280 por cenas: gancho grande nos primeiros ~3 s,
 * nome do produto, preço na pílula só na cena final, CTA final,
 * marca VIPER e legendas sincronizadas por proporção de caracteres.
 */
function buildAssOverlay(opts: {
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
  const totalChars = opts.phrases.reduce((sum, p) => sum + p.length, 0) || 1;
  let cursor = 0;
  const captionEvents = opts.phrases.map((phrase, i) => {
    const span = (phrase.length / totalChars) * opts.audioSec;
    const start = cursor;
    cursor += span;
    const end = i === opts.phrases.length - 1 ? durationSec : cursor;
    return `Dialogue: 1,${assTime(start)},${assTime(end)},Caption,,0,0,0,,{\\pos(360,1196)}${escapeAss(wrapText(phrase, 28, 2))}`;
  });
  const hookText = wrapText(opts.hook || "Olha esse achado!", 16, 3);
  const hookEnd = Math.min(3.2, durationSec * 0.25);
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
    `Style: Hook,DejaVu Sans,64,${assColor(style.fg)},${assColor(style.fg)},&H00000000,${assColor("black@0.45")},-1,0,0,0,100,100,0,0,3,14,0,8,30,30,0,1`,
    `Style: Name,DejaVu Sans,42,${assColor(style.fg)},${assColor(style.fg)},&H00000000,${assColor("black@0.45")},-1,0,0,0,100,100,0,0,3,10,0,8,20,20,0,1`,
    `Style: Price,DejaVu Sans,62,${assColor(style.priceFg)},${assColor(style.priceFg)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    `Style: Cta,DejaVu Sans,40,${assColor(style.fg)},${assColor(style.fg)},&H00000000,${assColor("black@0.5")},-1,0,0,0,100,100,0,0,3,10,0,8,30,30,0,1`,
    `Style: Mark,DejaVu Sans,26,${assColor(style.accent, 0.9)},${assColor(style.accent, 0.9)},&H00000000,${assColor("black@0.35")},-1,0,0,0,100,100,0,0,3,6,0,9,0,22,0,1`,
    `Style: Credit,DejaVu Sans,20,${assColor(style.fg, 0.85)},${assColor(style.fg, 0.85)},&H00000000,${assColor("black@0.4")},0,0,0,0,100,100,0,0,3,6,0,8,20,20,0,1`,
    `Style: Caption,DejaVu Sans,36,${assColor(style.fg)},${assColor(style.fg)},${assColor(style.captionBg)},${assColor(style.captionBg)},0,0,0,0,100,100,0,0,3,12,0,8,40,40,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 1,${assTime(0)},${assTime(hookEnd)},Hook,,0,0,0,,{\\pos(360,120)}${escapeAss(hookText)}`,
    `Dialogue: 1,${assTime(hookEnd)},${assTime(durationSec)},Name,,0,0,0,,{\\pos(360,44)}${escapeAss(wrapText(opts.name, 22, 2))}`,
    `Dialogue: 1,${assTime(opts.finalSceneStart)},${assTime(durationSec)},Price,,0,0,0,,{\\pos(360,1006)}${escapeAss(opts.priceFormatted)}`,
    `Dialogue: 1,${assTime(opts.finalSceneStart)},${assTime(durationSec)},Cta,,0,0,0,,{\\pos(360,1084)}Link na bio e nos comentários`,
    `Dialogue: 1,${assTime(0)},${assTime(durationSec)},Mark,,0,0,0,,{\\pos(698,20)}VIPER`,
    ...(opts.credits && opts.credits.length
      ? [
          `Dialogue: 1,${assTime(opts.finalSceneStart)},${assTime(durationSec)},Credit,,0,0,0,,{\\pos(360,1246)}${escapeAss(wrapText("Fotos ilustrativas: " + opts.credits.join(" · "), 52, 2))}`,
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
}

export interface RenderShopVideoResult {
  mp4: Buffer;
  durationSec: number;
  narrationProvider: "edge" | "gemini";
  scenesSource: ShopScenesSource;
  sceneCount: number;
}

export async function renderShopVideo(input: RenderShopVideoInput): Promise<RenderShopVideoResult> {
  const style = shopStyle(input.styleId);
  // Narração e cenas IA em paralelo (tempo total menor).
  const [narration, aiScenes] = await Promise.all([
    synthesizeNarration(input.script, input.voiceId),
    generateAiScenes(input).catch(() => [] as Buffer[]),
  ]);
  // Sem cenas IA (ex.: quota zero do free tier), pessoa usando a
  // categoria via fotos ilustrativas gratuitas; só então a foto.
  let stockScenes: StockScenes = { buffers: [], credits: [] };
  if (input.aiScenes && aiScenes.length < 2) {
    stockScenes = await fetchStockScenes(input.name).catch(() => ({ buffers: [], credits: [] }));
  }
  const ffmpegPath = await resolveFfmpegPath();
  const scenesSource: ShopScenesSource =
    aiScenes.length >= 2 ? "ai" : stockScenes.buffers.length >= 2 ? "stock" : "photo";

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "viper-shop-"));
  try {
    const photoPath = path.join(dir, `photo.${input.photoExt}`);
    const audioPath = path.join(dir, narration.format === "mp3" ? "narration.mp3" : "narration.pcm");
    const outPath = path.join(dir, "video.mp4");
    await fs.writeFile(photoPath, input.photoBuffer);
    await fs.writeFile(audioPath, narration.buffer);

    const audioSec = await probeDurationSec(ffmpegPath, audioPath, narration);
    const durationSec = Math.min(30, Math.max(12, audioSec + 0.8));

    // 4 cenas: 3 de imagem (IA ou foto com tratamentos diferentes) +
    // cena final de preço com a foto real em cartão. Sem IA, a foto
    // entra com zoom/pan e cor diferentes por cena (nunca finge IA).
    const personScenes = scenesSource === "ai" ? aiScenes : stockScenes.buffers;
    const sceneBuffers: Buffer[] =
      scenesSource !== "photo"
        ? [personScenes[0], personScenes[1], personScenes[2] ?? personScenes[0]]
        : [input.photoBuffer, input.photoBuffer, input.photoBuffer];
    const scenePaths: string[] = [];
    for (let i = 0; i < 3; i++) {
      const sp = path.join(dir, `scene${i}.img`);
      await fs.writeFile(sp, sceneBuffers[i]);
      scenePaths.push(sp);
    }

    const weights = [0.3, 0.27, 0.23, 0.2];
    const sceneDur = weights.map((w) => durationSec * w);
    const finalSceneStart = sceneDur[0] + sceneDur[1] + sceneDur[2] - 1.5; // xfade 0.5 x3
    const totalDur = durationSec;

    const fontsDir = path.join(process.cwd(), "assets", "fonts");
    const hasFonts = await fs
      .access(path.join(fontsDir, "DejaVuSans-Bold.ttf"))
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
        credits: scenesSource === "stock" ? stockScenes.credits : [],
      }),
      "utf8"
    );
    const assFilter =
      `ass=filename='${escapeFilterPath(assPath)}'` +
      (hasFonts ? `:fontsdir='${escapeFilterPath(fontsDir)}'` : "");

    const fps = 30;
    const treatments =
      scenesSource !== "photo"
        ? ["", "", ""]
        : [",eq=saturation=1.15", ",eq=contrast=1.08:saturation=1.25", ",eq=brightness=0.04:saturation=1.1"];
    const zooms = [
      "zoompan=z='min(1.16,1+0.0016*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
      "zoompan=z='max(1.02,1.18-0.0016*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
      "zoompan=z='min(1.16,1+0.0016*on)':x='(iw-iw/zoom)*on/90':y='ih/2-(ih/zoom/2)'",
    ];
    const sceneFilters: string[] = [];
    for (let i = 0; i < 4; i++) {
      const frames = Math.max(30, Math.round(sceneDur[i] * fps));
      const zoom = zooms[i % 3];
      const treat = i < 3 ? treatments[i] : ",eq=saturation=1.2";
      sceneFilters.push(
        `[${i}:v]scale=900:1600:force_original_aspect_ratio=increase,crop=900:1600,` +
          `${zoom}:d=${frames}:s=720x1280:fps=${fps}${treat},setsar=1,format=yuv420p[v${i}]`
      );
    }
    // xfade encadeado (0.5 s por transição)
    const off1 = sceneDur[0] - 0.5;
    const off2 = sceneDur[0] + sceneDur[1] - 1.0;
    const off3 = sceneDur[0] + sceneDur[1] + sceneDur[2] - 1.5;
    const chain =
      `[v0][v1]xfade=transition=fade:duration=0.5:offset=${off1.toFixed(2)}[x1];` +
      `[x1][v2]xfade=transition=slideleft:duration=0.5:offset=${off2.toFixed(2)}[x2];` +
      `[x2][v3]xfade=transition=fade:duration=0.5:offset=${off3.toFixed(2)}[x3]`;
    // Cartão da foto real + pílula de preço na cena final.
    const card =
      `[4:v]scale=380:380:force_original_aspect_ratio=increase,crop=380:380,` +
      `pad=396:396:8:8:color=${style.accent},setsar=1[card];` +
      `[x3][card]overlay=x=(W-w)/2:y=430:enable='gte(t,${Math.max(0, finalSceneStart).toFixed(2)})'[xc];` +
      `[xc]drawbox=x=130:y=956:w=460:h=100:color=${style.priceBg}:t=fill:` +
      `enable='gte(t,${Math.max(0, finalSceneStart).toFixed(2)})',${assFilter}[vout]`;
    const filter = [...sceneFilters, chain, card].join(";");

    const audioInputArgs =
      narration.format === "pcm" ? ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", audioPath] : ["-i", audioPath];
    const sceneInputArgs = scenePaths.flatMap((sp) => ["-loop", "1", "-framerate", String(fps), "-i", sp]);
    const args = [
      "-y",
      ...sceneInputArgs,
      "-loop", "1", "-framerate", String(fps), "-i", photoPath,
      "-loop", "1", "-framerate", String(fps), "-i", photoPath,
      ...audioInputArgs,
      "-filter_complex", filter,
      "-map", "[vout]",
      "-map", "5:a",
      "-c:v", "libx264",
      "-preset", "faster",
      "-crf", "23",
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
    console.log("[shop] vídeo por cenas pronto", { scenesSource, aiScenes: aiScenes.length, stockScenes: stockScenes.buffers.length });
    return {
      mp4,
      durationSec: totalDur,
      narrationProvider: narration.provider,
      scenesSource,
      sceneCount: 4,
    };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

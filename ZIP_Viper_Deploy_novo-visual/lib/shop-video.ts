// VIPER Shop — geração do vídeo no servidor (SÓ rotas de API).
// Narração: Edge TTS (vozes neurais PT-BR, sem chave) com reserva
// Gemini TTS (chave que o Viper já tem). Vídeo: ffmpeg-static monta
// 720x1280 (9:16) com foto em zoom lento, nome, preço grande,
// legendas queimadas sincronizadas e marca VIPER discreta.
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
 * Overlay ASS 720x1280: nome no topo, preço centrado na pílula
 * (drawbox em y=1060..1156), marca VIPER no canto e legendas com
 * caixa semitransparente sincronizadas por proporção de caracteres
 * da narração. Geometria validada por frame no spike de 2026-12-12.
 */
function buildAssOverlay(opts: {
  style: ReturnType<typeof shopStyle>;
  name: string;
  priceFormatted: string;
  phrases: string[];
  audioSec: number;
  durationSec: number;
}): string {
  const { style, durationSec } = opts;
  const totalChars = opts.phrases.reduce((sum, p) => sum + p.length, 0) || 1;
  let cursor = 0;
  const captionEvents = opts.phrases.map((phrase, i) => {
    const span = (phrase.length / totalChars) * opts.audioSec;
    const start = cursor;
    cursor += span;
    const end = i === opts.phrases.length - 1 ? durationSec : cursor;
    return `Dialogue: 0,${assTime(start)},${assTime(end)},Caption,,0,0,0,,{\\pos(360,1164)}${escapeAss(wrapText(phrase, 28, 2))}`;
  });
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
    `Style: Name,DejaVu Sans,46,${assColor(style.fg)},${assColor(style.fg)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,8,20,20,34,1`,
    `Style: Price,DejaVu Sans,58,${assColor(style.priceFg)},${assColor(style.priceFg)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    `Style: Mark,DejaVu Sans,26,${assColor(style.accent, 0.85)},${assColor(style.accent, 0.85)},&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,9,0,22,20,1`,
    `Style: Caption,DejaVu Sans,36,${assColor(style.fg)},${assColor(style.fg)},${assColor(style.captionBg)},${assColor(style.captionBg)},0,0,0,0,100,100,0,0,3,12,0,8,40,40,0,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    `Dialogue: 0,${assTime(0)},${assTime(durationSec)},Name,,0,0,0,,{\\pos(360,34)}${escapeAss(opts.name)}`,
    `Dialogue: 0,${assTime(0)},${assTime(durationSec)},Price,,0,0,0,,{\\pos(360,1100)}${escapeAss(opts.priceFormatted)}`,
    `Dialogue: 0,${assTime(0)},${assTime(durationSec)},Mark,,0,0,0,,{\\pos(698,20)}VIPER`,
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
  styleId: ShopStyleId;
  voiceId: ShopVoiceId;
}

export interface RenderShopVideoResult {
  mp4: Buffer;
  durationSec: number;
  narrationProvider: "edge" | "gemini";
}

export async function renderShopVideo(input: RenderShopVideoInput): Promise<RenderShopVideoResult> {
  const style = shopStyle(input.styleId);
  const narration = await synthesizeNarration(input.script, input.voiceId);
  const ffmpegPath = await resolveFfmpegPath();

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "viper-shop-"));
  try {
    const photoPath = path.join(dir, `photo.${input.photoExt}`);
    const audioPath = path.join(dir, narration.format === "mp3" ? "narration.mp3" : "narration.pcm");
    const outPath = path.join(dir, "video.mp4");
    await fs.writeFile(photoPath, input.photoBuffer);
    await fs.writeFile(audioPath, narration.buffer);

    const audioSec = await probeDurationSec(ffmpegPath, audioPath, narration);
    const durationSec = Math.min(35, Math.max(8, audioSec + 0.6));

    const fontsDir = path.join(process.cwd(), "assets", "fonts");
    const hasFonts = await fs
      .access(path.join(fontsDir, "DejaVuSans-Bold.ttf"))
      .then(() => true)
      .catch(() => false);

    // Overlay de texto em ASS (libass): nome, preço, marca e legendas
    // sincronizadas — o binário do ffmpeg-static não tem drawtext
    // (spike 2026-12-12). A pílula do preço continua drawbox.
    const assPath = path.join(dir, "overlay.ass");
    await fs.writeFile(
      assPath,
      buildAssOverlay({
        style,
        name: wrapText(input.name, 22, 2),
        priceFormatted: input.priceFormatted,
        phrases: captionPhrases(input.script),
        audioSec,
        durationSec,
      }),
      "utf8"
    );

    const assFilter =
      `ass=filename='${escapeFilterPath(assPath)}'` +
      (hasFonts ? `:fontsdir='${escapeFilterPath(fontsDir)}'` : "");

    const filter = [
      "[0:v]scale=1080:1350:force_original_aspect_ratio=increase,crop=1080:1350," +
        "zoompan=z='min(1.18,1+0.0011*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=720x900:fps=30," +
        `pad=720:1280:0:150:color=${style.bg},` +
        `drawbox=x=140:y=1060:w=440:h=96:color=${style.priceBg}:t=fill,` +
        `${assFilter}[vout]`,
    ].join(";");

    const audioInputArgs =
      narration.format === "pcm" ? ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", audioPath] : ["-i", audioPath];

    const args = [
      "-y",
      "-loop", "1",
      "-framerate", "30",
      "-t", durationSec.toFixed(2),
      "-i", photoPath,
      ...audioInputArgs,
      "-filter_complex", filter,
      "-map", "[vout]",
      "-map", "1:a",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-r", "30",
      "-c:a", "aac",
      "-b:a", "128k",
      "-t", durationSec.toFixed(2),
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
    return { mp4, durationSec, narrationProvider: narration.provider };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

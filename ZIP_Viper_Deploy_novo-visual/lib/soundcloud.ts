// lib/soundcloud.ts
/**
 * Modo SoundCloud do player — música de verdade, grátis, sem conta e sem
 * chave de API. Usa o player oficial do SoundCloud (iframe) controlado pela
 * Widget API oficial (https://w.soundcloud.com/player/api.js).
 *
 * Regras do SoundCloud respeitadas aqui:
 * - O player (iframe) fica sempre VISÍVEL dentro do painel — nunca é
 *   escondido com display:none, visibility:hidden ou tamanho 0x0. Quando o
 *   painel fecha, o widget é pausado e desmontado (a música para junto).
 * - Nenhum download, nenhuma cópia de áudio: tudo toca dentro do widget.
 * - Preferências salvas em localStorage: viper_soundcloud_url (último link)
 *   e viper_music_mode (aba ativa do player: "viper" ou "soundcloud").
 */

export const SOUNDCLOUD_URL_KEY = "viper_soundcloud_url";
export const SOUNDCLOUD_MODE_KEY = "viper_music_mode";
export const SOUNDCLOUD_API_SRC = "https://w.soundcloud.com/player/api.js";

export type PlayerMode = "viper" | "soundcloud";

export interface SoundCloudPreset {
  id: string;
  name: string;
  desc: string;
  url: string;
}

/** Atalhos verificados em 2026-12-09 (oEmbed do SoundCloud devolve 200). */
export const SOUNDCLOUD_PRESETS: SoundCloudPreset[] = [
  { id: "lofigirl", name: "Lofi Girl", desc: "Lo-fi 24/7 · beats pra relaxar", url: "https://soundcloud.com/lofigirl" },
  { id: "chillhop", name: "Chillhop", desc: "Chillhop · beats suaves", url: "https://soundcloud.com/chillhopdotcom" },
  { id: "odesza", name: "ODESZA", desc: "Eletrônico melódico", url: "https://soundcloud.com/odesza" },
  { id: "soundcloud", name: "SoundCloud", desc: "Novidades da plataforma", url: "https://soundcloud.com/soundcloud" },
];

export const SOUNDCLOUD_DEFAULT_URL = SOUNDCLOUD_PRESETS[0].url;

/** Aceita soundcloud.com (e subdomínios) e o encurtador oficial snd.sc. */
export function isSoundCloudUrl(raw: string): boolean {
  return normalizeSoundCloudUrl(raw) !== null;
}

/** Devolve a URL normalizada (https) ou null se não for um link válido. */
export function normalizeSoundCloudUrl(raw: string): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  const okHost = host === "soundcloud.com" || host.endsWith(".soundcloud.com") || host === "snd.sc";
  if (!okHost) return null;
  // Precisa apontar pra alguma coisa (perfil, faixa ou playlist).
  if (parsed.pathname.replace(/\/+$/, "").length < 2) return null;
  parsed.hash = "";
  return parsed.toString();
}

/** URL do iframe do player oficial (modo clássico, cor veneno). */
export function buildEmbedUrl(url: string): string {
  const params = new URLSearchParams({
    url,
    color: "#2bf09a",
    auto_play: "false",
    hide_related: "true",
    show_comments: "false",
    show_user: "true",
    show_reposts: "false",
    show_teaser: "false",
    visual: "false",
  });
  return `https://w.soundcloud.com/player/?${params.toString()}`;
}

// ------------------------------------------------------------ Widget API
export interface SoundCloudSound {
  id?: number;
  title?: string;
  user?: { username?: string };
  duration?: number;
  permalink_url?: string;
}

export interface SoundCloudWidget {
  bind(event: string, cb: (...args: unknown[]) => void): void;
  unbind(event: string): void;
  play(): void;
  pause(): void;
  toggle(): void;
  next(): void;
  prev(): void;
  load(url: string, options?: Record<string, unknown>): void;
  setVolume(volume: number): void;
  getVolume(cb: (volume: number) => void): void;
  getCurrentSound(cb: (sound: SoundCloudSound | null) => void): void;
  isPaused(cb: (paused: boolean) => void): void;
}

export interface SoundCloudGlobal {
  Widget: {
    (el: HTMLIFrameElement | string): SoundCloudWidget;
    Events: Record<string, string>;
  };
}

declare global {
  interface Window {
    SC?: SoundCloudGlobal;
  }
}

let apiPromise: Promise<void> | null = null;

/** Carrega o script oficial da Widget API uma única vez. */
export function loadSoundCloudApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem janela"));
  if (window.SC?.Widget) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${SOUNDCLOUD_API_SRC}"]`,
    );
    if (existing) {
      const check = () => {
        if (window.SC?.Widget) resolve();
        else setTimeout(check, 100);
      };
      check();
      setTimeout(() => reject(new Error("timeout")), 12000);
      return;
    }
    const script = document.createElement("script");
    script.src = SOUNDCLOUD_API_SRC;
    script.async = true;
    const timeout = setTimeout(() => {
      apiPromise = null;
      reject(new Error("timeout ao carregar a API do SoundCloud"));
    }, 12000);
    script.onload = () => {
      clearTimeout(timeout);
      if (window.SC?.Widget) resolve();
      else {
        apiPromise = null;
        reject(new Error("API do SoundCloud não carregou"));
      }
    };
    script.onerror = () => {
      clearTimeout(timeout);
      apiPromise = null;
      reject(new Error("falha ao carregar a API do SoundCloud"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

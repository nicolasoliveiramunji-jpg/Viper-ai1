// lib/youtube.ts
/**
 * Modo YouTube do player — música de verdade, grátis, sem conta, sem
 * Premium e sem chave de API. Usa o player oficial do YouTube (iframe)
 * controlado pela IFrame Player API oficial
 * (https://www.youtube.com/iframe_api).
 *
 * Regras do YouTube respeitadas aqui:
 * - O player (iframe) fica VISÍVEL dentro do painel quando a aba
 *   YouTube está ativa. Ao trocar para a aba "Trilhas Aurora" ele NÃO é
 *   desmontado — fica montado e escondido com CSS (display:none) — mas é
 *   PAUSADO na hora (exclusividade mútua: trocar pra aba Aurora pausa o
 *   YouTube; começar o YouTube pausa a trilha Aurora). Ao voltar para a
 *   aba YouTube ele reaparece no mesmo lugar, sem recarregar, e o
 *   usuário aperta Tocar para retomar. Quando o painel fecha, o player
 *   é pausado e desmontado (a música para junto).
 * - Nenhum download, nenhuma cópia de áudio: tudo toca dentro do player.
 * - De vez em quando o YouTube grátis mostra um anúncio antes do vídeo —
 *   isso é o YouTube, não é bug do app.
 * - Preferências salvas em localStorage: viper_youtube_url (último link)
 *   e viper_music_mode (aba ativa do player: "viper" ou "youtube").
 */

export const YOUTUBE_URL_KEY = "viper_youtube_url";
export const YOUTUBE_MODE_KEY = "viper_music_mode";
export const YOUTUBE_PLAYLIST_KEY = "viper_youtube_playlist";
export const YOUTUBE_API_SRC = "https://www.youtube.com/iframe_api";

export type PlayerMode = "viper" | "youtube";

export interface YouTubePreset {
  id: string;
  name: string;
  desc: string;
  url: string;
  videoId: string;
}

/** Atalhos verificados em 2026-12-09 via página do vídeo (playabilityStatus
 * "OK" + isLiveContent false = upload normal e tocável). Lição do dia:
 * o oEmbed do YouTube devolve 200 até para lives mortas, então oEmbed
 * sozinho NÃO prova que o vídeo toca — os 2 presets mortos anteriores
 * (jfKfPfyJRdk e DWcJFNfaw9c) eram gravações de live e voltaram
 * UNPLAYABLE. Os 3 atuais são uploads normais de canais oficiais. */
export const YOUTUBE_PRESETS: YouTubePreset[] = [
  {
    id: "lofi-relaxar",
    name: "Lo-Fi Mix (Part 1)",
    desc: "Lofi Girl · beats pra relaxar/estudar",
    url: "https://www.youtube.com/watch?v=CFGLoQIhmow",
    videoId: "CFGLoQIhmow",
  },
  {
    id: "chillhop-radio",
    name: "Chillhop Radio",
    desc: "Chillhop Music · jazzy & lofi beats",
    url: "https://www.youtube.com/watch?v=5yx6BWlEVcY",
    videoId: "5yx6BWlEVcY",
  },
  {
    id: "lofi-dormir",
    name: "Bedtime Lo-Fi",
    desc: "Lofi Girl · 8h de beats pra dormir",
    url: "https://www.youtube.com/watch?v=UJs6__K7gSY",
    videoId: "UJs6__K7gSY",
  },
];

export const YOUTUBE_DEFAULT_URL = YOUTUBE_PRESETS[0].url;

export interface YouTubeSource {
  /** Vídeo específico (11 caracteres). */
  videoId?: string;
  /** Playlist (parâmetro list=), quando houver. */
  listId?: string;
  /** URL normalizada que gerou esta fonte. */
  raw: string;
}

/** Um resultado da pesquisa do YouTube (rota /api/youtube/search). */
export interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channel: string;
  /** Duração formatada, ex.: "3:24" — vazia quando indisponível. */
  duration: string;
  thumbnail: string;
}

/** Um vídeo salvo na "Minha playlist" (localStorage, sem backend). */
export interface SavedYouTubeVideo {
  videoId?: string;
  listId?: string;
  raw: string;
  title: string;
}

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * Aceita links do YouTube e do YouTube Music:
 * youtube.com/watch?v=..., youtu.be/..., youtube.com/playlist?list=...,
 * music.youtube.com/watch?v=..., youtube.com/embed/..., /shorts/... e
 * /live/... Devolve a fonte (vídeo e/ou playlist) ou null se inválido.
 */
export function parseYouTubeUrl(raw: string): YouTubeSource | null {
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
  const okHost =
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtu.be";
  if (!okHost) return null;

  const params = parsed.searchParams;
  const listId = params.get("list") ?? undefined;
  let videoId: string | undefined;

  if (host === "youtu.be") {
    const first = parsed.pathname.split("/").filter(Boolean)[0];
    if (first && VIDEO_ID_RE.test(first)) videoId = first;
  } else {
    const v = params.get("v");
    if (v && VIDEO_ID_RE.test(v)) {
      videoId = v;
    } else {
      // /embed/ID, /shorts/ID, /live/ID, /v/ID
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0])) {
        const candidate = parts[1];
        if (candidate && VIDEO_ID_RE.test(candidate)) videoId = candidate;
      }
    }
  }

  if (!videoId && !listId) return null;
  parsed.hash = "";
  return { videoId, listId, raw: parsed.toString() };
}


// ------------------------------------------------------------ IFrame API
export interface YouTubeVideoData {
  video_id?: string;
  title?: string;
  author?: string;
}

export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  nextVideo(): void;
  previousVideo(): void;
  setVolume(volume: number): void;
  getVolume(): number;
  getVideoData(): YouTubeVideoData;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlaylist(): string[] | null;
  loadVideoById(videoId: string): void;
  loadPlaylist(options: { list: string; index?: number }): void;
  destroy(): void;
}

export interface YouTubePlayerOptions {
  width?: string | number;
  height?: string | number;
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YouTubePlayer }) => void;
    onStateChange?: (event: { target: YouTubePlayer; data: number }) => void;
    onError?: (event: { target: YouTubePlayer; data: number }) => void;
  };
}

export interface YouTubePlayerConstructor {
  new (el: HTMLElement, options: YouTubePlayerOptions): YouTubePlayer;
}

export interface YouTubeGlobal {
  Player: YouTubePlayerConstructor;
  PlayerState: Record<string, number>;
}

declare global {
  interface Window {
    YT?: YouTubeGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Estados do player (YT.PlayerState): -1 não iniciado, 0 fim, 1 tocando, 2 pausado, 3 carregando, 5 na fila. */
export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

let apiPromise: Promise<void> | null = null;

/** Carrega o script oficial da IFrame API uma única vez. */
export function loadYouTubeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem janela"));
  if (window.YT?.Player) return Promise.resolve();
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    const poll = setInterval(() => {
      if (window.YT?.Player) done(true);
    }, 200);
    const timeout = setTimeout(
      () => done(false, new Error("timeout ao carregar a API do YouTube")),
      12000,
    );
    function done(ok: boolean, err?: Error) {
      if (settled) return;
      settled = true;
      clearInterval(poll);
      clearTimeout(timeout);
      if (ok) {
        resolve();
      } else {
        apiPromise = null;
        reject(err ?? new Error("falha ao carregar a API do YouTube"));
      }
    }
    // A API chama window.onYouTubeIframeAPIReady quando fica pronta.
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch {
        /* ignora */
      }
      done(true);
    };
    if (!document.querySelector(`script[src="${YOUTUBE_API_SRC}"]`)) {
      const script = document.createElement("script");
      script.src = YOUTUBE_API_SRC;
      script.async = true;
      script.onerror = () =>
        done(false, new Error("falha ao carregar a API do YouTube"));
      document.head.appendChild(script);
    }
  });
  return apiPromise;
}

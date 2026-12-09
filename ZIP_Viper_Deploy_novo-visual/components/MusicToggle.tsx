"use client";
import { useEffect, useRef, useState } from "react";
import { sound, TRACKS, type TrackId } from "../lib/sound";
import {
  loadYouTubeApi,
  parseYouTubeUrl,
  YOUTUBE_DEFAULT_URL,
  YOUTUBE_MODE_KEY,
  YOUTUBE_PRESETS,
  YOUTUBE_URL_KEY,
  YT_STATE,
  type PlayerMode,
  type YouTubePlayer,
  type YouTubeSource,
} from "../lib/youtube";

const YT_ERROR_MSG = "Não consegui abrir esse link, confere se é público e tenta de novo.";

function readSavedMode(): PlayerMode {
  try {
    return window.localStorage.getItem(YOUTUBE_MODE_KEY) === "youtube" ? "youtube" : "viper";
  } catch {
    return "viper";
  }
}

function readSavedYtSource(): YouTubeSource {
  const fallback: YouTubeSource = {
    videoId: YOUTUBE_PRESETS[0].videoId,
    raw: YOUTUBE_DEFAULT_URL,
  };
  try {
    const saved = window.localStorage.getItem(YOUTUBE_URL_KEY);
    return parseYouTubeUrl(saved ?? "") ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Mini player estilo Spotify no topo do app (símbolo ♪ da TopBar), com
 * duas abas:
 * - "Trilhas Viper": as 5 trilhas geradas com Web Audio (como antes).
 * - "YouTube": música de verdade, grátis, pelo player oficial do
 *   YouTube (iframe visível + IFrame Player API). Sem conta, sem Premium,
 *   sem chave de API.
 *
 * Exclusividade: tocar num modo pausa o outro. O som de venda e o clique
 * de botão continuam funcionando nos dois modos. O botão ♪ dá play/pause
 * no modo ativo. O player do YouTube fica sempre visível dentro do
 * painel — quando o painel fecha, ele é pausado e desmontado. De vez em
 * quando o YouTube grátis mostra um anúncio antes do vídeo — isso é o
 * YouTube, não é bug do app.
 */
export default function MusicToggle() {
  const [playing, setPlaying] = useState(false);
  const [trackId, setTrackId] = useState<TrackId>("veneno");
  const [volume, setVolume] = useState(40);
  const [sfxOn, setSfxOn] = useState(true);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PlayerMode>(() =>
    typeof window === "undefined" ? "viper" : readSavedMode(),
  );
  const [ytSource, setYtSource] = useState<YouTubeSource>(() =>
    typeof window === "undefined"
      ? { videoId: YOUTUBE_PRESETS[0].videoId, raw: YOUTUBE_DEFAULT_URL }
      : readSavedYtSource(),
  );
  const [ytInput, setYtInput] = useState("");
  const [ytTitle, setYtTitle] = useState("");
  const [ytAuthor, setYtAuthor] = useState("");
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytReady, setYtReady] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [hasPlaylist, setHasPlaylist] = useState(false);

  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const modeRef = useRef<PlayerMode>(mode);
  const ytSourceRef = useRef<YouTubeSource>(ytSource);
  const pendingPlayRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      setPlaying(sound.playing);
      setTrackId(sound.track);
      setVolume(sound.volume);
      setSfxOn(sound.sfxEnabled);
      // Se a trilha gerada começar enquanto o modo é YouTube, o player
      // não pode continuar junto — pausa ele.
      if (sound.playing && modeRef.current === "youtube") {
        try { playerRef.current?.pauseVideo(); } catch { /* player fora do ar */ }
      }
    };
    sync();
    const unsub = sound.subscribe(sync);
    sound.resumeOnFirstGesture();
    sound.installClickSound();
    return unsub;
  }, []);

  // Fecha o painel clicando fora ou com Esc.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Ciclo de vida do player do YouTube: só existe com o painel aberto
  // na aba YouTube. Fechou o painel ou trocou de aba, pausa e desmonta.
  useEffect(() => {
    if (!open || mode !== "youtube") return;
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let player: YouTubePlayer | null = null;
    let el: HTMLDivElement | null = null;

    const refreshTitle = (p: YouTubePlayer) => {
      try {
        const d = p.getVideoData();
        if (d?.title) {
          setYtTitle(d.title);
          setYtAuthor(d.author ?? "");
        }
      } catch { /* ignora */ }
    };

    loadYouTubeApi()
      .then(() => {
        if (cancelled || !hostRef.current) return;
        const YT = window.YT;
        if (!YT?.Player) throw new Error("API indisponível");
        // O YT.Player substitui o elemento que recebe pelo iframe — por
        // isso criamos um div descartável dentro do host (que o React
        // possui), em vez de entregar um nó do React para a API.
        el = document.createElement("div");
        el.style.width = "100%";
        el.style.height = "100%";
        hostRef.current.appendChild(el);
        const src = ytSourceRef.current;
        const playerVars: Record<string, string | number> = {
          autoplay: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
        };
        if (!src.videoId && src.listId) {
          playerVars.listType = "playlist";
          playerVars.list = src.listId;
        }
        setHasPlaylist(!src.videoId && !!src.listId);
        player = new YT.Player(el, {
          width: "100%",
          height: "100%",
          videoId: src.videoId,
          playerVars,
          events: {
            onReady: (e) => {
              if (cancelled) return;
              setYtReady(true);
              setYtError(null);
              try { e.target.setVolume(sound.volume); } catch { /* ignora */ }
              refreshTitle(e.target);
              if (pendingPlayRef.current) {
                pendingPlayRef.current = false;
                try { e.target.playVideo(); } catch { /* o usuário dá play no botão */ }
              }
            },
            onStateChange: (e) => {
              if (cancelled) return;
              if (e.data === YT_STATE.PLAYING) {
                setYtPlaying(true);
                setYtError(null);
                refreshTitle(e.target);
                sound.pause(); // exclusividade: YouTube tocando pausa a trilha Viper
              } else if (e.data === YT_STATE.PAUSED || e.data === YT_STATE.ENDED) {
                setYtPlaying(false);
              }
            },
            onError: () => {
              if (cancelled) return;
              setYtPlaying(false);
              setYtError(YT_ERROR_MSG);
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setYtError("Não consegui carregar o player do YouTube. Confere tua internet e tenta de novo.");
      });

    return () => {
      cancelled = true;
      try { player?.pauseVideo(); } catch { /* já parado */ }
      try { player?.destroy(); } catch { /* ignora */ }
      if (el && el.parentNode) el.parentNode.removeChild(el);
      playerRef.current = null;
      setYtReady(false);
      setYtPlaying(false);
    };
  }, [open, mode]);

  const current = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const topPlaying = mode === "youtube" ? ytPlaying : playing;

  function switchMode(next: PlayerMode) {
    if (next === mode) return;
    modeRef.current = next;
    setMode(next);
    try { window.localStorage.setItem(YOUTUBE_MODE_KEY, next); } catch { /* ignora */ }
  }

  function toggleOpen() {
    setOpen(!open);
  }

  function toggleTop() {
    if (mode === "youtube") {
      if (ytPlaying) {
        try { playerRef.current?.pauseVideo(); } catch { /* ignora */ }
        return;
      }
      if (playerRef.current && ytReady) {
        try { playerRef.current.playVideo(); } catch { /* ignora */ }
        return;
      }
      pendingPlayRef.current = true;
      setOpen(true);
      return;
    }
    sound.toggle();
  }

  function pickTrack(id: TrackId) {
    try { playerRef.current?.pauseVideo(); } catch { /* player fora do ar */ }
    sound.setTrack(id);
    sound.play();
  }

  function changeVolume(v: number) {
    sound.setVolume(v);
    try { playerRef.current?.setVolume(v); } catch { /* player fora do ar */ }
  }

  /** Carrega um vídeo (com autoplay) ou uma playlist no player. */
  function doLoad(p: YouTubePlayer, src: YouTubeSource) {
    if (src.videoId) {
      p.loadVideoById(src.videoId);
      setHasPlaylist(false);
    } else if (src.listId) {
      p.loadPlaylist({ list: src.listId });
      setHasPlaylist(true);
    }
  }

  /** Carrega um link/atalho no player (com autoplay) e salva como último. */
  function loadYtUrl(raw: string) {
    const src = parseYouTubeUrl(raw);
    if (!src) {
      setYtError("Esse link não parece ser do YouTube. Cola um link de vídeo ou playlist, tipo youtube.com/watch?v=...");
      return;
    }
    setYtError(null);
    ytSourceRef.current = src;
    setYtSource(src);
    try { window.localStorage.setItem(YOUTUBE_URL_KEY, src.raw); } catch { /* ignora */ }
    const p = playerRef.current;
    if (!p) return;
    try {
      doLoad(p, src);
    } catch {
      setYtError(YT_ERROR_MSG);
    }
  }

  return (
    <div ref={wrapRef} className="music-wrap relative">
      <button
        type="button"
        onClick={toggleTop}
        aria-label={
          mode === "youtube"
            ? ytPlaying ? "Pausar YouTube" : "Tocar YouTube"
            : playing ? `Pausar trilha ${current.name}` : `Tocar trilha ${current.name}`
        }
        aria-pressed={topPlaying}
        className={`topbar-icon-btn${topPlaying ? " topbar-icon-btn-on" : ""}`}
      >
        <span aria-hidden="true" className="music-note">♪</span>
        <span className="music-label">
          {mode === "youtube" ? "YouTube" : playing ? current.name : "Música"}
        </span>
      </button>
      <button
        type="button"
        onClick={toggleOpen}
        aria-label="Escolher trilha sonora"
        aria-expanded={open}
        className="topbar-icon-btn !px-1.5 text-xs"
      >
        {open ? "▴" : "▾"}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Trilhas sonoras"
          className="card-premium music-panel z-50 max-h-[70vh] overflow-y-auto overscroll-contain p-3 shadow-[0_0_40px_-8px_rgba(43,240,154,0.45)]"
          style={{ animation: "modal-in .28s cubic-bezier(.22,1,.36,1) both" }}
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500"><span className="icon-chip !w-6 !h-6 !rounded-md text-xs" aria-hidden="true">♪</span>Trilhas sonoras</span>
            <button type="button" aria-label="Fechar" onClick={() => setOpen(false)} className="rounded-lg px-1.5 py-0.5 text-zinc-400 transition hover:bg-white/10 hover:text-white">✕</button>
          </div>

          <div className="mb-2 flex gap-1 rounded-xl bg-white/5 p-1" role="tablist" aria-label="Fonte da música">
            <button
              type="button" role="tab" aria-selected={mode === "viper"}
              onClick={() => switchMode("viper")}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${mode === "viper" ? "bg-[rgba(43,240,154,0.18)] text-emerald-300" : "text-zinc-400 hover:text-white"}`}
            >
              Trilhas Viper
            </button>
            <button
              type="button" role="tab" aria-selected={mode === "youtube"}
              onClick={() => switchMode("youtube")}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${mode === "youtube" ? "bg-[rgba(43,240,154,0.18)] text-emerald-300" : "text-zinc-400 hover:text-white"}`}
            >
              YouTube
            </button>
          </div>

          {mode === "viper" ? (
            <div className="space-y-1">
              {TRACKS.map((t, i) => {
                const active = t.id === trackId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => pickTrack(t.id)}
                    aria-current={active}
                    className={`animate-rise flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-[rgba(43,240,154,0.12)] ring-1 ring-[rgba(43,240,154,0.4)]" : "hover:bg-white/5"}`}
                    style={{ animationDelay: `${i * 50}ms` }}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/5 text-sm text-emerald-300" aria-hidden="true">
                      {active && playing ? (
                        <span className="flex items-end gap-[2px]" aria-hidden="true">
                          <span className="h-3 w-[3px] animate-pulse rounded-sm bg-emerald-400" />
                          <span className="h-4 w-[3px] animate-pulse rounded-sm bg-emerald-400" />
                          <span className="h-2 w-[3px] animate-pulse rounded-sm bg-emerald-400" />
                        </span>
                      ) : "♪"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-bold ${active ? "text-emerald-300" : "text-white"}`}>{t.name}</span>
                      <span className="block truncate text-xs text-zinc-500">{t.mood}</span>
                    </span>
                    {active && (
                      <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-emerald-400">
                        <span className="pulse-dot" aria-hidden="true" />
                        {playing ? "Tocando" : "Selecionada"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2 animate-rise">
              <div
                ref={hostRef}
                aria-label="Player do YouTube"
                className="aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black shadow-[0_0_24px_-8px_rgba(43,240,154,0.4)]"
              />
              <div className="flex items-center gap-2 px-1">
                <button
                  type="button" onClick={() => { try { playerRef.current?.previousVideo(); } catch { /* ignora */ } }}
                  disabled={!ytReady || !hasPlaylist} aria-label="Vídeo anterior"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/5 text-sm text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  onClick={() => { try { ytPlaying ? playerRef.current?.pauseVideo() : playerRef.current?.playVideo(); } catch { /* ignora */ } }}
                  disabled={!ytReady}
                  aria-label={ytPlaying ? "Pausar YouTube" : "Tocar YouTube"}
                  className="grid h-9 min-w-0 flex-1 place-items-center rounded-full bg-emerald-400 px-3 text-sm font-bold text-black transition hover:bg-emerald-300 disabled:opacity-40"
                >
                  {ytPlaying ? "⏸ Pausar" : "▶ Tocar"}
                </button>
                <button
                  type="button" onClick={() => { try { playerRef.current?.nextVideo(); } catch { /* ignora */ } }}
                  disabled={!ytReady || !hasPlaylist} aria-label="Próximo vídeo"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/5 text-sm text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  ⏭
                </button>
              </div>
              <p className="min-h-[1rem] truncate px-1 text-xs text-zinc-400" aria-live="polite">
                {ytTitle
                  ? `${ytTitle}${ytAuthor ? ` — ${ytAuthor}` : ""}`
                  : ytReady
                    ? "Escolha um vídeo ou um atalho abaixo"
                    : "Carregando player do YouTube…"}
              </p>
              {ytError && (
                <p className="rounded-lg bg-red-500/10 px-2 py-1.5 text-xs leading-snug text-red-300">{ytError}</p>
              )}
              <div className="flex flex-wrap gap-1.5 px-1">
                {YOUTUBE_PRESETS.map((p) => {
                  const active = ytSource.videoId === p.videoId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadYtUrl(p.url)}
                      disabled={!ytReady}
                      aria-pressed={active}
                      title={p.desc}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-40 ${active ? "bg-[rgba(43,240,154,0.18)] text-emerald-300 ring-1 ring-[rgba(43,240,154,0.4)] shadow-[0_0_16px_-4px_rgba(43,240,154,0.5)]" : "bg-white/5 text-zinc-200 hover:bg-white/10"}`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 px-1">
                <input
                  type="text"
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") loadYtUrl(ytInput); }}
                  placeholder="Cole um link do YouTube"
                  inputMode="url"
                  aria-label="Link do YouTube"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => loadYtUrl(ytInput)}
                  disabled={!ytReady}
                  className="shrink-0 rounded-lg bg-emerald-400 px-3.5 py-2 text-sm font-bold text-black transition hover:bg-emerald-300 disabled:opacity-40"
                >
                  Tocar
                </button>
              </div>
              <p className="px-1 text-[11px] leading-snug text-zinc-500">
                Música de verdade do YouTube, grátis. O vídeo fica visível enquanto o painel está aberto — fechou, a música pausa. De vez em quando o YouTube mostra um anúncio antes do vídeo — é normal, não é bug.
              </p>
            </div>
          )}

          <div className="mt-2 flex items-center gap-3 border-t border-white/5 px-1 pt-3">
            <span className="icon-chip !w-6 !h-6 !rounded-md text-xs" aria-hidden="true">♪</span>
            <span className="shrink-0 text-xs text-zinc-400">Volume</span>
            <input
              type="range" min={0} max={100} value={volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
              aria-label="Volume da música ambiente" className="music-volume flex-1"
            />
            <span className="mono w-9 shrink-0 text-right text-xs text-zinc-400">{volume}%</span>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-white/5 px-1 pt-3">
            <span className="text-sm text-zinc-200">Efeitos sonoros</span>
            <button
              type="button" role="switch" aria-checked={sfxOn} aria-label="Efeitos sonoros"
              onClick={() => sound.setSfxEnabled(!sfxOn)}
              className="switch"
            />
          </div>
          <p className="mt-1 px-1 text-[11px] leading-snug text-zinc-500">Som de venda e clique de botão — funciona mesmo com a música desligada.</p>
        </div>
      )}
    </div>
  );
}

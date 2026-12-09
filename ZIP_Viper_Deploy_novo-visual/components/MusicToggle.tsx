"use client";
import { useEffect, useRef, useState } from "react";
import { sound, TRACKS, type TrackId } from "../lib/sound";
import {
  buildEmbedUrl,
  loadSoundCloudApi,
  normalizeSoundCloudUrl,
  SOUNDCLOUD_DEFAULT_URL,
  SOUNDCLOUD_MODE_KEY,
  SOUNDCLOUD_PRESETS,
  SOUNDCLOUD_URL_KEY,
  type PlayerMode,
  type SoundCloudWidget,
} from "../lib/soundcloud";

const SC_ERROR_MSG = "Não consegui abrir esse link, confere se é público e tenta de novo.";

function readSavedMode(): PlayerMode {
  try {
    return window.localStorage.getItem(SOUNDCLOUD_MODE_KEY) === "soundcloud" ? "soundcloud" : "viper";
  } catch {
    return "viper";
  }
}

function readSavedScUrl(): string {
  try {
    const saved = window.localStorage.getItem(SOUNDCLOUD_URL_KEY);
    return normalizeSoundCloudUrl(saved ?? "") ?? SOUNDCLOUD_DEFAULT_URL;
  } catch {
    return SOUNDCLOUD_DEFAULT_URL;
  }
}

/**
 * Mini player estilo Spotify no topo do app (símbolo ♪ da TopBar), com
 * duas abas:
 * - "Trilhas Viper": as 5 trilhas geradas com Web Audio (como antes).
 * - "SoundCloud": música de verdade, grátis, pelo player oficial do
 *   SoundCloud (iframe visível + Widget API). Sem conta, sem chave de API.
 *
 * Exclusividade: tocar num modo pausa o outro. O som de venda e o clique
 * de botão continuam funcionando nos dois modos. O botão ♪ dá play/pause
 * no modo ativo. O widget do SoundCloud fica sempre visível dentro do
 * painel — quando o painel fecha, ele é pausado e desmontado.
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
  const [embedUrl, setEmbedUrl] = useState(() =>
    typeof window === "undefined"
      ? buildEmbedUrl(SOUNDCLOUD_DEFAULT_URL)
      : buildEmbedUrl(readSavedScUrl()),
  );
  const [scUrl, setScUrl] = useState(() =>
    typeof window === "undefined" ? SOUNDCLOUD_DEFAULT_URL : readSavedScUrl(),
  );
  const [scInput, setScInput] = useState("");
  const [scTitle, setScTitle] = useState("");
  const [scArtist, setScArtist] = useState("");
  const [scPlaying, setScPlaying] = useState(false);
  const [scReady, setScReady] = useState(false);
  const [scError, setScError] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const widgetRef = useRef<SoundCloudWidget | null>(null);
  const modeRef = useRef<PlayerMode>(mode);
  const scUrlRef = useRef<string>(scUrl);
  const pendingPlayRef = useRef(false);

  useEffect(() => {
    const sync = () => {
      setPlaying(sound.playing);
      setTrackId(sound.track);
      setVolume(sound.volume);
      setSfxOn(sound.sfxEnabled);
      // Se a trilha gerada começar enquanto o modo é SoundCloud, o widget
      // não pode continuar junto — pausa ele.
      if (sound.playing && modeRef.current === "soundcloud") {
        try { widgetRef.current?.pause(); } catch { /* widget fora do ar */ }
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
  }, [open ]);

  // Ciclo de vida do widget do SoundCloud: só existe com o painel aberto
  // na aba SoundCloud. Fechou o painel ou trocou de aba, pausa e desmonta.
  useEffect(() => {
    if (!open || mode !== "soundcloud") return;
    const iframe = iframeRef.current;
    if (!iframe) return;
    let cancelled = false;
    let widget: SoundCloudWidget | null = null;

    const refreshTitle = (w: SoundCloudWidget) => {
      try {
        w.getCurrentSound((s) => {
          if (s) {
            setScTitle(s.title ?? "");
            setScArtist(s.user?.username ?? "");
          }
        });
      } catch { /* ignora */ }
    };

    loadSoundCloudApi()
      .then(() => {
        if (cancelled || !iframeRef.current) return;
        const SC = window.SC;
        if (!SC?.Widget) throw new Error("API indisponível");
        const w = SC.Widget(iframeRef.current);
        widget = w;
        widgetRef.current = w;
        const Events = SC.Widget.Events ?? {};
        const ev = (name: string, fallback: string) => Events[name] ?? fallback;
        w.bind(ev("READY", "ready"), () => {
          if (cancelled) return;
          setScReady(true);
          setScError(null);
          try { w.setVolume(sound.volume); } catch { /* ignora */ }
          refreshTitle(w);
          if (pendingPlayRef.current) {
            pendingPlayRef.current = false;
            try { w.play(); } catch { /* o usuário dá play no botão */ }
          }
        });
        w.bind(ev("PLAY", "play"), () => {
          if (cancelled) return;
          setScPlaying(true);
          setScError(null);
          refreshTitle(w);
          sound.pause(); // exclusividade: SoundCloud tocando pausa a trilha Viper
        });
        w.bind(ev("PAUSE", "pause"), () => { if (!cancelled) setScPlaying(false); });
        w.bind(ev("FINISH", "finish"), () => { if (!cancelled) setScPlaying(false); });
        w.bind(ev("ERROR", "error"), () => {
          if (cancelled) return;
          setScPlaying(false);
          setScError(SC_ERROR_MSG);
        });
      })
      .catch(() => {
        if (!cancelled) setScError("Não consegui carregar o player do SoundCloud. Confere tua internet e tenta de novo.");
      });

    return () => {
      cancelled = true;
      try { widget?.pause(); } catch { /* já parado */ }
      try { widget?.unbind("ready"); } catch { /* ignora */ }
      try { widget?.unbind("play"); } catch { /* ignora */ }
      try { widget?.unbind("pause"); } catch { /* ignora */ }
      try { widget?.unbind("finish"); } catch { /* ignora */ }
      try { widget?.unbind("error"); } catch { /* ignora */ }
      widgetRef.current = null;
      setScReady(false);
      setScPlaying(false);
    };
  }, [open, mode]);

  const current = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const topPlaying = mode === "soundcloud" ? scPlaying : playing;

  function switchMode(next: PlayerMode) {
    if (next === mode) return;
    modeRef.current = next;
    setMode(next);
    try { window.localStorage.setItem(SOUNDCLOUD_MODE_KEY, next); } catch { /* ignora */ }
    if (next === "soundcloud") setEmbedUrl(buildEmbedUrl(scUrlRef.current));
  }

  function toggleOpen() {
    if (!open && modeRef.current === "soundcloud") {
      setEmbedUrl(buildEmbedUrl(scUrlRef.current));
    }
    setOpen(!open);
  }

  function toggleTop() {
    if (mode === "soundcloud") {
      if (scPlaying) {
        try { widgetRef.current?.pause(); } catch { /* ignora */ }
        return;
      }
      if (widgetRef.current && scReady) {
        try { widgetRef.current.play(); } catch { /* ignora */ }
        return;
      }
      pendingPlayRef.current = true;
      setEmbedUrl(buildEmbedUrl(scUrlRef.current));
      setOpen(true);
      return;
    }
    sound.toggle();
  }

  function pickTrack(id: TrackId) {
    try { widgetRef.current?.pause(); } catch { /* widget fora do ar */ }
    sound.setTrack(id);
    sound.play();
  }

  function changeVolume(v: number) {
    sound.setVolume(v);
    try { widgetRef.current?.setVolume(v); } catch { /* widget fora do ar */ }
  }

  /** Carrega um link/atalho no widget (com autoplay) e salva como último. */
  function loadScUrl(raw: string) {
    const url = normalizeSoundCloudUrl(raw);
    if (!url) {
      setScError("Esse link não parece ser do SoundCloud. Cola um link público, tipo soundcloud.com/artista/musica.");
      return;
    }
    setScError(null);
    scUrlRef.current = url;
    setScUrl(url);
    try { window.localStorage.setItem(SOUNDCLOUD_URL_KEY, url); } catch { /* ignora */ }
    const w = widgetRef.current;
    if (!w) return;
    try {
      w.load(url, { auto_play: true });
    } catch {
      setScError(SC_ERROR_MSG);
    }
  }

  return (
    <div ref={wrapRef} className="music-wrap relative">
      <button
        type="button"
        onClick={toggleTop}
        aria-label={
          mode === "soundcloud"
            ? scPlaying ? "Pausar SoundCloud" : "Tocar SoundCloud"
            : playing ? `Pausar trilha ${current.name}` : `Tocar trilha ${current.name}`
        }
        aria-pressed={topPlaying}
        className={`topbar-icon-btn${topPlaying ? " topbar-icon-btn-on" : ""}`}
      >
        <span aria-hidden="true" className="music-note">♪</span>
        <span className="music-label">
          {mode === "soundcloud" ? "SoundCloud" : playing ? current.name : "Música"}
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
          className="card-premium absolute right-0 top-[calc(100%+0.5rem)] z-50 max-h-[70vh] overflow-y-auto overscroll-contain p-3 shadow-[0_0_40px_-8px_rgba(43,240,154,0.45)]"
          style={{ width: "min(20rem, calc(100vw - 2rem))", animation: "modal-in .28s cubic-bezier(.22,1,.36,1) both" }}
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
              type="button" role="tab" aria-selected={mode === "soundcloud"}
              onClick={() => switchMode("soundcloud")}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${mode === "soundcloud" ? "bg-[rgba(43,240,154,0.18)] text-emerald-300" : "text-zinc-400 hover:text-white"}`}
            >
              SoundCloud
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
              <iframe
                ref={iframeRef}
                src={embedUrl}
                title="Player do SoundCloud"
                allow="autoplay"
                scrolling="no"
                frameBorder="no"
                className="h-[166px] w-full rounded-xl border border-white/10 bg-black shadow-[0_0_24px_-8px_rgba(43,240,154,0.4)]"
              />
              <div className="flex items-center gap-2 px-1">
                <button
                  type="button" onClick={() => { try { widgetRef.current?.prev(); } catch { /* ignora */ } }}
                  disabled={!scReady} aria-label="Música anterior"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/5 text-sm text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  onClick={() => { try { widgetRef.current?.toggle(); } catch { /* ignora */ } }}
                  disabled={!scReady}
                  aria-label={scPlaying ? "Pausar SoundCloud" : "Tocar SoundCloud"}
                  className="grid h-9 min-w-0 flex-1 place-items-center rounded-full bg-emerald-400 px-3 text-sm font-bold text-black transition hover:bg-emerald-300 disabled:opacity-40"
                >
                  {scPlaying ? "⏸ Pausar" : "▶ Tocar"}
                </button>
                <button
                  type="button" onClick={() => { try { widgetRef.current?.next(); } catch { /* ignora */ } }}
                  disabled={!scReady} aria-label="Próxima música"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/5 text-sm text-zinc-200 transition hover:bg-white/10 disabled:opacity-40"
                >
                  ⏭
                </button>
              </div>
              <p className="min-h-[1rem] truncate px-1 text-xs text-zinc-400" aria-live="polite">
                {scTitle
                  ? `${scTitle}${scArtist ? ` — ${scArtist}` : ""}`
                  : scReady
                    ? "Escolha uma música ou um atalho abaixo"
                    : "Carregando player do SoundCloud…"}
              </p>
              {scError && (
                <p className="rounded-lg bg-red-500/10 px-2 py-1.5 text-xs leading-snug text-red-300">{scError}</p>
              )}
              <div className="flex flex-wrap gap-1.5 px-1">
                {SOUNDCLOUD_PRESETS.map((p) => {
                  const active = scUrl === p.url;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadScUrl(p.url)}
                      disabled={!scReady}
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
                  value={scInput}
                  onChange={(e) => setScInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") loadScUrl(scInput); }}
                  placeholder="Cole um link do SoundCloud"
                  inputMode="url"
                  aria-label="Link do SoundCloud"
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => loadScUrl(scInput)}
                  disabled={!scReady}
                  className="shrink-0 rounded-lg bg-emerald-400 px-3.5 py-2 text-sm font-bold text-black transition hover:bg-emerald-300 disabled:opacity-40"
                >
                  Tocar
                </button>
              </div>
              <p className="px-1 text-[11px] leading-snug text-zinc-500">
                Música de verdade do SoundCloud, grátis. O player fica visível enquanto o painel está aberto — fechou, a música pausa.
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

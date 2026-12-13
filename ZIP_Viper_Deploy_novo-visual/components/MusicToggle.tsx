"use client";
import { useEffect, useRef, useState } from "react";
import { sound, TRACKS, type TrackId } from "../lib/sound";
import {
  loadYouTubeApi,
  parseYouTubeUrl,
  YOUTUBE_DEFAULT_URL,
  YOUTUBE_MODE_KEY,
  YOUTUBE_PLAYLIST_KEY,
  YOUTUBE_PRESETS,
  YOUTUBE_URL_KEY,
  YT_STATE,
  type PlayerMode,
  type SavedYouTubeVideo,
  type YouTubePlayer,
  type YouTubeSearchResult,
  type YouTubeSource,
} from "../lib/youtube";

const YT_ERROR_MSG = "Não consegui abrir esse link, confere se é público e tenta de novo.";
const YT_INVALID_MSG = "Esse link não parece ser do YouTube. Cola um link de vídeo ou playlist, tipo youtube.com/watch?v=...";
const YT_LOAD_MSG = "Carregando o player… vou tocar assim que ele estiver pronto.";
const PLAYLIST_MAX = 30;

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

function readSavedPlaylist(): SavedYouTubeVideo[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(YOUTUBE_PLAYLIST_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((it) => it && typeof it.raw === "string")
      .map((it) => ({
        videoId: typeof it.videoId === "string" ? it.videoId : undefined,
        listId: typeof it.listId === "string" ? it.listId : undefined,
        raw: it.raw as string,
        title: typeof it.title === "string" && it.title ? it.title : "Vídeo do YouTube",
      }))
      .slice(0, PLAYLIST_MAX);
  } catch {
    return [];
  }
}

function playlistKey(it: { videoId?: string; listId?: string; raw: string }): string {
  return it.videoId ?? it.listId ?? it.raw;
}

/**
 * Título real de um vídeo via oEmbed do YouTube (leve, sem chave nem
 * login). Só o título — oEmbed devolver 200 NÃO prova que o vídeo toca,
 * então isto nunca é usado como verificação de playability.
 */
async function fetchYtTitle(src: YouTubeSource): Promise<string | null> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(src.raw)}&format=json`);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const t = typeof data?.title === "string" ? data.title.trim() : "";
    return t || null;
  } catch {
    return null;
  }
}

/**
 * Mini player estilo Spotify no topo do app (símbolo ♪ da TopBar), com
 * duas abas:
 * - "Trilhas Viper": as 5 trilhas geradas com Web Audio (como antes).
 * - "YouTube": música de verdade, grátis, pelo player oficial do
 *   YouTube (iframe visível + IFrame Player API). Sem conta, sem Premium,
 *   sem chave de API. Tem atalhos, campo pra colar link, pesquisa
 *   (rota /api/youtube/search) e "Minha playlist" salva no celular.
 *
 * Exclusividade: tocar num modo pausa o outro. O som de venda e o clique
 * de botão continuam funcionando nos dois modos. O botão ♪ dá play/pause
 * no modo ativo. O player do YouTube, depois de criado, fica montado —
 * trocar de aba (Trilhas Viper ↔ YouTube) NÃO desmonta ele: na
 * aba Viper ele fica escondido com CSS (display:none), mas PAUSADO
 * (trocar pra aba Viper pausa o YouTube na hora; voltar pra aba YouTube
 * não retoma sozinho — aperta Tocar). Fechar o painel também NÃO
 * desmonta nem pausa: o painel só é escondido com CSS e a música
 * continua tocando; reabrir mostra o player como estava (mesmo vídeo,
 * mesma posição). De vez em quando o YouTube grátis mostra um
 * anúncio antes do vídeo — isso é o YouTube, não é bug do app.
 *
 * Volume: começa em 70% quando não há volume salvo (viper_music_volume);
 * o 0% inicial vinha do motor de som lendo a chave ausente como 0.
 *
 * O botão de tocar nunca fica morto: se o player ainda está carregando,
 * o toque é guardado como intenção (fila) e toca sozinho no onReady; se
 * o carregamento falhar, aparece "Tentar de novo" e qualquer toque num
 * atalho/link tenta carregar o player outra vez.
 */
export default function MusicToggle() {
  const [playing, setPlaying] = useState(false);
  const [trackId, setTrackId] = useState<TrackId>("veneno");
  const [volume, setVolume] = useState(70);
  const [sfxOn, setSfxOn] = useState(true);
  const [open, setOpen] = useState(false);
  // O painel só entra no DOM na primeira abertura, mas depois disso
  // NUNCA sai: fechar só esconde com CSS (visibility/opacity), senão o
  // iframe do YouTube desmonta e a música para. Quem abre o painel
  // (toggleOpen/toggleTop) marca isto junto com setOpen(true).
  const [panelMounted, setPanelMounted] = useState(false);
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
  // Fila de intenção: fonte pedida enquanto o player ainda carrega.
  const [ytPending, setYtPending] = useState<YouTubeSource | null>(null);
  // Contador de tentativas — subir ele recria o player do zero.
  const [ytRetry, setYtRetry] = useState(0);
  // Item 6: o player do YouTube, uma vez criado, fica montado —
  // trocar de aba ou fechar o painel só o esconde com CSS, não
  // desmonta. Começa true só quando a aba salva já é a do YouTube
  // (nesse caso ele é criado na primeira abertura do painel).
  const [ytMounted, setYtMounted] = useState(() =>
    typeof window === "undefined" ? false : readSavedMode() === "youtube",
  );
  // Pesquisa do YouTube (campo separado do colar link).
  const [ytSearch, setYtSearch] = useState("");
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytSearchError, setYtSearchError] = useState<string | null>(null);
  const [ytSearched, setYtSearched] = useState(false);
  // "Minha playlist" — só localStorage, sem backend.
  const [ytPlaylist, setYtPlaylist] = useState<SavedYouTubeVideo[]>(() =>
    typeof window === "undefined" ? [] : readSavedPlaylist(),
  );
  const [ytPlaylistMsg, setYtPlaylistMsg] = useState<string | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const modeRef = useRef<PlayerMode>(mode);
  const ytSourceRef = useRef<YouTubeSource>(ytSource);
  const pendingPlayRef = useRef(false);
  const pendingSourceRef = useRef<YouTubeSource | null>(null);
  const ytPlaylistRef = useRef<SavedYouTubeVideo[]>([]);

  useEffect(() => {
    const sync = () => {
      sound.ensurePrefs();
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
    sound.ensurePrefs();
    sync();
    const unsub = sound.subscribe(sync);
    // Só retoma a trilha Viper no primeiro gesto quando o modo salvo é
    // Viper: no modo YouTube, o gesto não pode auto-iniciar trilha gerada.
    if (readSavedMode() === "viper") sound.resumeOnFirstGesture();
    sound.installClickSound();
    return unsub;
  }, []);

  // "Minha playlist" persiste sozinha no localStorage a cada mudança.
  useEffect(() => {
    ytPlaylistRef.current = ytPlaylist;
    try { window.localStorage.setItem(YOUTUBE_PLAYLIST_KEY, JSON.stringify(ytPlaylist)); } catch { /* ignora */ }
  }, [ytPlaylist]);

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

  // Item 6: marca o player como montado ao entrar na aba YouTube.
  useEffect(() => {
    if (mode === "youtube") setYtMounted(true);
  }, [mode]);

  // Fechar/reabrir o painel NÃO mexe em ytMounted: o player nunca
  // desmonta, então reabrir com a aba YouTube ativa mostra o mesmo
  // player tocando (o achado 8 da auditoria — "Tocar" enfileirando pra
  // sempre ao reabrir — era consequência do desmontar-ao-fechar; sem
  // desmontar, não há o que remontar). A primeira criação é disparada
  // por panelMounted (primeira abertura) ou pela entrada na aba
  // YouTube (ytMounted), o que vier depois.

  // Ciclo de vida do player do YouTube: criado depois da primeira
  // abertura do painel e da primeira visita à aba YouTube, e daí em
  // diante fica montado — fechar o painel ou trocar de aba NÃO
  // desmonta (o painel/host só são escondidos com CSS). Trocar pra
  // aba Viper pausa o YouTube (exclusividade mútua, achado 9). O
  // cleanup (pause + destroy) só roda no "Tentar de novo" (ytRetry)
  // ou quando o MusicToggle sai da tela de vez.
  useEffect(() => {
    if (!panelMounted || !ytMounted) return;
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let player: YouTubePlayer | null = null;
    let el: HTMLDivElement | null = null;

    const refreshTitle = (p: YouTubePlayer) => {
      try {
        const d = p.getVideoData();
        if (d?.title) {
          const title = d.title;
          setYtTitle(title);
          setYtAuthor(d.author ?? "");
          // Se o vídeo que começou é um salvo, completa o título dele.
          const key = playlistKey(ytSourceRef.current);
          setYtPlaylist((prev) => {
            const idx = prev.findIndex((it) => playlistKey(it) === key);
            if (idx < 0 || prev[idx].title === title) return prev;
            const next = [...prev];
            next[idx] = { ...next[idx], title };
            return next;
          });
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
              // Intenção guardada enquanto carregava: toca ela agora.
              const pending = pendingSourceRef.current;
              if (pending) {
                pendingSourceRef.current = null;
                pendingPlayRef.current = false;
                setYtPending(null);
                try { doLoad(e.target, pending); } catch { /* erro vira onError */ }
              } else if (pendingPlayRef.current) {
                pendingPlayRef.current = false;
                try { e.target.playVideo(); } catch { /* o usuário dá play no botão */ }
              }
              refreshTitle(e.target);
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
              pendingSourceRef.current = null;
              pendingPlayRef.current = false;
              setYtReady(false);
              setYtPending(null);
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
  }, [panelMounted, ytMounted, ytRetry]);

  const current = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const topPlaying = mode === "youtube" ? ytPlaying : playing;
  const currentSaved = ytPlaylist.some((it) => playlistKey(it) === playlistKey(ytSource));

  function switchMode(next: PlayerMode) {
    if (next === mode) return;
    // Exclusividade mútua (achado 9 da auditoria): trocar pra aba Viper
    // pausa o YouTube na hora — antes ele continuava tocando e, ao
    // apertar o ♪, a trilha Viper começava por cima dele. O sentido
    // inverso já existe: o onStateChange do player pausa a trilha Viper
    // quando o YouTube começa a tocar.
    if (next === "viper") {
      try { playerRef.current?.pauseVideo(); } catch { /* player fora do ar */ }
    }
    modeRef.current = next;
    setMode(next);
    try { window.localStorage.setItem(YOUTUBE_MODE_KEY, next); } catch { /* ignora */ }
  }

  function toggleOpen() {
    // Primeira abertura monta o painel (e o player, se a aba salva é
    // YouTube); fechar depois só esconde — nunca desmonta.
    if (!open) setPanelMounted(true);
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
      setYtPending(ytSourceRef.current);
      setPanelMounted(true);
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

  /** Valida um link colado e mostra o erro no painel se for inválido. */
  function parseYtInput(raw: string): YouTubeSource | null {
    const src = parseYouTubeUrl(raw);
    if (!src) setYtError(YT_INVALID_MSG);
    return src;
  }

  /** Tenta carregar o player do zero (botão "Tentar de novo"). */
  function retryYtPlayer() {
    setYtError(null);
    setYtReady(false);
    setYtRetry((n) => n + 1);
  }

  /**
   * Carrega um link/atalho/resultado/salvo no player (com autoplay) e
   * salva como último. Se o player ainda não está pronto, GUARDA a
   * intenção numa fila e toca sozinho no onReady — o botão nunca parece
   * morto. Se o carregamento tinha falhado, tenta o player de novo.
   */
  function loadYtUrl(raw: string) {
    const src = parseYtInput(raw);
    if (!src) return;
    setYtError(null);
    ytSourceRef.current = src;
    setYtSource(src);
    try { window.localStorage.setItem(YOUTUBE_URL_KEY, src.raw); } catch { /* ignora */ }
    const p = playerRef.current;
    if (!p || !ytReady) {
      pendingSourceRef.current = src;
      pendingPlayRef.current = true;
      setYtPending(src);
      if (ytError) retryYtPlayer();
      return;
    }
    pendingSourceRef.current = null;
    setYtPending(null);
    try {
      doLoad(p, src);
    } catch {
      setYtError(YT_ERROR_MSG);
    }
  }

  /** Salva um vídeo na "Minha playlist" (sem duplicar). */
  async function saveYtToPlaylist(src: YouTubeSource, title?: string) {
    const key = playlistKey(src);
    if (ytPlaylistRef.current.some((it) => playlistKey(it) === key)) {
      setYtPlaylistMsg("Já tá na tua playlist.");
      return;
    }
    // Título real na hora de salvar (oEmbed, leve e sem chave): sem isto,
    // um link colado ficava "Vídeo do YouTube" até ser tocado. Cai para
    // o genérico em qualquer falha — nunca bloqueia o save.
    let finalTitle = (title ?? "").trim();
    if (!finalTitle) finalTitle = (await fetchYtTitle(src)) ?? "";
    const item: SavedYouTubeVideo = {
      videoId: src.videoId,
      listId: src.listId,
      raw: src.raw,
      title: finalTitle || "Vídeo do YouTube",
    };
    setYtPlaylist((prev) => prev.some((it) => playlistKey(it) === key) ? prev : [item, ...prev].slice(0, PLAYLIST_MAX));
    setYtPlaylistMsg("Salvo na tua playlist ✓");
  }

  function removeYtFromPlaylist(key: string) {
    setYtPlaylist((prev) => prev.filter((it) => playlistKey(it) !== key));
    setYtPlaylistMsg(null);
  }

  /** Pesquisa na rota /api/youtube/search e mostra os resultados. */
  async function runYtSearch(q: string) {
    const query = (q ?? "").trim();
    if (query.length < 2) {
      setYtSearchError("Digite pelo menos 2 letras pra pesquisar.");
      return;
    }
    setYtSearching(true);
    setYtSearchError(null);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(query)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data?.error === "string" && data.error ? data.error : "Falha na pesquisa");
      setYtResults(Array.isArray(data?.results) ? data.results : []);
      setYtSearched(true);
    } catch (e) {
      setYtSearchError(e instanceof Error && e.message ? e.message : "Não consegui pesquisar agora. Tenta de novo.");
    } finally {
      setYtSearching(false);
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

      {/* Depois da primeira abertura o painel fica montado pra sempre:
          fechar só esconde com CSS inline (visibility/opacity +
          pointer-events none — estilo inline vence as classes sem
          camada .music-panel/.card-premium do globals.css, e o
          posicionamento absoluto/fixed delas não muda). Desmontar aqui
          destruía o iframe do YouTube e parava a música. O iframe
          mantém o tamanho escondido, então reabrir não redimensiona
          nem reinicia o player. */}
      {panelMounted && (
        <div
          role="dialog"
          aria-label="Trilhas sonoras"
          className="card-premium music-panel z-50 max-h-[70vh] overflow-y-auto overscroll-contain p-3 !shadow-[0_0_40px_-8px_rgba(43,240,154,0.45)]"
          style={
            !open
              ? { visibility: "hidden", opacity: 0, pointerEvents: "none" }
              : typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches
                ? { animation: "modal-in .28s cubic-bezier(.22,1,.36,1) both" }
                : undefined
          }
        >
          <div className="h-[2px] bg-gradient-to-r from-emerald-400/70 via-emerald-400/25 to-transparent rounded-full mb-2" aria-hidden="true" />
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

          {/* Item 6: o host do player fica FORA do condicional de aba e
              montado depois da primeira visita à aba YouTube — fechar
              o painel só esconde o painel inteiro com CSS, o iframe
              continua tocando. Na aba Viper ele só é escondido com
              display:none — o iframe não é desmontado, mas o YouTube é
              pausado ao trocar pra essa aba (exclusividade mútua). */}
          {ytMounted && (
            <div
              ref={hostRef}
              aria-label="Player do YouTube"
              className="aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black shadow-[0_0_24px_-8px_rgba(43,240,154,0.4)]"
              style={mode === "youtube" ? undefined : { display: "none" }}
            />
          )}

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
                  onClick={() => {
                    try {
                      if (ytPlaying) { playerRef.current?.pauseVideo(); return; }
                      if (playerRef.current && ytReady) { playerRef.current.playVideo(); return; }
                      // Player ainda carregando: guarda a intenção de tocar
                      // e o vídeo começa sozinho quando ele ficar pronto.
                      pendingPlayRef.current = true;
                      setYtPending(ytSourceRef.current);
                    } catch { /* ignora */ }
                  }}
                  aria-label={ytPlaying ? "Pausar YouTube" : "Tocar YouTube"}
                  className="grid h-9 min-w-0 flex-1 place-items-center rounded-full bg-emerald-400 px-3 text-sm font-bold text-black transition hover:bg-emerald-300"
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
              <div className="flex items-center gap-2 px-1">
                <p className="min-h-[1rem] min-w-0 flex-1 truncate text-xs text-zinc-400" aria-live="polite">
                  {ytTitle
                    ? `${ytTitle}${ytAuthor ? ` — ${ytAuthor}` : ""}`
                    : ytReady
                      ? "Escolha um vídeo ou um atalho abaixo"
                      : "Carregando player do YouTube…"}
                </p>
                <button
                  type="button"
                  onClick={() => saveYtToPlaylist(ytSource, ytTitle)}
                  disabled={currentSaved}
                  aria-label="Salvar o vídeo atual na Minha playlist"
                  className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-bold text-emerald-300 transition hover:bg-white/10 disabled:opacity-50"
                >
                  {currentSaved ? "✓ Salvo" : "+ Salvar"}
                </button>
              </div>
              {ytPending && !ytReady && (
                <p className="rounded-lg bg-[rgba(43,240,154,0.10)] px-2 py-1.5 text-xs leading-snug text-emerald-300">{YT_LOAD_MSG}</p>
              )}
              {ytError && (
                <div className="flex items-start gap-2 rounded-lg bg-red-500/10 px-2 py-1.5">
                  <p className="min-w-0 flex-1 text-xs leading-snug text-red-300">{ytError}</p>
                  <button
                    type="button"
                    onClick={retryYtPlayer}
                    className="shrink-0 rounded-md bg-white/10 px-2 py-1 text-xs font-bold text-white transition hover:bg-white/20"
                  >
                    Tentar de novo
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 px-1">
                {YOUTUBE_PRESETS.map((p) => {
                  const active = ytSource.videoId === p.videoId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => loadYtUrl(p.url)}
                      aria-pressed={active}
                      title={p.desc}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${active ? "bg-[rgba(43,240,154,0.18)] text-emerald-300 ring-1 ring-[rgba(43,240,154,0.4)] shadow-[0_0_16px_-4px_rgba(43,240,154,0.5)]" : "bg-white/5 text-zinc-200 hover:bg-white/10"}`}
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
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 !px-2.5 !py-2 !mt-0 text-sm text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={() => loadYtUrl(ytInput)}
                  className="shrink-0 rounded-lg bg-emerald-400 px-3.5 py-2 text-sm font-bold text-black transition hover:bg-emerald-300"
                >
                  Tocar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const src = parseYtInput(ytInput);
                    if (src) saveYtToPlaylist(src);
                  }}
                  aria-label="Salvar o link colado na Minha playlist"
                  className="shrink-0 rounded-lg bg-white/10 px-3 py-2 text-sm font-bold text-white transition hover:bg-white/20"
                >
                  Salvar
                </button>
              </div>

              <div className="px-1 pt-1">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Minha playlist</p>
                {ytPlaylist.length === 0 ? (
                  <p className="text-xs leading-snug text-zinc-500">Nada salvo ainda — cola um link e aperta "Salvar", ou salva o vídeo que tá tocando no "+ Salvar".</p>
                ) : (
                  <ul className="space-y-1">
                    {ytPlaylist.map((it) => {
                      const key = playlistKey(it);
                      const active = playlistKey(ytSource) === key;
                      return (
                        <li key={key} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${active ? "bg-[rgba(43,240,154,0.10)]" : "hover:bg-white/5"}`}>
                          <button
                            type="button"
                            onClick={() => loadYtUrl(it.raw)}
                            title={it.title}
                            className="min-w-0 flex-1 truncate text-left text-xs font-bold text-white"
                          >
                            {active && ytPlaying ? "▶ " : "♪ "}{it.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => removeYtFromPlaylist(key)}
                            aria-label={`Remover ${it.title} da playlist`}
                            className="shrink-0 rounded-md px-1.5 py-0.5 text-xs text-zinc-500 transition hover:bg-white/10 hover:text-white"
                          >
                            ✕
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {ytPlaylistMsg && (
                  <p className="mt-1 text-xs text-emerald-300">{ytPlaylistMsg}</p>
                )}
              </div>

              <div className="space-y-1.5 px-1 pt-1">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={ytSearch}
                    onChange={(e) => setYtSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") runYtSearch(ytSearch); }}
                    placeholder="Pesquisar música no YouTube..."
                    aria-label="Pesquisar música no YouTube"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 !px-2.5 !py-2 !mt-0 text-sm text-white placeholder:text-zinc-500"
                  />
                  <button
                    type="button"
                    onClick={() => runYtSearch(ytSearch)}
                    disabled={ytSearching}
                    className="shrink-0 rounded-lg bg-white/10 px-3.5 py-2 text-sm font-bold text-white transition hover:bg-white/20 disabled:opacity-40"
                  >
                    {ytSearching ? "…" : "Buscar"}
                  </button>
                </div>
                {ytSearching && (
                  <p className="text-xs text-zinc-400">Pesquisando…</p>
                )}
                {ytSearchError && (
                  <div className="flex items-start gap-2 rounded-lg bg-red-500/10 px-2 py-1.5">
                    <p className="min-w-0 flex-1 text-xs leading-snug text-red-300">{ytSearchError}</p>
                    <button
                      type="button"
                      onClick={() => runYtSearch(ytSearch)}
                      className="shrink-0 rounded-md bg-white/10 px-2 py-1 text-xs font-bold text-white transition hover:bg-white/20"
                    >
                      Tentar de novo
                    </button>
                  </div>
                )}
                {!ytSearching && !ytSearchError && ytSearched && ytResults.length === 0 && (
                  <p className="text-xs text-zinc-400">Nenhum vídeo encontrado pra essa pesquisa.</p>
                )}
                {ytResults.length > 0 && (
                  <ul className="space-y-1">
                    {ytResults.map((r) => (
                      <li key={r.videoId}>
                        <button
                          type="button"
                          onClick={() => loadYtUrl(`https://www.youtube.com/watch?v=${r.videoId}`)}
                          title={`${r.title} — ${r.channel}`}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/5"
                        >
                          {r.thumbnail ? (
                            <img src={r.thumbnail} alt="" loading="lazy" className="h-10 w-[72px] shrink-0 rounded-md object-cover" />
                          ) : (
                            <span className="grid h-10 w-[72px] shrink-0 place-items-center rounded-md bg-white/5 text-sm text-zinc-400" aria-hidden="true">▶</span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold text-white">{r.title}</span>
                            <span className="block truncate text-[11px] text-zinc-500">{r.channel}{r.duration ? ` · ${r.duration}` : ""}</span>
                          </span>
                          <span className="shrink-0 text-sm text-emerald-300" aria-hidden="true">▶</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="px-1 text-[11px] leading-snug text-zinc-500">
                Música de verdade do YouTube, grátis. O vídeo fica visível na aba YouTube enquanto o painel está aberto — trocar pra aba Trilhas Viper pausa o YouTube, mas fechar o painel não para a música: ela continua tocando (pausa no botão ♪ lá em cima). De vez em quando o YouTube mostra um anúncio antes do vídeo — é normal, não é bug.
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

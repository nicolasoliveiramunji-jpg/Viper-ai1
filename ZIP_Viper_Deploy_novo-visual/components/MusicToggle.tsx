"use client";
import { useEffect, useRef, useState } from "react";
import { sound, TRACKS, type TrackId } from "../lib/sound";

/**
 * Mini player estilo Spotify no topo do app (símbolo ♪ da TopBar):
 * - O botão ♪ dá play/pause na trilha atual.
 * - A setinha abre um painel com as 5 trilhas, volume e efeitos sonoros.
 * - Instala o som de clique global e o retomar-da-música no primeiro gesto.
 */
export default function MusicToggle() {
  const [playing, setPlaying] = useState(false);
  const [trackId, setTrackId] = useState<TrackId>("veneno");
  const [volume, setVolume] = useState(40);
  const [sfxOn, setSfxOn] = useState(true);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      setPlaying(sound.playing);
      setTrackId(sound.track);
      setVolume(sound.volume);
      setSfxOn(sound.sfxEnabled);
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

  const current = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];

  function pickTrack(id: TrackId) {
    sound.setTrack(id);
    sound.play();
  }

  return (
    <div ref={wrapRef} className="music-wrap relative">
      <button
        type="button"
        onClick={() => sound.toggle()}
        aria-label={playing ? `Pausar trilha ${current.name}` : `Tocar trilha ${current.name}`}
        aria-pressed={playing}
        className={`topbar-icon-btn${playing ? " topbar-icon-btn-on" : ""}`}
      >
        <span aria-hidden="true" className="music-note">♪</span>
        <span className="music-label">{playing ? current.name : "Música"}</span>
      </button>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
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
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#050807] p-3 shadow-[0_0_40px_-8px_rgba(43,240,154,0.45)]"
          style={{ width: "min(20rem, calc(100vw - 2rem))" }}
        >
          <div className="mb-1 flex items-center justify-between px-1">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-500">Trilhas sonoras</span>
            <button type="button" aria-label="Fechar" onClick={() => setOpen(false)} className="text-zinc-400 hover:text-white">✕</button>
          </div>

          <div className="space-y-1">
            {TRACKS.map((t) => {
              const active = t.id === trackId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => pickTrack(t.id)}
                  aria-current={active}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-[rgba(43,240,154,0.12)] ring-1 ring-[rgba(43,240,154,0.4)]" : "hover:bg-white/5"}`}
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
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
                      {playing ? "Tocando" : "Selecionada"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center gap-3 border-t border-white/5 px-1 pt-3">
            <span className="shrink-0 text-xs text-zinc-400">Volume</span>
            <input
              type="range" min={0} max={100} value={volume}
              onChange={(e) => sound.setVolume(Number(e.target.value))}
              aria-label="Volume da música ambiente" className="music-volume"
            />
            <span className="w-9 shrink-0 text-right text-xs text-zinc-400">{volume}%</span>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-white/5 px-1 pt-3">
            <span className="text-sm text-zinc-200">Efeitos sonoros</span>
            <button
              type="button" role="switch" aria-checked={sfxOn} aria-label="Efeitos sonoros"
              onClick={() => sound.setSfxEnabled(!sfxOn)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${sfxOn ? "bg-emerald-400" : "bg-white/15"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${sfxOn ? "left-[1.375rem]" : "left-0.5"}`} />
            </button>
          </div>
          <p className="mt-1 px-1 text-[11px] leading-snug text-zinc-500">Som de venda e clique de botão — funciona mesmo com a música desligada.</p>
        </div>
      )}
    </div>
  );
}

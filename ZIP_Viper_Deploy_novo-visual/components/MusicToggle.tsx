"use client";
import { useEffect, useRef, useState } from "react";

const ENABLED_KEY = "viper_music_enabled";
const VOLUME_KEY = "viper_music_volume";

/**
 * Música ambiente gerada no navegador com a Web Audio API (pad suave, sem
 * nenhum arquivo de áudio e sem música com direitos autorais).
 * Nunca toca sozinha: só começa quando o usuário toca no botão. A preferência
 * (ligado/desligado e volume) fica salva em localStorage; se estava ligada,
 * ela retoma no primeiro toque do usuário em qualquer lugar da página.
 */
export default function MusicToggle() {
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(40);
  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const nodesRef = useRef<OscillatorNode[]>([]);

  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(VOLUME_KEY));
      if (!Number.isNaN(v) && v >= 0 && v <= 100) setVolume(v);
    } catch {}
    // Preferência lembrada: retoma no primeiro gesto do usuário (o navegador
    // não permite áudio antes de um gesto).
    let resumed = false;
    function resumeOnGesture() {
      if (resumed) return;
      resumed = true;
      try {
        if (localStorage.getItem(ENABLED_KEY) === "1") start();
      } catch {}
      window.removeEventListener("pointerdown", resumeOnGesture);
      window.removeEventListener("keydown", resumeOnGesture);
    }
    window.addEventListener("pointerdown", resumeOnGesture);
    window.addEventListener("keydown", resumeOnGesture);
    return () => {
      window.removeEventListener("pointerdown", resumeOnGesture);
      window.removeEventListener("keydown", resumeOnGesture);
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function buildAudio() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 750;
    filter.connect(master);
    master.connect(ctx.destination);
    // Pad suave: fundamentais graves + quintas, com LFO lento no filtro.
    const tones: [number, OscillatorType, number][] = [
      [55, "sine", 0.5], [110, "sine", 0.28], [164.81, "sine", 0.16],
      [220, "triangle", 0.08], [329.63, "sine", 0.05],
    ];
    const oscs = tones.map(([freq, type, level]) => {
      const osc = ctx.createOscillator();
      osc.type = type; osc.frequency.value = freq;
      const g = ctx.createGain(); g.gain.value = level;
      osc.connect(g); g.connect(filter); osc.start();
      return osc;
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 220;
    lfo.connect(lfoGain); lfoGain.connect(filter.frequency); lfo.start();
    oscs.push(lfo);
    ctxRef.current = ctx; masterRef.current = master; nodesRef.current = oscs;
  }

  function start() {
    try {
      if (!ctxRef.current) buildAudio();
      const ctx = ctxRef.current!;
      void ctx.resume();
      const target = (volume / 100) * 0.5;
      masterRef.current?.gain.setTargetAtTime(target, ctx.currentTime, 0.8);
      setPlaying(true);
      try { localStorage.setItem(ENABLED_KEY, "1"); } catch {}
    } catch {}
  }
  function stopAudio() {
    const ctx = ctxRef.current;
    if (!ctx) return;
    try {
      masterRef.current?.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      const oscs = nodesRef.current;
      window.setTimeout(() => {
        oscs.forEach((o) => { try { o.stop(); } catch {} });
        void ctx.close().catch(() => {});
      }, 400);
    } catch {}
    ctxRef.current = null; masterRef.current = null; nodesRef.current = [];
  }
  function toggle() {
    if (playing) {
      stopAudio(); setPlaying(false);
      try { localStorage.setItem(ENABLED_KEY, "0"); } catch {}
    } else {
      start();
    }
  }
  function changeVolume(v: number) {
    setVolume(v);
    try { localStorage.setItem(VOLUME_KEY, String(v)); } catch {}
    const ctx = ctxRef.current;
    if (ctx && masterRef.current) masterRef.current.gain.setTargetAtTime((v / 100) * 0.5, ctx.currentTime, 0.1);
  }

  return (
    <div className="music-wrap">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pausar música ambiente" : "Tocar música ambiente"}
        aria-pressed={playing}
        className={`topbar-icon-btn${playing ? " topbar-icon-btn-on" : ""}`}
      >
        <span aria-hidden="true" className="music-note">♪</span>
        <span className="music-label">{playing ? "Tocando" : "Música"}</span>
      </button>
      {playing && (
        <input
          type="range" min={0} max={100} value={volume}
          onChange={(e) => changeVolume(Number(e.target.value))}
          aria-label="Volume da música ambiente" className="music-volume"
        />
      )}
    </div>
  );
}

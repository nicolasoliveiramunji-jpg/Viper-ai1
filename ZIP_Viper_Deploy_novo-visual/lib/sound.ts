// lib/sound.ts
/**
 * Motor de som da AURORA AI — trilhas e efeitos 100% sintetizados com a
 * Web Audio API. Nenhum arquivo de áudio, nenhuma URL externa, nenhuma
 * música com direitos autorais: tudo é gerado no navegador.
 *
 * - 5 trilhas ambientes (Veneno, Foco, Lo-Fi, Épico, Caça), cada uma com
 *   timbre, andamento e ritmo próprios.
 * - SFX: som de venda registrada e clique de botão, independentes da
 *   música (tocam mesmo com a música desligada, se os efeitos estiverem on).
 * - Preferências salvas em localStorage: viper_music_enabled,
 *   viper_music_volume, viper_music_track, viper_sfx_enabled.
 * - O áudio só começa depois de um gesto do usuário (regra do navegador);
 *   se a música estava ligada, ela retoma no primeiro toque/tecla.
 */

export type TrackId = "veneno" | "foco" | "lofi" | "epico" | "caca";

export interface TrackMeta {
  id: TrackId;
  name: string;
  mood: string;
}

export const TRACKS: TrackMeta[] = [
  { id: "veneno", name: "Veneno", mood: "Drone escuro · o som clássico da Aurora" },
  { id: "foco", name: "Foco", mood: "Arpejo calmo · pra trabalhar sem pressa" },
  { id: "lofi", name: "Lo-Fi", mood: "Chill e mellow · acordes suaves com balanço" },
  { id: "epico", name: "Épico", mood: "Brilhante e pra cima · energia total" },
  { id: "caca", name: "Caça", mood: "Tenso e pulsante · ritmo de prospecção" },
];

const ENABLED_KEY = "viper_music_enabled";
const VOLUME_KEY = "viper_music_volume";
const TRACK_KEY = "viper_music_track";
const SFX_KEY = "viper_sfx_enabled";

interface TrackDef {
  /** 0 = pad contínuo, sem sequenciador. */
  bpm: number;
  /** Fração do passo aplicada aos 16avos ímpares (swing). */
  swing?: number;
  start?: () => void;
  step?: (step: number, time: number) => void;
}

interface ToneOpts {
  freq: number;
  time: number;
  dur: number;
  type?: OscillatorType;
  level?: number;
  attack?: number;
  release?: number;
  /** Desliza o pitch até este valor (ex.: bumbo). */
  slideTo?: number;
  filterFreq?: number;
  dest?: AudioNode;
  set?: Set<AudioScheduledSourceNode>;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private trackBus: GainNode | null = null;
  private nodes = new Set<AudioScheduledSourceNode>();
  private sfxNodes = new Set<AudioScheduledSourceNode>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private nextTime = 0;
  private step = 0;
  private stepDur = 0.25;
  private listeners = new Set<() => void>();

  private _playing = false;
  private _track: TrackId = "veneno";
  private _volume = 70;
  private _sfxOn = true;
  private _enabledPref = false;
  private prefsLoaded = false;
  private gestureHooked = false;
  private clickHooked = false;

  get playing() { return this._playing; }
  get track(): TrackId { this.loadPrefs(); return this._track; }
  get volume() { this.loadPrefs(); return this._volume; }
  get sfxEnabled() { this.loadPrefs(); return this._sfxOn; }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
  private emit() { this.listeners.forEach((fn) => fn()); }

  // ---------------------------------------------------------------- prefs
  /** Carrega as prefs salvas (sem efeito se já carregadas). Público para
   * a UI sincronizar volume/trilha/SFX no mount, antes de qualquer play. */
  ensurePrefs() { this.loadPrefs(); }
  private loadPrefs() {
    if (this.prefsLoaded || typeof window === "undefined") return;
    this.prefsLoaded = true;
    try {
      // Item 5: Number(null) === 0, então ler a chave ausente sem
      // checar antes zerava o volume no primeiro uso. Só aplica o
      // valor salvo quando a chave existe; sem nada salvo, fica o
      // padrão de 70% (o _volume inicial).
      const rawVolume = window.localStorage.getItem(VOLUME_KEY);
      if (rawVolume !== null && rawVolume !== "") {
        const v = Number(rawVolume);
        if (!Number.isNaN(v) && v >= 0 && v <= 100) this._volume = v;
      }
      const tr = window.localStorage.getItem(TRACK_KEY) as TrackId | null;
      if (tr && TRACKS.some((t) => t.id === tr)) this._track = tr;
      if (window.localStorage.getItem(SFX_KEY) === "0") this._sfxOn = false;
      this._enabledPref = window.localStorage.getItem(ENABLED_KEY) === "1";
    } catch { /* armazenamento indisponível: usa os padrões */ }
  }
  private savePref(key: string, value: string) {
    try { window.localStorage.setItem(key, value); } catch { /* ignora */ }
  }

  // ------------------------------------------------------------- contexto
  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 1;
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(ctx.destination);
      // Buffer de ruído branco (1s) para chimbal/caixa.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    return this.ctx;
  }

  // ------------------------------------------------------- síntese básica
  private tone(o: ToneOpts) {
    const ctx = this.ctx;
    if (!ctx) return;
    const dest = o.dest ?? this.trackBus ?? undefined;
    if (!dest) return;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(o.freq, o.time);
    if (o.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), o.time + Math.min(o.dur, 0.15));
    }
    const g = ctx.createGain();
    const level = o.level ?? 0.12;
    const attack = o.attack ?? 0.01;
    const release = o.release ?? 0.12;
    g.gain.setValueAtTime(0.0001, o.time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), o.time + attack);
    g.gain.setValueAtTime(level, Math.max(o.time + attack, o.time + o.dur - release));
    g.gain.exponentialRampToValueAtTime(0.0001, o.time + o.dur);
    osc.connect(g);
    if (o.filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = o.filterFreq;
      g.connect(f);
      f.connect(dest);
    } else {
      g.connect(dest);
    }
    osc.start(o.time);
    osc.stop(o.time + o.dur + 0.05);
    const set = o.set ?? this.nodes;
    set.add(osc);
    osc.onended = () => { set.delete(osc); };
  }

  private sfxTone(o: ToneOpts) {
    if (!this.sfxBus) return;
    this.tone({ ...o, dest: this.sfxBus, set: this.sfxNodes });
  }

  private kick(time: number, level = 0.4) {
    this.tone({ freq: 150, slideTo: 42, time, dur: 0.14, type: "sine", level, attack: 0.004, release: 0.1 });
  }

  private hat(time: number, level = 0.03, dur = 0.045) {
    const ctx = this.ctx;
    if (!ctx || !this.trackBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.trackBus);
    src.start(time);
    src.stop(time + dur + 0.02);
    this.nodes.add(src);
    src.onended = () => { this.nodes.delete(src); };
  }

  private snare(time: number, level = 0.05) {
    const ctx = this.ctx;
    if (!ctx || !this.trackBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1800;
    f.Q.value = 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    src.connect(f);
    f.connect(g);
    g.connect(this.trackBus);
    src.start(time);
    src.stop(time + 0.14);
    this.nodes.add(src);
    src.onended = () => { this.nodes.delete(src); };
  }

  // ------------------------------------------------------------- trilhas
  private defs: Record<TrackId, TrackDef> = {
    // 1. Veneno — o pad escuro atual, exatamente como era.
    veneno: {
      bpm: 0,
      start: () => {
        const ctx = this.ctx;
        if (!ctx || !this.trackBus) return;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 750;
        filter.connect(this.trackBus);
        const tones: [number, OscillatorType, number][] = [
          [55, "sine", 0.5], [110, "sine", 0.28], [164.81, "sine", 0.16],
          [220, "triangle", 0.08], [329.63, "sine", 0.05],
        ];
        for (const [freq, type, level] of tones) {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.value = freq;
          const g = ctx.createGain();
          g.gain.value = level;
          osc.connect(g);
          g.connect(filter);
          osc.start();
          this.nodes.add(osc);
        }
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 0.07;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 220;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.nodes.add(lfo);
      },
    },
    // 2. Foco — arpejo calmo e lento em Lá menor (66 BPM).
    foco: {
      bpm: 66,
      step: (step, t) => {
        const ARP = [220, 329.63, 261.63, 246.94, 220, 196, 329.63, 261.63, 220, 329.63, 392, 329.63, 261.63, 246.94, 220, 196];
        const sd = this.stepDur;
        const s16 = step % 16;
        this.tone({ freq: ARP[s16], time: t, dur: sd * 2.4, type: "sine", level: 0.1, attack: 0.09, release: 0.4, filterFreq: 1200 });
        if (s16 === 0) {
          this.tone({ freq: 110, time: t, dur: sd * 16, type: "sine", level: 0.05, attack: 0.6, release: 1.2 });
        }
        if (s16 === 8) {
          this.tone({ freq: 164.81, time: t, dur: sd * 8, type: "sine", level: 0.04, attack: 0.5, release: 1 });
        }
      },
    },
    // 3. Lo-Fi — acordes suaves Am7–Fmaj7–Cmaj7–G6, baixo manso e batida
    // com swing (72 BPM). Tudo baixinho, clima chill.
    lofi: {
      bpm: 72,
      swing: 0.14,
      step: (step, t) => {
        const CHORDS: number[][] = [
          [110, 261.63, 329.63, 196],      // Am7
          [87.31, 220, 261.63, 329.63],   // Fmaj7
          [130.81, 246.94, 293.66, 329.63], // Cmaj7
          [98, 246.94, 293.66, 329.63],   // G6
        ];
        const sd = this.stepDur;
        const bar = Math.floor(step / 16) % 4;
        const chord = CHORDS[bar];
        const s16 = step % 16;
        if (s16 === 0) {
          for (const f of chord) {
            this.tone({ freq: f, time: t, dur: sd * 15, type: "triangle", level: 0.045, attack: 0.4, release: 1.5, filterFreq: 900 });
          }
        }
        if (s16 === 0 || s16 === 8) {
          this.tone({ freq: chord[0], time: t, dur: sd * 3, type: "sine", level: 0.16, attack: 0.01, release: 0.25 });
        }
        if (s16 === 0 || s16 === 10) this.kick(t, 0.32);
        if (s16 === 4 || s16 === 12) this.snare(t, 0.045);
        if (s16 % 4 === 2) this.hat(t, 0.022);
        if (step === 32) this.tone({ freq: 523.25, time: t, dur: 1.4, type: "sine", level: 0.035, attack: 0.2, release: 0.5 });
        if (step === 48) this.tone({ freq: 659.25, time: t, dur: 1.4, type: "sine", level: 0.035, attack: 0.2, release: 0.5 });
      },
    },
    // 4. Épico — arpejo brilhante e direto, baixo e bumbo nos tempos
    // (118 BPM). O mais pra cima das cinco.
    epico: {
      bpm: 118,
      step: (step, t) => {
        const ARP = [220, 261.63, 329.63, 440, 329.63, 261.63];
        const BASS = [55, 43.65, 65.41, 49]; // Am – F – C – G
        const sd = this.stepDur;
        const bar = Math.floor(step / 16) % 4;
        const s16 = step % 16;
        this.tone({ freq: ARP[step % 6], time: t, dur: sd * 0.9, type: "sawtooth", level: 0.04, attack: 0.005, release: 0.06, filterFreq: 1800 });
        if (s16 % 4 === 0) {
          this.tone({ freq: BASS[bar], time: t, dur: sd * 2, type: "sine", level: 0.2, attack: 0.01, release: 0.2 });
          this.kick(t, 0.38);
        }
        if (s16 % 4 === 2) this.hat(t, 0.03);
        if (s16 === 0) {
          for (const f of [220, 261.63, 329.63]) {
            this.tone({ freq: f, time: t, dur: sd * 2, type: "sawtooth", level: 0.035, attack: 0.01, release: 0.15, filterFreq: 2200 });
          }
        }
      },
    },
    // 5. Caça — baixo pulsante em Lá menor, stabs tensos e chimbal
    // correndo (104 BPM). Ritmo de prospecção.
    caca: {
      bpm: 104,
      step: (step, t) => {
        const sd = this.stepDur;
        const bar = Math.floor(step / 16) % 4;
        const s16 = step % 16;
        if (s16 % 2 === 0) {
          const root = bar === 3 ? 49 : 55; // último compasso desce pra Sol
          const f = s16 === 12 ? (bar === 3 ? 58.27 : 65.41) : (s16 % 4 === 2 ? root * 2 : root);
          this.tone({ freq: f, time: t, dur: sd * 0.9, type: "sawtooth", level: 0.15, attack: 0.005, release: 0.08, filterFreq: 850 });
        }
        if (s16 === 0 || s16 === 8) {
          for (const f of [261.63, 311.13]) {
            this.tone({ freq: f, time: t, dur: sd * 1.5, type: "sawtooth", level: 0.04, attack: 0.005, release: 0.1, filterFreq: 1400 });
          }
        }
        this.hat(t, s16 % 4 === 0 ? 0.032 : 0.018);
        if (step === 32) this.tone({ freq: 880, time: t, dur: 0.8, type: "sine", level: 0.035, attack: 0.02, release: 0.3 });
      },
    },
  };

  private startScheduler() {
    const def = this.defs[this._track];
    if (!def.bpm) return;
    const ctx = this.ctx;
    if (!ctx) return;
    const sd = 60 / def.bpm / 4;
    this.stepDur = sd;
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.timer = setInterval(() => {
      const c = this.ctx;
      if (!c) return;
      while (this.nextTime < c.currentTime + 0.25) {
        let t = this.nextTime;
        if (def.swing && this.step % 2 === 1) t += sd * def.swing;
        def.step?.(this.step, t);
        this.step = (this.step + 1) % 64; // loop de 4 compassos
        this.nextTime += sd;
      }
    }, 90);
  }

  private startTrack() {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    this.trackBus = ctx.createGain();
    this.trackBus.gain.value = 1;
    this.trackBus.connect(this.musicBus);
    this.nodes = new Set();
    const def = this.defs[this._track];
    def.start?.();
    if (def.bpm) this.startScheduler();
  }

  private stopTrack() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const bus = this.trackBus;
    this.trackBus = null;
    const nodes = this.nodes;
    this.nodes = new Set();
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (bus) {
      bus.gain.setTargetAtTime(0, now, 0.04);
      setTimeout(() => { try { bus.disconnect(); } catch { /* já desconectado */ } }, 300);
    }
    // Os nós já foram silenciados pelo fade do bus; para tudo sem estalo.
    setTimeout(() => {
      nodes.forEach((n) => { try { n.stop(); } catch { /* já parado */ } });
    }, 300);
  }

  // ------------------------------------------------------------- controle
  play() {
    const ctx = this.ensureCtx();
    if (!ctx || !this.master) return;
    this.loadPrefs();
    void ctx.resume().catch(() => {});
    this.master.gain.setTargetAtTime((this._volume / 100) * 0.5, ctx.currentTime, 0.6);
    if (!this._playing) {
      // Cancela um pause pendente: sem isso, o timeout órfão do pause()
      // mataria esta trilha nova 300 ms depois (pause→play rápido).
      if (this.pauseTimer) { clearTimeout(this.pauseTimer); this.pauseTimer = null; }
      this.stopTrack();
      this.startTrack();
    }
    this._playing = true;
    this.savePref(ENABLED_KEY, "1");
    this.emit();
  }

  pause() {
    const ctx = this.ctx;
    if (ctx && this.master) {
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    }
    if (this.pauseTimer) clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => { this.pauseTimer = null; this.stopTrack(); }, 300);
    this._playing = false;
    this.savePref(ENABLED_KEY, "0");
    this.emit();
  }

  toggle() {
    if (this._playing) this.pause();
    else this.play();
  }

  setTrack(id: TrackId) {
    if (!TRACKS.some((t) => t.id === id)) return;
    this.loadPrefs();
    this._track = id;
    this.savePref(TRACK_KEY, id);
    if (this._playing) {
      this.stopTrack();
      this.startTrack();
    }
    this.emit();
  }

  setVolume(v: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(v)));
    this.loadPrefs();
    this._volume = clamped;
    this.savePref(VOLUME_KEY, String(clamped));
    const ctx = this.ctx;
    if (ctx && this.master && this._playing) {
      this.master.gain.setTargetAtTime((clamped / 100) * 0.5, ctx.currentTime, 0.1);
    }
    this.emit();
  }

  setSfxEnabled(on: boolean) {
    this.loadPrefs();
    this._sfxOn = on;
    this.savePref(SFX_KEY, on ? "1" : "0");
    this.emit();
  }

  /** Retoma a música no primeiro toque/tecla, se ela estava ligada. */
  resumeOnFirstGesture() {
    if (typeof window === "undefined" || this.gestureHooked) return;
    this.gestureHooked = true;
    let done = false;
    const onGesture = () => {
      if (done) return;
      done = true;
      this.loadPrefs();
      if (this._enabledPref && !this._playing) this.play();
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
  }

  /** Um único listener global: todo toque em botão/link toca o clique. */
  installClickSound() {
    if (typeof document === "undefined" || this.clickHooked) return;
    this.clickHooked = true;
    document.addEventListener("pointerdown", (e) => {
      const el = e.target as HTMLElement | null;
      if (!el || typeof el.closest !== "function") return;
      if (el.closest("[data-money-sound]")) return; // cha-ching próprio, sem blip por cima
      if (el.closest("button, a, [role='button']")) this.playClick();
    });
  }

  // ------------------------------------------------------------------ SFX
  /** Ruído filtrado p/ gaveta da caixa, moedas e notas voando. */
  private sfxNoise(o: {
    time: number; dur: number; level: number;
    type?: BiquadFilterType; freq: number; freqTo?: number; q?: number;
  }) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuf) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? "bandpass";
    f.frequency.setValueAtTime(o.freq, o.time);
    if (o.freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.freqTo), o.time + o.dur);
    f.Q.value = o.q ?? 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, o.time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.level), o.time + Math.min(0.02, o.dur / 3));
    g.gain.exponentialRampToValueAtTime(0.0001, o.time + o.dur);
    src.connect(f); f.connect(g); g.connect(this.sfxBus);
    src.start(o.time, Math.random() * 0.5);
    src.stop(o.time + o.dur + 0.03);
    this.sfxNodes.add(src);
    src.onended = () => { this.sfxNodes.delete(src); };
  }

  /** Sino metálico da caixa registradora (parciais inarmônicos). */
  private cashBell(time: number, level = 0.16) {
    const partials: [number, number, number][] = [
      [1567.98, 1, 0.85], [2093, 0.62, 0.7], [2637, 0.4, 0.5],
      [3520, 0.22, 0.34], [4698, 0.1, 0.2],
    ];
    for (const [freq, rel, dur] of partials) {
      this.sfxTone({ freq, time, dur, type: "sine", level: level * rel, attack: 0.003, release: dur * 0.7 });
    }
  }

  /** Moedinha caindo: ping agudo curtíssimo com harmônico. */
  private coin(time: number, freq: number, level = 0.07) {
    this.sfxTone({ freq, time, dur: 0.22, type: "sine", level, attack: 0.002, release: 0.16 });
    this.sfxTone({ freq: freq * 1.5, time, dur: 0.13, type: "sine", level: level * 0.45, attack: 0.002, release: 0.09 });
  }

  /**
   * CHA-CHING completo, 100% sintetizado (sem arquivo):
   * gaveta abrindo (thunk + deslize) → sino da caixa → chuva de
   * moedas → notas voando (flutter). Sem arpejo de venda.
   * `big=false` é a versão curta do clique; `big=true`, a da
   * celebração. Respeita o liga/desliga de efeitos (SFX).
   */
  private cashRegister(big: boolean) {
    if (typeof window === "undefined") return;
    this.loadPrefs();
    if (!this._sfxOn) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    void ctx.resume().catch(() => {}); // destrava no gesto do usuário (mobile)
    const t0 = ctx.currentTime + 0.01;
    // Gaveta: thunk grave + deslize metálico + trava.
    this.sfxTone({ freq: 120, slideTo: 55, time: t0, dur: 0.16, type: "sine", level: 0.28, attack: 0.004, release: 0.1 });
    this.sfxNoise({ time: t0, dur: 0.14, level: 0.1, type: "lowpass", freq: 900, freqTo: 300 });
    this.sfxNoise({ time: t0 + 0.03, dur: 0.18, level: 0.045, type: "bandpass", freq: 2400, freqTo: 4200, q: 6 });
    this.sfxNoise({ time: t0 + 0.16, dur: 0.05, level: 0.09, type: "highpass", freq: 3500 });
    // Sino da caixa: o "ching" clássico.
    this.cashBell(t0 + 0.14, big ? 0.17 : 0.13);
    // Moedas caindo na conta.
    const coinFreqs = [2637, 3135, 3520, 3951, 4698, 5274, 3135, 3951, 4698, 5919];
    const coins = big ? coinFreqs.length : 5;
    for (let i = 0; i < coins; i++) {
      this.coin(t0 + 0.2 + i * 0.055 + (i % 3) * 0.012, coinFreqs[i], big ? 0.065 : 0.05);
    }
    // Notas voando: flutter de papel (ruído varrendo pra cima).
    const flutters = big ? 4 : 2;
    for (let i = 0; i < flutters; i++) {
      this.sfxNoise({
        time: t0 + 0.24 + i * 0.13, dur: 0.16, level: 0.035,
        type: "bandpass", freq: 900 + i * 250, freqTo: 2600 + i * 300, q: 2.2,
      });
    }
    if (big) {
      // Segundo sino por cima da chuva de moedas (sem arpejo/barulhinho:
      // quem acompanha o dinheiro é a Happy Nation).
      this.cashBell(t0 + 0.62, 0.11);
    }
  }

  /** Clique em "Registrar venda": cha-ching curto na hora do toque. */
  playMoneyClick() { this.cashRegister(false); }

  /** Alerta de desafio X1 recebido: dois toques de sino de ringue. */
  playChallenge() {
    if (typeof window === "undefined") return;
    this.loadPrefs();
    if (!this._sfxOn) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    void ctx.resume().catch(() => {});
    const t = ctx.currentTime + 0.01;
    this.cashBell(t, 0.12);
    this.cashBell(t + 0.28, 0.12);
    this.sfxTone({ freq: 880, slideTo: 1320, time: t + 0.05, dur: 0.18, type: "triangle", level: 0.06, attack: 0.005 });
  }

  /** Blip curtíssimo e sutil para toques em botões. ~0,05s. */
  playClick() {
    if (typeof window === "undefined") return;
    this.loadPrefs();
    if (!this._sfxOn) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.sfxBus) return;
    void ctx.resume().catch(() => {});
    const t = ctx.currentTime + 0.01;
    this.sfxTone({ freq: 950, slideTo: 700, time: t, dur: 0.05, type: "sine", level: 0.1, attack: 0.005 });
  }
}

export const sound = new SoundEngine();

/** Atalhos para importar direto onde o som é usado. */
export function playMoneyClick() { sound.playMoneyClick(); }
export function playClick() { sound.playClick(); }

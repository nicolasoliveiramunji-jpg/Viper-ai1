// lib/happy-nation.ts
/**
 * Trecho viral de "Happy Nation" (Ace of Base) ao registrar venda.
 * Player OFICIAL do YouTube (IFrame API), PRÉ-CARREGADO quando a Central
 * abre e escondido (1×1, sem caixa de vídeo na tela): ao clicar em
 * "Registrar venda" a música começa JUNTO com o cha-ching do dinheiro,
 * sem esperar o painel de celebração montar. Toca só o hook viral
 * (~0:20–0:28, 8s), para sozinha em 8s e para na hora ao fechar o
 * painel. Sem download/cópia de áudio.
 * Vídeo enviado pelo dono: https://youtu.be/cVjd8SSdgME
 * ("Happy Nation - Ace Of Base (Tradução/Lyrics)", via oEmbed).
 */
import { loadYouTubeApi, type YouTubePlayer } from "./youtube";
import { sound } from "./sound";

const HAPPY_NATION_ID = "cVjd8SSdgME";
const HOOK_START = 20;
const HOOK_SECONDS = 8;

let player: YouTubePlayer | null = null;
let ready = false;
let loading = false;
let failed = false;
let pendingPlay = false;
let stopTimer: number | undefined;

function startNow() {
  if (!player || !ready) { pendingPlay = true; return; }
  pendingPlay = false;
  try {
    player.setVolume(60);
    player.seekTo(HOOK_START, true);
    player.playVideo();
  } catch { /* autoplay bloqueado: cha-ching cobre */ return; }
  if (stopTimer) window.clearTimeout(stopTimer);
  stopTimer = window.setTimeout(stopHappyNation, HOOK_SECONDS * 1000);
}

/** Pré-carrega o player escondido (chamar ao abrir a Central). */
export function preloadHappyNation() {
  if (typeof window === "undefined" || player || loading || failed) return;
  loading = true;
  loadYouTubeApi()
    .then(() => {
      if (!window.YT?.Player) { failed = true; return; }
      const host = document.createElement("div");
      host.setAttribute("aria-hidden", "true");
      host.style.cssText =
        "position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.01;pointer-events:none;overflow:hidden;z-index:-1";
      document.body.appendChild(host);
      const el = document.createElement("div");
      host.appendChild(el);
      player = new window.YT.Player(el, {
        width: "1",
        height: "1",
        videoId: HAPPY_NATION_ID,
        playerVars: { autoplay: 0, start: HOOK_START, rel: 0, modestbranding: 1, playsinline: 1, controls: 0 },
        events: {
          onReady: (e) => {
            ready = true;
            try {
              e.target.setVolume(60);
              e.target.seekTo(HOOK_START, true);
              e.target.pauseVideo();
            } catch { /* ignora */ }
            if (pendingPlay) startNow();
          },
          onError: () => { failed = true; },
        },
      });
    })
    .catch(() => { failed = true; })
    .finally(() => { loading = false; });
}

/** Toca o hook viral agora (junto com o cha-ching, no clique). */
export function playHappyNation() {
  if (typeof window === "undefined" || !sound.sfxEnabled) return;
  preloadHappyNation();
  startNow();
}

/** Para na hora (fechar painel, erro ao registrar ou fim dos 8s). */
export function stopHappyNation() {
  pendingPlay = false;
  if (typeof window !== "undefined" && stopTimer) {
    window.clearTimeout(stopTimer);
    stopTimer = undefined;
  }
  try {
    player?.pauseVideo();
    player?.seekTo(HOOK_START, true);
  } catch { /* ignora */ }
}

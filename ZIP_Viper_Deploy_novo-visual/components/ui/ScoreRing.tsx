"use client";
import { useId } from "react";
import AnimatedNumber from "./AnimatedNumber";

/**
 * Lead Score (0–100) — visual premium (2026-12-15, pedido do dono:
 * "melhora o ngc do score tá feio pkrlh").
 * Disco de vidro escuro + arco em degradê por faixa + ponto luminoso na
 * ponta do arco. Número grande e legível no centro, "SCORE" pequeno
 * embaixo sem encostar no anel. Funciona no tema claro e escuro porque
 * o disco é sempre escuro. Faixas: 80+ excelente (ciano→roxo),
 * 60+ boa (dourado), 40+ moderada (azul), 20+ fria (cinza), <20 baixa (rosa).
 */
export type ScoreTier = "excellent" | "good" | "moderate" | "cold" | "low";

export const scoreTier = (s: number): ScoreTier =>
  s >= 80 ? "excellent" : s >= 60 ? "good" : s >= 40 ? "moderate" : s >= 20 ? "cold" : "low";

const PALETTE: Record<ScoreTier, { from: string; to: string; main: string; text: string; glow: string }> = {
  excellent: { from: "#22d3ee", to: "#a78bfa", main: "#22d3ee", text: "#a5f3fc", glow: "rgba(34,211,238,.55)" },
  good: { from: "#fbbf24", to: "#fb923c", main: "#f5b93f", text: "#fde68a", glow: "rgba(251,191,36,.5)" },
  moderate: { from: "#60a5fa", to: "#818cf8", main: "#6ea8fe", text: "#bfdbfe", glow: "rgba(96,165,250,.45)" },
  cold: { from: "#94a3b8", to: "#cbd5e1", main: "#9db2cc", text: "#e2e8f0", glow: "rgba(148,163,184,.35)" },
  low: { from: "#fb7185", to: "#f43f5e", main: "#fb7185", text: "#fecdd3", glow: "rgba(251,113,133,.4)" },
};

/** Cor principal da faixa (barras laterais, bordas, brilhos). */
export const scoreColor = (s: number) => PALETTE[scoreTier(s)].main;

export default function ScoreRing({ score, size = 64, label = true }: { score: number; size?: number; label?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const v = Math.max(0, Math.min(100, Math.round(score)));
  const p = PALETTE[scoreTier(v)];
  const stroke = Math.max(4.5, size * 0.078);
  const r = (size - stroke) / 2 - 1;
  const c = 2 * Math.PI * r;
  const angle = ((v / 100) * 360 - 90) * (Math.PI / 180);
  const dotX = size / 2 + r * Math.cos(angle);
  const dotY = size / 2 + r * Math.sin(angle);
  const showLabel = label && size >= 54;
  const numSize = size * (v >= 100 ? 0.27 : showLabel ? 0.33 : 0.36);
  return (
    <div
      className="relative shrink-0 anim-pop select-none"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Lead Score ${v} de 100`}
      title={`Lead Score ${v}/100`}
    >
      {/* disco de vidro escuro atrás do anel */}
      <span
        aria-hidden="true"
        className="absolute rounded-full"
        style={{
          inset: Math.max(2, size * 0.045),
          background: `radial-gradient(circle at 35% 28%, ${p.main}30, rgba(4,10,28,.88) 68%)`,
          border: `1px solid ${p.main}40`,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,.14), inset 0 -10px 18px rgba(0,0,0,.45), 0 6px 18px -8px ${p.glow}`,
        }}
      />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" aria-hidden="true">
        <defs>
          <linearGradient id={`sg-${uid}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={p.from} />
            <stop offset="100%" stopColor={p.to} />
          </linearGradient>
        </defs>
        {/* trilha */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth={stroke} />
        {/* arco do score */}
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke={`url(#sg-${uid})`} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)}
            className="ring-anim ring-draw"
            style={{ "--ring-c": c, "--ring-off": c * (1 - v / 100), filter: `drop-shadow(0 0 5px ${p.glow})` } as React.CSSProperties}
          />
        </g>
        {/* ponto luminoso na ponta do arco */}
        {v > 0 && (
          <>
            <circle cx={dotX} cy={dotY} r={stroke * 0.62} fill={p.to} opacity=".35" />
            <circle cx={dotX} cy={dotY} r={stroke * 0.34} fill="#fff" />
          </>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className="mono font-extrabold tabular-nums"
          style={{ color: p.text, fontSize: numSize, letterSpacing: "-0.03em", lineHeight: 0.95, textShadow: `0 0 14px ${p.glow}` }}
        >
          <AnimatedNumber value={v} duration={800} />
        </span>
        {showLabel && (
          <span
            className="font-bold uppercase text-white/50"
            style={{ fontSize: Math.max(7, size * 0.105), letterSpacing: "0.24em", paddingLeft: "0.24em", marginTop: Math.max(2, size * 0.045) }}
          >
            Score
          </span>
        )}
      </div>
    </div>
  );
}

/** Badge da faixa do score, combinando com o anel (ponto luminoso + rótulo). */
export function ScoreBadge({ score, label, showScore = false }: { score: number; label: string; showScore?: boolean }) {
  const v = Math.max(0, Math.min(100, Math.round(score)));
  const p = PALETTE[scoreTier(v)];
  return (
    <span
      className={`badge score-badge score-badge-${scoreTier(v)}`}
      style={{
        background: `linear-gradient(120deg, ${p.from}26, ${p.to}1a)`,
        borderColor: `${p.main}55`,
        boxShadow: `0 0 14px -6px ${p.glow}`,
      }}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: p.main, boxShadow: `0 0 7px ${p.glow}` }} />
      {showScore ? `Lead Score ${v}` : label}
    </span>
  );
}

import { hashStr } from "../lib/score";
import { scoreColor } from "./ui/ScoreRing";
export type Blip = { id: string; score: number };
// Radar da Aurora: quanto maior o Lead Score, mais perto do centro o ponto aparece.
export default function Radar({ blips = [], size = 300 }: { blips?: Blip[]; size?: number }) {
  return (
    <svg viewBox="0 0 300 300" width={size} height={size} className="max-w-full h-auto" style={{ filter: "drop-shadow(0 0 14px rgba(34,211,238,.18))" }} role="img" aria-label="Radar de oportunidades">
      <defs>
        <radialGradient id="rg" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#22d3ee" stopOpacity=".16" /><stop offset="1" stopColor="#22d3ee" stopOpacity="0" /></radialGradient>
        <linearGradient id="sw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#22d3ee" stopOpacity="0" /><stop offset=".55" stopColor="#2563eb" stopOpacity=".35" /><stop offset="1" stopColor="#a855f7" stopOpacity=".55" /></linearGradient>
      </defs>
      <circle cx="150" cy="150" r="146" fill="url(#rg)" />
      {[146, 108, 70, 32].map(r => <circle key={r} cx="150" cy="150" r={r} fill="none" stroke={r === 70 ? "#a855f7" : "#22d3ee"} strokeOpacity={r === 146 ? .45 : .16} strokeDasharray={r === 146 ? "0" : "2 5"} />)}
      <path d="M150 4V296M4 150H296" stroke="#22d3ee" strokeOpacity=".12" />
      <g className="animate-sweep" style={{ transformOrigin: "150px 150px" }}>
        <path d="M150 150 L296 150 A146 146 0 0 0 262 57 Z" fill="url(#sw)" />
        <path d="M150 150H296" stroke="#22d3ee" strokeWidth="1.5" />
      </g>
      {blips.map(b => {
        const h = hashStr(b.id); const a = ((h % 360) * Math.PI) / 180; const r = 24 + (100 - b.score) * 1.15;
        const x = 150 + Math.cos(a) * r, y = 150 + Math.sin(a) * r; const hot = b.score >= 80;
        const c = scoreColor(b.score);
        return (<g key={b.id}>
          {hot && <circle cx={x} cy={y} r="4" fill={c} className="animate-ping2" style={{ transformOrigin: `${x}px ${y}px` }} />}
          <circle cx={x} cy={y} r="4.5" fill={c} stroke="#020617" strokeWidth="1.5" />
        </g>);
      })}
      <circle cx="150" cy="150" r="7" fill="none" stroke="#a855f7" strokeOpacity=".5" /><circle cx="150" cy="150" r="3" fill="#22d3ee" />
    </svg>
  );
}

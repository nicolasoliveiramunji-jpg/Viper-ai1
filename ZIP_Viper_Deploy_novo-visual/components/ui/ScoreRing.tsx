import AnimatedNumber from "./AnimatedNumber";
// Anel do Lead Score (0–100): verde = excelente, âmbar = bom, cinza = frio.
export const scoreColor = (s: number) => (s >= 80 ? "#22d3ee" : s >= 60 ? "#ffc24d" : s >= 40 ? "#93a9c9" : "#7186a3");
export default function ScoreRing({ score, size = 64, label = true }: { score: number; size?: number; label?: boolean }) {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, score)), col = scoreColor(v);
  return (
    <div className="relative shrink-0 anim-pop" style={{ width: size, height: size }} role="img" aria-label={`Lead Score ${v} de 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth="5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="ring-anim ring-draw" style={{ "--ring-c": c, "--ring-off": c * (1 - v / 100), filter: v >= 80 ? "drop-shadow(0 0 6px rgba(34,211,238,.6))" : undefined } as React.CSSProperties} />
      </svg>
      <div className="absolute inset-0 grid place-items-center leading-none">
        <span className="mono font-bold" style={{ color: col, fontSize: size * 0.3 }}><AnimatedNumber value={v} duration={800} /></span>
        {label && size >= 56 && <span className="text-[9px] text-zinc-500 -mt-1 uppercase tracking-wide">score</span>}
      </div>
    </div>
  );
}

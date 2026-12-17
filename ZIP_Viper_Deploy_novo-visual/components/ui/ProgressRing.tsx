import { brl } from "../../lib/stats";
import AnimatedNumber from "./AnimatedNumber";
// Anel de progresso de meta: valor faturado, porcentagem e barra.
export default function ProgressRing({ title, period, target, done, onSetGoal, onRemove }: { title: string; period: string; target?: number; done: number; onSetGoal?: () => void; onRemove?: () => void }) {
  const has = !!target && target > 0;
  const pct = has ? Math.min(100, Math.round((done / target!) * 100)) : 0;
  const size = 116, r = 50, c = 2 * Math.PI * r;
  return (
    <div className="card stat-card hover-lift p-5 flex flex-col items-center text-center">
      <div className="text-xs uppercase tracking-wider text-zinc-400">{period}</div>
      <div className="relative mt-3 anim-pop" style={{ width: size, height: size }} role="img" aria-label={has ? `${title}: ${pct}% da meta` : `${title}: sem meta definida`}>
        <svg width={size} height={size} viewBox="0 0 116 116" className="-rotate-90">
          <circle cx="58" cy="58" r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="9" />
          <circle cx="58" cy="58" r={r} fill="none" stroke={pct >= 100 ? "#22d3ee" : "#06b6d4"} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="ring-anim ring-draw" style={{ "--ring-c": c, "--ring-off": c * (1 - pct / 100), filter: "drop-shadow(0 0 8px rgba(34,211,238,.45))" } as React.CSSProperties} />
        </svg>
        <div className="absolute inset-0 grid place-items-center"><b className="mono text-2xl text-cyan-400">{has ? <AnimatedNumber value={pct} format={n => `${Math.round(n)}%`} duration={900} /> : "—"}</b></div>
      </div>
      <b className="mt-3">{title}</b>
      {has ? (
        <>
          <div className="text-sm text-zinc-400 mt-1">Faturado <b className="text-zinc-100 mono">{brl(done)}</b> de <span className="mono">{brl(target!)}</span></div>
          <div className="h-1.5 w-full rounded-full bg-white/10 mt-3 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-purple-500 transition-all duration-700" style={{ width: `${pct}%` }} /></div>
          {pct >= 100 && <span className="text-xs text-cyan-200 mt-2">Meta batida!</span>}
          {onRemove && <button type="button" onClick={onRemove} className="text-xs text-zinc-500 hover:text-red-300 mt-3">Remover meta</button>}
        </>
      ) : (
        <>
          <p className="text-sm text-zinc-400 mt-1">Você ainda não definiu esta meta.</p>
          <button type="button" className="btn-ghost !py-1.5 !px-3 text-sm mt-3" onClick={onSetGoal}>Definir meta</button>
        </>
      )}
    </div>
  );
}

import type { ReactNode } from "react";
import AnimatedNumber from "./AnimatedNumber";

/** Cartão de estatística premium: rótulo, valor animado e detalhe.
 *  O valor é sempre real (vem das props) — nada aqui é inventado. */
export default function StatCard({ label, value, format, detail, icon, accent = false }: {
  label: string;
  value: number;
  format?: (n: number) => string;
  detail?: string;
  icon?: ReactNode;
  accent?: boolean;
}) {
  return (
    <div className={`card stat-card hover-lift p-4 sm:p-5 md:p-6 min-w-0 ${accent ? "card-premium" : ""}`}>
      <div className="flex items-center gap-2">
        {icon && <span className="stat-ic" aria-hidden="true">{icon}</span>}
        <div className="text-xs text-zinc-400 truncate">{label}</div>
      </div>
      <div className="font-display text-lg sm:text-xl md:text-2xl font-bold text-cyan-300 mt-3.5 leading-tight break-words">
        <AnimatedNumber value={value} format={format} />
      </div>
      {detail && <div className="text-[11px] text-zinc-500 mt-2 leading-snug">{detail}</div>}
    </div>
  );
}

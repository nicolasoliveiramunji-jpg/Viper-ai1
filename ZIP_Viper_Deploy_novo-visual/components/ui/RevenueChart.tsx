import { brl } from "../../lib/stats";
// Gráfico de faturamento diário (barras SVG) a partir das vendas reais.
export default function RevenueChart({ data }: { data: { date: string; label: string; value: number }[] }) {
  const W = 640, H = 200, padL = 8, padB = 26, padT = 12;
  const max = Math.max(...data.map(d => d.value), 0);
  const bw = (W - padL * 2) / data.length;
  const total = data.reduce((a, d) => a + d.value, 0);
  const y = (v: number) => padT + (H - padT - padB) * (1 - (max ? v / max : 0));
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Faturamento dos últimos ${data.length} dias: ${brl(total)}`}>
        <defs><linearGradient id="barg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4fb3c9" /><stop offset="1" stopColor="#0891b2" stopOpacity=".5" /></linearGradient><linearGradient id="lineg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#4fb3c9" /><stop offset=".55" stopColor="#3b82f6" /><stop offset="1" stopColor="#9385c9" /></linearGradient></defs>
        {[0, 0.5, 1].map(t => <line key={t} x1={padL} x2={W - padL} y1={padT + (H - padT - padB) * t} y2={padT + (H - padT - padB) * t} stroke="rgba(255,255,255,.07)" strokeDasharray="3 5" />)}
        {data.map((d, i) => {
          const h = (H - padT - padB) - (y(d.value) - padT), x = padL + i * bw + bw * 0.18;
          return (
            <g key={d.date}>
              <title>{`${d.label}: ${brl(d.value)}`}</title>
              <rect x={x} y={d.value ? y(d.value) : H - padB - 2} width={bw * 0.64} height={d.value ? Math.max(h, 3) : 2} rx="4" fill={d.value ? "url(#barg)" : "rgba(255,255,255,.12)"} className="bar-anim" style={{ animationDelay: `${i * 25}ms` }} />
              {(i % 2 === 0 || data.length <= 8) && <text x={x + bw * 0.32} y={H - 8} textAnchor="middle" fontSize="10" fill="#8fa3bf">{d.label}</text>}
            </g>
          );
        })}
        {data.length > 1 && (
          <polyline className="chart-line" pathLength={100} points={data.map((d, i) => `${padL + i * bw + bw / 2},${y(d.value)}`).join(" ")} />
        )}
        {data.map((d, i) => d.value > 0 && (
          <circle key={`dot-${d.date}`} className="chart-dot" cx={padL + i * bw + bw / 2} cy={y(d.value)} r="3.2" fill="#0b1e3a" stroke="#4fb3c9" strokeWidth="2" style={{ animationDelay: `${220 + i * 45}ms` }} />
        ))}
      </svg>
      <p className="text-xs text-zinc-500 mt-2">{total > 0 ? `Total no período: ${brl(total)}` : "Nenhuma venda registrada nos últimos dias."}</p>
    </div>
  );
}

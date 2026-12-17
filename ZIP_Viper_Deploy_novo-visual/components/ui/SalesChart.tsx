"use client";
import { useEffect, useMemo, useState } from "react";
import { brl, type SalesBucket } from "../../lib/stats";

/**
 * Gráfico "torto que desce e sobe" da AURORA Sales: linha suave +
 * área em degradê ciano→azul→roxo, desenhando ao entrar/trocar de
 * período, com pontos tocáveis e balão de valor. Só desenha os
 * números reais recebidos — tudo zero vira linha reta tracejada
 * embaixo (nunca dado inventado).
 */
const W = 640, H = 252, padL = 10, padR = 10, padT = 26, padB = 30;

/** R$ compacto p/ eixo/balão: 950 · 1,2 mil · 3,4 mi. */
function brlShort(n: number): string {
  if (n >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(1).replace(".", ",")} mi`;
  if (n >= 10_000) return `R$ ${Math.round(n / 1000)} mil`;
  if (n >= 1000) return `R$ ${(n / 1000).toFixed(1).replace(".", ",")} mil`;
  return brl(n);
}

/** Curva suave (Catmull-Rom → Bézier) passando por todos os pontos. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length < 2) return pts.length ? `M ${pts[0].x} ${pts[0].y}` : "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export default function SalesChart({ data, periodKey, unitLabel }: {
  data: SalesBucket[];
  /** Muda a cada troca de aba: remonta e redesenha a linha. */
  periodKey: string;
  /** "no dia" / "na semana" / "no mês" / "no ano" (p/ textos). */
  unitLabel: string;
}) {
  const max = Math.max(...data.map(d => d.value), 0);
  const total = data.reduce((a, d) => a + d.value, 0);
  const peakIdx = useMemo(() => {
    let best = -1;
    data.forEach((d, i) => { if (d.value > 0 && (best < 0 || d.value > data[best].value)) best = i; });
    return best;
  }, [data]);
  const [sel, setSel] = useState<number | null>(null);
  // Troca de período/dados: seleção antiga pode apontar para fora do
  // novo array (ex.: dia 13 -> ano com 5 pontos) e derrubava a tela.
  useEffect(() => { setSel(null); }, [periodKey, data.length]);
  const activeRaw = sel ?? (peakIdx >= 0 ? peakIdx : data.length - 1);
  const active = Math.min(Math.max(activeRaw, 0), Math.max(data.length - 1, 0));
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const x = (i: number) => padL + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2);
  // Zero fica na base; com venda, teto com respiro p/ o pico não colar.
  const y = (v: number) => padT + innerH * (1 - (max ? (v / max) * 0.92 : 0));
  const pts = data.map((d, i) => ({ x: x(i), y: y(d.value) }));
  const line = smoothPath(pts);
  const area = pts.length
    ? `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${H - padB} L ${pts[0].x.toFixed(1)} ${H - padB} Z`
    : "";
  const cur = data[active] ?? { key: "empty", label: "", fullLabel: "", value: 0, count: 0 };
  const labelEvery = data.length > 12 ? 2 : 1;
  return (
    <div key={periodKey}>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img"
          aria-label={`Gráfico de faturamento ${unitLabel}: total ${brl(total)}${peakIdx >= 0 ? `, pico de ${brl(data[peakIdx].value)} em ${data[peakIdx].fullLabel}` : ", nenhuma venda no período"}`}>
          <defs>
            <linearGradient id="sales-line-g" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#4fb3c9" /><stop offset=".55" stopColor="#3b82f6" /><stop offset="1" stopColor="#9385c9" />
            </linearGradient>
            <linearGradient id="sales-area-g" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4fb3c9" stopOpacity=".38" />
              <stop offset=".55" stopColor="#3b82f6" stopOpacity=".16" />
              <stop offset="1" stopColor="#9385c9" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Grade + valores do eixo */}
          {[0, 0.5, 1].map(t => {
            const gy = padT + innerH * t;
            return (
              <g key={t}>
                <line x1={padL} x2={W - padR} y1={gy} y2={gy} className="sales-grid" strokeDasharray="3 6" />
                {max > 0 && t < 1 && (
                  <text x={padL + 2} y={gy - 5} fontSize="11" className="sales-axis">{brlShort(max * (1 - t) / 0.92)}</text>
                )}
              </g>
            );
          })}
          {total > 0 && <path d={area} fill="url(#sales-area-g)" className="sales-area" />}
          {/* Crosshair do ponto selecionado (vertical + horizontal) */}
          {pts[active] && (<>
          <line x1={pts[active].x} x2={pts[active].x} y1={padT - 8} y2={H - padB} className="sales-guide" />
          <line x1={padL} x2={W - padR} y1={pts[active].y} y2={pts[active].y} className="sales-guide" />
          </>)}
          {/* Marcador de pico */}
          {peakIdx >= 0 && (
            <g className="sales-peak-tag">
              <rect x={Math.min(Math.max(pts[peakIdx].x - 34, padL), W - padR - 68)} y={pts[peakIdx].y + 14} width="68" height="18" rx="9" />
              <text x={Math.min(Math.max(pts[peakIdx].x - 34, padL), W - padR - 68) + 34} y={pts[peakIdx].y + 26.5} textAnchor="middle" fontSize="10">▲ PICO</text>
            </g>
          )}
          <path d={line} pathLength={100}
            className={total > 0 ? "sales-line" : "sales-line sales-line-zero"} />
          {data.map((d, i) => (
            <g key={d.key}>
              {i === active && <circle cx={pts[i].x} cy={pts[i].y} r="11" className="sales-halo" />}
              {/* Pulso "ao vivo" no último ponto, igual plataforma de trade */}
              {i === data.length - 1 && (
                <>
                  <circle cx={pts[i].x} cy={pts[i].y} r="6" className="sales-live-ring" />
                  <circle cx={pts[i].x} cy={pts[i].y} r="6" className="sales-live-ring sales-live-ring-2" />
                </>
              )}
              <circle cx={pts[i].x} cy={pts[i].y} r={i === active ? 5.5 : d.value > 0 ? 3.6 : 2.6}
                className={`sales-dot${i === peakIdx ? " sales-dot-peak" : ""}${d.value === 0 ? " sales-dot-zero" : ""}`}
                style={{ animationDelay: `${260 + i * 55}ms` }} />
              {/* Alvo de toque grande (celular) */}
              <circle cx={pts[i].x} cy={pts[i].y} r="22" fill="transparent" className="sales-hit"
                role="button" tabIndex={0} aria-label={`${d.fullLabel}: ${brl(d.value)}${d.count ? `, ${d.count} venda${d.count > 1 ? "s" : ""}` : ""}`}
                onClick={() => setSel(i)} onMouseEnter={() => setSel(i)}
                onFocus={() => setSel(i)}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(i); } }}>
                <title>{`${d.fullLabel}: ${brl(d.value)}`}</title>
              </circle>
              {(i % labelEvery === 0 || i === data.length - 1) && (
                <text x={pts[i].x} y={H - 9} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"}
                  fontSize="11" className={`sales-axis${i === active ? " sales-axis-on" : ""}`}>{d.label}</text>
              )}
            </g>
          ))}
        </svg>
        {/* Balão do ponto ativo */}
        {pts[active] && (<div className="sales-tip" aria-hidden="true"
          style={{
            left: `${(pts[active].x / W) * 100}%`,
            top: `${(pts[active].y / H) * 100}%`,
            transform: `translate(${active === 0 ? "-8%" : active === data.length - 1 ? "-92%" : "-50%"}, calc(-100% - 14px))`,
          }}>
          <b>{brl(cur.value)}</b>
          <span>{cur.fullLabel}{cur.count ? ` · ${cur.count} venda${cur.count > 1 ? "s" : ""}` : ""}</span>
        </div>)}
      </div>
      <p className="text-xs text-zinc-500 mt-1.5" aria-live="polite">
        {total > 0
          ? <>Tocando nos pontos você vê cada valor. Selecionado: <b className="text-zinc-300">{cur.fullLabel} · {brl(cur.value)}</b></>
          : <>Nenhuma venda {unitLabel} ainda — a linha fica reta no zero. Registre na Central de Vendas e ela começa a subir e descer aqui.</>}
      </p>
    </div>
  );
}

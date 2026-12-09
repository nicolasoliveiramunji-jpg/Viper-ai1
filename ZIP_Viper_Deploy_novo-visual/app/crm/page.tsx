"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import ScoreRing from "../../components/ui/ScoreRing";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { useLoad } from "../../lib/use-load";
import { STAGES, listLeads, setLeadStage, type LeadRec } from "../../lib/data";
import { waDigits } from "../../lib/score";

type Drag = { id: string; x: number; y: number; w: number; dx: number; dy: number };

function LeadCard({ l, onGrip, onMove, dragging }: { l: LeadRec; onGrip?: (e: React.PointerEvent) => void; onMove?: (stage: string) => void; dragging?: boolean }) {
  const wa = waDigits(l.whatsapp ?? l.phone);
  return (
    <div data-card data-dragging={dragging ? "true" : "false"} className="kanban-card rounded-xl bg-black/40 border border-white/10 p-3 text-sm transition-all hover:shadow-[0_10px_28px_-12px_rgba(43,240,154,0.35)]">
      <div className="flex items-start gap-2">
        {onGrip && <span className="drag-grip" onPointerDown={onGrip} role="button" aria-label={`Arrastar ${l.name}`} title="Arraste para outra etapa">⠿</span>}
        <div className="min-w-0 flex-1"><b className="block leading-snug break-words">{l.name}</b><span className="text-xs text-zinc-500 break-words">{[l.niche, l.city].filter(Boolean).join(" · ")}</span></div>
        {typeof l.score === "number" && <ScoreRing score={l.score} size={44} label={false} />}
      </div>
      {(wa || l.phone) && <div className="flex gap-1.5 mt-2.5 flex-wrap">
        {wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {l.phone && <a className="contact-btn contact-tel !py-1 !px-2.5 !text-xs" href={`tel:+${waDigits(l.phone)}`}>Ligar</a>}
      </div>}
      {onMove && <select aria-label={`Mover ${l.name} para outra etapa`} className="!mt-2.5 !py-1.5 !text-xs" value={l.stage} onChange={e => onMove(e.target.value)}>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select>}
    </div>
  );
}

export default function Crm() {
  const { data: leads, setData, loading, error, reload } = useLoad<LeadRec[]>(listLeads, []);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const t = useToastState();
  const dragged = drag ? leads.find(l => l.id === drag.id) : undefined;
  // CORRIGIDO (2026-12-09): o `pointermove` chamava setDrag +
  // document.elementFromPoint (layout forçado) a CADA evento — dezenas
  // de re-renders do CRM inteiro por segundo no celular, travando o
  // arrastar e a rolagem. Agora o movimento é limitado a 1 atualização
  // por frame (requestAnimationFrame): o toque rola livre e o fantasma
  // do card acompanha sem congelar a tela.
  const rafRef = useRef<number | null>(null);
  const lastMove = useRef<{ x: number; y: number } | null>(null);

  async function moveLead(id: string, stage: string) {
    const cur = leads.find(l => l.id === id);
    if (!cur || cur.stage === stage) return;
    const prev = leads;
    setData(leads.map(l => l.id === id ? { ...l, stage } : l)); // atualiza na hora
    try { await setLeadStage(id, stage); t.show(`${cur.name} → ${stage}`); }
    catch { setData(prev); t.show("Não foi possível mover o lead. Tente de novo.", "error"); }
  }
  const stageAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-stage]")?.dataset.stage ?? null;

  function startDrag(e: React.PointerEvent, l: LeadRec) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const card = (e.currentTarget as HTMLElement).closest("[data-card]") as HTMLElement;
    const r = card.getBoundingClientRect();
    setDrag({ id: l.id, x: e.clientX, y: e.clientY, w: r.width, dx: e.clientX - r.left, dy: e.clientY - r.top });
    const move = (ev: PointerEvent) => {
      lastMove.current = { x: ev.clientX, y: ev.clientY };
      if (rafRef.current !== null) return; // já há um frame agendado
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const pos = lastMove.current;
        if (!pos) return;
        setDrag(d => d && { ...d, x: pos.x, y: pos.y });
        setOver(stageAt(pos.x, pos.y));
        const sc = scroller.current;
        if (sc) { const b = sc.getBoundingClientRect(); if (pos.x < b.left + 56) sc.scrollLeft -= 16; else if (pos.x > b.right - 56) sc.scrollLeft += 16; }
      });
    };
    const end = (ev: PointerEvent, drop: boolean) => {
      if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      lastMove.current = null;
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel);
      const stage = drop ? stageAt(ev.clientX, ev.clientY) : null;
      setDrag(null); setOver(null);
      if (stage) void moveLead(l.id, stage);
    };
    const up = (ev: PointerEvent) => end(ev, true);
    const cancel = (ev: PointerEvent) => end(ev, false);
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel);
  }

  return (
    <div className="space-y-5 page-enter">
      <PageHeader eyebrow="VIPER CRM · Funil de vendas" title="CRM" description="Funil de 7 etapas. Arraste o card pelo ícone ⠿ até a etapa desejada (ou use o seletor no card). Registrar venda fica só na Central de Vendas." />
      {leads.length > 0 && (() => {
        const won = leads.filter(l => l.stage === "Cliente conquistado").length;
        const lost = leads.filter(l => l.stage === "Perdido").length;
        const closed = won + lost;
        const rate = closed ? Math.round((won / closed) * 100) : null;
        return (
          <section className="card card-premium p-4 fade-up" aria-label="Resumo do funil">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="section-title">Resumo do funil</h2>
                <p className="hint mt-0.5">{leads.length} lead{leads.length > 1 ? "s" : ""} em andamento · {won} cliente{won !== 1 ? "s" : ""} conquistado{won !== 1 ? "s" : ""}</p>
              </div>
              <div className="text-right">
                <div className="text-xs text-zinc-400">Taxa de fechamento</div>
                <div className="mono text-2xl font-bold text-emerald-400">{rate === null ? "—" : `${rate}%`}</div>
                <div className="text-[11px] text-zinc-500">{closed ? `${won} de ${closed} finalizados` : "nenhum lead finalizado ainda"}</div>
              </div>
            </div>
            <div className="funnel-track mt-4" role="img" aria-label="Distribuição dos leads por etapa">
              {STAGES.map(([s, c]) => { const n = leads.filter(l => l.stage === s).length; const w = leads.length ? (n / leads.length) * 100 : 0; return w > 0 ? <span key={s} className="funnel-seg" style={{ width: `${w}%`, background: c }} title={`${s}: ${n}`} /> : null; })}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2.5">
              {STAGES.map(([s, c]) => { const n = leads.filter(l => l.stage === s).length; return (
                <span key={s} className="text-[11px] text-zinc-400 flex items-center gap-1.5"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: c }} />{s} · <b className="text-zinc-200 mono">{n}</b></span>); })}
            </div>
          </section>
        );
      })()}
      {loading && !leads.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Seu funil está vazio" description="Salve leads no Hunter para eles aparecerem aqui, já com Lead Score e contato." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (
        <div ref={scroller} className="flex gap-3 overflow-x-auto pb-3 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 fade-up-1">{STAGES.map(([s, c], ci) => {
          const col = leads.filter(l => l.stage === s);
          return (
            <div key={s} data-stage={s} data-over={over === s ? "true" : "false"} className="card kanban-col p-3 min-w-[240px] w-[240px] snap-start !transform-none self-start animate-rise" style={{ borderTop: `2px solid ${c}`, animationDelay: `${ci * 60}ms` }}>
              <div className="flex justify-between items-center mb-3"><span className="font-bold text-sm flex items-center gap-2"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: c, boxShadow: `0 0 10px ${c}` }} aria-hidden="true" />{s}</span><span className="mono text-xs rounded-full px-2 py-0.5 font-bold" style={{ background: c + "26", color: c }}>{col.length}</span></div>
              <div className="space-y-2 min-h-[72px]">
                {col.map(l => <LeadCard key={l.id} l={l} dragging={drag?.id === l.id} onGrip={e => startDrag(e, l)} onMove={st => moveLead(l.id, st)} />)}
                {col.length === 0 && <div className="rounded-xl border border-dashed border-white/10 text-xs text-zinc-500 text-center py-5 transition-colors">Solte um lead aqui</div>}
              </div>
            </div>);
        })}</div>
      )}
      {drag && dragged && <div className="kanban-ghost card p-0" style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w }}><LeadCard l={dragged} /></div>}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

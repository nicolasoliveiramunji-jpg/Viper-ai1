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
import { isBrazilianMobile } from "../../lib/osm-search";
import { copyText } from "../../lib/clipboard";

/**
 * wa.me SÓ para celular brasileiro (l.whatsapp verificado como móvel):
 * um telefone fixo NUNCA vira link de WhatsApp — o botão nem aparece.
 * O número de telefone comum continua só no botão "Ligar" (tel:).
 */
function mobileWa(p?: string): string {
  return isBrazilianMobile(p) ? waDigits(p) : "";
}

type Drag = { id: string; x: number; y: number; w: number; dx: number; dy: number };

function LeadCard({ l, onGrip, onMove, dragging }: { l: LeadRec; onGrip?: (e: React.PointerEvent) => void; onMove?: (stage: string) => void; dragging?: boolean }) {
  const wa = mobileWa(l.whatsapp);
  const [copied, setCopied] = useState(false);
  const number = l.whatsapp || l.phone;
  return (
    <div data-card data-dragging={dragging ? "true" : "false"} className="kanban-card hover-lift rounded-2xl bg-black/40 border border-white/10 p-3 text-sm transition-all hover:border-cyan-400/35 hover:shadow-[0_10px_28px_-12px_rgba(34,211,238,0.35)]">
      <div className="flex items-start gap-2">
        {onGrip && <span className="drag-grip -m-1 grid min-h-[44px] min-w-[36px] shrink-0 place-items-center text-base leading-none" onPointerDown={onGrip} role="button" aria-label={`Arrastar ${l.name}`} title="Arraste para outra etapa">⠿</span>}
        <div className="min-w-0 flex-1"><b className="block leading-snug break-words">{l.name}</b><span className="block mt-0.5 text-xs text-zinc-500 break-words">{[l.niche, l.city].filter(Boolean).join(" · ")}</span></div>
        {typeof l.score === "number" && <ScoreRing score={l.score} size={48} label={false} />}
      </div>
      {(wa || l.phone) && <div className="flex gap-1.5 mt-2.5 pt-2.5 border-t border-white/5 flex-wrap">
        {wa && <a className="contact-btn contact-wpp min-h-[40px] px-3 text-xs" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {l.phone && <a className="contact-btn contact-tel min-h-[40px] px-3 text-xs" href={`tel:+${waDigits(l.phone)}`}>Ligar</a>}
        {number && <button type="button" className="contact-btn min-h-[44px] px-3 text-xs border border-emerald-400/50 bg-emerald-500/[0.12] font-extrabold text-emerald-100" onClick={async () => { const ok = await copyText(number); setCopied(ok); if (ok) setTimeout(() => setCopied(false), 1800); }}>{copied ? "✓ Copiado" : wa ? "📋 Copiar WhatsApp" : "📋 Copiar telefone"}</button>}
      </div>}
      {onMove && <select aria-label={`Mover ${l.name} para outra etapa`} className="mt-2.5 min-h-[44px] text-sm w-full cursor-pointer" value={l.stage} onChange={e => onMove(e.target.value)}>{STAGES.map(([s]) => <option key={s}>{s}</option>)}</select>}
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
  // Mobile (item 7, 2026-12-10): o Kanban tem 7 colunas e rolava na
  // horizontal sem nenhuma referência de etapa no celular. O quadro
  // continua o mesmo (rolagem horizontal + snap, para o arrastar entre
  // etapas seguir funcionando), mas no mobile há um seletor de etapas
  // (chips + setas ‹ ›) que rola o quadro até a coluna escolhida, e o
  // chip ativo acompanha a rolagem. Desktop não muda.
  const [activeStage, setActiveStage] = useState(0);
  const colRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollRaf = useRef<number | null>(null);
  function goToStage(i: number) {
    const el = colRefs.current[i];
    const sc = scroller.current;
    setActiveStage(i);
    if (!el || !sc) return;
    const left = el.getBoundingClientRect().left - sc.getBoundingClientRect().left + sc.scrollLeft - 16;
    sc.scrollTo({ left, behavior: "smooth" });
  }
  function onBoardScroll() {
    if (scrollRaf.current !== null) return; // 1 atualização por frame, como o drag
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = null;
      const sc = scroller.current;
      if (!sc) return;
      const mid = sc.getBoundingClientRect().left + sc.clientWidth / 2;
      let best = 0; let bestD = Infinity;
      colRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - mid);
        if (d < bestD) { bestD = d; best = i; }
      });
      setActiveStage(prev => (prev === best ? prev : best));
    });
  }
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
    setData(leads.map(l => l.id === id ? { ...l, stage } : l)); // atualiza na hora
    try { await setLeadStage(id, stage); t.show(`${cur.name} → ${stage}`); }
    // Sem restaurar um snapshot velho: um segundo movimento rápido
    // restauraria o estado de antes do primeiro. Recarrega do servidor.
    catch { await reload(); t.show("Não foi possível mover o lead. Tente de novo.", "error"); }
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
      <PageHeader eyebrow="AURORA CRM · Funil de vendas" title="AURORA CRM" description="Acompanhe cada lead nas 7 etapas do funil. Arraste pelo ícone ⠿ ou use o seletor no card. Registrar venda fica só na Central de Vendas." />
      {leads.length > 0 && (() => {
        const won = leads.filter(l => l.stage === "Cliente conquistado").length;
        const lost = leads.filter(l => l.stage === "Perdido").length;
        const closed = won + lost;
        const active = leads.length - closed;
        const rate = closed ? Math.round((won / closed) * 100) : null;
        return (
          <section className="card card-premium p-4 sm:p-5 fade-up" aria-label="Resumo do funil">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="icon-chip" aria-hidden="true">◈</span>
                <div className="min-w-0">
                  <h2 className="section-title">Resumo do funil</h2>
                  <p className="hint mt-0.5">{leads.length} lead{leads.length > 1 ? "s" : ""} no total · {won} cliente{won !== 1 ? "s" : ""} conquistado{won !== 1 ? "s" : ""}</p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-xs text-zinc-400">Taxa de fechamento</div>
                <div className="mono text-2xl font-bold text-[#22d3ee]">{rate === null ? "—" : `${rate}%`}</div>
                <div className="text-[11px] text-zinc-500">{closed ? `${won} de ${closed} finalizados` : "nenhum lead finalizado ainda"}</div>
                {rate !== null && <div className="funnel-track mt-1.5 w-24 ml-auto" aria-hidden="true"><span className="funnel-seg" style={{ width: `${rate}%`, background: "#22d3ee" }} /></div>}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-4">
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 min-w-0">
                <div className="text-[11px] text-zinc-500 truncate">Em andamento</div>
                <div className="mono text-xl font-bold text-white">{active}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 min-w-0">
                <div className="text-[11px] text-zinc-500 truncate">Conquistados</div>
                <div className="mono text-xl font-bold text-[#22d3ee]">{won}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 min-w-0">
                <div className="text-[11px] text-zinc-500 truncate">Perdidos</div>
                <div className="mono text-xl font-bold text-zinc-200">{lost}</div>
              </div>
            </div>
            <div className="divider my-4" />
            <div className="funnel-track" role="img" aria-label="Distribuição dos leads por etapa">
              {STAGES.map(([s, c]) => { const n = leads.filter(l => l.stage === s).length; const w = leads.length ? (n / leads.length) * 100 : 0; return w > 0 ? <span key={s} className="funnel-seg" style={{ width: `${w}%`, background: c }} title={`${s}: ${n}`} /> : null; })}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1 mt-2.5">
              {STAGES.map(([s, c]) => { const n = leads.filter(l => l.stage === s).length; return (
                <span key={s} className="list-row py-1.5 px-2 text-[11px] text-zinc-400 min-w-0"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: c }} /><span className="truncate">{s}</span><b className="text-zinc-200 mono ml-auto shrink-0">{n}</b></span>); })}
            </div>
          </section>
        );
      })()}
      {loading && !leads.length ? <SkeletonList rows={3} /> : error ? <ErrorBox message={error} onRetry={reload} /> : leads.length === 0 ? (
        <EmptyState title="Seu funil está vazio" description="Salve leads no Hunter para eles aparecerem aqui, já com Lead Score e contato." action={<Link href="/hunter" className="btn">Ir para o Hunter</Link>} />
      ) : (
        <>
        {/* Seletor de etapas — só no mobile (md:hidden). Desktop usa o quadro inteiro. */}
        <div className="md:hidden fade-up-1" aria-label="Ir para uma etapa">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Etapa anterior" disabled={activeStage === 0} onClick={() => goToStage(activeStage - 1)} className="shrink-0 grid w-11 h-11 place-items-center rounded-full border border-white/10 bg-black/40 text-lg leading-none text-zinc-200 transition active:scale-95 disabled:opacity-30">‹</button>
            <div className="flex gap-1.5 overflow-x-auto flex-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {STAGES.map(([s, c], i) => {
                const n = leads.filter(l => l.stage === s).length;
                const active = i === activeStage;
                return (
                  <button key={s} type="button" onClick={() => goToStage(i)} aria-pressed={active} className="shrink-0 min-h-[44px] rounded-full border px-3 text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition active:scale-95" style={active ? { borderColor: c, background: c + "26", color: "var(--text)" } : { borderColor: "rgba(148,184,230,0.25)", color: "var(--ash)" }}>
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: c }} aria-hidden="true" /><span className="truncate max-w-[110px]">{s}</span><b className="mono">{n}</b>
                  </button>);
              })}
            </div>
            <button type="button" aria-label="Próxima etapa" disabled={activeStage === STAGES.length - 1} onClick={() => goToStage(activeStage + 1)} className="shrink-0 grid w-11 h-11 place-items-center rounded-full border border-white/10 bg-black/40 text-lg leading-none text-zinc-200 transition active:scale-95 disabled:opacity-30">›</button>
          </div>
          <p className="text-[11px] text-zinc-500 mt-1.5 text-center">Etapa {activeStage + 1} de {STAGES.length} · arraste o card pelo ⠿ ou use o seletor no card para trocar de etapa</p>
        </div>
        <div ref={scroller} onScroll={onBoardScroll} className="flex gap-3 overflow-x-auto pb-3 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 fade-up-1">{STAGES.map(([s, c], ci) => {
          const col = leads.filter(l => l.stage === s);
          return (
            <div key={s} ref={el => { colRefs.current[ci] = el; }} data-stage={s} data-over={over === s ? "true" : "false"} className="card kanban-col p-3 min-w-[248px] w-[82vw] max-w-[300px] sm:min-w-[240px] sm:w-[240px] sm:max-w-none snap-start transform-none self-start animate-rise" style={{ borderTop: `2px solid ${c}`, animationDelay: `${ci * 60}ms` }}>
              <div className="flex justify-between items-center gap-2 pb-2.5 mb-2.5 border-b border-white/5"><span className="font-bold text-sm flex items-center gap-2 min-w-0"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: c, boxShadow: `0 0 10px ${c}` }} aria-hidden="true" /><span className="truncate">{s}</span></span><span className="mono text-xs rounded-full px-2 py-0.5 font-bold shrink-0" style={{ background: c + "26", color: c }}>{col.length}</span></div>
              <div className="space-y-2 min-h-[72px]">
                {col.map(l => <LeadCard key={l.id} l={l} dragging={drag?.id === l.id} onGrip={e => startDrag(e, l)} onMove={st => moveLead(l.id, st)} />)}
                {col.length === 0 && <div className="rounded-2xl border border-dashed border-cyan-400/20 bg-black/20 text-xs text-zinc-500 text-center py-6 px-2 transition-colors select-none">＋ Solte um lead aqui</div>}
              </div>
            </div>);
        })}</div>
        </>
      )}
      {drag && dragged && <div className="kanban-ghost card p-0" style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w }}><LeadCard l={dragged} /></div>}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

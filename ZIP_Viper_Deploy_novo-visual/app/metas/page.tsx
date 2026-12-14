"use client";
import { useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import ProgressRing from "../../components/ui/ProgressRing";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import ConfirmModal from "../../components/ui/ConfirmModal";
import { useToastState } from "../../components/ui/useToastState";
import { useLoad } from "../../lib/use-load";
import { addGoal, listGoals, listSales, removeGoal, updateGoal, type Goal, type Period } from "../../lib/data";
import { brl, fmtDateBr, parseAmountBRL, totals, type Sale } from "../../lib/stats";

const RINGS: [Period, string][] = [["Dia", "Meta do Dia"], ["Semana", "Meta Semanal"], ["Mês", "Meta Mensal"]];

export default function Metas() {
  const { data, loading, error, reload } = useLoad<{ goals: Goal[]; sales: Sale[] }>(async () => ({ goals: await listGoals(), sales: await listSales() }), { goals: [], sales: [] });
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState(""); const [value, setValue] = useState(""); const [period, setPeriod] = useState<Period>("Dia"); const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false); const [formErr, setFormErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<Goal | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const t = useToastState();
  const tot = totals(data.sales);
  const done = (p: Period) => p === "Dia" ? tot.hoje : p === "Semana" ? tot.semana : tot.mes;
  const ringGoal = (p: Period) => [...data.goals].reverse().find(g => g.period === p);
  const ringIds = new Set(RINGS.map(([p]) => ringGoal(p)?.id).filter(Boolean));
  const others = data.goals.filter(g => !ringIds.has(g.id));

  function openForm(p?: Period, label?: string, goal?: Goal) {
    if (goal?.id) {
      // Editar a meta que já existe no anel: atualiza a linha, não cria outra.
      setEditingId(goal.id); setPeriod(goal.period); setName(goal.name); setValue(String(goal.value)); setDeadline(goal.deadline ?? "");
    } else {
      setEditingId(null);
      if (p) { setPeriod(p); setName(label ?? ""); }
      setValue(""); setDeadline("");
    }
    setFormErr(""); setOpen(true);
    setTimeout(() => form.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); // rola DENTRO do painel, sem trocar de página
  }
  async function add() {
    // Parser BRL da Central: "1.000,00" = 1000 e "5.000" = 5000
    // (o parseFloat antigo salvava R$ 1 e R$ 5 — F-05).
    const v = parseAmountBRL(value);
    if (!name.trim()) return setFormErr("Dê um nome para a meta.");
    if (!(v > 0)) return setFormErr("Informe um valor maior que zero.");
    setBusy(true); setFormErr("");
    try {
      if (editingId) { await updateGoal(editingId, { name: name.trim(), value: v, period, deadline: deadline || undefined }); t.show("Meta atualizada."); }
      else { await addGoal({ name: name.trim(), value: v, period, deadline: deadline || undefined }); t.show("Meta salva."); }
      setOpen(false); setEditingId(null); setName(""); setValue(""); setDeadline(""); await reload();
    }
    catch { setFormErr("Não foi possível salvar a meta. Tente de novo."); }
    finally { setBusy(false); }
  }
  async function remove(g: Goal) {
    if (!g.id) return;
    try { await removeGoal(g.id); if (g.id === editingId) { setEditingId(null); setOpen(false); } t.show("Meta removida.", "info"); await reload(); } catch { t.show("Não foi possível remover a meta.", "error"); }
  }

  return (
    <div className="space-y-5 page-enter">
      <PageHeader eyebrow="Receita · Objetivos" title="Metas" description="Defina quanto quer faturar por dia, semana e mês e acompanhe o progresso das vendas registradas na Central."
        actions={<button className="btn btn-shine" aria-expanded={open} onClick={() => { if (open) { setOpen(false); setEditingId(null); } else openForm(); }}>{open ? "Fechar" : "+ Adicionar meta"}</button>} />

      {open && (
        <div ref={form} className="card card-premium glow p-5 sm:p-6 grid sm:grid-cols-2 gap-x-4 gap-y-4 animate-rise" id="painel-adicionar-meta">
          <div className="sm:col-span-2 flex flex-wrap items-start justify-between gap-2">
            <h2 className="section-title flex items-center gap-2"><span className="icon-chip" aria-hidden="true">◎</span>{editingId ? "Editar meta" : "Nova meta"}</h2>
            <span className="hint">O progresso é calculado das vendas registradas.</span>
          </div>
          <label className="font-medium">Nome<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Vender 5 sites" /></label>
          <label className="font-medium">Valor (R$)<input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="Ex.: 5.000,00" /></label>
          <label className="font-medium">Período<select value={period} onChange={e => setPeriod(e.target.value as Period)}><option value="Dia">Dia</option><option value="Semana">Semana</option><option value="Mês">Mês</option></select></label>
          <label className="font-medium">Prazo (opcional)<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
          {formErr && <p role="alert" className="text-sm text-red-300 sm:col-span-2 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 flex items-start gap-2"><span aria-hidden="true" className="font-bold shrink-0">!</span><span>{formErr}</span></p>}
          <div className="divider sm:col-span-2" aria-hidden="true" />
          <div className="sm:col-span-2 flex flex-wrap items-center gap-2"><button className="btn btn-shine" onClick={add} disabled={busy}>{busy ? "Salvando…" : editingId ? "Salvar alterações" : "Salvar meta"}</button><button className="btn-ghost" onClick={() => { setOpen(false); setEditingId(null); }}>Cancelar</button></div>
        </div>)}

      {loading && !data.goals.length && !data.sales.length ? <SkeletonList rows={2} /> : error ? <ErrorBox message={error} onRetry={reload} /> : (<>
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 fade-up" aria-label="Metas do dia, da semana e do mês">
          {RINGS.map(([p, title], i) => { const g = ringGoal(p); return <div key={p} className="animate-rise min-w-0" style={{ animationDelay: `${i * 70}ms` }}><ProgressRing title={g?.name ?? title} period={p === "Dia" ? "Hoje" : p === "Semana" ? "Últimos 7 dias" : "Este mês"} target={g?.value} done={done(p)} onSetGoal={() => openForm(p, title, g)} onRemove={g ? () => setConfirmDelete(g) : undefined} /></div>; })}
        </section>
        {(() => {
          const defined = RINGS.map(([p]) => ringGoal(p)).filter((g): g is Goal => !!g && g.value > 0);
          if (!defined.length) return null;
          const avg = Math.round(defined.reduce((a, g) => a + Math.min(100, (done(g.period) / g.value) * 100), 0) / defined.length);
          return (
            <section className="card card-premium glow p-5 sm:p-6 fade-up-1" aria-label="Progresso geral das metas">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="eyebrow">Resumo</span>
                  <h2 className="section-title mt-1">Progresso geral</h2>
                  <p className="hint mt-0.5">Média das metas definidas</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 min-w-0">
                  {avg >= 100 && <span className="badge badge-green">Todas as metas batidas!</span>}
                  <b className="mono text-3xl text-cyan-400">{avg}%</b>
                </div>
              </div>
              <div className="funnel-track h-2.5 mt-4" role="img" aria-label={`Progresso geral: ${avg}%`}><span className="funnel-seg" style={{ width: `${avg}%`, background: "linear-gradient(90deg,#22d3ee,#2563eb,#a855f7)" }} /></div>
              <div className="divider" aria-hidden="true" />
              <dl className="grid grid-cols-3 gap-3 text-center">
                <div className="min-w-0"><dt className="hint">Hoje</dt><dd className="mono text-sm sm:text-base text-zinc-100 mt-0.5 truncate">{brl(tot.hoje)}</dd></div>
                <div className="min-w-0"><dt className="hint">Semana</dt><dd className="mono text-sm sm:text-base text-zinc-100 mt-0.5 truncate">{brl(tot.semana)}</dd></div>
                <div className="min-w-0"><dt className="hint">Mês</dt><dd className="mono text-sm sm:text-base text-zinc-100 mt-0.5 truncate">{brl(tot.mes)}</dd></div>
              </dl>
            </section>
          );
        })()}
        <section aria-label="Outras metas">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="section-title">Outras metas</h2>
            {others.length > 0 && <span className="badge badge-gray">{others.length} {others.length === 1 ? "meta" : "metas"}</span>}
          </div>
          {others.length === 0 ? <EmptyState title="Nenhuma outra meta" description="Crie metas extras com nome e prazo, como “Vender 5 sites”." action={<button className="btn btn-shine" onClick={() => openForm()}>+ Adicionar meta</button>} /> : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 fade-up-2">{others.map((g, i) => { const d = done(g.period), pct = Math.min(100, Math.round((d / g.value) * 100)); return (
              <article key={g.id ?? i} className="card card-premium hover-lift p-5 animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
                <div className="flex justify-between items-start gap-3"><b className="break-words min-w-0 leading-snug">{g.name}</b><span className="mono text-sm sm:text-base text-cyan-400 shrink-0">{brl(g.value)}</span></div>
                <div className="flex flex-wrap items-center gap-2 mt-2"><span className="badge badge-gray">{g.period}</span>{g.deadline ? <span className="hint">até {fmtDateBr(g.deadline)}</span> : null}{pct >= 100 && <span className="badge badge-green">Meta batida!</span>}</div>
                <div className="funnel-track h-2 mt-4"><span className="funnel-seg" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#22d3ee,#2563eb,#a855f7)" }} /></div>
                <div className="flex justify-between items-baseline gap-2 text-sm mt-2.5"><span className="text-zinc-400">Faturado <b className="mono text-zinc-100">{brl(d)}</b></span><b className="mono text-cyan-400">{pct}%</b></div>
                {g.id && <><div className="divider" aria-hidden="true" /><button type="button" onClick={() => setConfirmDelete(g)} className="btn-danger text-xs rounded-lg px-3.5 py-2 transition-colors">Remover</button></>}</article>); })}</div>)}
        </section>
      </>)}
      {confirmDelete && (
        <ConfirmModal
          title="Remover esta meta?"
          message={`A meta “${confirmDelete.name}” (${brl(confirmDelete.value)} · ${confirmDelete.period}) será apagada, sem desfazer. As vendas registradas não são afetadas.`}
          confirmLabel="Remover meta"
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => { const g = confirmDelete; setConfirmDelete(null); void remove(g); }}
        />
      )}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

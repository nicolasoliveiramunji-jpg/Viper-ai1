"use client";
import { useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import ProgressRing from "../../components/ui/ProgressRing";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { useLoad } from "../../lib/use-load";
import { addGoal, listGoals, listSales, removeGoal, type Goal, type Period } from "../../lib/data";
import { brl, fmtDateBr, totals, type Sale } from "../../lib/stats";

const RINGS: [Period, string][] = [["Dia", "Meta do Dia"], ["Semana", "Meta Semanal"], ["Mês", "Meta Mensal"]];

export default function Metas() {
  const { data, loading, error, reload } = useLoad<{ goals: Goal[]; sales: Sale[] }>(async () => ({ goals: await listGoals(), sales: await listSales() }), { goals: [], sales: [] });
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""); const [value, setValue] = useState(""); const [period, setPeriod] = useState<Period>("Dia"); const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false); const [formErr, setFormErr] = useState("");
  const form = useRef<HTMLDivElement>(null);
  const t = useToastState();
  const tot = totals(data.sales);
  const done = (p: Period) => p === "Dia" ? tot.hoje : p === "Semana" ? tot.semana : tot.mes;
  const ringGoal = (p: Period) => [...data.goals].reverse().find(g => g.period === p);
  const ringIds = new Set(RINGS.map(([p]) => ringGoal(p)?.id).filter(Boolean));
  const others = data.goals.filter(g => !ringIds.has(g.id));

  function openForm(p?: Period, label?: string) {
    if (p) { setPeriod(p); setName(label ?? ""); }
    setFormErr(""); setOpen(true);
    setTimeout(() => form.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); // rola DENTRO do painel, sem trocar de página
  }
  async function add() {
    const v = parseFloat(value.replace(",", "."));
    if (!name.trim()) return setFormErr("Dê um nome para a meta.");
    if (!(v > 0)) return setFormErr("Informe um valor maior que zero.");
    setBusy(true); setFormErr("");
    try { await addGoal({ name: name.trim(), value: v, period, deadline: deadline || undefined }); t.show("Meta salva."); setOpen(false); setName(""); setValue(""); setDeadline(""); await reload(); }
    catch { setFormErr("Não foi possível salvar a meta. Tente de novo."); }
    finally { setBusy(false); }
  }
  async function remove(g: Goal) {
    if (!g.id) return;
    try { await removeGoal(g.id); t.show("Meta removida.", "info"); await reload(); } catch { t.show("Não foi possível remover a meta.", "error"); }
  }

  return (
    <div className="space-y-5 page-enter">
      <PageHeader eyebrow="Receita · Objetivos" title="Metas" description="O progresso sai das vendas registradas na Central de Vendas. Defina quanto você quer faturar por dia, semana e mês."
        actions={<button className="btn btn-shine" onClick={() => open ? setOpen(false) : openForm()}>{open ? "Fechar" : "+ Adicionar meta"}</button>} />

      {open && (
        <div ref={form} className="card card-premium glow p-5 grid sm:grid-cols-2 gap-3 animate-rise" id="painel-adicionar-meta">
          <h2 className="section-title sm:col-span-2 flex items-center gap-2"><span className="icon-chip" aria-hidden="true">◎</span>Nova meta</h2>
          <label>Nome<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Vender 5 sites" /></label>
          <label>Valor (R$)<input inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} placeholder="5000" /></label>
          <label>Período<select value={period} onChange={e => setPeriod(e.target.value as Period)}><option value="Dia">Dia</option><option value="Semana">Semana</option><option value="Mês">Mês</option></select></label>
          <label>Prazo (opcional)<input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
          {formErr && <p role="alert" className="text-sm text-red-300 sm:col-span-2 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2">{formErr}</p>}
          <div className="sm:col-span-2 flex gap-2"><button className="btn btn-shine" onClick={add} disabled={busy}>{busy ? "Salvando…" : "Salvar meta"}</button><button className="btn-ghost" onClick={() => setOpen(false)}>Cancelar</button></div>
        </div>)}

      {loading && !data.goals.length && !data.sales.length ? <SkeletonList rows={2} /> : error ? <ErrorBox message={error} onRetry={reload} /> : (<>
        <section className="grid md:grid-cols-3 gap-3 fade-up" aria-label="Metas do dia, da semana e do mês">
          {RINGS.map(([p, title], i) => { const g = ringGoal(p); return <div key={p} className="animate-rise" style={{ animationDelay: `${i * 70}ms` }}><ProgressRing title={g?.name ?? title} period={p === "Dia" ? "Hoje" : p === "Semana" ? "Últimos 7 dias" : "Este mês"} target={g?.value} done={done(p)} onSetGoal={() => openForm(p, title)} onRemove={g ? () => remove(g) : undefined} /></div>; })}
        </section>
        {(() => {
          const defined = RINGS.map(([p]) => ringGoal(p)).filter((g): g is Goal => !!g && g.value > 0);
          if (!defined.length) return null;
          const avg = Math.round(defined.reduce((a, g) => a + Math.min(100, (done(g.period) / g.value) * 100), 0) / defined.length);
          return (
            <section className="card card-premium p-5 fade-up-1" aria-label="Progresso geral das metas">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="section-title">Progresso geral</h2>
                  <p className="hint mt-0.5">Média das metas definidas · faturado hoje {brl(tot.hoje)} · na semana {brl(tot.semana)} · no mês {brl(tot.mes)}</p>
                </div>
                <b className="mono text-2xl text-emerald-400">{avg}%</b>
              </div>
              <div className="funnel-track !h-2.5 mt-4" role="img" aria-label={`Progresso geral: ${avg}%`}><span className="funnel-seg" style={{ width: `${avg}%`, background: "linear-gradient(90deg,#059669,#34d399,#2bf09a)" }} /></div>
            </section>
          );
        })()}
        <section aria-label="Outras metas">
          <h2 className="section-title mb-3">Outras metas</h2>
          {others.length === 0 ? <EmptyState title="Nenhuma outra meta" description="Crie metas extras com nome e prazo, como “Vender 5 sites”." action={<button className="btn-ghost" onClick={() => openForm()}>+ Adicionar meta</button>} /> : (
            <div className="grid md:grid-cols-2 gap-3 fade-up-2">{others.map((g, i) => { const d = done(g.period), pct = Math.min(100, Math.round((d / g.value) * 100)); return (
              <div key={g.id ?? i} className="card p-5 animate-rise" style={{ animationDelay: `${i * 60}ms` }}><div className="flex justify-between gap-2"><b className="break-words min-w-0">{g.name}</b><span className="mono text-sm text-zinc-300 shrink-0">{brl(g.value)}</span></div>
                <div className="text-xs text-zinc-500 mt-1">{g.period}{g.deadline ? ` · até ${fmtDateBr(g.deadline)}` : ""}</div>
                <div className="funnel-track !h-2 mt-4"><span className="funnel-seg" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#059669,#34d399)" }} /></div>
                <div className="flex justify-between text-sm mt-2"><span className="text-zinc-400">Faturado {brl(d)}</span><b className="mono text-emerald-400">{pct}%</b></div>
                {g.id && <button type="button" onClick={() => remove(g)} className="text-xs text-zinc-500 hover:text-red-300 mt-3 transition-colors">Remover</button>}</div>); })}</div>)}
        </section>
      </>)}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

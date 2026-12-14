"use client";
import { useEffect, useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import SaleCelebration from "../../components/SaleCelebration";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import { useLoad } from "../../lib/use-load";
import { addSale, listSales } from "../../lib/data";
import { playMoneyClick } from "../../lib/sound";
import { playHappyNation, preloadHappyNation, stopHappyNation } from "../../lib/happy-nation";
import { brl, fmtDateBr, localDateISO, parseAmountBRL, totals, type Sale } from "../../lib/stats";

export default function Central() {
  const { data: sales, setData, loading, error, reload } = useLoad<Sale[]>(listSales, []);
  const [client, setClient] = useState(""); const [amount, setAmount] = useState(""); const [date, setDate] = useState(localDateISO());
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [celebration, setCelebration] = useState<Sale | null>(null);
  const clientRef = useRef<HTMLInputElement>(null);
  const tot = totals(sales);
  // Pré-carrega a Happy Nation escondida: no clique ela toca JUNTO com o dinheiro.
  useEffect(() => { preloadHappyNation(); }, []);
  async function register(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = parseAmountBRL(amount);
    if (!client.trim()) { setErr("Informe o nome do cliente."); return; }
    if (!(v > 0)) { setErr("Informe um valor maior que zero (ex.: 100 ou 1.000,00)."); return; }
    if (!date) { setErr("Informe a data da venda."); return; }
    if (date > localDateISO()) { setErr("A data da venda não pode ser no futuro."); return; }
    setBusy(true); setErr("");
    // Celebração começa AQUI, depois de validar, no clique/toque E no
    // Enter do teclado (antes era onPointerDown: teclado não tocava
    // nada e clique inválido podia tocar). Dinheiro + Happy Nation
    // juntos, sem vídeo e sem blip — como o dono aprovou.
    playMoneyClick();
    playHappyNation();
    try {
      const saved = await addSale({ client: client.trim(), amount: v, date });
      // Mostra na hora (lista + faturado) com a venda que o banco devolveu;
      // o reload em seguida só confirma com a lista completa.
      setData(prev => [...prev, saved]);
      setClient(""); setAmount(""); setDate(localDateISO());
      setCelebration(saved);
      void reload();
    } catch (ex) {
      stopHappyNation();
      setErr(ex instanceof Error && ex.message ? ex.message : "Não foi possível registrar a venda. Tente de novo.");
    } finally { setBusy(false); }
  }
  function registerAnother() {
    setCelebration(null);
    requestAnimationFrame(() => {
      clientRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      clientRef.current?.focus();
    });
  }
  return (
    <div className="space-y-5 page-enter">
      <PageHeader eyebrow="Receita · Registrar venda" title="Central de Vendas" description="Registre cada venda aqui e acompanhe quanto já faturou. É o único lugar de registro de vendas da AURORA AI." />
      <div className="grid md:grid-cols-[minmax(0,26rem)_1fr] gap-4 items-start">
        <form onSubmit={register} className="card card-premium hero-band glow p-5 space-y-4 fade-up">
          <div>
            <p className="eyebrow">Nova venda</p>
            <h2 className="section-title flex items-center gap-2 mt-1"><span className="icon-chip" aria-hidden="true">R$</span>Registrar venda</h2>
          </div>
          <div className="divider" aria-hidden="true" />
          <label>Cliente<input ref={clientRef} value={client} onChange={e => setClient(e.target.value)} placeholder="Nome do cliente" /></label>
          <label>Valor (R$)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0,00" /></label>
          <label>Data<input type="date" value={date} max={localDateISO()} onChange={e => setDate(e.target.value)} required /></label>
          {err && <p role="alert" className="text-sm text-red-300 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2">{err}</p>}
          <button type="submit" data-money-sound className="btn btn-shine glow anim-glow w-full py-3 text-base" disabled={busy}>
            {busy ? "Registrando…" : "💸 Registrar venda"}
          </button>
          <p className="hint text-center">Só registrar: cliente, valor e data. Aparece em Sales e no faturamento.</p>
        </form>
        <div className="space-y-3 fade-up-1">
          <div className="grid grid-cols-2 gap-3 content-start">{[["Hoje", tot.hoje], ["Últimos 7 dias", tot.semana], ["Este mês", tot.mes], ["Total", tot.total]].map(([l, v], i) => <div key={l as string} className="card stat-card hover-lift p-3 sm:p-4 min-w-0 animate-rise" style={{ animationDelay: `${i * 60}ms` }}><div className="text-xs text-zinc-400 flex items-center gap-2">{(l as string) === "Hoje" && <span className="pulse-dot" aria-hidden="true" />}{l}</div><div className="mono text-lg md:text-xl font-bold text-cyan-400 mt-1 leading-tight break-words">{brl(v as number)}</div></div>)}
            <div className="card stat-card hover-lift p-3 sm:p-4 min-w-0 col-span-2 animate-rise" style={{ animationDelay: "240ms" }}><div className="text-xs text-zinc-400">Ticket médio</div><div className="mono text-lg md:text-xl font-bold text-cyan-400 mt-1 leading-tight break-words">{sales.length ? brl(tot.total / sales.length) : "—"}</div><div className="text-[11px] text-zinc-500 mt-1">{sales.length ? `${sales.length} venda${sales.length > 1 ? "s" : ""} registrada${sales.length > 1 ? "s" : ""}` : "Nenhuma venda registrada ainda"}</div></div>
          </div>
          <div className="card overflow-hidden fade-up-2">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
              <h2 className="section-title">Últimas vendas</h2>
              {sales.length > 0 && <span className="badge badge-green shrink-0">{sales.length} no total</span>}
            </div>
            <div className="divider mx-4" aria-hidden="true" />
            {loading && sales.length === 0 ? <div className="px-4 pb-4"><SkeletonList rows={3} /></div> : error && sales.length === 0 ? <div className="px-4 pb-4"><ErrorBox message={error} onRetry={reload} /></div> : sales.length === 0 ? <div className="px-4 pb-4"><EmptyState title="Nenhuma venda registrada ainda" description="Registre a primeira venda no formulário — ela aparece aqui e no faturamento." /></div> : <ul className="divide-y divide-white/5">{[...sales].reverse().slice(0, 5).map((s, i) => (
              <li key={s.id ?? i} className="list-row flex items-center gap-3 px-4 py-3 text-sm">
                <span className="avatar avatar-sm shrink-0 ring-1 ring-cyan-400/25" aria-hidden="true">{(s.client || "?").trim().charAt(0).toUpperCase()}</span>
                <span className="min-w-0 flex-1 break-words">{s.client}<span className="block text-xs text-zinc-500 mt-0.5">{fmtDateBr(s.date)}</span></span>
                <b className="mono text-cyan-400 shrink-0">{brl(s.amount)}</b>
              </li>
            ))}</ul>}
          </div>
        </div>
      </div>
      {celebration && (
        <SaleCelebration
          sale={celebration}
          total={tot.total}
          onClose={() => setCelebration(null)}
          onRegisterAnother={registerAnother}
        />
      )}
    </div>
  );
}

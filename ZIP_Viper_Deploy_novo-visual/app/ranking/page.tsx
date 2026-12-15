"use client";
// AURORA Ranking — SOMENTE quem fez mais vendas no mês.
// Missões vivem no card da Central de comando; X1 tem página própria.
import { useCallback, useEffect, useState } from "react";
import Avatar from "../../components/Avatar";
import PageHeader from "../../components/ui/PageHeader";
import { authedFetch } from "../../lib/authed-fetch";

interface RankRow {
  id: string; name: string; avatarUrl: string | null;
  isOwner: boolean; isYou: boolean;
  salesMonthCount: number; salesMonthAmountCents: number; position: number;
}
interface Payload {
  ranking: RankRow[]; rankingMonth: string; rankingMonthLabel: string; myPosition: number | null;
}

const MEDALS = ["🥇", "🥈", "🥉"];
const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const salesLabel = (n: number) => `${n} ${n === 1 ? "venda" : "vendas"} no mês`;

export default function RankingPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await authedFetch("/api/ranking", { cache: "no-store" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload?.error || "Não foi possível carregar o ranking.");
      setData(payload); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar o ranking."); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const ranking = data?.ranking ?? [];
  const podium = ranking.slice(0, 3);
  const rest = ranking.slice(3);
  const me = ranking.find((r) => r.isYou);
  const nobodySold = ranking.length > 0 && ranking.every((r) => r.salesMonthCount === 0);

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="AURORA Ranking"
        title={data ? `Vendas de ${data.rankingMonthLabel} 🏆` : "Ranking de vendas do mês 🏆"}
        description="Só conta venda registrada no mês: quem fez mais vendas fica na frente. Empate na quantidade, desempata pelo valor vendido."
      />

      {error && (
        <div className="card p-4 text-sm text-red-300" role="alert">
          {error}{" "}
          <button type="button" className="underline font-bold" onClick={() => void load()}>Tentar de novo</button>
        </div>
      )}
      {!data && !error && <div className="card p-6 text-zinc-400 text-sm">Carregando ranking do mês…</div>}

      {data && (
        <section aria-label={`Ranking de vendas de ${data.rankingMonthLabel}`} className="space-y-4">
          {me && (
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3 animate-rise">
              <div>
                <p className="text-xs text-zinc-400">Sua posição em {data.rankingMonthLabel}</p>
                <p className="text-2xl font-black">{me.position}º lugar</p>
              </div>
              <div className="text-right">
                <p className="font-black text-cyan-200">{salesLabel(me.salesMonthCount)}</p>
                <p className="text-sm text-zinc-400">{money(me.salesMonthAmountCents)} vendidos</p>
              </div>
            </div>
          )}

          {nobodySold && (
            <p className="text-center text-sm text-zinc-400">
              Ninguém vendeu ainda em {data.rankingMonthLabel}. Registra a primeira venda e estreia no topo 🚀
            </p>
          )}

          {ranking.length === 0 ? (
            <div className="card p-6 text-center text-zinc-400 text-sm">Nenhum membro ativo no ranking ainda.</div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end">
                {[podium[1], podium[0], podium[2]].map((r, i) => r ? (
                  <div key={r.id} className={`card p-3 text-center animate-rise ${i === 1 ? "py-5 border-cyan-400/40" : ""} ${r.isYou ? "ring-1 ring-cyan-400/60" : ""}`}>
                    <div className="text-2xl" aria-hidden="true">{MEDALS[[1, 0, 2][i]]}</div>
                    <div className="flex justify-center my-2"><Avatar name={r.name} src={r.avatarUrl} size={i === 1 ? 56 : 44} /></div>
                    <div className="font-bold text-sm truncate">{r.name}{r.isYou ? " (você)" : ""}{r.isOwner ? " 👑" : ""}</div>
                    <div className="text-sm font-black text-cyan-200 mt-1">{salesLabel(r.salesMonthCount)}</div>
                    <div className="text-xs text-zinc-400">{money(r.salesMonthAmountCents)}</div>
                  </div>
                ) : <div key={i} />)}
              </div>

              <div className="card divide-y divide-white/5 overflow-hidden">
                {rest.map((r) => (
                  <div key={r.id} className={`flex items-center gap-3 px-4 py-3 ${r.isYou ? "bg-cyan-400/10" : ""}`}>
                    <span className="w-8 text-center font-black text-zinc-400">{r.position}º</span>
                    <Avatar name={r.name} src={r.avatarUrl} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm truncate">{r.name}{r.isYou ? " (você)" : ""}{r.isOwner ? " 👑" : ""}</div>
                      <div className="text-xs text-zinc-500">{money(r.salesMonthAmountCents)} vendidos no mês</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black">{r.salesMonthCount}</div>
                      <div className="text-xs text-zinc-500">{r.salesMonthCount === 1 ? "venda" : "vendas"}</div>
                    </div>
                  </div>
                ))}
                {rest.length === 0 && (
                  <p className="px-4 py-3 text-sm text-zinc-500 text-center">Só o pódio por enquanto — chama a tropa pra competir.</p>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

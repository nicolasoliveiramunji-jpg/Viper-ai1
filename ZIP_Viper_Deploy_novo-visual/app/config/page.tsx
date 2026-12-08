"use client";
import { useEffect, useState } from "react";
import { PLANS, getChosenPlan, formatPlanPrice, type Plan } from "../../lib/plans";
const TABS = ["Perfil", "Aparência", "Notificações", "Segurança", "Dispositivos", "Assinatura e Planos", "Preferências"];
export default function Config() {
  const [tab, setTab] = useState("Perfil"); const [name, setName] = useState("Nicolas");
  const [chosen, setChosen] = useState<Plan | null>(null);
  useEffect(() => { setChosen(getChosenPlan()); }, []);
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">Configurações</h1>
      <div className="flex flex-wrap gap-2">{TABS.map(t => <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 rounded-lg text-sm ${tab === t ? "bg-emerald-500 text-black font-bold" : "border border-zinc-700"}`}>{t}</button>)}</div>
      <div className="card p-4">
        {tab === "Perfil" && <><label>Nome<input value={name} onChange={e => setName(e.target.value)} /></label><p className="text-sm text-zinc-400 mt-2">Foto, plano e função aparecem aqui. Salvo no perfil (Supabase) quando configurado.</p></>}
        {tab === "Aparência" && <p>Tema: preto profundo + verde esmeralda. Claro/escuro e densidade podem ser ajustados aqui.</p>}
        {tab === "Notificações" && <p>Ative ou desative avisos de novos leads, vendas e metas.</p>}
        {tab === "Segurança" && <p>Senha e sessões. Login com Google/telefone: <b>não conectado</b> — configure o provedor no Supabase (veja o README).</p>}
        {tab === "Dispositivos" && <p>Dispositivo atual: navegador (user agent do seu aparelho). Sessões ativas aparecem aqui quando o Supabase Auth estiver ligado.</p>}
        {tab === "Assinatura e Planos" && <div className="space-y-2">
          <p>Seu plano atual: <b>{chosen ? `${chosen.name} — ${formatPlanPrice(chosen)}` : "nenhum plano escolhido neste navegador"}</b>.</p>
          <ul className="text-sm text-zinc-300 space-y-1">{PLANS.map((p) => <li key={p.id}>• <b>{p.name}</b>: {formatPlanPrice(p)}{p.bestValue ? " — Melhor valor (paga uma vez, usa para sempre)" : ""}</li>)}</ul>
          <p className="text-sm text-zinc-400">Valores definidos pelo dono. Pagamento real: <b>não conectado</b> — o pagamento é configurado pelo dono (veja o README). Nenhum pagamento é processado aqui.</p>
        </div>}
        {tab === "Preferências" && <p>Moeda (BRL/USD/EUR), idioma e metas do dia/semana/mês.</p>}
      </div>
    </div>
  );
}

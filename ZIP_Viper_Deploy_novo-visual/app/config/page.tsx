"use client";
import { useState } from "react";
const TABS = ["Perfil", "Aparência", "Notificações", "Segurança", "Dispositivos", "Assinatura e Planos", "Preferências"];
export default function Config() {
  const [tab, setTab] = useState("Perfil"); const [name, setName] = useState("Nicolas");
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">Configurações</h1>
      <div className="flex flex-wrap gap-2">{TABS.map(t => <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 rounded-lg text-sm ${tab === t ? "bg-emerald-500 text-black font-bold" : "border border-zinc-700"}`}>{t}</button>)}</div>
      <div className="card p-4">
        {tab === "Perfil" && <><label>Nome<input value={name} onChange={e => setName(e.target.value)} /></label><p className="text-sm text-zinc-400 mt-2">Foto, plano e função aparecem aqui. Salvo no perfil (Supabase) quando configurado.</p></>}
        {tab === "Aparência" && <p>Tema: preto profundo + verde esmeralda. Claro/escuro e densidade podem ser ajustados aqui.</p>}
        {tab === "Notificações" && <p>Ative ou desative avisos de novos leads, vendas e metas.</p>}
        {tab === "Segurança" && <p>Senha e sessões. Login com Google/telefone: <b>não conectado</b> — configure o provedor no Supabase (veja o README).</p>}
        {tab === "Dispositivos" && <p>Dispositivo atual: navegador (user agent do seu aparelho). Sessões ativas aparecem aqui quando o Supabase Auth estiver ligado.</p>}
        {tab === "Assinatura e Planos" && <p>Planos: <b>Mensal, Trimestral, Anual e Vitalício</b>. Preços: <b>a definir pelo dono</b> — nenhum preço inventado. Pagamento real: <b>não conectado</b> — configure o Stripe (veja o README).</p>}
        {tab === "Preferências" && <p>Moeda (BRL/USD/EUR), idioma e metas do dia/semana/mês.</p>}
      </div>
    </div>
  );
}

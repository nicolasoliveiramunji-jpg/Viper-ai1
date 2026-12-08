"use client";
import { useState } from "react";
export default function Admin() {
  const [isOwner, setIsOwner] = useState(false);
  const [prices, setPrices] = useState({ mensal: "", trimestral: "", anual: "", vitalicio: "" });
  if (!isOwner) return (
    <div className="card p-6 max-w-md mx-auto space-y-3"><h1 className="text-2xl font-black">Painel do Dono</h1>
      <p className="text-sm text-zinc-400">Área só para o dono. Neste projeto de demonstração, confirme que você é o dono para continuar. No deploy real, o acesso é verificado pela função (role) do usuário no Supabase — nunca confie só no botão do navegador.</p>
      <button className="btn" onClick={() => setIsOwner(true)}>Sou o dono — Entrar</button></div>
  );
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">Painel do Dono</h1>
      <p className="text-sm text-zinc-400">Preços dos planos — configuráveis por você. Nenhum preço inventado: deixe em branco até definir.</p>
      <div className="card p-4 grid md:grid-cols-2 gap-3">
        {([["mensal", "Mensal"], ["trimestral", "Trimestral"], ["anual", "Anual"], ["vitalicio", "Vitalício"]] as const).map(([k, l]) => (
          <label key={k}>{l} (R$)<input type="number" value={prices[k]} onChange={e => setPrices({ ...prices, [k]: e.target.value })} placeholder="A definir" /></label>
        ))}
      </div>
      <button className="btn" onClick={() => { localStorage.setItem("viper_prices", JSON.stringify(prices)); alert("Preços salvos (neste navegador). No Supabase, salve na tabela plan_offers."); }}>Salvar Preços</button>
      <p className="text-sm text-zinc-400">Usuários, assinaturas e pagamentos aparecem aqui quando o Supabase estiver configurado e a Sunize estiver ligada (pagamentos na tabela <code>payments</code>, gateway <code>sunize</code>). A Cakto e o Mercado Pago continuam no código como alternativas, mas não são o gateway ativo.</p>
    </div>
  );
}

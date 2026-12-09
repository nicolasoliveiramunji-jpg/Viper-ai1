"use client";
import { useEffect, useState } from "react";
import PlanCheckout from "../../components/PlanCheckout";
import { PLANS, getChosenPlan, formatPlanPrice, type Plan, type PlanId, getPlanPaymentStatus, getPendingPayment, getPlanMpId, setPlanPaymentStatus, activatePlan, type PendingPayment, type PlanPaymentStatus, getPendingGateway, getPendingOrderId, type PaymentGateway } from "../../lib/plans";
import { ensureOwnProfile, loadOwnProfile } from "../../lib/profile";
import { getSupabase } from "../../lib/supabase";
// Links diretos de checkout da Kiwify (produtos criados em 2026-12-08,
// afiliados a 30%). A confirmação de pagamento da Kiwify ainda NÃO
// atualiza o plano automaticamente na Viper — o webhook da Kiwify não
// está integrado; a ativação é conferida no painel da Kiwify.
const KIWIFY_CHECKOUTS: { id: PlanId; url: string }[] = [
  { id: "mensal", url: "https://pay.kiwify.com.br/6ZoeAca" },
  { id: "trimestral", url: "https://pay.kiwify.com.br/DgZjY9q" },
  { id: "anual", url: "https://pay.kiwify.com.br/C7YveZT" },
  { id: "vitalicio", url: "https://pay.kiwify.com.br/eotIo0T" },
];
const TABS = ["Perfil", "Aparência", "Notificações", "Segurança", "Dispositivos", "Assinatura e Planos", "Preferências"];
export default function Config() {
  const [tab, setTab] = useState("Perfil"); const [name, setName] = useState("");
  const [nameMsg, setNameMsg] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [chosen, setChosen] = useState<Plan | null>(null);
  const [payStatus, setPayStatus] = useState<PlanPaymentStatus>("none");
  const [pending, setPending] = useState<PendingPayment | null>(null);
  const [mpId, setMpId] = useState<string | null>(null);
  const [gateway, setGateway] = useState<PaymentGateway>("sunize");
  const [payMsg, setPayMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { refreshPaymentState(); }, []);
  // Nome do perfil: antes era um valor fixo "Nicolas" no código — nunca
  // lido do banco. Agora carrega da própria linha `profiles` do usuário.
  useEffect(() => {
    let alive = true;
    void ensureOwnProfile().then(async () => {
      const p = await loadOwnProfile();
      if (alive && p?.name) setName(p.name);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  async function saveName() {
    const sb = getSupabase();
    if (!sb) { setNameMsg("Supabase não configurado."); return; }
    const value = name.trim();
    if (!value) { setNameMsg("Informe um nome."); return; }
    setNameBusy(true); setNameMsg("");
    try {
      const { data } = await sb.auth.getSession();
      const user = data.session?.user;
      if (!user) { setNameMsg("Faça login para salvar o nome."); setNameBusy(false); return; }
      const { error } = await sb.from("profiles").update({ name: value }).eq("id", user.id);
      setNameMsg(error ? "Não foi possível salvar o nome." : "Nome salvo no seu perfil.");
    } catch { setNameMsg("Não foi possível salvar o nome."); }
    setNameBusy(false);
  }
  function refreshPaymentState() {
    setChosen(getChosenPlan());
    setPayStatus(getPlanPaymentStatus());
    setPending(getPendingPayment());
    setGateway(getPendingGateway());
    setMpId(getPlanMpId() ?? getPendingPayment()?.mpId ?? null);
  }
  async function completePayment() {
    const p = getPendingPayment();
    if (!p) { setPayMsg("Nenhum pagamento pendente."); return; }
    setBusy(true); setPayMsg("");
    try {
      const gw = getPendingGateway();
      const url = gw === "sunize" ? "/api/sunize/checkout" : gw === "cakto" ? "/api/cakto/checkout" : "/api/mercadopago/checkout";
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: p.planId, email: p.email }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.init_point) { setPayMsg(data?.error ?? "Não foi possível abrir o checkout."); setBusy(false); return; }
      window.location.href = data.init_point as string;
    } catch { setPayMsg("Falha de rede."); setBusy(false); }
  }
  async function verifyPayment() {
    const p = getPendingPayment();
    const id = getPlanMpId() ?? p?.mpId ?? "";
    if (!id || !p) { setPayMsg("Nenhum pagamento para verificar."); return; }
    setBusy(true); setPayMsg("Conferindo na Sunize…");
    try {
      const gw = getPendingGateway();
      if (gw === "sunize") {
        const params = new URLSearchParams({ plan: p.planId });
        const orderId = getPendingOrderId() ?? "";
        if (orderId) params.set("order_id", orderId);
        else if (p.externalReference) params.set("callback", p.externalReference);
        const res = await fetch(`/api/sunize/status?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.verified) { setPayMsg(data?.error ?? "Não foi possível conferir agora."); }
        else if (data.approved || data.active) {
          activatePlan(p.planId, orderId || p.externalReference); setPayMsg("Pagamento confirmado na Sunize! Plano ativo."); refreshPaymentState();
        } else setPayMsg(`Ainda não confirmado na Sunize (status: ${data.status}).`);
        setBusy(false);
        return;
      }
      if (gw === "cakto") {
        const params = new URLSearchParams({ plan: p.planId });
        const orderId = getPendingOrderId() ?? "";
        if (orderId) params.set("order_id", orderId);
        else if (p.externalReference) params.set("callback", p.externalReference);
        const res = await fetch(`/api/cakto/status?${params.toString()}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.verified) { setPayMsg(data?.error ?? "Não foi possível conferir agora."); }
        else if (data.approved || data.active) {
          activatePlan(p.planId, orderId || p.externalReference); setPayMsg("Pagamento confirmado na Cakto! Plano ativo."); refreshPaymentState();
        } else setPayMsg(`Ainda não confirmado na Cakto (status: ${data.status}).`);
        setBusy(false);
        return;
      }
      setPayMsg("Conferindo no Mercado Pago…");
      const params = new URLSearchParams({ plan: p.planId });
      if (p.kind === "subscription") params.set("preapproval_id", id); else params.set("payment_id", id);
      const res = await fetch(`/api/mercadopago/status?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.verified) { setPayMsg(data?.error ?? "Não foi possível conferir agora."); }
      else if ((data.kind === "subscription" && data.active) || (data.kind === "one_time" && data.approved)) {
        activatePlan(p.planId, id); setPayMsg("Pagamento confirmado! Plano ativo."); refreshPaymentState();
      } else setPayMsg(`Ainda não confirmado no Mercado Pago (status: ${data.status}).`);
    } catch { setPayMsg("Falha de rede ao conferir."); }
    setBusy(false);
  }
  async function cancelSubscription() {
    const id = getPlanMpId() ?? getPendingPayment()?.mpId ?? "";
    if (!id) return;
    setBusy(true);
    try {
      const gw = getPendingGateway();
      if (gw === "sunize") {
        // O id da assinatura Sunize (sub_...) só existe depois da
        // confirmação; sem ele, o cancelamento é no painel da Sunize.
        if (!id.startsWith("sub_")) {
          setPayMsg("Para cancelar uma assinatura Sunize, a titular cancela no painel da Sunize (Vendas > Gestão de assinaturas); o webhook atualiza o status aqui automaticamente.");
          setBusy(false);
          return;
        }
        const res = await fetch("/api/sunize/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription_id: id }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) setPayMsg(data?.error ?? "Não foi possível cancelar.");
        else { setPlanPaymentStatus("cancelled"); setPayMsg("Assinatura cancelada na Sunize."); refreshPaymentState(); }
        setBusy(false);
        return;
      }
      const res = await fetch("/api/mercadopago/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preapproval_id: id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setPayMsg(data?.error ?? "Não foi possível cancelar.");
      else { setPlanPaymentStatus("cancelled"); setPayMsg("Assinatura cancelada no Mercado Pago."); refreshPaymentState(); }
    } catch { setPayMsg("Falha de rede."); }
    setBusy(false);
  }
  return (
    <div className="space-y-4"><h1 className="text-3xl font-black">Configurações</h1>
      <div className="flex gap-2 overflow-x-auto flex-nowrap pb-1 -mx-1 px-1">{TABS.map(t => <button key={t} onClick={() => setTab(t)} className={`shrink-0 whitespace-nowrap px-3 py-2 rounded-lg text-sm ${tab === t ? "bg-emerald-500 text-black font-bold" : "border border-zinc-700"}`}>{t}</button>)}</div>
      <div className="card p-4">
        {tab === "Perfil" && <><label>Nome<input value={name} onChange={e => setName(e.target.value)} placeholder="Seu nome" /></label><div className="flex items-center gap-3 mt-2"><button className="btn !py-2 !px-4 text-sm" onClick={saveName} disabled={nameBusy}>{nameBusy ? "Salvando…" : "Salvar nome"}</button>{nameMsg && <span className="text-sm text-zinc-400">{nameMsg}</span>}</div><p className="text-sm text-zinc-400 mt-2">Nome salvo no seu perfil (Supabase).</p></>}
        {tab === "Aparência" && <p>Tema: preto profundo + verde esmeralda. Claro/escuro e densidade podem ser ajustados aqui.</p>}
        {tab === "Notificações" && <p>Ative ou desative avisos de novos leads, vendas e metas.</p>}
        {tab === "Segurança" && <p>Senha e sessões. Login com Google: <b>conectado</b> — provedor Google habilitado no Supabase.</p>}
        {tab === "Dispositivos" && <p>Dispositivo atual: navegador (user agent do seu aparelho). Sessões ativas aparecem aqui quando o Supabase Auth estiver ligado.</p>}
        {tab === "Assinatura e Planos" && <div className="space-y-2">
          <p>Seu plano atual: <b>{chosen ? `${chosen.name} — ${formatPlanPrice(chosen)}` : "nenhum plano escolhido neste navegador"}</b>.</p>
          <p className="text-sm">Gateway de pagamento: <b>Sunize</b> (conta de um adulto titular). Status do pagamento: <b>{payStatus === "active" ? "ativo (confirmado pela Sunize)" : payStatus === "pending_payment" ? "pagamento pendente de confirmação" : payStatus === "cancelled" ? "assinatura cancelada" : "sem pagamento registrado"}</b>.</p>
          {pending && <p className="text-sm text-zinc-300">Pagamento em andamento: {pending.planId} — {pending.kind === "one_time" ? "pagamento único" : "assinatura"} ({pending.email}) — gateway: {pending.gateway ?? gateway}.</p>}
          <div className="flex gap-2 flex-wrap">
            {pending && <button className="btn" onClick={completePayment} disabled={busy}>{busy ? "Abrindo…" : "Concluir pagamento na Sunize"}</button>}
            {mpId && payStatus !== "cancelled" && <button className="px-4 py-2 border border-zinc-700 rounded-xl" onClick={verifyPayment} disabled={busy}>Verificar pagamento</button>}
            {gateway === "mercadopago" && pending?.kind === "subscription" && mpId && payStatus === "active" && <button className="px-4 py-2 border border-red-800 text-red-300 rounded-xl" onClick={cancelSubscription} disabled={busy}>Cancelar assinatura</button>}
            {gateway === "sunize" && pending?.kind === "subscription" && mpId && payStatus === "active" && <button className="px-4 py-2 border border-red-800 text-red-300 rounded-xl" onClick={cancelSubscription} disabled={busy}>Cancelar assinatura</button>}
            {gateway === "cakto" && payStatus === "active" && <p className="text-sm text-zinc-400">Para cancelar uma assinatura Cakto, a titular cancela no painel da Cakto (app.cakto.com.br &gt; Assinaturas); o webhook atualiza o status aqui automaticamente.</p>}
          </div>
          {payMsg && <p className="text-sm">{payMsg}</p>}
          <ul className="text-sm text-zinc-300 space-y-1">{PLANS.map((p) => <li key={p.id}>• <b>{p.name}</b>: {formatPlanPrice(p)}{p.bestValue ? " — Melhor valor (paga uma vez, usa para sempre)" : ""}</li>)}</ul>
          <p className="text-sm text-zinc-400">Valores definidos pelo dono. Pagamento pela Sunize (Pix, cartão e outros meios do checkout). O plano só fica ativo quando a Sunize confirma o pagamento (webhook verificado). Nas assinaturas, a renovação segue o meio escolhido no checkout da Sunize (Pix Automático ou cartão recorrente).</p>
          <div className="border-t border-white/10 pt-3 space-y-3">
            <h3 className="font-bold">Assinar ou trocar de plano — Sunize</h3>
            <p className="text-sm text-zinc-400">A tela de planos na entrada do site foi removida: a venda agora é pelos links de checkout (para não roubar a comissão do afiliado). Assine por aqui ou pelo link do seu afiliado.</p>
            <PlanCheckout />
          </div>
          <div className="border-t border-white/10 pt-3 space-y-2">
            <h3 className="font-bold">Pagar pela Kiwify (link direto)</h3>
            <p className="text-sm text-zinc-400">Os mesmos 4 planos também existem na Kiwify (Pix Automático, cartão e boleto; afiliados a 30%). A confirmação da Kiwify ainda não ativa o plano automaticamente na Viper — depois de pagar, confira o acesso com o dono.</p>
            <ul className="text-sm space-y-1">
              {KIWIFY_CHECKOUTS.map(({ id, url }) => { const p = PLANS.find((x) => x.id === id)!; return (
                <li key={id}>• <b>{p.name}</b> — {formatPlanPrice(p)}: <a className="text-emerald-300 underline break-all" href={url} target="_blank" rel="noreferrer">{url}</a></li>
              ); })}
            </ul>
          </div>
        </div>}
        {tab === "Preferências" && <p>Moeda (BRL/USD/EUR), idioma e metas do dia/semana/mês.</p>}
      </div>
    </div>
  );
}

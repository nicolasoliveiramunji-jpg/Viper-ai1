"use client";
import { useEffect, useState } from "react";
import PlanCheckout from "../../components/PlanCheckout";
import AuroraMark from "../../components/AuroraMark";
import MissionsCard from "../../components/MissionsCard";
import PageHeader from "../../components/ui/PageHeader";
import InstallApp from "../../components/InstallApp";
import { PerfilPanel, AparenciaPanel, NotificacoesPanel, SegurancaPanel, SuportePanel, PreferenciasPanel, Section } from "../../components/settings/Panels";
import { PLANS, formatPlanPrice, type PlanId, getPlanPaymentStatus, getPendingPayment, getPlanMpId, setPlanPaymentStatus, activatePlan, syncPlanToServer, type PendingPayment, type PlanPaymentStatus, getPendingGateway, getPendingOrderId, type PaymentGateway } from "../../lib/plans";
import { ensureOwnProfile, loadOwnProfile, type OwnProfile } from "../../lib/profile";
import { planStatus } from "../../lib/plan-expiry";
import { getSupabase } from "../../lib/supabase";
import { authedFetch } from "../../lib/authed-fetch";
const TABS = ["Perfil", "Aparência", "Notificações", "Missões", "Segurança", "Ajuda e Suporte", "Assinatura e Planos", "Preferências"];
// Deep-link ?aba=assinatura|perfil|... (F-07): "Ver assinatura" e
// "Gerenciar planos" caem direto na aba certa, sem caçar no menu.
const ABA_SLUGS: Record<string, string> = {
  perfil: "Perfil",
  aparencia: "Aparência",
  notificacoes: "Notificações",
  missoes: "Missões",
  "missões": "Missões",
  seguranca: "Segurança",
  suporte: "Ajuda e Suporte",
  ajuda: "Ajuda e Suporte",
  assinatura: "Assinatura e Planos",
  planos: "Assinatura e Planos",
  preferencias: "Preferências",
};
export default function Config() {
  const [tab, setTab] = useState("Perfil"); const [name, setName] = useState("");
  const [nameMsg, setNameMsg] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [chosen, setChosen] = useState<OwnProfile | null>(null);
  const [payStatus, setPayStatus] = useState<PlanPaymentStatus>("none");
  const [pending, setPending] = useState<PendingPayment | null>(null);
  const [mpId, setMpId] = useState<string | null>(null);
  const [gateway, setGateway] = useState<PaymentGateway>("sunize");
  const [payMsg, setPayMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { refreshPaymentState(); }, []);
  // Aba inicial pelo ?aba= da URL (validada contra a lista de abas).
  useEffect(() => {
    try {
      const aba = new URLSearchParams(window.location.search).get("aba")?.trim().toLowerCase() ?? "";
      const target = ABA_SLUGS[aba] ?? TABS.find((t) => t.toLowerCase() === aba);
      if (target) setTab(target);
    } catch { /* sem query legível: fica na aba Perfil */ }
  }, []);
  // Nome e plano do perfil: lidos da própria linha `profiles` do usuário.
  // CORRIGIDO (2026-12-09): "Seu plano atual" lia o localStorage
  // (getChosenPlan/viper_plan), gravado só de CLICAR num plano — o dono
  // via "Vitalício" sem nunca ter pago. Agora o plano vem do banco
  // (profiles.plan, gravado pelo servidor após pagamento confirmado).
  useEffect(() => {
    let alive = true;
    void ensureOwnProfile().then(async () => {
      const p = await loadOwnProfile();
      if (alive && p) {
        setChosen(p);
        if (p.name) setName(p.name);
      }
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
    // O plano atual NÃO vem daqui: ele é lido do perfil no Supabase
    // (estado `chosen`). Aqui fica só o estado do pagamento NESTE
    // navegador (pendente/confirmado localmente).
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
      const res = await authedFetch("/api/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: p.planId, email: p.email }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.init_point) { setPayMsg(data?.error ?? "Não foi possível abrir o checkout."); setBusy(false); return; }
      try { const { savePendingPayment } = await import("../../lib/plans"); savePendingPayment({ ...p, gateway: data.gateway, externalReference: data.external_reference ?? p.externalReference, mpId: data.external_reference ?? p.mpId }); } catch {}
      window.location.href = data.init_point as string;
    } catch { setPayMsg("Falha de rede."); setBusy(false); }
  }
  // Depois de confirmar o pagamento no gateway, grava o plano também no
  // perfil do usuário no banco (via /api/plan/activate, que re-confere o
  // pagamento no servidor). O webhook faz o mesmo pelo e-mail do pagador;
  // isto aqui é o caminho do retorno/verificação, para o plano aparecer
  // no perfil sem esperar o webhook.
  async function syncAndRefreshProfile(planId: PlanId, gateway: PaymentGateway, ref: { orderId?: string; callback?: string; preapprovalId?: string; paymentId?: string }) {
    const ok = await syncPlanToServer({ plan: planId, gateway, ...ref }).catch(() => false);
    if (ok) {
      const prof = await loadOwnProfile().catch(() => null);
      if (prof) setChosen(prof);
    }
  }
  async function verifyPayment() {
    const p = getPendingPayment();
    const id = getPlanMpId() ?? p?.mpId ?? "";
    if (!id || !p) { setPayMsg("Nenhum pagamento para verificar."); return; }
    setBusy(true); setPayMsg("Conferindo o pagamento…");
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
          activatePlan(p.planId, orderId || p.externalReference); setPayMsg("Pagamento confirmado! Plano ativo."); refreshPaymentState();
          void syncAndRefreshProfile(p.planId, "sunize", { orderId: orderId || undefined, callback: p.externalReference || undefined });
        } else setPayMsg(`Ainda não confirmado (status: ${data.status}).`);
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
          activatePlan(p.planId, orderId || p.externalReference); setPayMsg("Pagamento confirmado! Plano ativo."); refreshPaymentState();
          void syncAndRefreshProfile(p.planId, "cakto", { orderId: orderId || undefined, callback: p.externalReference || undefined });
        } else setPayMsg(`Ainda não confirmado (status: ${data.status}).`);
        setBusy(false);
        return;
      }
      if (gw === "kiwify") {
        const ok = await syncPlanToServer({ plan: p.planId, gateway: "kiwify", callback: p.externalReference || undefined }).catch(() => false);
        if (ok) { activatePlan(p.planId, p.externalReference); setPayMsg("Pagamento confirmado! Plano ativo."); refreshPaymentState(); const prof = await loadOwnProfile().catch(() => null); if (prof) setChosen(prof); }
        else setPayMsg("Ainda não confirmado. Se já pagou, aguarda um pouco e confere de novo.");
        setBusy(false);
        return;
      }
      setPayMsg("Conferindo o pagamento…");
      const params = new URLSearchParams({ plan: p.planId });
      if (p.kind === "subscription") params.set("preapproval_id", id); else params.set("payment_id", id);
      const res = await fetch(`/api/mercadopago/status?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.verified) { setPayMsg(data?.error ?? "Não foi possível conferir agora."); }
      else if ((data.kind === "subscription" && data.active) || (data.kind === "one_time" && data.approved)) {
        activatePlan(p.planId, id); setPayMsg("Pagamento confirmado! Plano ativo."); refreshPaymentState();
        void syncAndRefreshProfile(p.planId, "mercadopago", { preapprovalId: p.kind === "subscription" ? id : undefined, paymentId: p.kind === "subscription" ? undefined : id });
      } else setPayMsg(`Ainda não confirmado (status: ${data.status}).`);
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
          setPayMsg("Para cancelar, fala com o suporte da AURORA — o status aqui atualiza automaticamente.");
          setBusy(false);
          return;
        }
        let token: string | null = null;
        try {
          const sb = getSupabase();
          if (sb) {
            const { data } = await sb.auth.getSession();
            token = data.session?.access_token ?? null;
          }
        } catch { /* sem sessão legível: a rota devolve 401 */ }
        const res = await fetch("/api/sunize/cancel", { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ subscription_id: id }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) setPayMsg(data?.error ?? "Não foi possível cancelar.");
        else { setPlanPaymentStatus("cancelled"); setPayMsg("Assinatura cancelada."); refreshPaymentState(); }
        setBusy(false);
        return;
      }
      let mpToken: string | null = null;
      try {
        const sb = getSupabase();
        if (sb) {
          const { data } = await sb.auth.getSession();
          mpToken = data.session?.access_token ?? null;
        }
      } catch { /* sem sessão legível: a rota devolve 401 */ }
      const res = await fetch("/api/mercadopago/cancel", { method: "POST", headers: { "Content-Type": "application/json", ...(mpToken ? { Authorization: `Bearer ${mpToken}` } : {}) }, body: JSON.stringify({ preapproval_id: id }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setPayMsg(data?.error ?? "Não foi possível cancelar.");
      else { setPlanPaymentStatus("cancelled"); setPayMsg("Assinatura cancelada."); refreshPaymentState(); }
    } catch { setPayMsg("Falha de rede."); }
    setBusy(false);
  }
  // Linha "Seu plano atual": SEMPRE do perfil no Supabase (estado
  // `chosen`, carregado de profiles.plan). Sem plano no banco → "Sem
  // plano" — nunca inventa Vitalício nem Mensal. O status é derivado do
  // vencimento; plano sem vencimento registrado não é chamado de
  // "expirado" (o dono foi cadastrado manualmente, sem datas).
  const planLine = (() => {
    const planId = (chosen?.plan ?? null) as PlanId | null;
    if (!planId) return "Sem plano";
    const p = PLANS.find((x) => x.id === planId);
    if (!p) return planId;
    const st = planStatus(planId, chosen?.plan_expires_at ?? null);
    if (planId === "vitalicio") return `${p.name} — ${formatPlanPrice(p)} (ativo, sem vencimento)`;
    if (st === "active" && chosen?.plan_expires_at) return `${p.name} — ${formatPlanPrice(p)} (ativo, vence ${new Date(chosen.plan_expires_at).toLocaleDateString("pt-BR")})`;
    if (st === "active") return `${p.name} — ${formatPlanPrice(p)} (ativo)`;
    if (!chosen?.plan_expires_at) return `${p.name} — ${formatPlanPrice(p)} (vencimento não registrado)`;
    return `${p.name} — ${formatPlanPrice(p)} (expirado em ${new Date(chosen.plan_expires_at).toLocaleDateString("pt-BR")})`;
  })();
  return (
    <div className="space-y-5 page-enter">
      <div className="flex items-start gap-3">
        <span className="icon-chip shrink-0 mt-1" aria-hidden="true"><AuroraMark size={20} glow /></span>
        <PageHeader eyebrow="Conta · Perfil e assinatura" title="Configurações" description="Ajuste seu perfil, aparência, notificações, missões, segurança, ajuda, plano e preferências em um só lugar." />
      </div>
      <div className="grid md:grid-cols-[14.5rem_1fr] gap-4 items-start">
        <div className="contents md:block card md:p-2">
        <nav aria-label="Seções das configurações" className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible -mx-4 px-4 md:mx-0 md:px-0 pb-1 fade-up [scrollbar-width:none]">
          {TABS.map(t => <button key={t} type="button" onClick={() => setTab(t)} aria-current={tab === t} className="settings-tab md:w-full shrink-0 md:shrink">{tab === t && <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0 md:hidden" aria-hidden="true" />}{t}</button>)}
        </nav>
        </div>
        <div className="card p-5 md:p-6 min-w-0 fade-up-1">
        {tab === "Perfil" && <div className="space-y-6">
          <Section title="Instalar app no PC ou no celular" description="Instale a AURORA AI como aplicativo: ícone na área de trabalho ou na tela inicial, abrindo em janela própria sem a barra do navegador.">
            <InstallApp variant="section" />
            <div className="mt-4 rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.06] px-4 py-4">
              <p className="font-bold leading-snug">App pra PC (Windows)</p>
              <p className="text-xs text-zinc-400 mt-1 mb-3">Janela própria, sem nada de navegador. Baixa uma vez só — fechou e abriu, já tá atualizado.</p>
              <a className="btn btn-shine inline-flex" href="https://github.com/nicolasoliveiramunji-jpg/viperai/releases/download/app-pc-v1/AURORA-AI-portatil-1.0.0.exe" download>⬇ Baixar app pra PC (Windows)</a>
              <p className="text-xs text-zinc-500 mt-2">Se o Windows avisar, clica em “Mais informações” → “Executar assim mesmo”.</p>
            </div>
          </Section>
          <div className="divider" aria-hidden="true" />
          <PerfilPanel name={name} setName={setName} save={saveName} busy={nameBusy} msg={nameMsg} />
        </div>}
        {tab === "Aparência" && <AparenciaPanel />}
        {tab === "Notificações" && <NotificacoesPanel />}
        {tab === "Missões" && <MissionsCard embedded />}
        {tab === "Segurança" && <SegurancaPanel />}
        {tab === "Ajuda e Suporte" && <SuportePanel />}
        {tab === "Assinatura e Planos" && <Section title="Assinatura e planos" description="Plano atual, pagamento e links de compra."><div className="space-y-5">
          <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.06] px-4 py-3 anim-pop">
            <p className="eyebrow mb-1">Plano atual</p>
            <p className="font-bold leading-snug">{planLine}</p>
            <p className="text-xs text-zinc-400 mt-1">Lido do seu perfil no Supabase — o plano só muda quando o pagamento é confirmado pelo gateway.</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
            <div className="pref-row flex-wrap"><div className="min-w-0"><b>Pagamento</b><p className="hint">Checkout seguro (Pix, cartão e outros meios)</p></div><span className="badge badge-green shrink-0">Ativo</span></div>
            <div className="pref-row flex-wrap"><div className="min-w-0"><b>Status do pagamento neste navegador</b><p className="hint">{payStatus === "active" ? "confirmado aqui (aguarde a sincronização com o perfil)" : payStatus === "pending_payment" ? "pagamento pendente de confirmação" : payStatus === "cancelled" ? "assinatura cancelada" : "sem pagamento registrado neste navegador"}</p></div></div>
            {pending && <div className="pref-row flex-wrap"><div className="min-w-0"><b>Pagamento em andamento</b><p className="hint break-all">{pending.planId} — {pending.kind === "one_time" ? "pagamento único" : "assinatura"} ({pending.email}).</p></div></div>}
          </div>
          <div className="flex gap-2 flex-wrap">
            {pending && <button className="btn btn-shine" onClick={completePayment} disabled={busy}>{busy ? "Abrindo…" : "Concluir pagamento"}</button>}
            {mpId && payStatus !== "cancelled" && <button className="btn-ghost" onClick={verifyPayment} disabled={busy}>Verificar pagamento</button>}
            {gateway === "mercadopago" && pending?.kind === "subscription" && mpId && payStatus === "active" && <button className="btn-danger" onClick={cancelSubscription} disabled={busy}>Cancelar assinatura</button>}
            {gateway === "sunize" && pending?.kind === "subscription" && mpId && payStatus === "active" && <button className="btn-danger" onClick={cancelSubscription} disabled={busy}>Cancelar assinatura</button>}
                      </div>
          {payMsg && <p className="text-sm rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-3 py-2 text-cyan-200" role="status">{payMsg}</p>}
          <ul className="grid sm:grid-cols-2 gap-2 text-sm">{PLANS.map((p) => <li key={p.id} className="plan-card hover-lift min-w-0"><div className="flex items-baseline justify-between gap-2"><b>{p.name}</b><span className="mono text-cyan-300 text-right shrink-0">{formatPlanPrice(p)}</span></div>{chosen?.plan === p.id && <div className="mt-2"><span className="badge badge-green">Plano atual</span></div>}{p.bestValue && <div className="text-xs text-cyan-300 mt-1">Melhor valor (paga uma vez, usa para sempre)</div>}</li>)}</ul>
          <p className="text-sm text-zinc-400">Valores definidos pelo dono. Pagamento seguro (Pix, cartão e outros meios do checkout). O plano só fica ativo quando o pagamento é confirmado. Nas assinaturas, a renovação segue o meio escolhido no checkout.</p>
          <div className="divider" aria-hidden="true" />
          <div className="space-y-3">
            <h3 className="font-bold">Assinar ou trocar de plano</h3>
            <p className="text-sm text-zinc-400">A tela de planos na entrada do site foi removida: a venda agora é pelos links de checkout (para não roubar a comissão do afiliado). Assine por aqui ou pelo link do seu afiliado.</p>
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4"><PlanCheckout /></div>
          </div>
        </div></Section>}
        {tab === "Preferências" && <PreferenciasPanel />}
        </div>
      </div>
    </div>
  );
}

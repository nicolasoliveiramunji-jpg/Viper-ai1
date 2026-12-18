// Tela de retorno do pagamento (sucesso / falha / pendente).
// Lê os parâmetros da URL no navegador, confere o pagamento DIRETO no
// servidor (webhook/API do gateway) e SÓ ativa o plano quando a
// confirmação chega. Voltar do checkout, sozinho, não ativa nada.
// Gateway ativo: Sunize. A Cakto e o Mercado Pago continuam suportados
// aqui para pagamentos antigos (gateway salvo no pagamento pendente).
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  activatePlan, clearPendingPayment, getPendingGateway, getPendingOrderId,
  getPendingPayment, PLANS, syncPlanToServer, type PlanId,
} from "../lib/plans";

type Outcome = "success" | "failure" | "pending";
type CheckState = "checking" | "confirmed" | "not_confirmed" | "error" | "no_id";

export default function PaymentReturn({ outcome }: { outcome: Outcome }) {
  const router = useRouter();
  const [state, setState] = useState<CheckState>("checking");
  const [detail, setDetail] = useState("");
  const [planId, setPlanId] = useState<PlanId>("mensal");
  const [mpId, setMpId] = useState("");
  const [gateway, setGateway] = useState<"sunize" | "kiwify" | "cakto" | "mercadopago">("sunize");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const plan = (q.get("plan") ?? getPendingPayment()?.planId ?? "mensal") as PlanId;
    const paymentId = q.get("payment_id") ?? q.get("collection_id") ?? "";
    const preapprovalId = q.get("preapproval_id") ?? "";
    const orderId = q.get("order_id") ?? q.get("orderId") ?? q.get("id") ?? "";
    const callback = q.get("callback") ?? q.get("ref") ?? "";
    const pending = getPendingPayment();
    const gw = (q.get("gateway") as "sunize" | "kiwify" | "cakto" | "mercadopago" | null) ?? getPendingGateway();
    setGateway(gw);
    // Sunize: o identificador da compra é a transação (tr_...) ou a
    // assinatura (sub_...), ou o ?callback= (referência externa).
    // Cakto: o pedido (order_id) ou o ?callback=. Mercado Pago:
    // payment/preapproval.
    const transactionId = q.get("transaction_id") ?? q.get("transactionId") ?? "";
    const subscriptionId = q.get("subscription_id") ?? q.get("subscriptionId") ?? "";
    const id = gw === "kiwify" ? (orderId || callback || pending?.externalReference || "") : gw === "sunize"
      ? (transactionId || subscriptionId || orderId || callback || pending?.externalReference || getPendingOrderId() || "")
      : gw === "cakto"
      ? (orderId || callback || pending?.externalReference || getPendingOrderId() || "")
      : (preapprovalId || paymentId || pending?.mpId || "");
    setPlanId(plan);
    setMpId(id);
    if (outcome === "failure") {
      clearPendingPayment();
      setState("no_id");
      return;
    }
    if (!id) { setState("no_id"); return; }
    void check(plan, preapprovalId, paymentId, orderId, callback, gw, transactionId, subscriptionId);
    // eslint-disable-next-line react-hooks/exhaustives-deps
  }, []);

  async function check(plan: PlanId, preapprovalId: string, paymentId: string, orderId = "", callback = "", gw: "sunize" | "kiwify" | "cakto" | "mercadopago" = "sunize", transactionId = "", subscriptionId = "") {
    setState("checking");
    try {
      if (gw === "kiwify") {
        const pending = getPendingPayment();
        const ok = await syncPlanToServer({ plan, gateway: "kiwify", orderId: orderId || undefined, callback: callback || pending?.externalReference || undefined }).catch(() => false);
        if (ok) { activatePlan(plan, orderId || callback || undefined); setDetail("Pagamento confirmado."); setState("confirmed"); }
        else { setDetail("O pagamento ainda não foi confirmado. Se pagou agora, aguarda alguns minutos e verifica de novo."); setState("not_confirmed"); }
        return;
      }
      if (gw === "sunize") {
        const params = new URLSearchParams({ plan });
        if (transactionId) params.set("transaction_id", transactionId);
        else if (subscriptionId) params.set("subscription_id", subscriptionId);
        else if (orderId) params.set("order_id", orderId);
        if (callback) params.set("callback", callback);
        const pending = getPendingPayment();
        if (!transactionId && !subscriptionId && !orderId && !callback && pending?.externalReference) params.set("callback", pending.externalReference);
        const res = await fetch(`/api/sunize/status?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data?.verified) {
          setDetail(data?.error ?? "Não foi possível conferir agora.");
          setState("error");
          return;
        }
        if (data.approved === true || data.active === true) {
          activatePlan(plan, transactionId || subscriptionId || orderId || callback || undefined);
          // Grava o plano também no perfil do usuário no banco (se ele
          // estiver logado): o servidor re-confere o pagamento. O
          // webhook faz o mesmo pelo e-mail do pagador.
          void syncPlanToServer({ plan, gateway: "sunize", transactionId: transactionId || undefined, subscriptionId: subscriptionId || undefined, orderId: orderId || undefined, callback: callback || undefined });
          setDetail(`Pagamento confirmado (status: ${data.status}).`);
          setState("confirmed");
        } else {
          setDetail(`Status: ${data.status}. O pagamento ainda não foi confirmado.`);
          setState("not_confirmed");
        }
        return;
      }
      if (gw === "cakto") {
        const params = new URLSearchParams({ plan });
        if (orderId) params.set("order_id", orderId);
        if (callback) params.set("callback", callback);
        const pending = getPendingPayment();
        if (!orderId && !callback && pending?.externalReference) params.set("callback", pending.externalReference);
        const res = await fetch(`/api/cakto/status?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data?.verified) {
          setDetail(data?.error ?? "Não foi possível conferir agora.");
          setState("error");
          return;
        }
        if (data.approved === true || data.active === true) {
          activatePlan(plan, orderId || callback || undefined);
          void syncPlanToServer({ plan, gateway: "cakto", orderId: orderId || undefined, callback: callback || undefined });
          setDetail(`Pagamento confirmado (status: ${data.status}).`);
          setState("confirmed");
        } else {
          setDetail(`Status: ${data.status}. O pagamento ainda não foi confirmado.`);
          setState("not_confirmed");
        }
        return;
      }
      const params = new URLSearchParams({ plan });
      if (preapprovalId) params.set("preapproval_id", preapprovalId);
      else if (paymentId) params.set("payment_id", paymentId);
      const res = await fetch(`/api/mercadopago/status?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || !data?.verified) {
        setDetail(data?.error ?? "Não foi possível conferir agora.");
        setState("error");
        return;
      }
      const confirmed = data.kind === "subscription" ? data.active === true : data.approved === true;
      if (confirmed) {
        activatePlan(plan, preapprovalId || paymentId || undefined);
        void syncPlanToServer({ plan, gateway: "mercadopago", preapprovalId: preapprovalId || undefined, paymentId: paymentId || undefined });
        setDetail(data.kind === "subscription" ? `Assinatura ativa (status: ${data.status}).` : `Pagamento aprovado (status: ${data.status}).`);
        setState("confirmed");
      } else {
        setDetail(`Status: ${data.status}. O pagamento ainda não foi confirmado.`);
        setState("not_confirmed");
      }
    } catch {
      setDetail("Falha de rede ao conferir o pagamento.");
      setState("error");
    }
  }

  function retryCheck() {
    const q = new URLSearchParams(window.location.search);
    void check(planId, q.get("preapproval_id") ?? "", q.get("payment_id") ?? q.get("collection_id") ?? "", q.get("order_id") ?? q.get("orderId") ?? q.get("id") ?? "", q.get("callback") ?? q.get("ref") ?? "", gateway, q.get("transaction_id") ?? q.get("transactionId") ?? "", q.get("subscription_id") ?? q.get("subscriptionId") ?? "");
  }

  const gatewayLabel = "checkout";

  function tryAgain() {
    clearPendingPayment();
    try { localStorage.removeItem("viper_plan"); localStorage.removeItem("viper_plan_chosen"); } catch {}
    router.push("/");
  }

  const titles: Record<Outcome, string> = {
    success: "Voltamos do pagamento",
    failure: "Pagamento não concluído",
    pending: "Pagamento pendente",
  };
  const stateIcon: Record<CheckState, { glyph: string; cls: string }> = {
    checking: { glyph: "◷", cls: "state-icon" },
    confirmed: { glyph: "✓", cls: "state-icon" },
    not_confirmed: { glyph: "◷", cls: "state-icon" },
    error: { glyph: "!", cls: "state-icon" },
    no_id: { glyph: outcome === "failure" ? "✕" : "?", cls: "state-icon" },
  };
  const icon = stateIcon[state];
  const iconError = state === "error" || (state === "no_id" && outcome === "failure");
  return (
    <div className="card card-premium hero-band p-5 sm:p-6 max-w-md mx-auto space-y-3 page-enter fade-up">
      <div className="flex items-center gap-3">
        <div className={iconError ? "state-error" : undefined}><div className={icon.cls} aria-hidden="true">{icon.glyph}</div></div>
        <div className="min-w-0"><p className="eyebrow">Pagamento</p><h1 className="text-2xl font-black leading-tight mt-1 break-words">{titles[outcome]}</h1></div>
      </div>
      {state === "checking" && (<div role="status" aria-label="Conferindo pagamento" className="space-y-3"><p className="text-sm text-zinc-300 flex items-center gap-2"><span className="pulse-dot" aria-hidden="true" />Conferindo seu pagamento… aguarde.</p><div className="skeleton h-3 w-full" aria-hidden="true" /><div className="skeleton h-3 w-2/3" aria-hidden="true" /><div className="skeleton h-11 w-full" aria-hidden="true" /></div>)}
      {state === "confirmed" && (
        <>
          <p className="text-sm text-zinc-300">Pagamento confirmado! {detail}</p>
          <p className="text-sm text-zinc-300">Seu plano <b>{PLANS.find((p) => p.id === planId)?.name ?? planId}</b> foi confirmado. Ele passa a valer no seu perfil — se você entrar com a conta que pagou, ele já aparece em Configurações &gt; Assinatura e Planos.</p>
          <div className="flex flex-wrap gap-2"><Link className="btn btn-shine flex-1 sm:flex-none" href="/login">Entrar / criar conta</Link><Link className="btn-ghost flex-1 sm:flex-none" href="/">Ir para a plataforma</Link></div>
        </>
      )}
      {state === "not_confirmed" && (
        <>
          <p className="text-sm text-zinc-300">{detail}</p>
          <p className="text-sm text-zinc-400">Se pagou com Pix ou boleto, a confirmação pode demorar alguns minutos. O plano só é ativado quando o pagamento é confirmado — nada foi cobrado à toa aqui.</p>
          <div className="flex gap-2 flex-wrap"><button className="btn btn-shine" onClick={retryCheck}>Verificar novamente</button><Link className="btn-ghost" href="/login">Ir para o login</Link></div>
        </>
      )}
      {state === "error" && (
        <>
          <p className="text-sm text-zinc-300">{detail}</p>
          <p className="text-sm text-zinc-400">Seu plano NÃO foi ativado. Tente verificar de novo — se o pagamento foi feito, ele aparece assim que houver resposta.</p>
          <div className="flex gap-2 flex-wrap"><button className="btn btn-shine" onClick={retryCheck}>Verificar novamente</button></div>
        </>
      )}
      {state === "no_id" && outcome === "failure" && (
        <>
          <p className="text-sm text-zinc-300">O pagamento foi cancelado ou recusado no checkout. Nenhum plano foi ativado e nada foi cobrado por aqui.</p>
          <div className="flex gap-2 flex-wrap"><button className="btn btn-shine" onClick={tryAgain}>Escolher outro plano</button><Link className="btn-ghost" href="/">Voltar ao início</Link></div>
        </>
      )}
      {state === "no_id" && outcome !== "failure" && (
        <>
          <p className="text-sm text-zinc-300">Não encontramos o código do pagamento no retorno do checkout. Seu plano NÃO foi ativado.</p>
          <div className="flex gap-2 flex-wrap"><button className="btn btn-shine" onClick={tryAgain}>Voltar e escolher o plano</button></div>
        </>
      )}
      {mpId && <p className="text-xs text-zinc-500 rounded-lg bg-white/[0.03] border border-white/10 px-3 py-2 break-all">Referência: <span className="mono">{mpId}</span></p>}
      <p className="text-xs text-zinc-500">Dúvidas sobre a cobrança? Fale com o dono da AURORA AI informando o e-mail usado no pagamento.</p>
    </div>
  );
}

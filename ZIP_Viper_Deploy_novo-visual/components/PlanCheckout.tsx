// Compra/renovação de plano — mora em Configurações > Assinatura e Planos.
// Antes, essa compra acontecia numa tela de planos na ENTRADA do site
// (PlansGate, removida): quem comprava ali pagava pelo link do site e o
// afiliado perdia a comissão. Agora a venda é só pelos links de checkout
// (Sunize aqui, Kiwify por link direto) ou pelo link do afiliado.
// Pagamento REAL via Sunize (gateway ativo): ao escolher um plano, o site
// pede o link do checkout Sunize daquele plano e redireciona para pagar
// lá (Pix, cartão etc.). O plano só é ativado quando a Sunize confirma
// (webhook verificado ou verificação na tela de retorno).
// Sem o checkout Sunize configurado, nada é simulado: mostra o erro.
"use client";
import { useState } from "react";
import { PLANS, savePendingPayment, type PlanId } from "../lib/plans";

export default function PlanCheckout() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState("");

  async function select(id: PlanId) {
    setError("");
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) {
      setError("Informe seu e-mail antes de escolher o plano — é ele que identifica a sua cobrança.");
      return;
    }
    setBusy(id);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: id, email: mail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Não foi possível iniciar o pagamento. Tente de novo.");
        setBusy(null);
        return;
      }
      if (!data.init_point) {
        setError("Não foi possível abrir o checkout. Tente de novo.");
        setBusy(null);
        return;
      }
      savePendingPayment({
        planId: id,
        kind: data.kind === "one_time" ? "one_time" : "subscription",
        mpId: data.external_reference ?? "",
        externalReference: data.external_reference ?? "",
        email: mail,
        createdAt: new Date().toISOString(),
        gateway: (["sunize","kiwify","cakto"].includes(data.gateway) ? data.gateway : "sunize"),
      });
      window.location.href = data.init_point as string;
    } catch {
      setError("Falha de rede ao falar com o servidor. Verifique a conexão e tente de novo.");
      setBusy(null);
    }
  }

  return (
    <div className="fade-up">
      <p className="eyebrow mb-3">Planos</p>
      <label className="plans-email-label w-full max-w-md" style={{ marginTop: 0 }}>
        Seu e-mail (o mesmo da cobrança)
        <input
          type="email"
          className="plans-email"
          placeholder="voce@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
      </label>

      <div className="plans-grid max-[479px]:grid-cols-1">
        {PLANS.map((p, i) => (
          <article key={p.id} className={`plans-card${p.bestValue ? " plans-card-best" : ""} min-w-0 animate-rise`} style={{ animationDelay: `${i * 70}ms` }}>
            {p.bestValue && <span className="plans-badge">Melhor valor</span>}
            <h2 className="plans-name">{p.name}</h2>
            <div className="plans-price">
              <span className="plans-price-value">{p.priceLabel}</span>
              <span className="plans-price-period">{p.period}</span>
            </div>
            <p className="plans-tagline">{p.tagline}</p>
            {p.bestValue && p.bestValueReason && <p className="plans-reason">{p.bestValueReason}</p>}
            <ul className="plans-features">
              <li>AURORA Hunter — busca de empresas</li>
              <li>AURORA Leads e CRM com funil</li>
              <li>AURORA Studio — criação de sites</li>
              <li>Central de Vendas e Metas</li>
            </ul>
            <button className="btn btn-shine plans-cta" onClick={() => select(p.id)} disabled={busy !== null}>
              {busy === p.id ? "Abrindo o checkout…" : `Escolher ${p.name}`}
            </button>
          </article>
        ))}
      </div>

      {error && <p className="plans-error" role="alert">{error}</p>}

      <p className="plans-note" style={{ textAlign: "left", marginLeft: 0 }}>
        Pagamento seguro — Pix, cartão e outros meios no checkout.
        O plano só é ativado depois da confirmação do pagamento.
        Nas assinaturas, a renovação segue o meio escolhido no checkout
        (cartão é cobrado automaticamente; no Pix Automático, a
        renovação é automática depois da autorização única no app do banco).
      </p>
    </div>
  );
}

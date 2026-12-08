// Tela de planos da Viper AI — aparece só na primeira visita, depois do
// carregamento (splash) e antes do login.
// Pagamento REAL via Sunize (gateway ativo; conta vendedora de um adulto
// titular): ao escolher um plano, o site devolve o link do checkout
// Sunize daquele plano (https://pay.sunize.com.br/...) e redireciona
// para pagar lá (Pix, cartão etc.). O plano só é ativado quando a
// Sunize confirma (tela de retorno confere no webhook/API).
// Sem o checkout Sunize configurado, nada é simulado: mostra o erro e o
// usuário fica na tela de planos. O código da Cakto e do Mercado Pago
// continua existindo, mas não são mais o gateway ativo.
"use client";
import { useState } from "react";
import { PLANS, savePendingPayment, type PlanId } from "../lib/plans";

export default function PlansGate({ onChosen }: { onChosen?: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState("");

  async function select(id: PlanId) {
    setError("");
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setError("Informe seu e-mail antes de escolher o plano — é ele que identifica a sua cobrança na Sunize.");
      return;
    }
    setBusy(id);
    try {
      const res = await fetch("/api/sunize/checkout", {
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
        setError("A Sunize não devolveu o link do checkout. Tente de novo.");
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
        gateway: "sunize",
      });
      window.location.href = data.init_point as string;
    } catch {
      setError("Falha de rede ao falar com o servidor. Verifique a conexão e tente de novo.");
      setBusy(null);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Escolha seu plano Viper AI" className="plans-overlay">
      <div className="plans-inner">
        <div className="plans-mark" aria-hidden="true">V</div>
        <p className="plans-eyebrow">VIPER AI · PRIMEIRO ACESSO</p>
        <h1 className="plans-title">Escolha seu plano</h1>
        <p className="plans-sub">
          Encontre empresas sem site, crie sites com IA e venda. Escolha um plano para
          continuar — você vai pagar na Sunize e depois é só entrar ou criar sua conta.
        </p>

        <label className="plans-email-label">
          Seu e-mail (o mesmo da cobrança na Sunize)
          <input
            type="email"
            className="plans-email"
            placeholder="voce@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>

        <div className="plans-grid">
          {PLANS.map((p, i) => (
            <article key={p.id} className={`plans-card${p.bestValue ? " plans-card-best" : ""} animate-rise`} style={{ animationDelay: `${i * 70}ms` }}>
              {p.bestValue && <span className="plans-badge">Melhor valor</span>}
              <h2 className="plans-name">{p.name}</h2>
              <div className="plans-price">
                <span className="plans-price-value">{p.priceLabel}</span>
                <span className="plans-price-period">{p.period}</span>
              </div>
              <p className="plans-tagline">{p.tagline}</p>
              {p.bestValue && p.bestValueReason && <p className="plans-reason">{p.bestValueReason}</p>}
              <ul className="plans-features">
                <li>VIPER Hunter — busca de empresas</li>
                <li>VIPER Leads e CRM com funil</li>
                <li>VIPER Studio — criação de sites</li>
                <li>Central de Vendas e Metas</li>
              </ul>
              <button className="btn plans-cta" onClick={() => select(p.id)} disabled={busy !== null}>
                {busy === p.id ? "Abrindo a Sunize…" : `Escolher ${p.name}`}
              </button>
            </article>
          ))}
        </div>

        {error && <p className="plans-error" role="alert">{error}</p>}

        <p className="plans-note">
          Pagamento seguro pela Sunize — Pix, cartão e outros meios do checkout.
          O plano só é ativado depois que a Sunize confirma o pagamento.
          Nas assinaturas, a renovação segue o meio escolhido no checkout da
          Sunize (cartão é cobrado automaticamente; no Pix Automático, a
          renovação é automática depois da autorização única no app do banco).
        </p>
      </div>
    </div>
  );
}

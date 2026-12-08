"use client";
import { PLANS, choosePlan, type PlanId } from "../lib/plans";

/**
 * Tela de planos da Viper AI — aparece só na primeira visita, depois do
 * carregamento (splash) e antes do login. Não simula pagamento nem checkout:
 * escolher um plano apenas regista a escolha neste navegador; o pagamento é
 * configurado pelo dono (ver README).
 */
export default function PlansGate({ onChosen }: { onChosen?: () => void }) {
  function select(id: PlanId) {
    choosePlan(id);
    if (onChosen) onChosen();
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Escolha seu plano Viper AI" className="plans-overlay">
      <div className="plans-inner">
        <div className="plans-mark" aria-hidden="true">V</div>
        <p className="plans-eyebrow">VIPER AI · PRIMEIRO ACESSO</p>
        <h1 className="plans-title">Escolha seu plano</h1>
        <p className="plans-sub">
          Encontre empresas sem site, crie sites com IA e venda. Escolha um plano para
          continuar — depois é só entrar ou criar sua conta.
        </p>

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
              <button className="btn plans-cta" onClick={() => select(p.id)}>
                Escolher {p.name}
              </button>
            </article>
          ))}
        </div>

        <p className="plans-note">
          O pagamento é configurado pelo dono da Viper AI. Nenhum pagamento é processado
          aqui — ao escolher, você segue para o login e usa a plataforma.
        </p>
      </div>
    </div>
  );
}

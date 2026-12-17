"use client";
// Banner + paywall do teste grátis (1 busca + 1 site com IA).
// Só aparece para conta aprovada, sem plano pago e que não é dona.
// O limite de verdade é do servidor (rotas Hunter/Studio); aqui é
// só o aviso do que resta e o caminho para assinar.
import Link from "next/link";
import { useOwnProfile } from "../lib/profile";
import { hasActivePaidPlan, type TrialKind } from "../lib/trial-shared";
import Modal from "./ui/Modal";

export default function TrialBanner() {
  const { profile, loading } = useOwnProfile();
  if (loading || !profile) return null;
  if (profile.role === "owner" || profile.status !== "active") return null;
  if (hasActivePaidPlan(profile)) return null;
  // Sem as colunas do teste no perfil lido (migration pendente), não
  // inventa número: some em vez de mostrar saldo errado.
  if (profile.trial_search_used === undefined && profile.trial_site_used === undefined) return null;

  const searchLeft = profile.trial_search_used ? 0 : 1;
  const siteLeft = profile.trial_site_used ? 0 : 1;
  const exhausted = searchLeft === 0 && siteLeft === 0;

  return (
    <section
      className="card-premium p-4 sm:p-5 fade-up"
      aria-label="Teste grátis"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-cyan-400 text-black font-bold text-lg shadow-[0_0_20px_-4px_rgba(79,179,201,.7)]" aria-hidden="true">🎁</span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-white leading-snug">
            {exhausted ? "Seu teste grátis acabou" : "Você está no teste grátis"}
          </p>
          <p className="text-sm text-zinc-400 leading-snug mt-0.5">
            {exhausted
              ? "Assine um plano para buscar empresas e gerar sites sem limite."
              : "Teste a AURORA de verdade: 1 busca de empresas e 1 site gerado com IA, grátis. Depois é só assinar para continuar sem limite."}
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <span className={`badge ${searchLeft ? "badge-green" : "badge-gray"}`}>
              🔎 Busca de empresas: {searchLeft ? "1 restante" : "usada"}
            </span>
            <span className={`badge ${siteLeft ? "badge-green" : "badge-gray"}`}>
              ✨ Site com IA: {siteLeft ? "1 restante" : "usado"}
            </span>
          </div>
        </div>
        <Link href="/config?aba=assinatura" className="btn min-h-[48px] px-5 shrink-0 inline-flex items-center justify-center">
          Ver planos
        </Link>
      </div>
    </section>
  );
}

/** Paywall amigável quando o crédito do teste acaba. */
export function TrialPaywallModal({ kind, onClose }: { kind: TrialKind; onClose: () => void }) {
  return (
    <Modal title="🎁 Seu teste grátis acabou" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-zinc-300">
          {kind === "search"
            ? "Você já usou sua busca de empresas gratuita do teste. Curtiu? Assine um plano e busque empresas sem limite, salve leads e crie sites para vender."
            : "Você já gerou seu site gratuito com IA do teste. Curtiu? Assine um plano e gere sites sem limite para vender para as empresas."}
        </p>
        <ul className="space-y-1.5 text-sm text-zinc-400">
          <li>🔎 AURORA Hunter — empresas sem site, sem limite de busca</li>
          <li>✨ AURORA Studio — sites com IA ilimitados</li>
          <li>🍕 Cardápio digital com QR Code, CRM, Sales e muito mais</li>
        </ul>
        <div className="flex flex-col sm:flex-row gap-2">
          <Link
            href="/config?aba=assinatura"
            className="btn min-h-[52px] px-6 flex-1 inline-flex items-center justify-center text-center"
            onClick={onClose}
          >
            Ver planos e assinar
          </Link>
          <button type="button" className="btn-ghost min-h-[52px] px-6" onClick={onClose}>
            Agora não
          </button>
        </div>
      </div>
    </Modal>
  );
}

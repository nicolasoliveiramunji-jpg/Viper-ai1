"use client";
// AURORA APP — pagar o plano com Pix sem sair da AURORA.
// A tela só pede o Pix e mostra o QR/copia-e-cola que o SERVIDOR
// gerou; valor, dono e ativação são conferidos no servidor
// (/api/pix/checkout, /api/pix/status e webhook assinado). Nada de
// chave secreta no navegador e nada de plano ativado pela tela.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import PageHeader from "../../components/ui/PageHeader";
import { PLANS, type PlanId } from "../../lib/plans";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";

interface PixCharge {
  planId: PlanId;
  amount: number;
  paymentId: string;
  qrCode: string;
  qrCodeBase64: string | null;
  expiresAt: string | null;
}

export default function AuroraApp() {
  const [busy, setBusy] = useState<PlanId | null>(null);
  const [error, setError] = useState("");
  const [charge, setCharge] = useState<PixCharge | null>(null);
  const [copied, setCopied] = useState(false);
  const [paid, setPaid] = useState(false);
  const [checking, setChecking] = useState(false);
  const pollRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (pollRef.current) window.clearInterval(pollRef.current);
  }, []);

  async function checkStatus(paymentId: string): Promise<boolean> {
    try {
      const res = await authedFetch("/api/pix/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.approved && data?.activated) {
        setPaid(true);
        if (pollRef.current) window.clearInterval(pollRef.current);
        return true;
      }
      if (data?.status === "cancelled" || data?.status === "rejected") {
        setError("Esse Pix foi cancelado ou recusado. Gere um novo Pix para pagar.");
        setCharge(null);
        if (pollRef.current) window.clearInterval(pollRef.current);
      }
    } catch {
      /* rede oscilou: o polling tenta de novo */
    }
    return false;
  }

  async function payWithPix(planId: PlanId) {
    setError("");
    setPaid(false);
    setCopied(false);
    setBusy(planId);
    try {
      const res = await authedFetch("/api/pix/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "Não foi possível gerar o Pix. Tente de novo.");
        return;
      }
      const next: PixCharge = {
        planId: data.planId,
        amount: data.amount,
        paymentId: data.paymentId,
        qrCode: data.qrCode,
        qrCodeBase64: data.qrCodeBase64 ?? null,
        expiresAt: data.expiresAt ?? null,
      };
      setCharge(next);
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => { void checkStatus(next.paymentId); }, 4000);
      window.setTimeout(() => {
        document.getElementById("pix-charge")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
    } catch {
      setError("Falha de rede ao falar com o servidor. Verifique a conexão e tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  const chargePlan = charge ? PLANS.find((p) => p.id === charge.planId) : null;

  return (
    <div className="fade-up">
      <PageHeader
        eyebrow="AURORA APP · Pix"
        title="AURORA APP"
        description="Pague seu plano com Pix sem sair da AURORA. Gere o código, pague no app do seu banco e o plano libera sozinho quando o pagamento cair."
      />

      {paid ? (
        <section className="card card-premium mt-6 p-6 text-center" role="status">
          <h2 className="text-xl font-black">Pix confirmado. Plano ativo.</h2>
          <p className="hint mt-2">Seu plano já foi liberado nesta conta. Bora vender.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/hunter" className="btn">Ir para o Hunter</Link>
            <Link href="/config?aba=assinatura" className="btn-ghost">Ver minha assinatura</Link>
          </div>
        </section>
      ) : (
        <>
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
                <button
                  type="button"
                  className="btn btn-shine plans-cta"
                  onClick={() => payWithPix(p.id)}
                  disabled={busy !== null}
                >
                  {busy === p.id ? "Gerando Pix…" : `Pagar ${p.name} com Pix`}
                </button>
              </article>
            ))}
          </div>

          <p className="plans-note" style={{ textAlign: "left", marginLeft: 0 }}>
            Pix libera o período do plano escolhido. Não é renovação automática:
            quando vencer, é só gerar um novo Pix aqui. O plano só ativa depois
            que o pagamento é confirmado no servidor.
          </p>
        </>
      )}

      {error && <p className="plans-error" role="alert">{error}</p>}

      {charge && !paid && (
        <section id="pix-charge" className="card card-premium mt-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-black">
                Pix do plano {chargePlan?.name ?? charge.planId} — R$ {charge.amount.toFixed(2).replace(".", ",")}
              </h2>
              <p className="hint mt-1">
                Escaneie o QR Code ou copie o código e pague no app do seu banco.
                {charge.expiresAt
                  ? ` Este código vale até ${new Date(charge.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`
                  : ""}
              </p>
            </div>
            <span className="badge badge-amber">Aguardando pagamento</span>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-[220px_1fr] sm:items-start">
            {charge.qrCodeBase64 ? (
              // QR gerado pelo Mercado Pago no servidor (base64), sem imagem externa.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`data:image/png;base64,${charge.qrCodeBase64}`}
                alt="QR Code Pix para pagar o plano"
                width={220}
                height={220}
                className="mx-auto rounded-2xl bg-white p-2"
              />
            ) : (
              <p className="hint">Use o código copia e cola ao lado para pagar.</p>
            )}
            <div className="min-w-0">
              <label className="hint" htmlFor="pix-code">Pix copia e cola</label>
              <textarea
                id="pix-code"
                readOnly
                value={charge.qrCode}
                rows={4}
                className="plans-email mt-1 w-full"
                onFocus={(e) => e.currentTarget.select()}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn"
                  onClick={async () => setCopied(await copyText(charge.qrCode))}
                >
                  {copied ? "Código copiado" : "Copiar código Pix"}
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={checking}
                  onClick={async () => {
                    setChecking(true);
                    await checkStatus(charge.paymentId);
                    setChecking(false);
                  }}
                >
                  {checking ? "Conferindo…" : "Já paguei, conferir"}
                </button>
              </div>
              <p className="hint mt-3">
                Depois de pagar, esta tela confere sozinha a cada poucos segundos
                e libera o plano quando o Pix cair.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

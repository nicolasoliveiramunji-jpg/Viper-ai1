"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brl, fmtDateBr, type Sale } from "../lib/stats";

/**
 * Frases originais da AURORA para celebrar cada venda registrada.
 * A ideia é motivar sem prometer resultado: liberdade, constância,
 * ambição e o brilho da aurora guiando o próximo passo.
 */
export const SALE_PHRASES = [
  "Os guri tão mirando Dubai — e cada venda deixa o caminho mais perto!",
  "Hoje foi venda. Amanhã pode ser liberdade.",
  "A aurora acendeu: o dinheiro começou a responder ao seu esforço.",
  "Quem vende uma vez prova que consegue. Quem continua, constrói império.",
  "Mais um passo longe da rotina e perto da vida que você quer.",
  "O Pix cantou, a meta sorriu e o jogo virou.",
  "Não é sorte: é abordagem, coragem e constância.",
  "Cada cliente novo é uma porta que você abriu na raça.",
  "A liberdade não cai do céu — ela entra venda por venda.",
  "Hoje o céu ficou ciano, azul e roxo: cor de faturamento.",
  "Você não vendeu só um serviço. Você vendeu futuro.",
  "O topo começa com a primeira venda que ninguém acreditava.",
  "Dinheiro bom é dinheiro conquistado com estratégia.",
  "Mais uma venda no bolso, mais um motivo pra não parar.",
  "A meta não se assusta com quem aparece todo dia.",
  "Seu próximo nível acabou de mandar um sinal.",
  "Quem planta prospecção colhe liberdade.",
  "A aurora não espera: ela ilumina quem se movimenta.",
  "Venda feita, peito estufado e cabeça no próximo cliente.",
  "O sonho fica mais real quando o faturamento aparece.",
  "Hoje você provou que o mercado tem espaço pra você.",
  "Cada “sim” paga um pedaço da sua independência.",
  "Constância vence talento quando o talento fica parado.",
  "A grana entrou porque você teve coragem de oferecer.",
  "Dubai é destino; disciplina é a passagem.",
  "Mais um cliente, menos desculpa, mais futuro.",
  "O brilho da aurora combina com quem não desiste.",
  "Venda registrada: agora é transformar impulso em rotina.",
  "Quem domina a abordagem nunca fica refém do acaso.",
  "Seu esforço acabou de virar número na tela.",
  "A liberdade começa quando você para de esperar permissão.",
  "Hoje foi um cliente. Amanhã, uma carteira cheia deles.",
  "O próximo passo é simples: repetir o que funcionou.",
  "Faturar é bom. Faturar com método é outro nível.",
  "A cidade dorme, mas quem prospecta acorda faturando.",
  "Essa venda é prova: você sabe criar oportunidade.",
] as const;

const CONFETTI_COLORS = ["#22d3ee", "#38bdf8", "#818cf8", "#a855f7", "#e879f9", "#facc15", "#ffffff"];

type ConfettiPiece = {
  left: number;
  delay: number;
  duration: number;
  drift: number;
  rotation: number;
  size: number;
  color: string;
  round: boolean;
};

function makeConfetti(seed: number): ConfettiPiece[] {
  // Pseudoaleatório determinístico: a festa muda por venda, sem
  // divergência entre renderizações do mesmo painel.
  let state = Math.max(1, Math.floor(seed * 1000) % 2147483646);
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  return Array.from({ length: 72 }, (_, i) => ({
    left: next() * 100,
    delay: next() * 0.85,
    duration: 2.7 + next() * 1.9,
    drift: -90 + next() * 180,
    rotation: 360 + next() * 720,
    size: 5 + next() * 7,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    round: next() > 0.68,
  }));
}

export default function SaleCelebration({
  sale,
  total,
  onClose,
  onRegisterAnother,
}: {
  sale: Sale;
  total?: number;
  onClose: () => void;
  onRegisterAnother: () => void;
}) {
  const [phraseIndex, setPhraseIndex] = useState(() => Math.floor(Math.random() * SALE_PHRASES.length));
  const [shareState, setShareState] = useState<"idle" | "copied" | "shared" | "error">("idle");
  const closeRef = useRef<HTMLButtonElement>(null);
  const phrase = SALE_PHRASES[phraseIndex];
  const confetti = useMemo(
    () => makeConfetti(sale.amount + sale.client.length + sale.date.replaceAll("-", "").length),
    [sale.amount, sale.client.length, sale.date],
  );

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || document.documentElement.classList.contains("no-motion");
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setPhraseIndex((current) => (current + 1) % SALE_PHRASES.length);
    }, 4200);
    return () => window.clearInterval(timer);
  }, []);

  const shareText = [
    "NOVA VENDA na AURORA AI!",
    `Valor: ${brl(sale.amount)}`,
    `Cliente: ${sale.client}`,
    `Data: ${fmtDateBr(sale.date)}`,
    `“${phrase}”`,
  ].join("\n");

  async function shareOrCopy() {
    setShareState("idle");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Nova venda na AURORA AI", text: shareText });
        setShareState("shared");
        return;
      }
      await navigator.clipboard.writeText(shareText);
      setShareState("copied");
    } catch (error) {
      // Fechar a folha de compartilhamento não é erro para o usuário.
      if (error instanceof DOMException && error.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(shareText);
        setShareState("copied");
      } catch {
        setShareState("error");
      }
    }
  }

  return (
    <div
      className="sale-celebration"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-celebration-title"
      aria-describedby="sale-celebration-phrase"
    >
      <button type="button" className="sale-celebration-backdrop" aria-label="Fechar celebração" onClick={onClose} />
      <div className="sale-confetti" aria-hidden="true">
        {confetti.map((piece, index) => (
          <span
            key={index}
            className={piece.round ? "sale-confetti-piece is-round" : "sale-confetti-piece"}
            style={{
              left: `${piece.left}%`,
              width: piece.size,
              height: piece.round ? piece.size : piece.size * 0.45,
              backgroundColor: piece.color,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              "--confetti-drift": `${piece.drift}px`,
              "--confetti-rotation": `${piece.rotation}deg`,
            } as React.CSSProperties}
          />
        ))}
      </div>

      <section className="sale-celebration-panel">
        <div className="sale-celebration-aurora" aria-hidden="true" />
        <button
          ref={closeRef}
          type="button"
          className="sale-celebration-close"
          aria-label="Fechar"
          onClick={onClose}
        >
          ×
        </button>

        <div className="sale-celebration-content">
          <div className="sale-celebration-badge" aria-hidden="true">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="m4 12.5 5 5L20 6.5" />
            </svg>
            <span className="sale-celebration-ring" />
            <span className="sale-celebration-ring sale-celebration-ring-2" />
          </div>

          <p className="sale-celebration-eyebrow">AURORA AI · VENDA REGISTRADA</p>
          <h2 id="sale-celebration-title" className="sale-celebration-title">NOVA VENDA!</h2>
          <p className="sale-celebration-amount mono">{brl(sale.amount)}</p>

          <div className="sale-celebration-meta" aria-label="Detalhes da venda">
            <span><small>Cliente</small><strong>{sale.client}</strong></span>
            <span><small>Data</small><strong>{fmtDateBr(sale.date)}</strong></span>
            {typeof total === "number" && total > 0 && (
              <span><small>Faturamento total</small><strong>{brl(total)}</strong></span>
            )}
          </div>

          <blockquote id="sale-celebration-phrase" key={phraseIndex} className="sale-celebration-phrase">
            “{phrase}”
          </blockquote>
          <button
            type="button"
            className="sale-celebration-next-phrase"
            onClick={() => setPhraseIndex((current) => (current + 1) % SALE_PHRASES.length)}
          >
            Outra frase motivacional
          </button>

          <div className="sale-celebration-actions">
            <Link href="/sales" className="btn sale-celebration-primary" onClick={onClose}>
              Ver Sales
            </Link>
            <button type="button" className="btn-ghost sale-celebration-secondary" onClick={onRegisterAnother}>
              Registrar outra
            </button>
            <button type="button" className="btn-ghost sale-celebration-secondary" onClick={shareOrCopy}>
              Compartilhar / copiar
            </button>
            <button type="button" className="sale-celebration-dismiss" onClick={onClose}>
              Fechar
            </button>
          </div>

          <p className="sale-celebration-feedback" role="status" aria-live="polite">
            {shareState === "copied" && "Texto da venda copiado. Agora é só colar e comemorar!"}
            {shareState === "shared" && "Venda compartilhada. Que venha a próxima!"}
            {shareState === "error" && "Não consegui compartilhar ou copiar neste aparelho."}
          </p>
        </div>
      </section>
    </div>
  );
}

"use client";
// AURORA X1 — página própria no menu. Duelo entre membros:
// quem registrar a primeira venda depois do aceite, ganha.
import Duels from "../../components/Duels";
import X1Guide from "../../components/X1Guide";

export default function X1Page() {
  return (
    <div className="page-enter space-y-5">
      <header
        className="relative overflow-hidden rounded-3xl border border-purple-400/30 p-5 sm:p-7 fade-up"
        style={{
          background:
            "radial-gradient(120% 160% at 0% 0%, rgba(34,211,238,.28), transparent 55%)," +
            "radial-gradient(120% 160% at 100% 100%, rgba(168,85,247,.34), transparent 55%)," +
            "linear-gradient(160deg, #071426, #020617)",
        }}
      >
        <div
          className="pointer-events-none absolute -right-4 -top-6 text-[110px] leading-none opacity-15 float-slow select-none"
          aria-hidden="true"
        >
          ⚔️
        </div>
        <p className="eyebrow mb-2 relative">AURORA X1</p>
        <h1 className="relative font-black text-3xl sm:text-4xl leading-tight text-white">
          Duelo de vendas ⚔️
        </h1>
        <p className="relative text-sm sm:text-base text-zinc-300 mt-2 max-w-xl leading-relaxed">
          Desafia outro membro e sai pra vender: <strong className="text-white">quem registrar
          a primeira venda depois do aceite, ganha</strong>. Sem aposta, sem XP — só honra,
          rivalidade e venda de verdade 😤
        </p>
        <div className="relative flex flex-wrap gap-2 mt-4">
          {["🏆 Primeira venda ganha", "🔔 Aviso em qualquer tela", "⏳ Livre · 24h · 7 dias"].map((chip) => (
            <span
              key={chip}
              className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold text-cyan-100"
            >
              {chip}
            </span>
          ))}
          <a
            href="#como-funciona"
            className="rounded-full border border-purple-300/40 bg-purple-500/15 px-3 py-1 text-xs font-black text-purple-100 transition active:scale-95"
          >
            📖 Como funciona ↓
          </a>
        </div>
      </header>

      <Duels />
      <X1Guide />
    </div>
  );
}

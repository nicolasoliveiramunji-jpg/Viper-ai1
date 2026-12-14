"use client";
// Erro de render em PT-BR com a marca Aurora (F-14): mostra o que
// aconteceu e oferece tentar de novo (reset) ou voltar ao início —
// nunca a tela padrão do Next em inglês.
import Link from "next/link";
import AuroraMark from "../components/AuroraMark";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="page-enter mx-auto w-full max-w-md px-1 py-10 text-center">
      <div className="splash-mark mx-auto" style={{ width: "3.75rem", height: "3.75rem" }} aria-hidden="true">
        <AuroraMark size={34} glow />
      </div>
      <p className="eyebrow mt-5">Algo deu errado</p>
      <h1 className="mt-2 text-2xl font-black text-white">Não conseguimos abrir esta página</h1>
      <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
        Aconteceu um erro inesperado por aqui. Seus dados estão salvos na sua conta — tente de novo ou volte para a Central de comando.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button type="button" className="btn btn-shine px-5 py-3" onClick={() => reset()}>
          Tentar de novo
        </button>
        <Link href="/" className="btn-ghost px-5 py-3">Ir para a Central de comando</Link>
      </div>
    </div>
  );
}

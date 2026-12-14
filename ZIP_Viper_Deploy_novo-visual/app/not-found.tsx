// 404 em PT-BR com a marca Aurora (auditoria funcional 2026-12-14,
// F-14): URL errada não cai mais no 404 padrão do Next em inglês.
import Link from "next/link";
import AuroraMark from "../components/AuroraMark";

export default function NotFound() {
  return (
    <div className="page-enter mx-auto w-full max-w-md px-1 py-10 text-center">
      <div className="splash-mark mx-auto" style={{ width: "3.75rem", height: "3.75rem" }} aria-hidden="true">
        <AuroraMark size={34} glow />
      </div>
      <p className="eyebrow mt-5">Erro 404</p>
      <h1 className="mt-2 text-2xl font-black text-white">Página não encontrada</h1>
      <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
        O endereço que você abriu não existe na AURORA AI — pode ter sido digitado errado ou a página mudou de lugar.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/" className="btn btn-shine px-5 py-3">Ir para a Central de comando</Link>
        <Link href="/login" className="btn-ghost px-5 py-3">Ir para o login</Link>
      </div>
    </div>
  );
}

import Link from "next/link";
export default function TopBar() {
  return (
    <header className="flex items-center gap-3 px-4 py-3 border-b border-white/5 sticky top-0 bg-[#030504]/80 backdrop-blur-xl z-10">
      <Link href="/" className="font-display font-bold md:hidden">VIPER<span className="text-emerald-400">.ai</span></Link>
      <input placeholder="Buscar módulo, lead, site..." className="max-w-md !mt-0 hidden sm:block" aria-label="Buscar" />
      <Link href="/central" className="btn ml-auto !py-2 text-sm">+ Registrar venda</Link>
      <Link href="/login" className="btn-ghost !py-2 text-sm">Entrar</Link>
    </header>
  );
}

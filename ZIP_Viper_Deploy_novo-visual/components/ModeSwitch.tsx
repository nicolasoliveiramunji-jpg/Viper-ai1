"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Troca de modo bem visível (estilo Cakto dashboard/curso): Sites ⇄ Infoproduto. */
export default function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const path = usePathname() || "/";
  const info = path.startsWith("/infoproduto");
  const base = "flex-1 flex items-center justify-center gap-1.5 rounded-xl font-black transition active:scale-[.97] whitespace-nowrap";
  const on = "bg-gradient-to-r from-cyan-400 to-purple-500 text-white shadow-[0_8px_24px_-8px_rgba(34,211,238,.8)]";
  const off = "text-zinc-300 hover:text-white hover:bg-white/5";
  return (
    <div role="tablist" aria-label="Modo da AURORA" className={`flex gap-1 p-1 rounded-2xl border border-cyan-400/30 bg-[#071426]/90 shadow-[0_0_28px_-10px_rgba(34,211,238,.55)] ${compact ? "text-[13px]" : "text-sm w-full"}`}>
      <Link role="tab" aria-selected={!info} href="/" className={`${base} ${compact ? "px-3 py-2" : "px-3 py-2.5"} ${!info ? on : off}`}>🌐 Sites</Link>
      <Link role="tab" aria-selected={info} href="/infoproduto" className={`${base} ${compact ? "px-3 py-2" : "px-3 py-2.5"} ${info ? on : off}`}>📚 Infoproduto</Link>
    </div>
  );
}

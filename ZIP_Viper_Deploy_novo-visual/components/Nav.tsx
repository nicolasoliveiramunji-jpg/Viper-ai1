"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getChosenPlan, formatPlanPrice } from "../lib/plans";
const groups: { title: string; items: [string, string][] }[] = [
  { title: "Prospecção", items: [["Central de comando", "/"], ["Hunter", "/hunter"], ["Leads", "/leads"], ["CRM", "/crm"]] },
  { title: "Criação", items: [["Studio", "/studio"]] },
  { title: "Receita", items: [["Sales", "/sales"], ["Central de Vendas", "/central"], ["Metas", "/metas"]] },
  { title: "Conta", items: [["Configurações", "/config"], ["Painel do Dono", "/admin"]] },
];
const Logo = () => (
  <div className="flex items-center gap-2.5">
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden><path d="M4 6l12 20L28 6l-6 0-6 10.5L10 6z" fill="#2bf09a" /><circle cx="16" cy="6.5" r="1.6" fill="#030504" /></svg>
    <span className="font-display text-lg font-bold tracking-tight">VIPER<span className="text-emerald-400">.ai</span></span>
  </div>
);
export default function Nav() {
  const path = usePathname();
  const [planLabel, setPlanLabel] = useState("a definir pelo dono");
  useEffect(() => {
    const update = () => {
      const p = getChosenPlan();
      setPlanLabel(p ? `${p.name} — ${formatPlanPrice(p)}` : "a definir pelo dono");
    };
    update();
    window.addEventListener("viper-plan-changed", update);
    return () => window.removeEventListener("viper-plan-changed", update);
  }, []);
  return (
    <aside className="w-64 shrink-0 hidden md:flex flex-col gap-5 p-5 border-r border-white/5 min-h-screen sticky top-0 self-start h-screen overflow-y-auto bg-black/30 backdrop-blur">
      <Link href="/"><Logo /></Link>
      {groups.map(g => (
        <div key={g.title}>
          <div className="text-xs text-zinc-500 mb-1.5 px-3">{g.title}</div>
          {g.items.map(([label, href]) => { const on = href === "/" ? path === "/" : path.startsWith(href); return (
            <Link key={href} href={href} aria-current={on ? "page" : undefined}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition ${on ? "bg-emerald-500/12 text-emerald-300 shadow-[inset_2px_0_0_#2bf09a]" : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"}`}>{label}</Link>); })}
        </div>
      ))}
      <div className="mt-auto text-xs text-zinc-500 leading-relaxed">Plano: {planLabel}<br />Login: Supabase Auth</div>
    </aside>
  );
}
export function MobileNav() {
  const path = usePathname();
  const tabs: [string, string][] = [["Início", "/"], ["Hunter", "/hunter"], ["CRM", "/crm"], ["Studio", "/studio"], ["Vendas", "/central"]];
  return (
    <nav className="md:hidden fixed bottom-3 left-3 right-3 z-20 rounded-2xl border border-white/10 bg-black/75 backdrop-blur-xl flex justify-around py-2 text-xs">
      {tabs.map(([l, h]) => <Link key={h} href={h} className={`px-3 py-1.5 rounded-xl ${(h === "/" ? path === "/" : path.startsWith(h)) ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-400"}`}>{l}</Link>)}
    </nav>
  );
}

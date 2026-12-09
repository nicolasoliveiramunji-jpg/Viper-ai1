"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PLANS, formatPlanPrice } from "../lib/plans";
import { useOwnProfile } from "../lib/profile";
import { getSupabase } from "../lib/supabase";

export const MENU_OPEN_EVENT = "viper-open-menu";
export function openMobileMenu() {
  window.dispatchEvent(new Event(MENU_OPEN_EVENT));
}

const groups: { title: string; items: [string, string][] }[] = [
  { title: "Prospecção", items: [["Central de comando", "/"], ["Hunter", "/hunter"], ["Leads", "/leads"], ["CRM", "/crm"]] },
  { title: "Criação", items: [["Studio", "/studio"]] },
  { title: "Receita", items: [["Sales", "/sales"], ["Central de Vendas", "/central"], ["Metas", "/metas"]] },
  { title: "Conta", items: [["Configurações", "/config"], ["Painel do Dono", "/admin"]] },
];

/**
 * Visibilidade do Painel do Dono: SÓ para o dono.
 * A role é lida da tabela `profiles` no Supabase (mesma fonte que o
 * /admin usa no servidor), com a sessão autenticada e a chave anon:
 * a RLS "proprio perfil" (auth.uid() = id) deixa cada usuário ler a
 * PRÓPRIA linha — nada vem de localStorage e nada é confiado do
 * navegador. Padrão seguro: escondido até provar que é dono (sem
 * sessão, sem perfil ou role != "owner" → item invisível).
 * Isso é só VISIBILIDADE do menu: a trava real continua no servidor
 * (lib/admin-server.ts / rotas /api/admin/*) e não foi tocada.
 */
export function useIsOwner() {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    let alive = true;
    const check = async (userId: string | null) => {
      if (!userId) { if (alive) setIsOwner(false); return; }
      try {
        const { data } = await sb.from("profiles").select("role").eq("id", userId).single();
        if (alive) setIsOwner((data as any)?.role === "owner");
      } catch { if (alive) setIsOwner(false); }
    };
    sb.auth.getSession().then(({ data }) => check(data.session?.user?.id ?? null)).catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => check(session?.user?.id ?? null));
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  return isOwner;
}

/** Grupos do menu já sem o Painel do Dono quando não é o dono. */
function visibleGroups(isOwner: boolean) {
  if (isOwner) return groups;
  return groups
    .map(g => ({ ...g, items: g.items.filter(([label]) => label !== "Painel do Dono") }))
    .filter(g => g.items.length > 0);
}

const Logo = () => (
  <div className="flex items-center gap-2.5">
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden><path d="M4 6l12 20L28 6l-6 0-6 10.5L10 6z" fill="#2bf09a" /><circle cx="16" cy="6.5" r="1.6" fill="#030504" /></svg>
    <span className="font-display text-lg font-bold tracking-tight">VIPER<span className="text-emerald-400">.ai</span></span>
  </div>
);

/**
 * Rótulo do plano no menu — SEMPRE do perfil no Supabase (fonte única).
 * CORRIGIDO (2026-12-09, bug do "Vitalício sem comprar"): antes lia o
 * localStorage (getChosenPlan/viper_plan), que era gravado só de CLICAR
 * num plano — o dono via "Vitalício" sem nunca ter pago. Agora:
 *   - sem login / carregando → "a definir pelo dono";
 *   - perfil sem plano → "nenhum plano ativo" (nunca inventa plano);
 *   - perfil com plano → nome + preço do banco.
 * Um plano local divergente (sobra do bug) é limpo pelo hook.
 */
function usePlanLabel() {
  const { profile, loading } = useOwnProfile();
  if (loading || !profile) return "a definir pelo dono";
  const planId = (profile.plan ?? null) as string | null;
  if (!planId) return "nenhum plano ativo";
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return planId;
  return `${plan.name} — ${formatPlanPrice(plan)}`;
}

/** Drawer mobile: o menu COMPLETO (Metas, Configurações, Perfil e Painel do
 *  Dono inclusos) + bloco de perfil. Antes, no celular só existiam os 5
 *  atalhos da barra inferior e Metas/Config/Perfil não tinham onde clicar. */
export function MobileDrawer() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const planLabel = usePlanLabel();
  const isOwner = useIsOwner();
  const menuGroups = visibleGroups(isOwner);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(MENU_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MENU_OPEN_EVENT, onOpen);
  }, []);
  // Fecha ao trocar de página.
  useEffect(() => { setOpen(false); }, [path]);
  // Fecha com Esc e trava o scroll do fundo enquanto aberto.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open ]);
  // E-mail da sessão, para o bloco de perfil.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null)).catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setEmail(session?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function logout() {
    const sb = getSupabase();
    if (sb) await sb.auth.signOut().catch(() => {});
    setOpen(false);
    router.push("/login");
  }

  if (!open) return null;
  const initial = (email ?? "?").trim().charAt(0).toUpperCase();
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button aria-label="Fechar menu" className="drawer-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div className="drawer-panel absolute left-0 top-0 bottom-0 w-[85vw] max-w-xs bg-[#070d09] border-r border-white/10 flex flex-col overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/5">
          <Link href="/" onClick={() => setOpen(false)}><Logo /></Link>
          <button type="button" aria-label="Fechar menu" onClick={() => setOpen(false)} className="w-9 h-9 grid place-items-center rounded-xl border border-white/10 text-zinc-300 text-lg leading-none">✕</button>
        </div>

        <div className="px-4 py-4 border-b border-white/5">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 shrink-0 rounded-full grid place-items-center font-display font-bold text-lg bg-emerald-500/15 text-emerald-300 border border-emerald-400/40" aria-hidden>{initial}</span>
            <div className="min-w-0">
              <div className="font-bold truncate">{email ?? "Visitante"}</div>
              <div className="text-xs text-zinc-400 truncate">Plano: {planLabel}</div>
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <Link href="/config" onClick={() => setOpen(false)} className="btn-ghost !py-2 text-sm flex-1 text-center">Meu perfil</Link>
            {email ? (
              <button type="button" onClick={logout} className="btn-ghost !py-2 text-sm flex-1">Sair</button>
            ) : (
              <Link href="/login" onClick={() => setOpen(false)} className="btn !py-2 text-sm flex-1 text-center">Entrar</Link>
            )}
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5">
          {menuGroups.map(g => (
            <div key={g.title}>
              <div className="text-xs text-zinc-500 mb-1.5 px-3">{g.title}</div>
              {g.items.map(([label, href]) => { const on = href === "/" ? path === "/" : path.startsWith(href); return (
                <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-[15px] transition ${on ? "bg-emerald-500/12 text-emerald-300 shadow-[inset_2px_0_0_#2bf09a]" : "text-zinc-300 hover:text-zinc-100 hover:bg-white/5"}`}>{label}</Link>); })}
            </div>
          ))}
        </nav>
        <div className="px-4 py-3 text-xs text-zinc-500 border-t border-white/5">Login: Supabase Auth</div>
      </div>
    </div>
  );
}

export default function Nav() {
  const path = usePathname();
  const planLabel = usePlanLabel();
  const isOwner = useIsOwner();
  const menuGroups = visibleGroups(isOwner);
  return (
    <>
      <aside className="w-64 shrink-0 hidden md:flex flex-col gap-5 p-5 border-r border-white/5 min-h-screen sticky top-0 self-start h-screen overflow-y-auto bg-black/30 backdrop-blur">
        <Link href="/"><Logo /></Link>
        {menuGroups.map(g => (
          <div key={g.title}>
            <div className="text-xs text-zinc-500 mb-1.5 px-3">{g.title}</div>
            {g.items.map(([label, href]) => { const on = href === "/" ? path === "/" : path.startsWith(href); return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition ${on ? "bg-emerald-500/12 text-emerald-300 shadow-[inset_2px_0_0_#2bf09a]" : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"}`}>{label}</Link>); })}
          </div>
        ))}
        <div className="mt-auto text-xs text-zinc-500 leading-relaxed">Plano: {planLabel}<br />Login: Supabase Auth</div>
      </aside>
      <MobileDrawer />
    </>
  );
}

export function MobileNav() {
  const path = usePathname();
  const tabs: [string, string][] = [["Início", "/"], ["Hunter", "/hunter"], ["CRM", "/crm"], ["Studio", "/studio"], ["Vendas", "/central"]];
  return (
    <nav className="md:hidden fixed bottom-3 left-3 right-3 z-20 rounded-2xl border border-white/10 bg-black/75 backdrop-blur-xl flex justify-between py-2 px-1 text-[11px]">
      {tabs.map(([l, h]) => <Link key={h} href={h} className={`flex-1 text-center px-1 py-1.5 rounded-xl truncate ${(h === "/" ? path === "/" : path.startsWith(h)) ? "bg-emerald-500/15 text-emerald-300" : "text-zinc-400"}`}>{l}</Link>)}
      <button type="button" onClick={openMobileMenu} aria-label="Abrir menu completo" className="flex-1 text-center px-1 py-1.5 rounded-xl text-zinc-300 font-bold">☰ Menu</button>
    </nav>
  );
}

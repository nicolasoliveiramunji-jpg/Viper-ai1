"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PLANS, formatPlanPrice } from "../lib/plans";
import { useOwnProfile } from "../lib/profile";
import { getSupabase, hardSignOut} from "../lib/supabase";
import AuroraMark from "./AuroraMark";
import Avatar from "./Avatar";

export const MENU_OPEN_EVENT = "viper-open-menu";
export function openMobileMenu() {
  window.dispatchEvent(new Event(MENU_OPEN_EVENT));
}

/** Ícones SVG (traço, 16px) de cada módulo — sem emoji, sem imagem externa. */
const ICONS: Record<string, React.ReactNode> = {
  "/": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>,
  "/hunter": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>,
  "/app": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18.5h2"/><path d="M12 6.5l2.2 2.2-2.2 2.2-2.2-2.2z"/></svg>,
  "/online": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/><circle cx="18.5" cy="5.5" r="2.6" fill="currentColor" stroke="none"/></svg>,
  "/leads": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  "/crm": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="14" y="3" width="7" height="10" rx="1.5"/></svg>,
  "/studio": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.6 7.6"/><circle cx="11" cy="11" r="2"/></svg>,
  "/sales": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="M7 14l4-4 3 3 5-6"/></svg>,
  "/central": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M15.5 9.5c0-1.5-1.5-2.5-3.5-2.5s-3.5 1-3.5 2.5 1.4 2.2 3.5 2.5 3.5 1 3.5 2.5-1.5 2.5-3.5 2.5-3.5-1-3.5-2.5"/></svg>,
  "/metas": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>,
  "/config": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  "/admin": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>,
  "/grupos": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>,
  "/como-vender": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>,
  "/members": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5"/><circle cx="17.5" cy="9" r="2.5"/><path d="M16 15.2c2.6.2 4.7 1.9 5.4 4.8"/></svg>,
  "/digital": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z"/></svg>,
  "/orion": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.9 4.6L18.5 9l-4.6 1.4L12 15l-1.9-4.6L5.5 9l4.6-1.4z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/></svg>,
  "/shop": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>,
  "/infoproduto": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>,
  "/live": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="5" width="15" height="14" rx="2.5"/><path d="M17 10.5l5-3v9l-5-3"/><path d="M10.5 9.5l-4 2.5 4 2.5z" fill="currentColor" stroke="none"/></svg>,
  "/ranking": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/></svg>,
  "/analytics": <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="M8 17v-6M13 17V7M18 17v-9"/></svg>,
};

const groups: { title: string; items: [string, string][] }[] = [
  { title: "Prospecção", items: [["Central de comando", "/"], ["AURORA Hunter", "/hunter"], ["AURORA Online", "/online"], ["AURORA APP", "/app"], ["AURORA Leads", "/leads"], ["AURORA CRM", "/crm"], ["Grupos", "/grupos"]] },
  { title: "Criação", items: [["AURORA Studio", "/studio"], ["AURORA Shop", "/shop"], ["AURORA Digital", "/digital"], ["AURORA LAB", "/infoproduto"], ["AURORA Live", "/live"], ["ORION AI", "/orion"]] },
  { title: "Receita", items: [["AURORA Sales", "/sales"], ["AURORA Ranking", "/ranking"], ["AURORA Analytics", "/analytics"], ["Central de Vendas", "/central"], ["Metas", "/metas"], ["Como vender", "/como-vender"]] },
  { title: "Conta", items: [["AURORA Members", "/members"], ["Configurações", "/config"], ["Painel do Dono", "/admin"]] },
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
    // CORRIGIDO (2026-12-09): antes, qualquer evento de auth — inclusive
    // TOKEN_REFRESHED — refazia a leitura da role no banco. Agora só
    // reage a troca real de conta (login/logout).
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") check(session?.user?.id ?? null);
    });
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
    <AuroraMark size={30} glow />
    <span className="font-display text-lg font-black tracking-tight">AURORA<span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">.ai</span></span>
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
  if (loading || !profile) return { label: "a definir pelo dono", expiry: null as string | null };
  const planId = (profile.plan ?? null) as string | null;
  if (!planId) return { label: "nenhum plano ativo", expiry: null };
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return { label: planId, expiry: null };
  let expiry: string | null = null;
  if (planId === "vitalicio") expiry = "sem vencimento";
  else if (profile.plan_expires_at) {
    const days = Math.ceil((new Date(profile.plan_expires_at).getTime() - Date.now()) / 86400000);
    expiry = days < 0 ? "vencido" : days === 0 ? "vence hoje" : days === 1 ? "vence amanhã" : `vence em ${days} dias`;
  }
  return { label: `${plan.name} — ${formatPlanPrice(plan)}`, expiry };
}

/** Drawer mobile: o menu COMPLETO (Metas, Configurações, Perfil e Painel do
 *  Dono inclusos) + bloco de perfil. Antes, no celular só existiam os 5
 *  atalhos da barra inferior e Metas/Config/Perfil não tinham onde clicar. */
export function MobileDrawer() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const { label: planLabel, expiry: planExpiry } = usePlanLabel();
  const { profile: ownProfile } = useOwnProfile();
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
    await hardSignOut();
    setOpen(false);
    router.push("/");
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button aria-label="Fechar menu" className="drawer-backdrop absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div className="aurora-drawer drawer-panel absolute left-0 top-0 bottom-0 w-[85vw] max-w-xs bg-[#071426] border-r border-white/10 rounded-r-3xl shadow-[0_0_60px_-12px_rgba(34,211,238,.3)] flex flex-col overflow-y-auto">
        <div className="flex items-center justify-between px-4 py-4 border-b border-white/5">
          <Link href="/" onClick={() => setOpen(false)}><Logo /></Link>
          <button type="button" aria-label="Fechar menu" onClick={() => setOpen(false)} className="w-10 h-10 grid place-items-center rounded-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5 text-lg leading-none transition active:scale-95">✕</button>
        </div>

        <div className="px-4 py-4 border-b border-white/5">
          <div className="flex items-center gap-3">
            <Avatar name={ownProfile?.name || email} src={ownProfile?.avatar_url} size={48} />
            <div className="min-w-0">
              <div className="font-bold truncate">{email ?? "Visitante"}</div>
              <div className="text-xs text-zinc-400 truncate">Plano: {planLabel}</div>
              {planExpiry && <div className="text-[11px] text-cyan-200/80 truncate">{planExpiry}</div>}
            </div>
          </div>
          <div className="flex gap-2 mt-3">
            <Link href="/config?aba=perfil" onClick={() => setOpen(false)} className="btn-ghost !py-2 text-sm flex-1 text-center">Meu perfil</Link>
            {email ? (
              <button type="button" onClick={logout} className="btn-ghost !py-2 text-sm flex-1">Sair</button>
            ) : (
              <Link href="/login" onClick={() => setOpen(false)} className="btn !py-2 text-sm flex-1 text-center">Entrar</Link>
            )}
          </div>
        </div>

        {/* AURORA Live em destaque no topo do menu do celular (pedido
            do dono 2026-12-22: ele abriu o menu e não achou a Live —
            ela ficava funda na lista, depois de LAB). Botão grande
            logo abaixo do perfil, sem precisar rolar; o item continua
            também no grupo Criação. */}
        <div className="px-3 pt-4">
          <Link href="/live" onClick={() => setOpen(false)} aria-current={path.startsWith("/live") ? "page" : undefined}
            className="flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-gradient-to-r from-red-500/20 via-purple-500/20 to-cyan-400/20 border border-red-400/40 text-white font-bold text-[15px] shadow-[0_0_24px_-8px_rgba(248,113,113,.7)] transition active:scale-[.98]">
            <span className="icon-chip !w-8 !h-8 shrink-0 !text-red-300" aria-hidden="true">{ICONS["/live"]}</span>
            <span className="min-w-0 flex-1 truncate">AURORA Live</span>
            <span className="shrink-0 inline-flex items-center gap-1.5 text-[10px] font-black tracking-widest text-red-300"><span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />AO VIVO</span>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 stagger">
          {menuGroups.map(g => (
            <div key={g.title}>
              <div className="text-xs text-zinc-500 mb-1.5 px-3">{g.title}</div>
              {g.items.map(([label, href]) => { const on = href === "/" ? path === "/" : path.startsWith(href); return (
                <Link key={href} href={href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                  className={`nav-item flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] transition active:scale-[.98] ${on ? "bg-gradient-to-r from-cyan-400/15 to-purple-500/15 text-cyan-200 font-semibold shadow-[inset_0_0_0_1px_rgba(34,211,238,.25)]" : "text-zinc-300 hover:text-zinc-100 hover:bg-white/5"}`}><span className="icon-chip !w-7 !h-7 shrink-0" aria-hidden="true">{ICONS[href]}</span><span className="min-w-0 truncate">{label}</span></Link>); })}
            </div>
          ))}
        </nav>
        <div className="px-4 py-3 text-xs text-zinc-500 border-t border-white/5">Login: Supabase Auth</div>
      </div>
    </div>
  );
}

/** Nome curto visível no menu lateral (o nome completo continua no
 *  aria-label/title e no drawer do celular). */
const SHORT_LABELS: Record<string, string> = {
  "/": "Dashboard",
  "/hunter": "Hunter",
  "/online": "Online",
  "/app": "APP",
  "/leads": "Leads",
  "/crm": "CRM",
  "/grupos": "Grupos",
  "/studio": "Studio",
  "/shop": "Shop",
  "/digital": "Digital",
  "/infoproduto": "LAB",
  "/live": "Live",
  "/orion": "ORION AI",
  "/sales": "Sales",
  "/ranking": "Ranking",
  "/analytics": "Analytics",
  "/central": "Central Vendas",
  "/metas": "Metas",
  "/como-vender": "Como vender",
  "/members": "Members",
  "/config": "Configurações",
  "/admin": "Painel do Dono",
};

export default function Nav() {
  const path = usePathname();
  const { label: planLabel, expiry: planExpiry } = usePlanLabel();
  const isOwner = useIsOwner();
  const menuGroups = visibleGroups(isOwner);
  return (
    <>
      {/* Menu lateral com NOME visível ao lado do ícone (pedido do
          dono 2026-12-20 noite: no modo computador pelo celular não
          aparece o nome e tooltip de hover não existe no toque —
          ele precisa ler onde está tocando). Continua separado do
          conteúdo pelo vão largo do AppShell, clean igual à
          referência. Menu completo continua no drawer do celular. */}
      <aside className="aurora-sidebar aurora-rail aurora-solid stagger w-[184px] shrink-0 hidden md:flex flex-col gap-6 px-3 py-7 border-r border-cyan-400/10 min-h-screen sticky top-0 self-start h-screen overflow-y-auto" aria-label="Menu principal">
        <Link href="/" aria-label="AURORA AI — Central de comando" title="AURORA AI" className="rail-logo flex items-center gap-2.5 px-2 transition active:scale-95">
          <AuroraMark size={30} glow />
          <span className="font-display text-[15px] font-black tracking-tight">AURORA<span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">.ai</span></span>
        </Link>
        {menuGroups.map((g) => (
          <div key={g.title} className="flex flex-col gap-1" role="group" aria-label={g.title}>
            <div className="rail-group-title" aria-hidden="true">{g.title}</div>
            {g.items.map(([label, href]) => { const on = href === "/" ? path === "/" : path.startsWith(href); return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} aria-label={label} title={label}
                className={`nav-item rail-item ${on ? "rail-item-on" : ""}`}>
                <span aria-hidden="true" className="grid place-items-center shrink-0">{ICONS[href]}</span>
                <span className="rail-label">{SHORT_LABELS[href] ?? label}</span>
              </Link>); })}
          </div>
        ))}
        <div className="mt-auto flex flex-col gap-1 pt-4">
          <Link href="/config?aba=assinatura" aria-label={`Seu plano: ${planLabel}${planExpiry ? `, ${planExpiry}` : ""}. Ver assinatura`} title={`Seu plano: ${planLabel}`}
            className="nav-item rail-item">
            <span aria-hidden="true" className="grid place-items-center shrink-0">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8l4.5 3L12 5l4.5 6L21 8l-1.6 10H4.6z"/><path d="M5 21h14"/></svg>
            </span>
            <span className="rail-label">Meu plano</span>
          </Link>
        </div>
      </aside>
      <MobileDrawer />
    </>
  );
}

/* Barra inferior mobile: fundo SÓLIDO #071426 (antes bg-black/75 +
   blur). O blur é desligado no toque (globals.css pointer:coarse), e
   sem ele os cards apareciam através da barra ao rolar — lia como
   sobreposição. O respiro no fim da página vive no layout.tsx
   (pb com safe-area), para o último card nunca ficar atrás dela. */
export function MobileNav() {
  const path = usePathname();
  const tabs: [string, string][] = [["Início", "/"], ["Hunter", "/hunter"], ["CRM", "/crm"], ["Studio", "/studio"], ["Vendas", "/central"]];
  return (
    <nav className="aurora-mobile-nav aurora-solid anim-slide-up md:hidden fixed bottom-3 left-3 right-3 z-20 rounded-3xl border border-[rgba(34,211,238,.28)] flex justify-between py-1.5 px-1.5 pb-[max(.5rem,env(safe-area-inset-bottom))] text-[11px] shadow-[0_18px_40px_-12px_rgba(0,0,0,.9),0_0_28px_-12px_rgba(34,211,238,.25)]">
      {tabs.map(([l, h]) => { const on = h === "/" ? path === "/" : path.startsWith(h); return <Link key={h} href={h} aria-current={on ? "page" : undefined} className={`flex-1 flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-2xl transition active:scale-95 ${on ? "bg-gradient-to-br from-cyan-400/25 to-purple-500/25 text-cyan-100 font-bold shadow-[inset_0_0_0_1px_rgba(34,211,238,.35)]" : "text-zinc-400"}`}><span aria-hidden="true" className="leading-none">{ICONS[h]}</span><span className="truncate max-w-full">{l}</span></Link>; })}
      <button type="button" onClick={openMobileMenu} aria-label="Abrir menu completo" className="flex-1 flex flex-col items-center gap-0.5 px-1 py-1.5 rounded-2xl text-zinc-300 font-bold transition active:scale-95"><span aria-hidden="true" className="leading-none text-base">☰</span><span>Menu</span></button>
    </nav>
  );
}

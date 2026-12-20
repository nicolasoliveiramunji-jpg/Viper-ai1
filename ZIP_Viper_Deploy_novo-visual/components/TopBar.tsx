"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase, hardSignOut} from "../lib/supabase";
import NotificationsBell from "./NotificationsBell";
import InstallApp from "./InstallApp";
import MusicToggle from "./MusicToggle";
import ThemeToggle from "./ThemeToggle";
import AccountMenu from "./AccountMenu";
import { openMobileMenu, useIsOwner } from "./Nav";

const MODULES: { label: string; hint: string; href: string; keys: string }[] = [
  { label: "Central de comando", hint: "Início · resumo e faturamento", href: "/", keys: "inicio home dashboard resumo comando" },
  { label: "AURORA Hunter", hint: "Buscar empresas sem site", href: "/hunter", keys: "hunter buscar empresas prospeccao prospecção nicho cidade" },
  { label: "AURORA Online", hint: "Empresas online sem site próprio", href: "/online", keys: "online instagram linktree sem site presenca presença hunter" },
  { label: "AURORA Leads", hint: "Leads salvos e Lead Score", href: "/leads", keys: "leads salvos score contato" },
  { label: "AURORA CRM", hint: "Funil de 7 etapas", href: "/crm", keys: "crm funil kanban etapas negocio negociação" },
  { label: "AURORA Studio", hint: "Criar sites com IA", href: "/studio", keys: "studio site criar publicar modelo" },
  { label: "AURORA Sales", hint: "Consultar vendas", href: "/sales", keys: "sales vendas consulta faturamento" },
  { label: "Central de Vendas", hint: "Registrar venda", href: "/central", keys: "central vendas registrar venda faturar" },
  { label: "Metas", hint: "Meta do dia, semana e mês", href: "/metas", keys: "metas objetivo dia semana mes mensal" },
  { label: "Configurações", hint: "Perfil, aparência e assinatura", href: "/config", keys: "config configuracoes perfil assinatura plano senha foto" },
  { label: "AURORA Members", hint: "Quem está na plataforma", href: "/members", keys: "members membros comunidade pessoas quem" },
  { label: "AURORA Shop", hint: "Vídeo de divulgação TikTok Shop", href: "/shop", keys: "shop tiktok video afiliado produto" },
  { label: "AURORA Digital", hint: "Cardápio digital com QR Code", href: "/digital", keys: "digital cardapio qr code restaurante menu" },
  { label: "AURORA LAB", hint: "Criar ebook, curso e checklist com IA", href: "/infoproduto", keys: "infoproduto ebook curso checklist planner kiwify cakto vender digital" },
  { label: "AURORA Live", hint: "Live sem aparecer com o JUBILEU apresentando", href: "/live", keys: "live jubileu tiktok ao vivo sem aparecer apresentador" },
  { label: "ORION AI", hint: "Chat de IA — pergunte qualquer coisa", href: "/orion", keys: "orion ia chat pergunta ajuda assistente" },
  { label: "Grupos", hint: "Grupos para divulgar", href: "/grupos", keys: "grupos whatsapp telegram divulgar" },
  { label: "AURORA Ranking", hint: "Quem fez mais vendas no mês", href: "/ranking", keys: "ranking vendas mes mês podio pódio lider líder" },
  { label: "AURORA Analytics", hint: "Visitas e cliques dos sites e cardápios", href: "/analytics", keys: "analytics estatisticas estatísticas visitas cliques graficos gráficos" },
  { label: "Como vender", hint: "Guia e curso de vendas", href: "/como-vender", keys: "como vender curso guia abordagem script fechar venda" },
  { label: "Painel do Dono", hint: "Aprovar usuários (só dono)", href: "/admin", keys: "admin dono aprovar usuarios painel" },
];

export default function TopBar() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const isOwner = useIsOwner();
  const boxRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setLoggedIn(!!data.session)).catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setLoggedIn(!!session));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  // CORRIGIDO (2026-12-10): a busca NÃO pode vazar o "Painel do Dono"
  // para quem não é dono — useIsOwner() é false em qualquer dúvida.
  const visibleModules = isOwner ? MODULES : MODULES.filter(m => m.href !== "/admin");
  // Busca sem acento dos dois lados: "negociacao" acha "negociação",
  // "configuracoes" acha "Configurações" (F-08).
  const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const results = q.trim()
    ? visibleModules.filter(m => fold(m.label + " " + m.hint + " " + m.keys).includes(fold(q.trim()))).slice(0, 7)
    : visibleModules.slice(0, 7);

  function go(href: string) {
    setOpen(false);
    setQ("");
    router.push(href);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(a => Math.min(results.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[active]) go(results[active].href); }
    else if (e.key === "Escape") { setOpen(false); setQ(""); }
  }

  async function logout() {
    await hardSignOut();
    setLoggedIn(false);
    router.push("/");
  }

  // MOBILE: fundo SÓLIDO (sem /85). No celular o blur é desligado por
  // performance (globals.css, pointer:coarse); com fundo translúcido e
  // sem blur, o título/cards apareciam nítidos ATRAVÉS da barra ao rolar
  // (parecia sobreposição). Desktop mantém o vidro fosco.
  return (
    <header className="flex flex-wrap items-center gap-1.5 sm:gap-4 px-2.5 sm:px-6 md:px-14 lg:px-16 py-2.5 sm:py-4 border-b border-white/5 aurora-solid sticky top-0 z-30 min-w-0 shadow-[0_10px_36px_-18px_rgba(0,0,0,.9)]">
      <button type="button" onClick={openMobileMenu} aria-label="Abrir menu" className="md:hidden shrink-0 w-10 h-10 grid place-items-center rounded-xl border border-white/10 text-zinc-200 text-lg leading-none transition hover:bg-white/5 active:scale-95">☰</button>
      <Link href="/" className="aurora-topbar-logo font-display font-black tracking-tight md:hidden shrink-0">AURORA<span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">.ai</span></Link>
      <div ref={boxRef} className="relative max-w-md w-full hidden sm:block">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500 pointer-events-none" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        </span>
        <input
          placeholder="Buscar módulo..." className="!mt-0 w-full !pl-9 !pr-9" aria-label="Buscar módulo"
          value={q} onChange={e => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)} onKeyDown={onKey} role="combobox" aria-expanded={open}
        />
        {q && <button type="button" aria-label="Limpar busca" onClick={() => setQ("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition active:scale-90">✕</button>}
        {open && results.length > 0 && (
          <div className="search-drop" role="listbox" aria-label="Módulos">
            <div className="px-3 pt-2.5 pb-1 text-[11px] font-black uppercase tracking-[.14em] text-zinc-500">{q.trim() ? "Resultados" : "Acesso rápido"}</div>
            {results.map((m, i) => (
              <button key={m.href} type="button" role="option" aria-selected={i === active} data-active={i === active}
                className="search-item" onMouseEnter={() => setActive(i)} onClick={() => go(m.href)}>
                <span className="icon-chip !w-8 !h-8" aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </span>
                <span className="min-w-0"><b className="block truncate">{m.label}</b><span className="block text-xs text-zinc-500 truncate">{m.hint}</span></span>
              </button>
            ))}
            <div className="px-3 py-2 text-[11px] text-zinc-600 border-t border-white/5">Enter abre o primeiro resultado · Esc fecha</div>
          </div>
        )}
        {open && q.trim() && results.length === 0 && (
          <div className="search-drop p-4 text-sm text-zinc-400">Nenhum módulo encontrado para “{q.trim()}”.</div>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1 sm:gap-2 min-w-0 shrink-0">
        <InstallApp />
        <ThemeToggle />
        <MusicToggle />
        <NotificationsBell />
        <AccountMenu />
        <Link href="/central" className="btn btn-shine anim-glow !py-2 text-sm hidden sm:inline-flex shrink-0">+ Registrar venda</Link>
        {loggedIn ? (
          /* MOBILE ONLY: "Sair" some da TopBar abaixo de md (continua no menu
             ☰ do celular) para a barra caber em 360px. Desktop intacto. */
          <button type="button" onClick={logout} className="btn-ghost !py-2 text-sm shrink-0 hidden md:inline-flex">Sair</button>
        ) : (
          <Link href="/login" className="btn-ghost !py-2 text-sm shrink-0 hidden md:inline-flex">Entrar</Link>
        )}
      </div>
    </header>
  );
}

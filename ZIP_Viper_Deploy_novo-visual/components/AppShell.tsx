"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Nav, { MobileNav } from "./Nav";
import TopBar from "./TopBar";
import MissionReminder from "./MissionReminder";
import PresencePing from "./PresencePing";
import { getSupabase } from "../lib/supabase";

/**
 * Casca da plataforma (menu lateral, topo, nav mobile).
 * Sem acesso, a pessoa vê só a página pública (landing na "/",
 * /login, /cadastro, /privacidade, /pagamento/*, /redefinir-senha)
 * — nada de menu Hunter/Leads/Studio atrás do login. Na "/" a casca
 * só monta com sessão (logado = Central de comando; deslogado =
 * landing em largura total). Quem decide o acesso é o
 * OnboardingGate; aqui só some a casca nas rotas públicas.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    if (pathname !== "/") return;
    const sb = getSupabase();
    if (!sb) { setHasSession(true); return; }
    let alive = true;
    sb.auth.getSession()
      .then(({ data }) => { if (alive) setHasSession(!!data.session); })
      .catch(() => { if (alive) setHasSession(false); });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (alive) setHasSession(!!session);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [pathname]);

  // Live do JUBILEU: palco público em tela cheia (celular compartilha a
  // tela no TikTok) — sem casca, sem padding, sem menu.
  if (pathname === "/live-jubileu") {
    return <main className="min-h-screen">{children}</main>;
  }
  // Personalizar do Studio: editor em tela cheia (preview grande +
  // chat com IA), sem sidebar/menu da plataforma. O acesso continua
  // decidido pelo OnboardingGate que envolve esta casca.
  if (pathname === "/studio/editar") {
    return (
      <main className="min-h-screen">
        {children}
        <PresencePing />
      </main>
    );
  }
  if (
    pathname === "/login" ||
    pathname === "/cadastro" ||
    pathname === "/teste" ||
    pathname === "/privacidade" ||
    pathname === "/redefinir-senha" ||
    pathname.startsWith("/pagamento/")
  ) {
    return (
      <main className="min-h-screen">
        <div key={pathname} className="page-enter p-4 md:p-8 max-w-6xl mx-auto">{children}</div>
      </main>
    );
  }
  // AURORA LAB (/infoproduto) usa a MESMA casca da plataforma
  // (sidebar, topo, nav mobile) — é a AURORA de criar infoproduto.
  if (pathname === "/" && hasSession !== true) {
    // Landing pública (ou ainda verificando): largura total, sem casca.
    return <main className="min-h-screen">{children}</main>;
  }
  return (
    <div className="flex">
      <Nav />
      <main className="flex-1 min-w-0 relative">
        <TopBar />
        {/* Separação menu × conteúdo (referência do dono): rail fino,
            depois um vão largo de respiro, só então os cards. */}
        <div key={pathname} className="page-enter p-5 md:px-14 lg:px-16 md:py-10 pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-14 max-w-[1280px] mx-auto">
          {children}
        </div>
        <MissionReminder />
        <PresencePing />
        <MobileNav />
      </main>
    </div>
  );
}

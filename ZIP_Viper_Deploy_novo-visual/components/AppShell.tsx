"use client";
import { usePathname } from "next/navigation";
import Nav, { MobileNav } from "./Nav";
import TopBar from "./TopBar";

/**
 * Casca da plataforma (menu lateral, topo, nav mobile).
 * CORRIGIDO (2026-12-13, pedido do dono): em /login e /privacidade a
 * casca NÃO aparece — sem acesso, a pessoa vê só o painel de entrar
 * (nada de menu Hunter/Leads/Studio, Instalar app, Música,
 * notificações ou Registrar venda atrás do login). Quem decide se
 * pode ver a plataforma é o OnboardingGate; aqui só some a casca
 * nas rotas públicas (/login, /privacidade, /pagamento/*,
 * /redefinir-senha — F-01/F-02).
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (
    pathname === "/login" ||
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
  return (
    <div className="flex">
      <Nav />
      <main className="flex-1 min-w-0 relative">
        <TopBar />
        <div key={pathname} className="page-enter p-4 md:p-8 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:pb-8 max-w-6xl mx-auto">
          {children}
        </div>
        <MobileNav />
      </main>
    </div>
  );
}

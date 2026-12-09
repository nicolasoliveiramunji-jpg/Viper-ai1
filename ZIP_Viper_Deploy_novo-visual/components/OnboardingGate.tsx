"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "../lib/supabase";
import { ensureOwnProfile } from "../lib/profile";

const SPLASH_KEY = "viper-splash-seen";

/**
 * Portão de entrada da Viper AI (fluxo novo, sem tela de planos):
 *   1ª visita: Splash -> /login -> plataforma completa.
 *   2ª visita (sessão ativa): Splash -> plataforma direto.
 * A tela de planos foi REMOVIDA da entrada: ela roubava a comissão dos
 * afiliados (quem comprava pelo site pagava pelo link do site, não pelo
 * link do afiliado). Os planos continuam existindo — a venda acontece
 * pelos links de checkout (Sunize e Kiwify) em Configurações >
 * Assinatura e Planos, ou pelos links de afiliado.
 * Sem Supabase configurado, não força login (modo local anterior é preservado).
 */
export default function OnboardingGate() {
  const decided = useRef(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (decided.current) return;
    // Espera o splash terminar: ele grava viper-splash-seen no sessionStorage.
    const started = Date.now();
    const timer = setInterval(() => {
      let splashDone = false;
      try { splashDone = !!window.sessionStorage.getItem(SPLASH_KEY); } catch { splashDone = true; }
      if (!splashDone && Date.now() - started < 5000) return;
      clearInterval(timer);
      if (decided.current) return;
      decided.current = true;
      void decide();
    }, 150);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide() {
    // Telas de retorno do pagamento: não redirecionar.
    if (pathname.startsWith("/pagamento")) return;
    const sb = getSupabase();
    if (!sb) return; // sem Supabase: não força login
    try {
      const { data } = await sb.auth.getSession();
      if (data.session) {
        // Cobre o retorno do Google OAuth (não passa pelo /login):
        // garante a linha `profiles` do usuário logado.
        void ensureOwnProfile().catch(() => {});
        if (pathname === "/login") router.replace("/");
      } else if (pathname !== "/login") {
        router.replace("/login");
      }
    } catch {
      // Sem sessão legível: não trava a navegação.
    }
  }

  return null;
}

"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "../lib/supabase";
import { ensureOwnProfile, loadOwnProfile } from "../lib/profile";
import PendingApproval from "./PendingApproval";

const SPLASH_KEY = "viper-splash-seen";

type Gate = "checking" | "allowed" | "pending" | "blocked" | "creating";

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
 *
 * APROVAÇÃO (2026-12-09): antes, o portão só verificava "tem sessão?"
 * — qualquer conta pendente ou bloqueada entrava direto na plataforma
 * e usava tudo, ou seja, a aprovação não funcionava de fato. Agora o
 * portão lê o status do perfil no Supabase:
 *   - role owner → entra SEMPRE (o dono nunca fica preso na análise);
 *   - status active → entra;
 *   - status pending → tela "CONTA EM ANÁLISE" com verificação de status;
 *   - status blocked → tela de acesso bloqueado;
 *   - sem linha de perfil → tela de criação de conta (tenta criar de novo).
 * Sem sessão legível, não trava a navegação (comportamento anterior).
 */
export default function OnboardingGate() {
  const decided = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const [gate, setGate] = useState<Gate>("checking");
  const [email, setEmail] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    if (decided.current) return;
    // Espera o splash terminar: ele grava viper-splash-seen no sessionStorage.
    const started = Date.now();
    const timer = setInterval(() => {
      let splashDone = false;
      try { splashDone = !!window.sessionStorage.getItem(SPLASH_KEY); } catch { splashDone = true; }
      if (!splashDone && Date.now() - started < 5000) return;
      clearInterval(timer);
      void decide();
    }, 150);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Troca de conta sem recarregar a página (login/logout): decide de novo.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        decided.current = false;
        setGate("checking");
        setEmail(null);
        setPlan(null);
        return;
      }
      if (event === "SIGNED_IN" && session) {
        decided.current = false;
        setGate("checking");
        void decide();
      }
    });
    return () => { sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide() {
    if (decided.current) return;
    decided.current = true;
    // Telas de retorno do pagamento: não redirecionar.
    if (pathname.startsWith("/pagamento")) { setGate("allowed"); return; }
    const sb = getSupabase();
    if (!sb) { setGate("allowed"); return; } // sem Supabase: não força login
    try {
      const { data } = await sb.auth.getSession();
      if (!data.session) {
        if (pathname !== "/login") router.replace("/login");
        setGate("allowed"); // sem sessão: a tela de login cuida
        return;
      }
      setEmail(data.session.user.email ?? null);
      // Cobre o retorno do Google OAuth (não passa pelo /login):
      // garante a linha `profiles` do usuário logado.
      await ensureOwnProfile();
      const profile = await loadOwnProfile();
      if (!profile) {
        // Linha ainda não criada (falha transitória): mostra a tela de
        // criação, que tenta criar de novo no "verificar status".
        setGate("creating");
        if (pathname === "/login") router.replace("/");
        return;
      }
      setPlan(profile.plan ?? null);
      // O DONO NUNCA fica preso na tela de análise: role owner entra
      // sempre, qualquer que seja o status gravado.
      if (profile.role === "owner" || profile.status === "active") {
        setGate("allowed");
        if (pathname === "/login") router.replace("/");
        return;
      }
      if (profile.status === "blocked") {
        setGate("blocked");
        if (pathname === "/login") router.replace("/");
        return;
      }
      setGate("pending");
      if (pathname === "/login") router.replace("/");
    } catch {
      // Sem sessão legível: não trava a navegação.
      setGate("allowed");
    }
  }

  function handleApproved() {
    setGate("allowed");
    router.refresh();
  }

  function handleSignOut() {
    decided.current = false;
    setGate("checking");
    setEmail(null);
    setPlan(null);
    router.replace("/login");
  }

  if (gate === "pending" || gate === "blocked" || gate === "creating") {
    return (
      <PendingApproval
        email={email}
        plan={plan}
        status={gate}
        onApproved={handleApproved}
        onSignOut={handleSignOut}
      />
    );
  }

  return null;
}

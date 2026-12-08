"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "../lib/supabase";
import { hasChosenPlan } from "../lib/plans";
import PlansGate from "./PlansGate";

const SPLASH_KEY = "viper-splash-seen";

/**
 * Controla o fluxo de primeiro acesso, depois do splash:
 *  1ª visita: Splash -> Planos -> /login -> plataforma completa.
 *  2ª visita (plano escolhido + sessão ativa): Splash -> plataforma direto.
 *  Plano escolhido mas sem login: Splash -> /login, sem mostrar os planos de novo.
 * Sem Supabase configurado, não força login (modo local anterior é preservado).
 */
export default function OnboardingGate() {
  const [phase, setPhase] = useState<"wait" | "plans" | "done">("wait");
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
    // Telas de retorno do pagamento (Cakto / Mercado Pago): não cobrir com a tela de planos.
    if (pathname.startsWith("/pagamento")) { setPhase("done"); return; }
    if (hasChosenPlan()) {
      const sb = getSupabase();
      if (!sb) { setPhase("done"); return; } // sem Supabase: não força login
      try {
        const { data } = await sb.auth.getSession();
        if (data.session) {
          if (pathname === "/login") router.replace("/");
          setPhase("done");
        } else {
          if (pathname !== "/login") router.replace("/login");
          setPhase("done");
        }
      } catch {
        setPhase("done");
      }
      return;
    }
    setPhase("plans");
  }

  function onPlanChosen() {
    setPhase("done");
    router.push("/login");
  }

  if (phase !== "plans") return null;
  return <PlansGate onChosen={onPlanChosen} />;
}

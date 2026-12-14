"use client";
// Entrada da AURORA AI (2026-12-14): deslogado vê a landing pública
// (hero + teste grátis + seções); logado vê a Central de comando.
// Quem barra conta pendente/bloqueada continua sendo o
// OnboardingGate — aqui só escolhemos qual tela montar na "/".
import { useEffect, useState } from "react";
import Landing from "../components/Landing";
import DashboardHome from "../components/DashboardHome";
import { getSupabase } from "../lib/supabase";

export default function Home() {
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setHasSession(true); return; } // sem Supabase: modo local antigo
    let alive = true;
    sb.auth.getSession()
      .then(({ data }) => { if (alive) setHasSession(!!data.session); })
      .catch(() => { if (alive) setHasSession(false); });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      if (alive) setHasSession(!!session);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  if (hasSession === null) {
    return <div className="min-h-screen" style={{ background: "#020617" }} aria-label="Carregando" />;
  }
  return hasSession ? <DashboardHome /> : <Landing />;
}

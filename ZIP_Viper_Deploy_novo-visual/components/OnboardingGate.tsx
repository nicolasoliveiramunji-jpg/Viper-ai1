"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase } from "../lib/supabase";
import { ensureOwnProfile, loadOwnProfile } from "../lib/profile";
import { withTimeout, SLOW_NETWORK_MSG } from "../lib/timeout";
import PendingApproval from "./PendingApproval";

const SPLASH_KEY = "viper-splash-seen";

type Gate = "checking" | "allowed" | "pending" | "blocked" | "creating" | "error";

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
  const [gateError, setGateError] = useState("");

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
      // CORRIGIDO (2026-12-09): getSession e leitura do perfil com prazo
      // duro — antes, uma rede travada deixava o portão esperando para
      // sempre. E o portão NUNCA manda para /login com base numa única
      // leitura: a sessão pode ainda estar sendo restaurada do
      // armazenamento numa rede lenta, e concluir "sem login" aí expulsava
      // um usuário logado para a tela de login. Agora: lê a sessão; se a
      // leitura estourar o prazo, espera 1,5 s e lê de novo; só redireciona
      // quando uma leitura COMPLETA confirma que não há sessão. Se nem a
      // segunda leitura responder, libera a navegação sem expulsar — quando
      // a sessão voltar, o onAuthStateChange decide de novo.
      const readSession = async (): Promise<{ session: import("@supabase/supabase-js").Session | null; timedOut: boolean }> => {
        try {
          const { data } = await withTimeout(sb.auth.getSession(), 8000, SLOW_NETWORK_MSG);
          return { session: data.session ?? null, timedOut: false };
        } catch {
          return { session: null, timedOut: true };
        }
      };
      let read = await readSession();
      if (read.timedOut) {
        await new Promise((r) => setTimeout(r, 1500));
        read = await readSession();
      }
      if (read.timedOut) {
        setGate("allowed");
        return;
      }
      if (!read.session) {
        if (pathname !== "/login") router.replace("/login");
        setGate("allowed"); // sem sessão: a tela de login cuida
        return;
      }
      setEmail(read.session.user.email ?? null);
      // Cobre o retorno do Google OAuth (não passa pelo /login):
      // garante a linha `profiles` do usuário logado.
      // Primeiro lê (a linha já existe na maioria dos logins); só cria
      // se faltar. CORRIGIDO (2026-12-09): antes, se a criação falhasse
      // (RLS, rede, sessão), o usuário caía numa tela "CRIANDO SUA
      // CONTA" infinita, sem erro e sem aparecer na lista do dono — a
      // aprovação era impossível e ninguém sabia por quê. Agora falha
      // de leitura/criação mostra erro honesto com botão de tentar de
      // novo, nunca uma espera infinita.
      let profile = await withTimeout(loadOwnProfile(), 8000, SLOW_NETWORK_MSG).catch(() => null);
      if (!profile) {
        profile = await withTimeout(ensureOwnProfile(), 10000, SLOW_NETWORK_MSG).catch(() => null);
        if (!profile) profile = await withTimeout(loadOwnProfile(), 8000, SLOW_NETWORK_MSG).catch(() => null);
      }
      if (!profile) {
        setGateError("Não conseguimos criar nem ler o seu cadastro no banco de dados. Sem essa linha, o dono não consegue te aprovar. Verifique a conexão e toque em “Tentar de novo” — se o erro persistir, fale com o dono da Viper AI.");
        setGate("error");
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

  function retryDecide() {
    decided.current = false;
    setGateError("");
    setGate("checking");
    void decide();
  }

  if (gate === "error") {
    return (
      <div className="fixed inset-0 z-[200] overflow-y-auto" style={{ background: "#030504" }} role="dialog" aria-modal="true" aria-label="Erro ao carregar cadastro">
        <div className="min-h-full flex flex-col items-center justify-center px-4 py-10 page-enter">
          <div className="w-full max-w-lg space-y-5">
            <div className="fade-up">
              <div style={{ fontWeight: 900, letterSpacing: ".18em", fontSize: "1.15rem", color: "#fff" }}>
                VIPER <span style={{ color: "#2bf09a" }}>AI</span>
              </div>
              <div className="text-[11px] tracking-[.25em] text-zinc-500">ENTERPRISE</div>
            </div>
            <h1 className="text-3xl font-black leading-tight fade-up-1">NÃO CONSEGUIMOS CARREGAR SEU CADASTRO</h1>
            <p className="text-[.95rem] leading-relaxed text-zinc-200 fade-up-1">{gateError || "Não foi possível ler o seu cadastro. Tente de novo."}</p>
            <p className="text-sm text-zinc-400 leading-relaxed fade-up-2">
              Conta: <span className="mono break-all text-zinc-200">{email ?? "—"}</span>
            </p>
            <div className="space-y-3 fade-up-2">
              <button className="btn btn-shine w-full !py-3.5" onClick={retryDecide}>TENTAR DE NOVO</button>
              <button className="btn-ghost w-full !py-3" onClick={handleSignOut}>SAIR DA CONTA</button>
            </div>
            <p className="text-center mono text-[11px] tracking-[.2em] text-zinc-600 pt-2">VIPER AI · APROVAÇÃO DO DONO</p>
          </div>
        </div>
      </div>
    );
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

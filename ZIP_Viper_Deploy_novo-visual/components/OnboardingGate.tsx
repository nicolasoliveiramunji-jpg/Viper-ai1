"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getSupabase, hardSignOut, validateSessionUser } from "../lib/supabase";
import { ensureOwnProfileResult, loadOwnProfile } from "../lib/profile";
import { withTimeout, SLOW_NETWORK_MSG } from "../lib/timeout";
import PendingApproval from "./PendingApproval";
import { nextFromLocation } from "../lib/next-path";
import AuroraMark from "./AuroraMark";

const SPLASH_KEY = "viper-splash-seen";

type Gate = "checking" | "allowed" | "pending" | "blocked" | "creating" | "error" | "redirecting";

/**
 * Portão de entrada da AURORA AI (fluxo novo, sem tela de planos):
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
 * Sem sessão legível (leitura estourando o prazo duas vezes ou erro
 * na checagem), NÃO libera a plataforma: mostra erro honesto com
 * "TENTAR DE NOVO" (fail closed — corrigido 2026-12-10).
 */
export default function OnboardingGate({ children }: { children: React.ReactNode }) {
  const decided = useRef(false);
  // Geração da decisão: decide() sobrepostos (troca de rota, refresh
  // de token, login) — só o mais novo pode mudar o portão. Sem isto,
  // uma decisão antiga lenta sobrescrevia a nova (ex.: voltava para
  // "checking"/erro depois de já ter liberado, desmontando o app).
  const genRef = useRef(0);
  const gateRef = useRef<Gate>("checking");
  const allowedUidRef = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const [gate, setGateState] = useState<Gate>("checking");
  const setGate = (g: Gate) => { gateRef.current = g; setGateState(g); };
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
        allowedUidRef.current = null;
        decided.current = false;
        setGate("checking");
        setEmail(null);
        setPlan(null);
        void decide();
        return;
      }
      if (event === "SIGNED_IN" && session) {
        // Mesmo usuário já liberado: não desmonta o app à toa.
        if (gateRef.current === "allowed" && allowedUidRef.current === session.user.id) return;
        decided.current = false;
        setGate("checking");
        void decide();
      }
      // TOKEN_REFRESHED/INITIAL_SESSION com o app JÁ liberado para o
      // mesmo usuário NÃO re-decide: antes, cada refresh de token
      // (de hora em hora) voltava para "checking" e desmontava a
      // plataforma inteira (perdia estado da tela). Só re-decide se
      // ainda não liberou (sessão restaurada tarde / erro anterior).
      if ((event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") && session) {
        if (gateRef.current === "allowed" && allowedUidRef.current === session.user.id) return;
        decided.current = false;
        void decide();
      }
    });
    return () => { sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // CORRIGIDO (2026-12-10): decide() rodava só uma vez no mount — uma
  // navegação para /pagamento (ou qualquer rota) depois do primeiro
  // decide não era reavaliada. Agora toda troca de rota re-decide,
  // para que nenhum caminho escape da checagem de status. O primeiro
  // mount continua sendo decidido pelo timer do splash acima.
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) { firstPath.current = false; return; }
    decided.current = false;
    void decide();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  async function decide() {
    if (decided.current) return;
    decided.current = true;
    const gen = ++genRef.current;
    const stale = () => gen !== genRef.current;
    const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
    // ROTAS PÚBLICAS: /privacidade (Google exige o link no Branding do
    // OAuth), /pagamento/* (retorno do checkout — quem comprou pelo
    // link de afiliado sem conta precisa ver a confirmação; a
    // conferência do pagamento é server-side nas rotas */status e a
    // ativação exige sessão + vínculo com o pagador) e
    // /redefinir-senha (link de recuperação chega deslogado).
    // Auditoria funcional 2026-12-14, F-01/F-02. Libera sem ler sessão
    // nem perfil; a troca de rota continua re-decidindo ao sair daqui,
    // então nenhuma tela da plataforma abre por este atalho.
    if (
      pathname === "/privacidade" ||
      pathname === "/redefinir-senha" ||
      pathname === "/live-jubileu" ||
      pathname.startsWith("/pagamento/")
    ) { setGate("allowed"); return; }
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
      // quando uma leitura COMPLETA confirma que não há sessão.
      // CORRIGIDO (2026-12-10): se nem a segunda leitura responder, o
      // portão NÃO libera mais (fail open) — mostra o erro honesto com
      // "TENTAR DE NOVO". O onAuthStateChange (TOKEN_REFRESHED /
      // INITIAL_SESSION) re-decide quando a sessão voltar.
      const readSession = async (): Promise<{ session: import("@supabase/supabase-js").Session | null; timedOut: boolean }> => {
        try {
          const { data } = await withTimeout(sb.auth.getSession(), 8000, SLOW_NETWORK_MSG);
          return { session: data.session ?? null, timedOut: false };
        } catch {
          return { session: null, timedOut: true };
        }
      };
      let read = await readSession();
      if (stale()) return;
      if (read.timedOut) {
        await new Promise((r) => setTimeout(r, 1500));
        if (stale()) return;
        read = await readSession();
        if (stale()) return;
      }
      if (read.timedOut) {
        // CORRIGIDO (2026-12-10): FAIL CLOSED — nunca libera sem saber
        // o status. Erro honesto com botão de tentar de novo.
        setGateError("Não conseguimos verificar seu acesso. Toque em TENTAR DE NOVO");
        setGate("error");
        return;
      }
      if (!read.session) {
        // Sem sessão confirmada por leitura COMPLETA.
        // Landing pública (2026-12-14): "/" deslogado mostra a página
        // de apresentação (hero + teste grátis), não o login. Login e
        // cadastro são páginas separadas (/login, /cadastro) e também
        // abrem deslogados. Qualquer rota da plataforma sem sessão
        // continua indo para o login.
        if (pathname === "/" || pathname === "/login" || pathname === "/cadastro" || pathname === "/teste") {
          setGate("allowed");
        } else {
          setGate("redirecting");
          const here = pathname + (typeof window !== "undefined" ? window.location.search : "");
          router.replace(`/login?next=${encodeURIComponent(here)}`);
        }
        return;
      }
      setEmail(read.session.user.email ?? null);
      // Conta apagada no Supabase deixa token fantasma no aparelho:
      // getSession devolve o usuário, mas ele não existe mais e a
      // criação do perfil quebra na FK (loop na tela de erro).
      // Valida no servidor; só destrói a sessão com prova de
      // invalidade — rede ruim ("unknown") nunca expulsa o dono.
      const validity = await withTimeout(validateSessionUser(), 8000, SLOW_NETWORK_MSG).catch(() => "unknown" as const);
      if (stale()) return;
      if (validity === "invalid") {
        await hardSignOut();
        setEmail(null);
        setPlan(null);
        setGate("redirecting");
        router.replace("/login?motivo=sessao-removida");
        return;
      }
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
      if (stale()) return;
      if (!profile) {
        const ensured = await withTimeout(ensureOwnProfileResult(), 10000, SLOW_NETWORK_MSG).catch(() => null);
        if (stale()) return;
        if (ensured?.reason === "invalid-session") {
          await hardSignOut();
          setEmail(null);
          setPlan(null);
          setGate("redirecting");
          router.replace("/login?motivo=sessao-removida");
          return;
        }
        profile = ensured?.profile ?? null;
        if (!profile) profile = await withTimeout(loadOwnProfile(), 8000, SLOW_NETWORK_MSG).catch(() => null);
        if (stale()) return;
      }
      if (!profile) {
        setGateError("Não conseguimos criar nem ler o seu cadastro no banco de dados. Sem essa linha, o dono não consegue te aprovar. Verifique a conexão e toque em “Tentar de novo” — se o erro persistir, fale com o dono da AURORA AI.");
        setGate("error");
        if (pathname === "/login" || pathname === "/cadastro") router.replace("/");
        return;
      }
      setPlan(profile.plan ?? null);
      // O DONO NUNCA fica preso na tela de análise: role owner entra
      // sempre, qualquer que seja o status gravado.
      if (profile.role === "owner" || profile.status === "active") {
        allowedUidRef.current = read.session.user.id;
        // Já no login e liberado: cobre a tela enquanto redireciona
        // para a plataforma (sem piscar a tela de login por um frame).
        // Deep-link ?next= volta para onde a pessoa queria ir.
        if (pathname === "/login" || pathname === "/cadastro") {
          setGate("redirecting");
          router.replace(nextFromLocation());
        } else {
          setGate("allowed");
        }
        return;
      }
      if (profile.status === "blocked") {
        setGate("blocked");
        if (pathname === "/login" || pathname === "/cadastro") router.replace("/");
        return;
      }
      setGate("pending");
      if (pathname === "/login" || pathname === "/cadastro") router.replace("/");
    } catch {
      if (stale()) return;
      // CORRIGIDO (2026-12-10): FAIL CLOSED — erro na checagem não
      // libera a plataforma; mostra o erro com "TENTAR DE NOVO".
      setGateError("Não conseguimos verificar seu acesso. Toque em TENTAR DE NOVO");
      setGate("error");
    }
  }

  function handleApproved() {
    setGate("allowed");
    router.refresh();
  }

  async function handleSignOut() {
    genRef.current += 1;
    allowedUidRef.current = null;
    // Sair DE VERDADE (antes só trocava de rota e o portão voltava
    // para a mesma tela — loop). Encerra a sessão e limpa o resíduo.
    decided.current = false;
    setGate("checking");
    setEmail(null);
    setPlan(null);
    setGateError("");
    await hardSignOut();
    router.replace("/");
    decided.current = false;
    void decide();
  }

  function retryDecide() {
    genRef.current += 1;
    decided.current = false;
    setGateError("");
    setGate("checking");
    void decide();
  }

  if (gate === "error") {
    return (
      <div className="auth-dark fixed inset-0 z-[200] overflow-y-auto" style={{ background: "#020617", backgroundImage: "radial-gradient(820px 460px at 88% -10%, rgba(34,211,238,.16), transparent 62%), radial-gradient(720px 520px at -12% 108%, rgba(168,85,247,.18), transparent 62%), radial-gradient(560px 380px at 55% 115%, rgba(37,99,235,.12), transparent 65%)" }} role="dialog" aria-modal="true" aria-label="Erro ao carregar cadastro">
        <div className="min-h-full flex flex-col items-center justify-center px-4 py-10 page-enter">
          <div className="w-full max-w-lg space-y-5">
            <div className="fade-up">
              <div style={{ fontWeight: 900, letterSpacing: ".18em", fontSize: "1.15rem", color: "#fff" }}>
                AURORA <span style={{ color: "#22d3ee" }}>AI</span>
              </div>
              <div className="text-[11px] tracking-[.25em] text-zinc-500">ENTERPRISE</div>
            </div>
            <div className="fade-up-1"><p className="eyebrow">Acesso · Erro de verificação</p><h1 className="text-2xl sm:text-3xl font-black leading-tight mt-1 break-words">NÃO CONSEGUIMOS CARREGAR SEU CADASTRO</h1></div>
            <p className="text-[.95rem] leading-relaxed text-zinc-200 fade-up-1">{gateError || "Não foi possível ler o seu cadastro. Tente de novo."}</p>
            <p className="text-sm text-zinc-400 leading-relaxed fade-up-2">
              Conta: <span className="mono break-all text-zinc-200">{email ?? "—"}</span>
            </p>
            <div className="space-y-3 fade-up-2">
              <button className="btn btn-shine w-full py-3.5" onClick={retryDecide}>TENTAR DE NOVO</button>
              <button className="btn-ghost w-full py-3" onClick={() => void handleSignOut()}>SAIR DA CONTA</button>
            </div>
            <p className="text-center mono text-[11px] tracking-[.2em] text-zinc-600 pt-2">AURORA AI · APROVAÇÃO DO DONO</p>
          </div>
        </div>
      </div>
    );
  }

  // CORRIGIDO (2026-12-13, pedido do dono): a plataforma (menu, topo,
  // Registrar venda, música) só MONTA com acesso liberado. Enquanto
  // checa/redireciona, só splash/fundo preto — nenhum flash da casca
  // atrás do login. Sem sessão em /login e em /privacidade, "allowed"
  // monta só a página (AppShell esconde a casca nessas rotas).
  if (gate === "checking" || gate === "redirecting") {
    return (
      <div className="fixed inset-0 grid place-items-center" style={{ background: "#020617", backgroundImage: "radial-gradient(820px 460px at 88% -10%, rgba(34,211,238,.16), transparent 62%), radial-gradient(720px 520px at -12% 108%, rgba(168,85,247,.18), transparent 62%), radial-gradient(560px 380px at 55% 115%, rgba(37,99,235,.12), transparent 65%)" }} role="status" aria-label="Carregando">
        <div className="flex flex-col items-center gap-4 px-4">
          <span className="splash-mark" aria-hidden="true"><AuroraMark size={36} glow /></span>
          <span className="skeleton h-1.5 w-40 max-w-full" aria-hidden="true" />
          <span className="sr-only">Verificando seu acesso…</span>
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
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  return <>{children}</>;
}

// Tela de "CONTA EM ANÁLISE" — o que o usuário pendente vê quando entra
// na AURORA AI antes de o dono aprovar o cadastro.
// Estrutura inspirada no print de referência enviado pelo usuário (tela
// de conta em análise), mas com identidade AURORA: preto profundo,
// navy/ciano/azul/roxo, texto branco — NADA da marca Snake (sem logo S,
// sem nome Snake, sem vermelho, sem "V17.0") e NENHUMA etapa de
// comprovante de pagamento ou envio de print ao suporte: a aprovação
// da Aurora é feita pelo dono no Painel do Dono (/admin), não por
// comprovante.
//
// Comportamento:
// - "VERIFICAR STATUS DO ACESSO" relê o perfil no Supabase; se o dono
//   já aprovou, entra direto na plataforma sem pedir login de novo.
// - Verificação automática a cada 30s enquanto aguarda.
// - "SAIR DA CONTA" desloga e volta para o login.
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { hardSignOut } from "../lib/supabase";
import { ensureOwnProfile, loadOwnProfile } from "../lib/profile";
import { PLANS } from "../lib/plans";
import AuroraMark from "./AuroraMark";

type View = "pending" | "blocked" | "creating";

interface PendingApprovalProps {
  email: string | null;
  plan: string | null;
  status: View;
  onApproved: () => void;
  onSignOut: () => void;
}

function ClockIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

function RefreshIcon({ spin }: { spin: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={spin ? { animation: "viper-spin 1s linear infinite" } : undefined}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export default function PendingApproval({ email, plan, status, onApproved, onSignOut }: PendingApprovalProps) {
  const [view, setView] = useState<View>(status);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  const [lastCheck, setLastCheck] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  // CORRIGIDO (2026-12-10): era um state (failedAttempts) lido só
  // dentro do próprio setState — virou ref, sem re-render inútil.
  const failedAttempts = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Sincroniza com o status que o portão passa (pending -> blocked
  // sem remontar a tela).
  useEffect(() => { setView(status); }, [status]);

  const checkStatus = useCallback(async (verbose: boolean) => {
    if (checking) return;
    setChecking(true);
    try {
      // Garante a linha do perfil (se o cadastro ainda não a criou) e relê.
      // CORRIGIDO (2026-12-09): antes, se a criação falhasse, a tela
      // ficava em "CRIANDO SUA CONTA" para sempre, sem nenhum sinal.
      // Agora falhas repetidas mostram erro honesto com o que fazer.
      let p = await ensureOwnProfile();
      if (!p) p = await loadOwnProfile();
      if (!mounted.current) return;
      setLastCheck(new Date().toLocaleTimeString("pt-BR"));
      if (p && (p.role === "owner" || p.status === "active")) {
        onApproved();
        return;
      }
      if (p && p.status === "blocked") {
        setView("blocked");
        setNotice("Sua conta foi bloqueada pelo dono. Fale com o dono da AURORA AI para liberar o acesso.");
      } else if (!p) {
        setView("creating");
        failedAttempts.current += 1;
        if (failedAttempts.current >= 2 && mounted.current) {
          setNotice("Não conseguimos criar seu cadastro no banco de dados. Toque em “VERIFICAR STATUS DO ACESSO” de novo — se o erro persistir, fale com o dono da AURORA AI.");
        } else if (verbose && mounted.current) {
          setNotice("Seu cadastro ainda está sendo criado. Aguarde um instante e verifique de novo.");
        }
      } else {
        failedAttempts.current = 0;
        setView("pending");
        if (verbose) setNotice("Ainda aguardando aprovação do dono. Assim que ele aprovar, o botão acima libera seu acesso.");
      }
    } catch {
      if (mounted.current && verbose) setNotice("Não foi possível verificar agora. Confira a conexão e tente de novo.");
    } finally {
      if (mounted.current) setChecking(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checking, onApproved]);

  // Verificação automática enquanto aguarda — INCLUSIVE bloqueado
  // (se o dono desbloquear, a tela percebe sozinha).
  useEffect(() => {
    if (view !== "pending" && view !== "creating" && view !== "blocked") return;
    const t = setInterval(() => { void checkStatus(false); }, 30000);
    return () => clearInterval(t);
  }, [view, checkStatus]);

  async function signOut() {
    setSigningOut(true);
    try {
      await hardSignOut();
    } catch { /* sair local mesmo assim */ }
    try { window.sessionStorage.removeItem("viper-splash-seen"); } catch { /* segue */ }
    onSignOut();
  }

  const planName = plan ? PLANS.find((p) => p.id === plan)?.name ?? plan : null;
  const isBlocked = view === "blocked";
  const isCreating = view === "creating";
  const accent = isBlocked ? "#ff5a5a" : "#22d3ee";
  const title = isBlocked ? "ACESSO BLOQUEADO" : isCreating ? "CRIANDO SUA CONTA" : "CONTA EM ANÁLISE";
  const badge = isBlocked ? "BLOQUEADO" : isCreating ? "CRIANDO" : "EM ANÁLISE";
  const badgeStyle: React.CSSProperties = isBlocked
    ? { color: "#ffb4b4", border: "1px solid rgba(255,90,90,.5)", background: "rgba(255,90,90,.08)" }
    : { color: "#ffd479", border: "1px solid rgba(255,200,60,.45)", background: "rgba(255,200,60,.07)" };

  return (
    <div
      className="auth-dark fixed inset-0 z-[200] overflow-y-auto"
      style={{ background: "#020617", backgroundImage: "radial-gradient(820px 460px at 88% -10%, rgba(34,211,238,.16), transparent 62%), radial-gradient(720px 520px at -12% 108%, rgba(168,85,247,.18), transparent 62%), radial-gradient(560px 380px at 55% 115%, rgba(37,99,235,.12), transparent 65%)" }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <style>{`@keyframes viper-spin { to { transform: rotate(360deg); } }`}</style>
      <div className="min-h-full flex flex-col items-center justify-center px-4 py-10 page-enter">
        <div className="w-full max-w-lg space-y-5">
          <header className="flex flex-wrap items-start justify-between gap-3 fade-up">
            <div className="flex items-center gap-3">
              <div
                aria-hidden
                style={{
                  width: "3rem", height: "3rem", borderRadius: ".9rem", display: "grid", placeItems: "center",
                  border: `1px solid ${accent}55`, background: `${accent}14`,
                }}
              >
                <AuroraMark size={26} />
              </div>
              <div>
                <div style={{ fontWeight: 900, letterSpacing: ".18em", fontSize: "1.15rem", color: "#fff" }}>
                  AURORA <span style={{ color: accent }}>AI</span>
                </div>
                <div className="text-[11px] tracking-[.25em] text-zinc-500">ENTERPRISE</div>
              </div>
            </div>
            <span
              className="mono text-[11px] font-bold px-3 py-1.5 rounded-full whitespace-nowrap"
              style={badgeStyle}
            >
              ● {badge}
            </span>
          </header>

          <div className="flex items-center gap-4 fade-up-1">
            <div
              aria-hidden
              className="anim-pop relative"
              style={{
                width: "4.2rem", height: "4.2rem", borderRadius: "1.1rem", display: "grid", placeItems: "center",
                border: `1px solid ${accent}55`, background: `${accent}12`, flexShrink: 0,
              }}
            >
              {!isBlocked && <span className="splash-ring" style={{ width: "4.2rem", height: "4.2rem" }} />}
              <ClockIcon />
            </div>
            <div>
              <p className="eyebrow">{isBlocked ? "Acesso · Bloqueado" : "Acesso · Aprovação do dono"}</p>
              <h1 className={`text-2xl sm:text-3xl font-black leading-tight mt-1 break-words ${isBlocked ? "" : "grad-text"}`}>{title}</h1>
              <p className="text-xs tracking-[.22em] text-zinc-500 mt-1">AURORA AI · CONTROLE DE ACESSO</p>
            </div>
          </div>

          <div className="space-y-3 text-[.95rem] leading-relaxed text-zinc-200">
            {isBlocked ? (
              <>
                <p>Sua conta foi bloqueada pelo dono da AURORA AI.</p>
                <p>Você não pode entrar na plataforma com este acesso. Fale com o dono para saber o motivo e pedir a liberação.</p>
              </>
            ) : isCreating ? (
              <>
                <p>Seu cadastro foi realizado com sucesso!</p>
                <p>Estamos criando sua conta na AURORA AI. Isso leva só alguns segundos — depois ela entra para a análise do dono.</p>
              </>
            ) : (
              <>
                <p>Seu cadastro foi realizado com sucesso!</p>
                <p>Agora sua conta está aguardando a aprovação do dono da AURORA AI.</p>
                <p>Assim que seu acesso for aprovado, você poderá entrar na plataforma utilizando seu e-mail e senha.</p>
              </>
            )}
          </div>

          {!isBlocked && (
            <div className="card card-premium px-4 py-3 flex flex-wrap items-center gap-3 fade-up-2" aria-live="polite">
              <span className="flex gap-1.5" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="animate-pulse inline-block w-2 h-2 rounded-full" style={{ background: accent, animationDelay: `${i * 0.25}s` }} />
                ))}
              </span>
              <span className="mono text-xs tracking-[.18em] text-zinc-300">ANÁLISE ADMINISTRATIVA EM ANDAMENTO</span>
            </div>
          )}

          <div className="card card-premium hero-band p-4 space-y-2 fade-up-2">
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-2.5 text-sm"><span className="text-zinc-400">Conta</span><span className="mono break-all text-right min-w-0">{email ?? "—"}</span></div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-2.5 text-sm"><span className="text-zinc-400">Status</span><b className="text-right">{isBlocked ? "BLOQUEADO" : isCreating ? "CRIANDO CADASTRO" : "AGUARDANDO APROVAÇÃO"}</b></div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-2.5 text-sm"><span className="text-zinc-400">Solicitação</span><span className="text-right">REGISTRADA</span></div>
            <div className="flex items-center justify-between gap-4 rounded-xl border border-white/[.06] bg-white/[.02] px-3.5 py-2.5 text-sm"><span className="text-zinc-400">Plano</span><span className="text-right">{planName ?? "NÃO INFORMADO"}</span></div>
          </div>

          {!isBlocked && (
            <p className="text-sm text-zinc-400 leading-relaxed">
              A aprovação é feita pelo dono no Painel do Dono. Não precisa enviar comprovante nenhum — é só aguardar e verificar o status aqui.
            </p>
          )}

          {notice && (
            <p className="text-sm card p-3 leading-relaxed" role="status" style={{ color: isBlocked ? "#ffb4b4" : "#a5f3fc" }}>{notice}</p>
          )}

          <div className="space-y-3 fade-up-3">
            {(
              <button
                className="btn btn-shine anim-glow hover-lift w-full py-3.5 flex items-center justify-center gap-2"
                onClick={() => void checkStatus(true)}
                disabled={checking}
              >
                <RefreshIcon spin={checking} />
                {checking ? "Verificando…" : "VERIFICAR STATUS DO ACESSO"}
              </button>
            )}
            <button
              className="btn-ghost w-full py-3 flex items-center justify-center gap-2"
              onClick={() => void signOut()}
              disabled={signingOut}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="m16 17 5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
              {signingOut ? "Saindo…" : "SAIR DA CONTA"}
            </button>
            {lastCheck && !isBlocked && (
              <p className="text-center text-xs text-zinc-600">Última verificação: {lastCheck} · verifica sozinho a cada 30 segundos</p>
            )}
          </div>

          <p className="text-center mono text-[11px] tracking-[.2em] text-zinc-600 pt-2">AURORA AI · APROVAÇÃO DO DONO</p>
        </div>
      </div>
    </div>
  );
}

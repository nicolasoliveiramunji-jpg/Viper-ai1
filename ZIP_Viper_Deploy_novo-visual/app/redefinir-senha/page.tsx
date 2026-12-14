"use client";
// Redefinir senha (auditoria funcional 2026-12-14, F-02).
// Destino do link "Esqueci minha senha" (login e Configurações >
// Segurança): o Supabase manda a pessoa para cá com uma sessão de
// recovery (evento PASSWORD_RECOVERY; no fluxo PKCE, ?code= na URL).
// Com essa sessão, sb.auth.updateUser({ password }) grava a nova
// senha. Sem sessão de recovery (link vencido/já usado), mostra erro
// honesto e o caminho de volta ao login — nunca finge que trocou.
// Rota pública no OnboardingGate/AppShell: o link chega deslogado.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import AuroraMark from "../../components/AuroraMark";

type Stage = "checking" | "ready" | "invalid" | "done";

export default function RedefinirSenha() {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("checking");
  const [email, setEmail] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const decided = useRef(false);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setStage("invalid"); return; }
    let alive = true;

    const markReady = (userEmail: string | null | undefined) => {
      if (!alive || decided.current) return;
      decided.current = true;
      setEmail(userEmail ?? null);
      setStage("ready");
    };

    // Sessão de recovery: o supabase-js dispara PASSWORD_RECOVERY ao
    // processar o link (hash ou código PKCE detectado na URL).
    const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) markReady(session.user.email);
    });

    void (async () => {
      try {
        // PKCE: ?code= precisa ser trocado pela sessão explicitamente
        // quando o detectSessionInUrl ainda não fez isso.
        const code = new URLSearchParams(window.location.search).get("code");
        if (code) {
          const { data, error } = await sb.auth.exchangeCodeForSession(code);
          if (!error && data.session) {
            markReady(data.session.user.email);
            return;
          }
        }
        // Hash (#access_token&type=recovery) ou sessão já restaurada:
        // espera um instante para o cliente processar a URL e confere.
        for (let attempt = 0; attempt < 4 && alive && !decided.current; attempt++) {
          const { data } = await sb.auth.getSession();
          if (data.session) { markReady(data.session.user.email); return; }
          await new Promise((r) => setTimeout(r, 600));
        }
        if (alive && !decided.current) setStage("invalid");
      } catch {
        if (alive && !decided.current) setStage("invalid");
      }
    })();

    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) { setMsg("A nova senha precisa ter pelo menos 6 caracteres."); return; }
    if (password !== confirm) { setMsg("As duas senhas não são iguais. Confira e tente de novo."); return; }
    const sb = getSupabase();
    if (!sb) { setMsg("Supabase não configurado no servidor."); return; }
    setBusy(true); setMsg("");
    const { error } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      setMsg(
        /same password|different from the old/i.test(error.message)
          ? "A nova senha precisa ser diferente da atual."
          : "Não foi possível salvar a nova senha. O link pode ter vencido — peça um novo em “Esqueci minha senha” no login."
      );
      return;
    }
    setStage("done");
    setTimeout(() => router.push("/"), 1600);
  }

  return (
    <div className="login-shell page-enter mx-auto w-full max-w-md px-1 py-4 sm:py-8">
      <div className="flex flex-col items-center text-center">
        <div className="splash-mark" style={{ width: "3.75rem", height: "3.75rem" }} aria-hidden="true">
          <AuroraMark size={34} glow />
        </div>
        <div className="mt-3 font-black text-white text-[1.6rem] leading-none tracking-tight" style={{ fontFamily: "var(--font-display), sans-serif" }}>
          AURORA<span className="text-[#22d3ee]">.ai</span>
        </div>
        <p className="mt-1.5 text-xs font-bold tracking-[.22em] text-zinc-500">ENCONTRE. PONTUE. VENDA. PUBLIQUE.</p>
      </div>

      <div className="card card-premium glow relative z-10 mt-6 p-5 sm:p-7">
        <div className="fade-up">
          <div className="flex justify-center"><span className="eyebrow">Recuperação de conta</span></div>
          <h1 className="mt-2 text-center text-[1.35rem] font-black text-white">Criar nova senha</h1>
          <p className="mt-1.5 text-center text-sm text-zinc-400 leading-relaxed">
            {stage === "ready"
              ? <>Defina a nova senha{email ? <> para <b className="text-zinc-200 break-all">{email}</b></> : ""}.</>
              : "Use o link enviado para o seu e-mail para definir uma nova senha."}
          </p>
        </div>

        {stage === "checking" && (
          <div className="mt-6 space-y-3" role="status" aria-label="Conferindo link de recuperação">
            <div className="skeleton h-11 w-full" aria-hidden="true" />
            <div className="skeleton h-11 w-full" aria-hidden="true" />
            <p className="text-center text-sm text-zinc-400">Conferindo o link de recuperação…</p>
          </div>
        )}

        {stage === "invalid" && (
          <div className="mt-6 space-y-4 fade-up">
            <p className="flex items-start gap-2.5 text-sm rounded-xl px-3 py-2.5 leading-relaxed text-[#ffb4b4] bg-red-500/10 border border-red-500/30" role="alert">
              <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-black bg-red-500/20 text-[#ffb4b4]" aria-hidden="true">!</span>
              <span>Este link de recuperação não é mais válido (pode ter vencido ou já ter sido usado). Peça um novo no login, em “Esqueci minha senha”.</span>
            </p>
            <Link href="/login" className="btn btn-shine w-full min-h-[52px] py-3 text-center">Voltar para o login</Link>
          </div>
        )}

        {stage === "done" && (
          <div className="mt-6 text-center space-y-3 fade-up" role="status">
            <div className="mx-auto w-14 h-14 rounded-full grid place-items-center text-2xl font-black text-white anim-pop" style={{ background: "linear-gradient(135deg,#22d3ee,#2563eb 55%,#9333ea)", boxShadow: "0 0 40px -6px rgba(34,211,238,.7)" }} aria-hidden="true">✓</div>
            <p className="text-sm text-zinc-300">Senha alterada! Abrindo a plataforma…</p>
            <Link href="/" className="btn-ghost inline-block">Ir para a plataforma</Link>
          </div>
        )}

        {stage === "ready" && (
          <form className="mt-5 space-y-3.5 fade-up" onSubmit={submit}>
            <div>
              <label htmlFor="new-password" className="mb-1.5 font-bold">Nova senha</label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Mínimo de 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  disabled={busy}
                  className="pr-14"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center rounded-[10px] text-zinc-400 transition hover:text-white hover:bg-white/5 active:scale-95"
                >
                  {showPassword ? "◉" : "◎"}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="confirm-password" className="mb-1.5 font-bold">Repita a nova senha</label>
              <input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                placeholder="Digite a mesma senha de novo"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                disabled={busy}
              />
            </div>
            {msg && (
              <p className="flex items-start gap-2.5 text-sm rounded-xl px-3 py-2.5 leading-relaxed text-[#ffb4b4] bg-red-500/10 border border-red-500/30" role="alert">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-black bg-red-500/20 text-[#ffb4b4]" aria-hidden="true">!</span>
                <span className="min-w-0 break-words">{msg}</span>
              </p>
            )}
            <button type="submit" className="btn btn-shine anim-glow hover-lift w-full min-h-[52px] py-3 text-[1rem]" disabled={busy}>
              {busy ? "Salvando…" : "Salvar nova senha e entrar"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import { ensureOwnProfile } from "../../lib/profile";
import ViperMark from "../../components/ViperMark";
import { ONBOARDED_KEY } from "../../lib/plans";

// Painel de autenticação da Viper AI — um painel só para login/criar conta.
// Login com Google: a ESTRUTURA está ligada (signInWithOAuth do Supabase).
// O provedor Google NÃO está conectado por padrão: para funcionar, o dono
// precisa ativar o provedor Google no Supabase (Authentication > Providers
// > Google) com as credenciais OAuth do Google Cloud — veja o README,
// seção "Login com Google (OAuth)". Sem isso, o Supabase devolve o erro
// "provider is not enabled" e a tela mostra o motivo, sem inventar nada.
//
// Auto-login após criar a conta:
//   1. signUp devolveu sessão? Entra direto na plataforma.
//   2. Senão, tenta signInWithPassword logo em seguida (cobre o caso em
//      que o Supabase cria a conta já confirmada).
//   3. Senão (Confirm email ligado), mostra a tela bonita "Conta criada!
//      Confirme o e-mail", com o e-mail usado e o botão "Já confirmei,
//      entrar", que tenta o login de novo. O usuário nunca fica preso
//      sem saber o que fazer.
// Conta nova continua nascendo como "aguardando aprovação" (status
// pending no Supabase) — o aviso aparece como informação, não como erro.

type Mode = "login" | "signup";
type Stage = "form" | "confirm-email" | "success";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Login() {
  const [mode, setMode] = useState<Mode>("login");
  const [stage, setStage] = useState<Stage>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgKind, setMsgKind] = useState<"error" | "info">("error");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const router = useRouter();

  function say(text: string, kind: "error" | "info" = "error") {
    setMsg(text);
    setMsgKind(kind);
  }

  function validate(): string | null {
    const mail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(mail)) return "Informe um e-mail válido.";
    if (password.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    return null;
  }

  function markOnboarded() {
    try { localStorage.setItem(ONBOARDED_KEY, "1"); } catch { /* sem storage: segue mesmo assim */ }
  }

  /** Entra na plataforma: mostra o sucesso e redireciona para a Central. */
  function enterPlatform() {
    markOnboarded();
    // Garante a linha `profiles` do usuário (sem ela o Painel do Dono
    // nem o lista para aprovação). Não trava a entrada se falhar.
    void ensureOwnProfile().catch(() => {});
    setStage("success");
    setTimeout(() => router.push("/"), 900);
  }

  /** Tenta obter uma sessão após o cadastro: sessão do signUp ou login direto. */
  async function tryAutoLogin(sb: ReturnType<typeof getSupabase>, mail: string, pass: string): Promise<boolean> {
    try {
      const { data } = await sb!.auth.getSession();
      if (data.session) return true;
    } catch { /* sem sessão legível: tenta o login direto */ }
    const { data, error } = await sb!.auth.signInWithPassword({ email: mail, password: pass });
    if (error) return false;
    return !!data.session;
  }

  async function submit(submitMode: Mode) {
    const problem = validate();
    if (problem) { say(problem); return; }
    const sb = getSupabase();
    if (!sb) { say("Supabase ainda não configurado. Siga o README_PT-BR.md e preencha o .env.local."); return; }
    const mail = email.trim().toLowerCase();
    setBusy(true); setMsg("");

    if (submitMode === "login") {
      const { error } = await sb.auth.signInWithPassword({ email: mail, password });
      setBusy(false);
      if (error) {
        say(error.message.includes("Email not confirmed")
          ? "E-mail ainda não confirmado. Abra o e-mail que o Supabase enviou e clique em confirmar — depois volte aqui e tente de novo."
          : error.message.includes("Invalid login credentials")
            ? "E-mail ou senha incorretos. Confira e tente de novo — ou crie uma conta na aba “Criar conta”."
            : "Erro: " + error.message);
        return;
      }
      enterPlatform();
      return;
    }

    // Criar conta + auto-login
    const { error } = await sb.auth.signUp({ email: mail, password });
    if (error) {
      setBusy(false);
      if (error.message.includes("already registered") || error.message.includes("already exists")) {
        say("Já existe uma conta com esse e-mail. Use a aba “Entrar” com a sua senha.");
      } else {
        say("Erro: " + error.message);
      }
      return;
    }
    const loggedIn = await tryAutoLogin(sb, mail, password);
    setBusy(false);
    if (loggedIn) {
      enterPlatform();
    } else {
      // Supabase pede confirmação de e-mail: tela bonita com o próximo passo.
      setStage("confirm-email");
    }
  }

  /** Botão "Já confirmei, entrar": tenta o login com o e-mail/senha informados. */
  async function confirmAndEnter() {
    const problem = validate();
    if (problem) { say(problem); return; }
    const sb = getSupabase();
    if (!sb) { say("Supabase ainda não configurado."); return; }
    const mail = email.trim().toLowerCase();
    setBusy(true); setMsg("");
    const { data, error } = await sb.auth.signInWithPassword({ email: mail, password });
    setBusy(false);
    if (error) {
      say(error.message.includes("Email not confirmed")
        ? "O e-mail ainda não foi confirmado. Confira a caixa de entrada (e o spam) de " + mail + " e clique no link de confirmação."
        : error.message.includes("Invalid login credentials")
          ? "E-mail ou senha incorretos. Confira e tente de novo."
          : "Erro: " + error.message);
      return;
    }
    if (data.session) enterPlatform();
  }

  async function loginWithGoogle() {
    const sb = getSupabase();
    if (!sb) { say("Supabase ainda não configurado. Siga o README_PT-BR.md e preencha o .env.local."); return; }
    setGoogleBusy(true); setMsg("");
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` },
    });
    setGoogleBusy(false);
    if (error) {
      say(
        error.message.includes("provider is not enabled")
          ? "Login com Google ainda não habilitado: ative o provedor Google no Supabase (Authentication > Providers > Google) — veja o README."
          : "Erro: " + error.message
      );
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setMsg("");
    setStage("form");
  }

  // ---- Tela de sucesso (entrando na plataforma) ----
  if (stage === "success") {
    return (
      <AuthShell>
        <div className="text-center py-6 fade-up">
          <div className="relative mx-auto w-14 h-14 grid place-items-center" aria-hidden="true">
            <span className="splash-ring" style={{ width: "3.5rem", height: "3.5rem" }} />
            <div className="w-14 h-14 rounded-full grid place-items-center text-2xl font-black text-[#02140b] anim-pop" style={{ background: "linear-gradient(135deg,#2bf09a,#12c47a)", boxShadow: "0 0 40px -6px rgba(43,240,154,.7)" }}>✓</div>
          </div>
          <h2 className="mt-4 text-xl font-bold text-white">Bem-vindo à Viper AI</h2>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">Login feito! Abrindo a sua Central de comando…</p>
          <div className="mx-auto mt-5 h-1.5 w-40 rounded-full bg-white/10 overflow-hidden"><div className="h-full w-full rounded-full bg-[#2bf09a] splash-bar-fill" style={{ animation: "splash-pulse 1.2s ease-in-out infinite" }} /></div>
          <p className="mt-5 mx-auto max-w-xs rounded-xl border border-white/10 bg-white/[.02] px-3.5 py-2.5 text-xs text-zinc-500 leading-relaxed">Conta nova entra como “aguardando aprovação” e libera o uso completo depois que o dono aprova no Painel do Dono.</p>
        </div>
      </AuthShell>
    );
  }

  // ---- Tela "Conta criada! Confirme o e-mail" ----
  if (stage === "confirm-email") {
    return (
      <AuthShell>
        <div className="text-center py-2 fade-up">
          <div className="relative mx-auto w-14 h-14 grid place-items-center" aria-hidden="true">
            <span className="splash-ring" style={{ width: "3.5rem", height: "3.5rem" }} />
            <div className="w-14 h-14 rounded-full grid place-items-center anim-pop" style={{ background: "rgba(43,240,154,.12)", border: "1px solid rgba(43,240,154,.4)", color: "#8dffcc" }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></svg>
            </div>
          </div>
          <h2 className="mt-4 text-xl font-bold text-white">Conta criada!</h2>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            Enviamos um e-mail de confirmação para
          </p>
          <p className="mx-auto mt-2.5 w-fit max-w-full rounded-lg border border-white/10 bg-white/[.03] px-3 py-1.5 text-sm font-bold text-white break-all">{email.trim().toLowerCase()}</p>
          <ol className="mt-5 text-left text-sm text-zinc-300 space-y-2">
            {[
              "Abra a caixa de entrada (confira também o spam).",
              "Clique no link de confirmação do e-mail.",
              "Volte aqui e toque em “Já confirmei, entrar”.",
            ].map((step, i) => (
              <li key={i} className="flex items-start gap-3 rounded-xl border border-white/[.07] bg-white/[.02] px-3.5 py-2.5 leading-relaxed">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#2bf09a]/40 bg-[#2bf09a]/10 text-xs font-black text-[#8dffcc]" aria-hidden="true">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
          {msg && <div className="mt-4"><AuthMsg msg={msg} kind={msgKind} /></div>}
          <button className="btn btn-shine anim-glow hover-lift w-full mt-5 !py-3" onClick={confirmAndEnter} disabled={busy}>
            {busy ? "Entrando…" : "Já confirmei, entrar"}
          </button>
          <button className="btn-ghost w-full mt-2" onClick={() => { setStage("form"); setMsg(""); }} disabled={busy}>
            Voltar e corrigir o e-mail
          </button>
          <p className="mt-4 mx-auto max-w-xs rounded-xl border border-white/10 bg-white/[.02] px-3.5 py-2.5 text-xs text-zinc-500 leading-relaxed">Conta nova entra como “aguardando aprovação” e libera o uso completo depois que o dono aprova no Painel do Dono.</p>
        </div>
      </AuthShell>
    );
  }

  // ---- Formulário principal: Entrar / Criar conta ----
  return (
    <AuthShell>
      <div className="fade-up">
        <div className="flex justify-center"><span className="eyebrow">{mode === "login" ? "Bem-vindo de volta" : "Comece agora"}</span></div>
        <h1 className="mt-2 text-center text-[1.35rem] font-black text-white">
          {mode === "login" ? "Entrar na Viper AI" : "Criar sua conta Viper"}
        </h1>
        <p className="mt-1.5 text-center text-sm text-zinc-400 leading-relaxed">
          {mode === "login"
            ? "Acesse sua Central de comando, Hunter, CRM e Studio."
            : "Crie sua conta e entre direto na plataforma — sem fazer login de novo."}
        </p>
      </div>

      <div className="mt-5 fade-up-1">
        <div className="mb-2.5 flex items-center justify-center gap-2">
          <span className="eyebrow">Entrada recomendada</span>
          <span className="badge badge-green">Mais rápido</span>
        </div>
        <button
          type="button"
          className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white px-4 py-3.5 text-[.95rem] font-bold text-zinc-900 transition hover:bg-zinc-100 hover-lift active:scale-[.98] disabled:opacity-60 shadow-[0_14px_34px_-12px_rgba(255,255,255,.45)]"
          onClick={loginWithGoogle}
          disabled={googleBusy || busy}
        >
          <GoogleG />
          {googleBusy ? "Abrindo o Google…" : "Continuar com Google"}
        </button>
      </div>

      <div className="mt-5 flex items-center gap-3 text-xs text-zinc-500 fade-up-1">
        <span className="flex-1 border-t border-white/10" />
        ou com e-mail e senha
        <span className="flex-1 border-t border-white/10" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/40 p-1 fade-up-2" role="tablist" aria-label="Entrar ou criar conta">
        <button
          type="button" role="tab" aria-selected={mode === "login"}
          onClick={() => switchMode("login")}
          className={`rounded-lg py-2.5 text-sm font-bold transition ${mode === "login" ? "bg-[#2bf09a] text-[#02140b] shadow-[0_0_20px_-4px_rgba(43,240,154,.6)]" : "text-zinc-400 hover:text-white"}`}
        >
          Entrar
        </button>
        <button
          type="button" role="tab" aria-selected={mode === "signup"}
          onClick={() => switchMode("signup")}
          className={`rounded-lg py-2.5 text-sm font-bold transition ${mode === "signup" ? "bg-[#2bf09a] text-[#02140b] shadow-[0_0_20px_-4px_rgba(43,240,154,.6)]" : "text-zinc-400 hover:text-white"}`}
        >
          Criar conta
        </button>
      </div>

      <form
        key={mode}
        className="mt-4 space-y-3.5 fade-up"
        onSubmit={e => { e.preventDefault(); void submit(mode); }}
      >
        <div>
          <label htmlFor="auth-email" className="mb-1.5 font-bold">E-mail</label>
          <input
            id="auth-email" type="email" placeholder="voce@exemplo.com"
            value={email} onChange={e => setEmail(e.target.value)}
            autoComplete="email" inputMode="email" disabled={busy}
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="mb-1.5 font-bold">Senha</label>
          <div className="relative">
            <input
              id="auth-password" type={showPassword ? "text" : "password"}
              placeholder={mode === "signup" ? "Crie uma senha (mín. 6 caracteres)" : "Sua senha"}
              value={password} onChange={e => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              disabled={busy} className="!pr-12"
            />
            <button
              type="button" tabIndex={-1} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              onClick={() => setShowPassword(v => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          {mode === "signup" && (
            <p className="mt-1.5 text-xs text-zinc-500">Mínimo de 6 caracteres. Use uma senha que só você saiba.</p>
          )}
        </div>

        {msg && <AuthMsg msg={msg} kind={msgKind} />}

        <button type="submit" className="btn btn-shine anim-glow hover-lift w-full !py-3 text-[1rem]" disabled={busy || googleBusy}>
          {busy
            ? (mode === "login" ? "Entrando…" : "Criando sua conta…")
            : (mode === "login" ? "Entrar na plataforma" : "Criar conta e entrar")}
        </button>
      </form>

      <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[.02] px-3.5 py-2.5 fade-up-3">
        <span className="mt-0.5 shrink-0 text-[#8dffcc]" aria-hidden="true">◷</span>
        <p className="text-xs text-zinc-500 leading-relaxed">
          Conta nova entra como “aguardando aprovação” e só usa a plataforma depois que o dono aprova no Painel do Dono.
        </p>
      </div>
    </AuthShell>
  );
}

/** Moldura do painel de autenticação: marca VIPER, card com brilho, destaques. */
function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-shell page-enter mx-auto w-full max-w-md px-1 py-4 sm:py-8">
      <div className="flex flex-col items-center text-center">
        <div className="relative grid place-items-center" aria-hidden="true">
          <span className="splash-ring" style={{ width: "4.6rem", height: "4.6rem" }} />
          <span className="splash-ring" style={{ width: "4.6rem", height: "4.6rem", animationDelay: ".9s" }} />
          <div className="splash-mark" style={{ width: "3.75rem", height: "3.75rem" }}>
            <ViperMark size={34} glow />
          </div>
        </div>
        <div className="mt-3 font-black text-white text-[1.6rem] leading-none tracking-tight" style={{ fontFamily: "var(--font-display), sans-serif" }}>
          VIPER<span style={{ color: "#2bf09a" }}>.ai</span>
        </div>
        <p className="mt-1.5 text-xs font-bold tracking-[.22em] text-zinc-500">ENCONTRE. PONTUE. VENDA. PUBLIQUE.</p>
        <span className="mt-3 block h-px w-16 bg-gradient-to-r from-transparent via-[#2bf09a]/60 to-transparent" aria-hidden="true" />
      </div>

      <div className="card card-premium glow mt-6 p-5 sm:p-7">
        {children}
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2 text-center fade-up-3">
        {[
          { label: "Prospecção mundial", glyph: "◉" },
          { label: "Sites com IA", glyph: "✦" },
          { label: "CRM completo", glyph: "▦" },
        ].map(({ label, glyph }) => (
          <div key={label} className="rounded-xl border border-white/10 bg-white/[.02] px-2 py-2.5 hover-lift">
            <span className="block text-base leading-none text-[#2bf09a]" aria-hidden="true">{glyph}</span>
            <span className="mt-1.5 block text-[.72rem] font-bold text-zinc-400 leading-tight">{label}</span>
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[.7rem] text-zinc-600">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        Login seguro com Supabase Auth · Seus dados ficam na sua conta Viper AI
      </p>
    </div>
  );
}

/** Caixa de mensagem de erro/informação do auth — mesmo texto, só o visual muda. */
function AuthMsg({ msg, kind }: { msg: string; kind: "error" | "info" }) {
  return (
    <p className={`flex items-start gap-2.5 text-sm rounded-xl px-3 py-2.5 leading-relaxed ${kind === "error" ? "text-[#ffb4b4] bg-red-500/10 border border-red-500/30" : "text-[#8dffcc] bg-[#2bf09a]/10 border border-[#2bf09a]/30"}`} role="alert">
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-black ${kind === "error" ? "bg-red-500/20 text-[#ffb4b4]" : "bg-[#2bf09a]/20 text-[#8dffcc]"}`} aria-hidden="true">{kind === "error" ? "!" : "✓"}</span>
      <span>{msg}</span>
    </p>
  );
}

/** Ícones de mostrar/ocultar senha (SVG, sem emoji). */
function EyeIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
  );
}
function EyeOffIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.9 4.24A9.5 9.5 0 0 1 12 4c6.5 0 10 8 10 8a13.2 13.2 0 0 1-1.67 2.68" /><path d="M6.61 6.61A13.5 13.5 0 0 0 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.39-1.61" /><path d="m2 2 20 20" /><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" /></svg>
  );
}

/** Letra G colorida do Google (SVG inline, sem depender de imagem externa). */
function GoogleG() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303C33.654 32.657 29.223 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

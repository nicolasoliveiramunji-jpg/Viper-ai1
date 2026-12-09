"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import { ONBOARDED_KEY } from "../../lib/plans";

// Login com Google: a ESTRUTURA está ligada (signInWithOAuth do Supabase).
// O provedor Google NÃO está conectado por padrão: para funcionar, o dono
// precisa ativar o provedor Google no Supabase (Authentication > Providers
// > Google) com as credenciais OAuth do Google Cloud — veja o README,
// seção "Login com Google (OAuth)". Sem isso, o Supabase devolve o erro
// "provider is not enabled" e a tela mostra o motivo, sem inventar nada.
export default function Login() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  function validate(): string | null {
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) return "Informe um e-mail válido.";
    if (password.length < 6) return "A senha precisa ter pelo menos 6 caracteres.";
    return null;
  }

  async function submit(mode: "login" | "signup") {
    const problem = validate();
    if (problem) { setMsg(problem); return; }
    const sb = getSupabase();
    if (!sb) { setMsg("Supabase ainda não configurado. Siga o README_PT-BR.md e preencha o .env.local."); return; }
    setBusy(true); setMsg("");
    const fn = mode === "login" ? sb.auth.signInWithPassword({ email: email.trim(), password }) : sb.auth.signUp({ email: email.trim(), password });
    const { error } = await fn;
    setBusy(false);
    if (error) { setMsg("Erro: " + error.message); return; }
    if (mode === "login") {
      setMsg("Login feito! Entrando na plataforma...");
      try { localStorage.setItem(ONBOARDED_KEY, "1"); } catch {}
      setTimeout(() => router.push("/"), 600);
    } else {
      setMsg("Conta criada! Confirme o e-mail se o Supabase pedir.");
    }
  }

  async function loginWithGoogle() {
    const sb = getSupabase();
    if (!sb) { setMsg("Supabase ainda não configurado. Siga o README_PT-BR.md e preencha o .env.local."); return; }
    setBusy(true); setMsg("");
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/` },
    });
    setBusy(false);
    if (error) {
      setMsg(
        error.message.includes("provider is not enabled")
          ? "Login com Google ainda não habilitado: ative o provedor Google no Supabase (Authentication > Providers > Google) — veja o README."
          : "Erro: " + error.message
      );
    }
  }

  return (
    <div className="card p-6 max-w-md mx-auto space-y-3">
      <h1 className="text-2xl font-black">Entrar na Viper AI</h1>
      <p className="text-sm text-zinc-400">Login com e-mail e senha (Supabase Auth) ou com Google, quando o provedor estiver configurado no Supabase.</p>
      <button className="btn-ghost w-full" onClick={loginWithGoogle} disabled={busy}>
        {busy ? "Abrindo o Google…" : "Continuar com Google"}
      </button>
      <div className="flex items-center gap-3 text-xs text-zinc-500"><span className="flex-1 border-t border-white/10" />ou com e-mail e senha<span className="flex-1 border-t border-white/10" /></div>
      <input type="email" placeholder="E-mail" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
      <input type="password" placeholder="Senha (mín. 6 caracteres)" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" />
      <div className="flex gap-2"><button className="btn" onClick={() => submit("login")} disabled={busy}>Entrar</button><button className="px-4 py-2 border border-zinc-700 rounded-xl" onClick={() => submit("signup")} disabled={busy}>Criar conta</button></div>
      {msg && <p className="text-sm" role="alert">{msg}</p>}
      <p className="text-xs text-zinc-500">Conta nova entra como “aguardando aprovação” e só usa a plataforma depois que o dono aprova no Painel do Dono.</p>
    </div>
  );
}

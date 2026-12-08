"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import { ONBOARDED_KEY } from "../../lib/plans";
export default function Login() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [msg, setMsg] = useState("");
  const router = useRouter();
  async function submit(mode: "login" | "signup") {
    const sb = getSupabase();
    if (!sb) { setMsg("Supabase ainda não configurado. Siga o README_PT-BR.md e preencha o .env.local."); return; }
    const fn = mode === "login" ? sb.auth.signInWithPassword({ email, password }) : sb.auth.signUp({ email, password });
    const { error } = await fn;
    if (error) { setMsg("Erro: " + error.message); return; }
    if (mode === "login") {
      setMsg("Login feito! Entrando na plataforma...");
      try { localStorage.setItem(ONBOARDED_KEY, "1"); } catch {}
      setTimeout(() => router.push("/"), 600);
    } else {
      setMsg("Conta criada! Confirme o e-mail se o Supabase pedir.");
    }
  }
  return (
    <div className="card p-6 max-w-md mx-auto space-y-3">
      <h1 className="text-2xl font-black">Entrar na Viper AI</h1>
      <p className="text-sm text-zinc-400">Login com e-mail e senha (Supabase Auth). O login com Google só funciona depois de configurar o provedor Google no Supabase — veja o README.</p>
      <input type="email" placeholder="E-mail" value={email} onChange={e => setEmail(e.target.value)} />
      <input type="password" placeholder="Senha" value={password} onChange={e => setPassword(e.target.value)} />
      <div className="flex gap-2"><button className="btn" onClick={() => submit("login")}>Entrar</button><button className="px-4 py-2 border border-zinc-700 rounded-xl" onClick={() => submit("signup")}>Criar conta</button></div>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}

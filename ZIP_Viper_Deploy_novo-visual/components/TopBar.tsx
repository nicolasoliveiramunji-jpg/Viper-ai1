"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../lib/supabase";
import NotificationsBell from "./NotificationsBell";
import MusicToggle from "./MusicToggle";
import { openMobileMenu } from "./Nav";

export default function TopBar() {
  const [loggedIn, setLoggedIn] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setLoggedIn(!!data.session)).catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => setLoggedIn(!!session));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function logout() {
    const sb = getSupabase();
    if (sb) await sb.auth.signOut().catch(() => {});
    setLoggedIn(false);
    router.push("/login");
  }

  return (
    <header className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-white/5 sticky top-0 bg-[#030504]/80 backdrop-blur-xl z-10 min-w-0">
      <button type="button" onClick={openMobileMenu} aria-label="Abrir menu" className="md:hidden shrink-0 w-9 h-9 grid place-items-center rounded-xl border border-white/10 text-zinc-200 text-lg leading-none">☰</button>
      <Link href="/" className="font-display font-bold md:hidden shrink-0">VIPER<span className="text-emerald-400">.ai</span></Link>
      <input placeholder="Buscar módulo, lead, site..." className="max-w-md !mt-0 hidden sm:block" aria-label="Buscar" />
      <div className="ml-auto flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
        <MusicToggle />
        <NotificationsBell />
        <Link href="/central" className="btn !py-2 text-sm hidden sm:inline-block">+ Registrar venda</Link>
        {loggedIn ? (
          <button type="button" onClick={logout} className="btn-ghost !py-2 text-sm">Sair</button>
        ) : (
          <Link href="/login" className="btn-ghost !py-2 text-sm">Entrar</Link>
        )}
      </div>
    </header>
  );
}

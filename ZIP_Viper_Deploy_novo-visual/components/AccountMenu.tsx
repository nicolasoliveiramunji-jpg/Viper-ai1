"use client";
// Avatar da conta na TopBar: tocar abre o menu da conta (Meu perfil,
// AURORA Members, Configurações). Foto do perfil (avatar_url) com
// fallback para a foto do Google e depois iniciais.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "./Avatar";
import ThemeToggle from "./ThemeToggle";
import { useOwnProfile } from "../lib/profile";
import { getSupabase, hardSignOut} from "../lib/supabase";

export default function AccountMenu() {
  const router = useRouter();
  const { profile } = useOwnProfile();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [googleAvatar, setGoogleAvatar] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) return;
    sb.auth
      .getSession()
      .then(({ data }) => {
        const u = data.session?.user;
        setEmail(u?.email ?? null);
        setGoogleAvatar(((u?.user_metadata as any)?.avatar_url as string) ?? null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  if (!email && !profile) return null;
  const name = profile?.name || email?.split("@")[0] || "Minha conta";
  const avatar = profile?.avatar_url || googleAvatar;

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Minha conta"
        aria-expanded={open}
        title="Minha conta"
        className="grid min-h-[44px] min-w-[44px] max-sm:min-h-[40px] max-sm:min-w-[40px] place-items-center rounded-full transition active:scale-95"
      >
        <Avatar name={name} src={avatar} size={36} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Minha conta"
          className="card-premium dropdown-pop absolute right-0 top-[calc(100%+8px)] z-50 w-[min(16rem,calc(100vw-2rem))] p-2 shadow-[0_24px_48px_-16px_rgba(0,0,0,.7)]"
          style={{ animation: "modal-in .22s cubic-bezier(.22,1,.36,1) both" }}
        >
          <div className="flex items-center gap-3 px-2.5 py-2">
            <Avatar name={name} src={avatar} size={44} />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{name}</div>
              {email && <div className="truncate text-xs text-zinc-400">{email}</div>}
              <span className={`badge mt-1 ${profile?.role === "owner" ? "badge-green" : "badge-gray"}`}>
                {profile?.role === "owner" ? "Dono" : "Membro"}
              </span>
            </div>
          </div>
          <div className="divider my-1.5" aria-hidden="true" />
          <Link
            href="/infoproduto"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="list-row min-h-[44px] px-3 text-sm font-black text-white bg-gradient-to-r from-cyan-400/20 to-purple-500/20 border border-cyan-300/25 transition hover:from-cyan-400/30 hover:to-purple-500/30"
          >
            🧪 AURORA LAB
          </Link>
          {[
            ["Meu perfil", "/config?aba=perfil"],
            ["Assinatura e Planos", "/config?aba=assinatura"],
            ["AURORA Members", "/members"],
            ["Configurações", "/config"],
          ].map(([label, href]) => (
            <Link
              key={label}
              href={href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="list-row min-h-[44px] px-3 text-sm font-semibold text-zinc-300 transition hover:text-white"
            >
              {label}
            </Link>
          ))}
          <div className="divider my-1.5" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2 px-3 py-1">
            <span className="text-sm font-semibold text-zinc-300">Tema</span>
            <ThemeToggle />
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setOpen(false);
              await hardSignOut();
              router.push("/");
            }}
            className="list-row min-h-[44px] w-full px-3 text-left text-sm font-semibold text-zinc-300 transition hover:text-white"
          >
            Sair
          </button>
        </div>
      )}
    </div>
  );
}

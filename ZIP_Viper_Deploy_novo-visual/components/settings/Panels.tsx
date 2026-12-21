"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase, hardSignOut} from "../../lib/supabase";
import { applyPrefs } from "../PrefsApplier";
import ThemeToggle from "../ThemeToggle";
import Avatar from "../Avatar";
import { useOwnProfile } from "../../lib/profile";
import { dataSource, listGoals, listLeads, listSales } from "../../lib/data";

export function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4 animate-rise">
      <div><h2 className="section-title">{title}</h2>{description && <p className="hint mt-1 text-sm">{description}</p>}</div>
      <div className="divider" aria-hidden="true" />
      {children}
    </div>
  );
}
function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch before:absolute before:-inset-y-2.5 before:-inset-x-1 before:content-['']" onClick={() => onChange(!checked)} />;
}
const getPref = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const setPref = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} window.dispatchEvent(new Event("viper-prefs-changed")); applyPrefs(); };

/** Sessão atual (e-mail, provedor, foto, último acesso). */
function useSessionInfo() {
  const [info, setInfo] = useState<{ email: string | null; provider: string; avatar: string | null; lastSignIn: string | null; ready: boolean }>({ email: null, provider: "", avatar: null, lastSignIn: null, ready: false });
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setInfo(i => ({ ...i, ready: true })); return; }
    sb.auth.getSession().then(({ data }) => {
      const u = data.session?.user;
      setInfo({ email: u?.email ?? null, provider: (u?.app_metadata as any)?.provider ?? "", avatar: ((u?.user_metadata as any)?.avatar_url as string) ?? null, lastSignIn: u?.last_sign_in_at ?? null, ready: true });
    }).catch(() => setInfo(i => ({ ...i, ready: true })));
  }, []);
  return info;
}

export function PerfilPanel(p: { name: string; setName: (v: string) => void; save: () => void; busy: boolean; msg: string }) {
  const s = useSessionInfo();
  const { profile } = useOwnProfile();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState("");
  const [localAvatar, setLocalAvatar] = useState<string | null | undefined>(undefined);
  const avatar = localAvatar !== undefined ? localAvatar : profile?.avatar_url || s.avatar;
  const initial = (p.name || s.email || "?").trim()[0]?.toUpperCase() ?? "?";

  async function token(): Promise<string | null> {
    const sb = getSupabase();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  }

  /** Comprime e corta quadrado (512px, JPEG) no aparelho antes de enviar. */
  async function compress(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Não consegui abrir essa imagem."));
        el.src = url;
      });
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não consegui preparar a foto neste aparelho.");
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 512, 512);
      return canvas.toDataURL("image/jpeg", 0.85);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function changePhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setPhotoMsg("Escolha um arquivo de imagem."); return; }
    setPhotoBusy(true);
    setPhotoMsg("");
    try {
      const image = await compress(file);
      const t = await token();
      if (!t) throw new Error("Faça login de novo para trocar a foto.");
      const res = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
        body: JSON.stringify({ image }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Não foi possível salvar a foto.");
      setLocalAvatar(data.avatarUrl ?? null);
      window.dispatchEvent(new Event("viper-avatar-changed"));
      setPhotoMsg("Foto atualizada ✓ Ela aparece no topo e no AURORA Members.");
    } catch (e) {
      setPhotoMsg(e instanceof Error ? e.message : "Não foi possível salvar a foto.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    setPhotoMsg("");
    try {
      const t = await token();
      if (!t) throw new Error("Faça login de novo para remover a foto.");
      const res = await fetch("/api/profile/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${t}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Não foi possível remover a foto.");
      setLocalAvatar(null);
      window.dispatchEvent(new Event("viper-avatar-changed"));
      setPhotoMsg("Foto removida. Voltou para as iniciais" + (s.avatar ? " ou foto do Google." : "."));
    } catch (e) {
      setPhotoMsg(e instanceof Error ? e.message : "Não foi possível remover a foto.");
    } finally {
      setPhotoBusy(false);
    }
  }

  return (
    <Section title="Perfil" description="Seus dados básicos na AURORA AI.">
      <div className="list-row flex-wrap border border-white/10 bg-white/[0.02] px-4 py-4">
        <Avatar name={p.name || s.email || initial} src={avatar} size={64} className="shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)]" />
        <div className="min-w-0 flex-1">
          <div className="font-bold break-words">{p.name || "Sem nome"}</div>
          <div className="text-sm text-zinc-400 break-all">{s.email ?? "E-mail indisponível"}</div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <label className={`btn-ghost py-2 px-3.5 text-sm ${photoBusy ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
              {photoBusy ? "Enviando…" : avatar ? "Trocar foto" : "Adicionar foto"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={photoBusy}
                onChange={(e) => { void changePhoto(e.target.files?.[0]); e.target.value = ""; }}
              />
            </label>
            {profile?.avatar_url && (
              <button type="button" className="btn-danger py-2 px-3.5 text-sm" onClick={removePhoto} disabled={photoBusy}>
                Remover foto
              </button>
            )}
          </div>
          {photoMsg && <p className="hint mt-2 text-sm" role="status">{photoMsg}</p>}
        </div>
      </div>
      <label>Nome<input value={p.name} onChange={e => p.setName(e.target.value)} placeholder="Seu nome" /></label>
      <div className="flex flex-wrap items-center gap-3"><button className="btn py-2 px-4 text-sm" onClick={p.save} disabled={p.busy}>{p.busy ? "Salvando…" : "Salvar nome"}</button>{p.msg && <span className="text-sm text-zinc-400" role="status">{p.msg}</span>}</div>
      <p className="hint">O e-mail vem da sua conta e não pode ser alterado aqui. A foto aparece no topo, no menu da conta e no AURORA Members.</p>
    </Section>
  );
}

export function AparenciaPanel() {
  const [reduce, setReduce] = useState(false); const [noGlow, setNoGlow] = useState(false); const [desktop, setDesktop] = useState(false);
  useEffect(() => { setReduce(getPref("viper_pref_motion") === "reduce"); setNoGlow(getPref("viper_pref_glow") === "off"); setDesktop(getPref("viper_pref_desktop") === "on"); }, []);
  return (
    <Section title="Aparência" description="Tema claro ou escuro (o ciano neon continua nos dois) e nível de efeitos:">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Tema</b><p className="hint">Claro, escuro ou automático (segue o aparelho). Também dá pra trocar no menu do perfil, no topo.</p></div><ThemeToggle variant="segmented" /></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Modo computador</b><p className="hint">No celular, mostra a plataforma igual no computador: menu lateral, cards lado a lado e tudo menor. Desligado volta pro layout de celular.</p></div><Switch label="Modo computador" checked={desktop} onChange={v => { setDesktop(v); setPref("viper_pref_desktop", v ? "on" : null); }} /></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Reduzir animações</b><p className="hint">Menos movimento nas telas, radar e transições.</p></div><Switch label="Reduzir animações" checked={reduce} onChange={v => { setReduce(v); setPref("viper_pref_motion", v ? "reduce" : null); }} /></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Desligar brilhos</b><p className="hint">Remove os brilhos ciano e roxo de cartões e botões.</p></div><Switch label="Desligar brilhos" checked={noGlow} onChange={v => { setNoGlow(v); setPref("viper_pref_glow", v ? "off" : null); }} /></div>
      </div>
      <p className="hint">Essas preferências ficam salvas neste aparelho.</p>
    </Section>
  );
}

export function NotificacoesPanel() {
  const [on, setOn] = useState(true);
  useEffect(() => { setOn(getPref("viper_pref_notif") !== "off"); }, []);
  return (
    <Section title="Notificações" description="Controle os avisos do sino no topo da tela.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Avisos no sino</b><p className="hint">Resumo de buscas, leads e vendas da sua conta.</p></div><Switch label="Avisos no sino" checked={on} onChange={v => { setOn(v); setPref("viper_pref_notif", v ? null : "off"); }} /></div>
      </div>
      <p className="hint">Os avisos mostram apenas o que realmente aconteceu na sua conta.</p>
    </Section>
  );
}

function describeDevice(ua: string): string {
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Sistema desconhecido";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${br} no ${os}`;
}
export function SegurancaPanel() {
  const s = useSessionInfo(); const router = useRouter();
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [dev, setDev] = useState("");
  useEffect(() => setDev(describeDevice(navigator.userAgent)), []);
  const google = s.provider === "google";
  async function disconnectOthers() {
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); setMsg("");
    const { error } = await sb.auth.signOut({ scope: "others" });
    setMsg(error ? "Não foi possível encerrar as outras sessões." : "Os outros dispositivos foram desconectados. Só este aparelho continua conectado.");
    setBusy(false);
  }
  async function resetPassword() {
    const sb = getSupabase(); if (!sb || !s.email) return;
    setBusy(true); setMsg("");
    const { error } = await sb.auth.resetPasswordForEmail(s.email, { redirectTo: window.location.origin + "/redefinir-senha" });
    setMsg(error ? "Não foi possível enviar o e-mail agora." : "Enviamos um link para criar uma nova senha no seu e-mail."); setBusy(false);
  }
  async function signOutEverywhere() {
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); await sb.auth.signOut({ scope: "global" }).catch(() => {}); await hardSignOut(); router.push("/");
  }
  return (
    <Section title="Segurança" description="Como você entra e como proteger a sua conta.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Forma de entrada</b><p className="hint">{!s.ready ? "Carregando…" : google ? "Conta Google (a senha é gerenciada pelo Google)." : s.email ? "E-mail e senha." : "Sem conta conectada (modo demonstração)."}</p></div><span className="badge badge-green shrink-0">{google ? "Google" : s.email ? "E-mail" : "—"}</span></div>
        {s.email && !google && <div className="pref-row flex-wrap"><div className="min-w-0"><b>Trocar senha</b><p className="hint">Enviamos um link seguro para o seu e-mail.</p></div><button className="btn-ghost py-2 shrink-0" onClick={resetPassword} disabled={busy}>Enviar link</button></div>}
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>{dev || "Este aparelho"}</b><p className="hint">Dispositivo atual{s.lastSignIn ? ` · último acesso em ${new Date(s.lastSignIn).toLocaleString("pt-BR")}` : ""}</p></div><span className="badge badge-green shrink-0">Este aparelho</span></div>
        {s.email && <div className="pref-row flex-wrap"><div className="min-w-0"><b>Desconectar os outros dispositivos</b><p className="hint">Mantém só este aparelho conectado.</p></div><button className="btn-ghost shrink-0" onClick={disconnectOthers} disabled={busy}>Desconectar</button></div>}
        {s.email && <div className="pref-row flex-wrap"><div className="min-w-0"><b>Sair de todos os dispositivos</b><p className="hint">Encerra a sessão em todos os aparelhos, inclusive este.</p></div><button className="btn-danger shrink-0" onClick={signOutEverywhere} disabled={busy}>Sair de tudo</button></div>}
      </div>
      {msg && <p role="status" className="text-sm text-cyan-300">{msg}</p>}
    </Section>
  );
}


export function SuportePanel() {
  const [msg, setMsg] = useState("");
  async function updateApp() {
    setMsg("Procurando atualização…");
    try {
      if ("serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.update().catch(() => {})));
      }
      setMsg("Verificando atualização e recarregando o app…");
      setTimeout(() => window.location.reload(), 600);
    } catch { window.location.reload(); }
  }
  return (
    <Section title="Ajuda e Suporte" description="Fale com o suporte, aprenda a vender e mantenha o app atualizado.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Suporte no WhatsApp</b><p className="hint">Dúvida sobre conta, plano ou plataforma.</p></div><a className="btn shrink-0 py-2" href="https://wa.me/5517996592718?text=Oi!%20Preciso%20de%20ajuda%20na%20AURORA%20AI" target="_blank" rel="noreferrer">Chamar</a></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Suporte por e-mail</b><p className="hint break-all">nicolasoliveiramunji@gmail.com</p></div><a className="btn-ghost shrink-0 py-2" href="mailto:nicolasoliveiramunji@gmail.com?subject=Ajuda%20AURORA%20AI">Enviar</a></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Como vender</b><p className="hint">Guia de abordagem, preço e o curso bônus de quem entra.</p></div><a className="btn-ghost shrink-0 py-2" href="/como-vender">Abrir</a></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Privacidade</b><p className="hint">Como seus dados são tratados.</p></div><a className="btn-ghost shrink-0 py-2" href="/privacidade">Abrir</a></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Atualizar o app</b><p className="hint">Se algo parecer antigo ou quebrado, force a versão mais nova.</p></div><button className="btn-ghost shrink-0 py-2" onClick={updateApp}>Atualizar</button></div>
      </div>
      {msg && <p role="status" className="text-sm text-cyan-300">{msg}</p>}
    </Section>
  );
}

export function PreferenciasPanel() {
  const [src, setSrc] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  useEffect(() => { dataSource().then(d => setSrc(d === "supabase" ? "Banco de dados da sua conta (Supabase)" : "Neste navegador (modo demonstração)")); }, []);
  async function exportData() {
    setBusy(true); setMsg("");
    try {
      const [leads, sales, goals] = await Promise.all([listLeads(), listSales(), listGoals()]);
      const blob = new Blob([JSON.stringify({ exportadoEm: new Date().toISOString(), leads, vendas: sales, metas: goals }, null, 2)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "aurora-ai-meus-dados.json"; a.click(); URL.revokeObjectURL(a.href);
      setMsg("Arquivo gerado.");
    } catch { setMsg("Não foi possível exportar agora."); } finally { setBusy(false); }
  }
  return (
    <Section title="Preferências" description="Idioma, moeda e seus dados.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row"><div><b>Idioma</b><p className="hint">Português (Brasil) — padrão fixo da plataforma.</p></div></div>
        <div className="pref-row"><div><b>Moeda</b><p className="hint">Real (R$) — padrão fixo, usado em vendas e metas.</p></div></div>
        <div className="pref-row"><div><b>Onde seus dados ficam</b><p className="hint">{src || "Verificando…"}</p></div></div>
        <div className="pref-row flex-wrap"><div className="min-w-0"><b>Exportar leads, vendas e metas</b><p className="hint">Baixe leads, vendas e metas em um arquivo JSON (sites, cardápios e grupos ficam na plataforma).</p></div><button className="btn-ghost shrink-0" onClick={exportData} disabled={busy}>{busy ? "Gerando…" : "Baixar"}</button></div>
      </div>
      {msg && <p role="status" className="text-sm text-cyan-300">{msg}</p>}
    </Section>
  );
}

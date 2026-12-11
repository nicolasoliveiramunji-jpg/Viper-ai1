"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import { applyPrefs } from "../PrefsApplier";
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
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} className="switch" onClick={() => onChange(!checked)} />;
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
  const initial = (p.name || s.email || "?").trim()[0]?.toUpperCase() ?? "?";
  return (
    <Section title="Perfil" description="Seus dados básicos na Viper AI.">
      <div className="list-row border border-white/10 bg-white/[0.02] !px-4">
        {s.avatar ? <img src={s.avatar} alt="" referrerPolicy="no-referrer" className="w-16 h-16 rounded-full border border-emerald-400/40 object-cover shadow-[0_0_24px_-6px_rgba(43,240,154,0.5)]" /> : <div className="avatar avatar-lg grid place-items-center !w-16 !h-16 rounded-full border border-emerald-400/40 bg-emerald-500/15 !text-xl font-bold text-emerald-300 shrink-0" aria-hidden="true">{initial}</div>}
        <div className="min-w-0"><div className="font-bold break-words">{p.name || "Sem nome"}</div><div className="text-sm text-zinc-400 break-all">{s.email ?? "E-mail indisponível"}</div></div>
      </div>
      <label>Nome<input value={p.name} onChange={e => p.setName(e.target.value)} placeholder="Seu nome" /></label>
      <div className="flex flex-wrap items-center gap-3"><button className="btn !py-2 !px-4 text-sm" onClick={p.save} disabled={p.busy}>{p.busy ? "Salvando…" : "Salvar nome"}</button>{p.msg && <span className="text-sm text-zinc-400" role="status">{p.msg}</span>}</div>
      <p className="hint">O e-mail vem da sua conta e não pode ser alterado aqui.</p>
    </Section>
  );
}

export function AparenciaPanel() {
  const [reduce, setReduce] = useState(false); const [noGlow, setNoGlow] = useState(false);
  useEffect(() => { setReduce(getPref("viper_pref_motion") === "reduce"); setNoGlow(getPref("viper_pref_glow") === "off"); }, []);
  return (
    <Section title="Aparência" description="A identidade da Viper (preto profundo e verde neon) é fixa. Ajuste o nível de efeitos:">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row"><div><b>Reduzir animações</b><p className="hint">Menos movimento nas telas, radar e transições.</p></div><Switch label="Reduzir animações" checked={reduce} onChange={v => { setReduce(v); setPref("viper_pref_motion", v ? "reduce" : null); }} /></div>
        <div className="pref-row"><div><b>Desligar brilhos</b><p className="hint">Remove os brilhos verdes de cartões e botões.</p></div><Switch label="Desligar brilhos" checked={noGlow} onChange={v => { setNoGlow(v); setPref("viper_pref_glow", v ? "off" : null); }} /></div>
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
        <div className="pref-row"><div><b>Avisos no sino</b><p className="hint">Resumo de buscas, leads e vendas da sua conta.</p></div><Switch label="Avisos no sino" checked={on} onChange={v => { setOn(v); setPref("viper_pref_notif", v ? null : "off"); }} /></div>
      </div>
      <p className="hint">Os avisos mostram apenas o que realmente aconteceu na sua conta.</p>
    </Section>
  );
}

export function SegurancaPanel() {
  const s = useSessionInfo(); const router = useRouter();
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const google = s.provider === "google";
  async function resetPassword() {
    const sb = getSupabase(); if (!sb || !s.email) return;
    setBusy(true); setMsg("");
    const { error } = await sb.auth.resetPasswordForEmail(s.email, { redirectTo: window.location.origin + "/login" });
    setMsg(error ? "Não foi possível enviar o e-mail agora." : "Enviamos um link para criar uma nova senha no seu e-mail."); setBusy(false);
  }
  async function signOutEverywhere() {
    const sb = getSupabase(); if (!sb) return;
    setBusy(true); await sb.auth.signOut({ scope: "global" }).catch(() => {}); router.push("/login");
  }
  return (
    <Section title="Segurança" description="Como você entra e como proteger a sua conta.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row"><div><b>Forma de entrada</b><p className="hint">{!s.ready ? "Carregando…" : google ? "Conta Google (a senha é gerenciada pelo Google)." : s.email ? "E-mail e senha." : "Sem conta conectada (modo demonstração)."}</p></div><span className="badge badge-green">{google ? "Google" : s.email ? "E-mail" : "—"}</span></div>
        {s.email && !google && <div className="pref-row"><div><b>Trocar senha</b><p className="hint">Enviamos um link seguro para o seu e-mail.</p></div><button className="btn-ghost !py-2 shrink-0" onClick={resetPassword} disabled={busy}>Enviar link</button></div>}
        {s.email && <div className="pref-row"><div><b>Sair de todos os dispositivos</b><p className="hint">Encerra a sessão em todos os aparelhos, inclusive este.</p></div><button className="btn-danger shrink-0" onClick={signOutEverywhere} disabled={busy}>Sair de tudo</button></div>}
      </div>
      {msg && <p role="status" className="text-sm text-emerald-300">{msg}</p>}
    </Section>
  );
}

function describeDevice(ua: string): string {
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Sistema desconhecido";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return `${br} no ${os}`;
}
export function DispositivosPanel() {
  const s = useSessionInfo(); const [dev, setDev] = useState(""); const [msg, setMsg] = useState("");
  useEffect(() => setDev(describeDevice(navigator.userAgent)), []);
  async function others() {
    const sb = getSupabase(); if (!sb) return;
    const { error } = await sb.auth.signOut({ scope: "others" });
    setMsg(error ? "Não foi possível encerrar as outras sessões." : "Os outros dispositivos foram desconectados.");
  }
  return (
    <Section title="Dispositivos" description="Onde a sua conta está aberta.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row"><div><b>{dev || "Este aparelho"}</b><p className="hint">Dispositivo atual{s.lastSignIn ? ` · último acesso em ${new Date(s.lastSignIn).toLocaleString("pt-BR")}` : ""}</p></div><span className="badge badge-green">Este aparelho</span></div>
        {s.email && <div className="pref-row"><div><b>Desconectar os outros dispositivos</b><p className="hint">Mantém só este aparelho conectado.</p></div><button className="btn-ghost shrink-0" onClick={others}>Desconectar</button></div>}
      </div>
      {msg && <p role="status" className="text-sm text-emerald-300">{msg}</p>}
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
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "viper-ai-meus-dados.json"; a.click(); URL.revokeObjectURL(a.href);
      setMsg("Arquivo gerado.");
    } catch { setMsg("Não foi possível exportar agora."); } finally { setBusy(false); }
  }
  return (
    <Section title="Preferências" description="Idioma, moeda e seus dados.">
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-1">
        <div className="pref-row"><div><b>Idioma</b><p className="hint">Português (Brasil)</p></div></div>
        <div className="pref-row"><div><b>Moeda</b><p className="hint">Real (R$) — usada em vendas e metas.</p></div></div>
        <div className="pref-row"><div><b>Onde seus dados ficam</b><p className="hint">{src || "Verificando…"}</p></div></div>
        <div className="pref-row"><div><b>Exportar meus dados</b><p className="hint">Baixe leads, vendas e metas em um arquivo JSON.</p></div><button className="btn-ghost shrink-0" onClick={exportData} disabled={busy}>{busy ? "Gerando…" : "Baixar"}</button></div>
      </div>
      {msg && <p role="status" className="text-sm text-emerald-300">{msg}</p>}
    </Section>
  );
}

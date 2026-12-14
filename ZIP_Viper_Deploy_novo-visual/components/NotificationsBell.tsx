"use client";
import { useEffect, useRef, useState } from "react";
import { getSupabase } from "../lib/supabase";
import { PLANS, formatPlanPrice, type Plan } from "../lib/plans";
import { loadOwnProfile } from "../lib/profile";
import { load } from "../lib/store";

const READ_KEY = "viper_notifications_read";
const HIDDEN_KEY = "viper_notifications_hidden";

interface Note { id: string; title: string; body: string; time: string; }

function readIds(key: string): string[] {
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; }
}
function writeIds(key: string, ids: string[]) {
  try { localStorage.setItem(key, JSON.stringify(ids)); } catch {}
}

/**
 * Menu de notificações. Só mostra eventos reais deste navegador
 * (boas-vindas, plano escolhido, conta ativa, resultados do Hunter, leads e
 * vendas salvos aqui) — nada inventado sobre vendas, leads ou atividade falsa.
 */
export default function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [dbPlan, setDbPlan] = useState<Plan | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  function build(): Note[] {
    const list: Note[] = [{
      id: "welcome",
      title: "Bem-vindo à AURORA AI",
      body: "Comece buscando empresas no Hunter e salve os melhores leads.",
      time: "Agora",
    }];
    // Plano atual: lido do perfil no Supabase (estado `dbPlan`), nunca
    // do localStorage — clicar num plano não vira "plano selecionado".
    if (dbPlan) list.push({ id: "plan", title: `Plano ${dbPlan.name} ativo`, body: `${formatPlanPrice(dbPlan)} — registrado no seu perfil.`, time: "Plano" });
    const found = load<number>("viper_found", 0);
    if (found > 0) list.push({ id: "hunter", title: `${found} empresas encontradas`, body: "Resultados do Hunter salvos neste navegador.", time: "Hunter" });
    const leads = load<any[]>("viper_leads", []);
    if (leads.length > 0) list.push({ id: "leads", title: `${leads.length} lead${leads.length > 1 ? "s" : ""} salvo${leads.length > 1 ? "s" : ""}`, body: "Veja seus leads em AURORA Leads.", time: "Leads" });
    const sales = load<any[]>("viper_sales", []);
    if (sales.length > 0) list.push({ id: "sales", title: `${sales.length} venda${sales.length > 1 ? "s" : ""} registrada${sales.length > 1 ? "s" : ""}`, body: "Consulte o faturamento em AURORA Sales.", time: "Vendas" });
    return list;
  }

  useEffect(() => {
    const syncMute = () => setMuted(localStorage.getItem("viper_pref_notif") === "off");
    syncMute(); window.addEventListener("viper-prefs-changed", syncMute);
    setRead(readIds(READ_KEY));
    setHidden(readIds(HIDDEN_KEY));
    setNotes(build());
    // Plano do perfil no banco (nunca do localStorage).
    void loadOwnProfile().then((p) => {
      const found = p?.plan ? PLANS.find((x) => x.id === p.plan) ?? null : null;
      if (found) setDbPlan(found);
    }).catch(() => {});
    const sb = getSupabase();
    if (sb) {
      sb.auth.getSession().then(({ data }) => {
        if (data.session) {
          setNotes((prev) => prev.some((n) => n.id === "session")
            ? prev
            : [...prev, { id: "session", title: "Conta ativa", body: "Você está conectado à AURORA AI.", time: "Conta" }]);
        }
      }).catch(() => {});
    }
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Quando o plano do banco carrega, inclui a nota do plano.
  useEffect(() => {
    if (dbPlan) setNotes(build());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbPlan]);

  const visible = muted ? [] : notes.filter((n) => !hidden.includes(n.id));
  const unread = visible.filter((n) => !read.includes(n.id));

  function markAllRead() {
    const ids = Array.from(new Set([...read, ...visible.map((n) => n.id)]));
    setRead(ids); writeIds(READ_KEY, ids);
  }
  function clearAll() {
    const ids = Array.from(new Set([...hidden, ...visible.map((n) => n.id)]));
    setHidden(ids); writeIds(HIDDEN_KEY, ids); setOpen(false);
  }
  function openMenu() {
    setOpen((o) => !o);
    // Recalcula ao abrir, para refletir o que mudou desde o carregamento.
    setNotes(build());
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={openMenu}
        aria-label={`Notificações${unread.length > 0 ? `, ${unread.length} não lidas` : ""}`}
        aria-expanded={open}
        className={`topbar-icon-btn min-h-[44px] min-w-[44px] max-sm:min-h-[40px] max-sm:min-w-[40px] max-sm:justify-center${open ? " topbar-icon-btn-on" : ""}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread.length > 0 && <span className="notif-badge" aria-hidden="true">{unread.length}</span>}
      </button>
      {open && (
        <div className="notif-panel anim-pop" role="menu" aria-label="Notificações">
          <div className="notif-head">
            <span className="min-w-0"><span className="eyebrow">Sua conta</span><b className="block mt-0.5">Notificações</b></span>
            <span className="text-xs text-zinc-400">{unread.length > 0 ? `${unread.length} não lida${unread.length > 1 ? "s" : ""}` : "Tudo lido"}</span>
          </div>
          {visible.length === 0 ? (
            <p className="notif-empty state-box m-3 p-4">{muted ? "Notificações desativadas em Configurações." : "Nenhuma notificação. Novas atividades da sua conta aparecem aqui."}</p>
          ) : (
            <ul className="notif-list">
              {visible.map((n) => (
                <li key={n.id} className={`notif-item${read.includes(n.id) ? "" : " notif-unread"}`}>
                  <div className="notif-dot" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="notif-title break-words">{n.title}</div>
                    <div className="notif-body break-words">{n.body}</div>
                    <div className="notif-time">{n.time}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="notif-foot">
            <button type="button" onClick={markAllRead} className="notif-action min-h-[44px] px-2">Marcar todas como lidas</button>
            <button type="button" onClick={clearAll} className="notif-action min-h-[44px] px-2">Limpar</button>
          </div>
        </div>
      )}
    </div>
  );
}

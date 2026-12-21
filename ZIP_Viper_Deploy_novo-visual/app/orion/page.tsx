// ORION AI — chat de IA da AURORA AI (pedido do dono 2026-12-13).
// Pergunte qualquer coisa: vender site, responder objeção, roteiro de
// vídeo, legenda, preço, abordagem no WhatsApp. Histórico das últimas
// conversas guardado só neste navegador (localStorage).
"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { getSupabase } from "../../lib/supabase";
import { load, save } from "../../lib/store";

type Msg = { role: "user" | "assistant"; content: string };
type Conversation = { id: string; title: string; messages: Msg[]; updatedAt: number };

const STORAGE_KEY = "viper_orion_conversations";
const MAX_CONVERSATIONS = 10;

const SUGGESTIONS: { label: string; prompt: string }[] = [
  { label: "💰 Como vender um site?", prompt: "Como eu vendo um site para uma empresa local que ainda não tem site? Me dá o passo a passo prático, da abordagem ao fechamento." },
  { label: "💬 Abordagem pronta", prompt: "Escreve uma mensagem de abordagem no WhatsApp para uma empresa sem site, oferecendo uma prévia sem compromisso. Curta, humana e pronta para copiar." },
  { label: "🍕 Abordagem pra comida", prompt: "Escreve uma abordagem no WhatsApp para uma pizzaria/lanchonete sem site, falando de cardápio digital com botão de pedido. Curta e pronta para copiar." },
  { label: "🛡️ Cliente achou caro", prompt: "O cliente respondeu que achou caro o site. Escreve 3 respostas prontas para eu copiar e mandar no WhatsApp, sem baixar o preço de cara." },
  { label: "🤔 \"Vou pensar\"", prompt: "O cliente respondeu \"vou pensar\" depois de ver a prévia. Escreve 3 respostas prontas pra copiar que mantêm a conversa viva sem pressionar." },
  { label: "🏷️ Quanto cobrar?", prompt: "Quanto eu cobro por um site para empresa local nos níveis básico, profissional e completo? Como apresento o preço sem assustar o cliente?" },
  { label: "🎯 Achar empresa boa", prompt: "Como eu uso o Hunter/Mapa Mundi pra achar as melhores empresas sem site pra abordar hoje? Quais nichos e sinais eu priorizo?" },
  { label: "🎬 Vídeo sem aparecer", prompt: "Me dá uma ideia de vídeo curto pro TikTok divulgando a AURORA AI sem eu aparecer, com gancho dos 3 primeiros segundos, roteiro cena a cena e legenda pronta." },
  { label: "📣 Chamar afiliado", prompt: "Escreve um texto curto pra eu postar chamando afiliados pra AURORA AI, falando da comissão e do teste grátis, sem prometer ganho garantido." },
  { label: "❓ Planos e teste grátis", prompt: "Me explica os planos da AURORA AI e como funciona o teste grátis, do jeito que eu explicaria pra um interessado no WhatsApp." },
];

const FOLLOWUPS: { label: string; prompt: string }[] = [
  { label: "Mais curto", prompt: "Reescreve isso bem mais curto, direto ao ponto." },
  { label: "Outra versão", prompt: "Me dá outra versão disso, com palavras diferentes." },
  { label: "Pronto pra copiar", prompt: "Deixa isso pronto pra copiar e colar, sem explicação em volta." },
  { label: "E se ele não responder?", prompt: "E se a empresa não responder? Escreve um follow-up curto e educado pra mandar depois." },
];

async function authToken(): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data } = await sb.auth.getSession().catch(() => ({ data: { session: null } }));
    const token = data.session?.access_token ?? null;
    if (token) return token;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

function newConversation(): Conversation {
  return { id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, title: "Nova conversa", messages: [], updatedAt: Date.now() };
}

export default function Orion() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const t = useToastState();

  useEffect(() => {
    const saved = load<Conversation[]>(STORAGE_KEY, []);
    const valid = Array.isArray(saved) ? saved.filter((c) => c && Array.isArray(c.messages)) : [];
    if (valid.length > 0) {
      setConversations(valid);
      setActiveId(valid[0].id);
    } else {
      const first = newConversation();
      setConversations([first]);
      setActiveId(first.id);
    }
  }, []);

  const active = conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null;
  const messages = active?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const persist = useCallback((next: Conversation[]) => {
    const trimmed = [...next].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CONVERSATIONS);
    setConversations(trimmed);
    save(STORAGE_KEY, trimmed);
  }, []);

  function startNew() {
    const fresh = newConversation();
    persist([fresh, ...conversations.filter((c) => c.messages.length > 0)]);
    setActiveId(fresh.id);
    setError(null);
    setShowHistory(false);
    inputRef.current?.focus();
  }

  function openConversation(id: string) {
    setActiveId(id);
    setShowHistory(false);
    setError(null);
  }

  function deleteConversation(id: string) {
    const next = conversations.filter((c) => c.id !== id);
    if (next.length === 0) {
      const fresh = newConversation();
      persist([fresh]);
      setActiveId(fresh.id);
    } else {
      persist(next);
      if (activeId === id) setActiveId(next[0].id);
    }
  }

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending || !active) return;
    setError(null);
    setInput("");
    const withUser: Msg[] = [...active.messages, { role: "user", content }];
    const updated: Conversation = {
      ...active,
      messages: withUser,
      title: active.messages.length === 0 ? content.slice(0, 48) : active.title,
      updatedAt: Date.now(),
    };
    persist(conversations.map((c) => (c.id === active.id ? updated : c)));
    setSending(true);
    try {
      const token = await authToken();
      if (!token) throw new Error("Faça login para falar com o ORION AI.");
      const res = await fetch("/api/orion/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages: withUser.slice(-20) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data?.reply !== "string" || !data.reply.trim()) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "O ORION AI não conseguiu responder agora. Tente de novo.");
      }
      const done: Conversation = {
        ...updated,
        messages: [...withUser, { role: "assistant", content: data.reply.trim() }],
        updatedAt: Date.now(),
      };
      persist([done, ...conversations.filter((c) => c.id !== active.id)]);
      setActiveId(done.id);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "O ORION AI não conseguiu responder agora. Tente de novo.");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  async function copyAnswer(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      t.show("Resposta copiada ✓");
    } catch {
      t.show("Não consegui copiar — selecione o texto manualmente.", "error");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ORION AI · Inteligência da Aurora"
        title="ORION AI"
        description="Pergunte qualquer coisa: como vender, responder objeção, roteiro de vídeo, legenda, preço, abordagem no WhatsApp. O ORION responde na hora, em português e direto ao ponto."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={() => setShowHistory((s) => !s)}>
              Conversas ({conversations.filter((c) => c.messages.length > 0).length})
            </button>
            <button type="button" className="btn" onClick={startNew}>+ Nova conversa</button>
          </>
        }
      />

      {showHistory && (
        <section className="card card-premium p-4 sm:p-5 fade-up" aria-label="Histórico de conversas">
          <span className="eyebrow">Histórico neste navegador</span>
          <h2 className="section-title mb-3 mt-1.5">Suas conversas</h2>
          {conversations.filter((c) => c.messages.length > 0).length === 0 ? (
            <p className="hint">Nenhuma conversa ainda — faça a primeira pergunta aqui embaixo.</p>
          ) : (
            <div className="space-y-2">
              {conversations.filter((c) => c.messages.length > 0).map((c) => (
                <div key={c.id} className="flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2.5">
                  <button type="button" className="flex-1 text-left min-w-0" onClick={() => openConversation(c.id)}>
                    <span className="block truncate text-sm font-semibold">{c.title}</span>
                    <span className="block text-xs text-zinc-500">
                      {c.messages.length} mensagens · {new Date(c.updatedAt).toLocaleDateString("pt-BR")}
                      {c.id === active?.id ? " · aberta agora" : ""}
                    </span>
                  </button>
                  <button type="button" className="btn-ghost !py-1.5 !px-3 !text-xs text-red-300 shrink-0" onClick={() => deleteConversation(c.id)}>
                    Apagar
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="hint mt-3">O histórico fica guardado só neste navegador (últimas {MAX_CONVERSATIONS} conversas).</p>
        </section>
      )}

      <section className="card card-premium p-4 sm:p-6 fade-up-1" aria-label="Conversa com o ORION AI">
        {messages.length === 0 && !sending && (
          <div className="py-6 text-center space-y-4">
            <div className="mx-auto w-16 h-16 rounded-3xl grid place-items-center border border-cyan-300/30 shadow-[0_0_36px_-10px_rgba(34,211,238,.7)]" style={{ background: "linear-gradient(135deg,rgba(34,211,238,.16),rgba(167,139,250,.16))" }} aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="text-cyan-300">
                <path d="M12 3l1.9 4.6L18.5 9l-4.6 1.4L12 15l-1.9-4.6L5.5 9l4.6-1.4z" />
                <path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
                <path d="M5 16l.6 1.5L7 18l-1.4.6L5 20l-.6-1.4L3 18l1.4-.5z" />
              </svg>
            </div>
            <div>
              <span className="eyebrow inline-flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 anim-glow" aria-hidden="true" />
                ORION AI · online
              </span>
              <h2 className="section-title text-2xl mt-1.5">E aí, o que você quer resolver hoje?</h2>
              <p className="hint mt-1">Abordagem, objeção, preço, vídeo, afiliado — toque numa sugestão ou escreva sua pergunta. Resposta direta, com texto pronto pra copiar.</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 max-w-2xl mx-auto">
              {SUGGESTIONS.map((s) => (
                <button key={s.label} type="button" className="chip" onClick={() => send(s.prompt)} disabled={sending}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4" role="log" aria-live="polite" aria-label="Mensagens">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                style={m.role === "user" ? { background: "linear-gradient(135deg,#22d3ee,#a78bfa)" } : undefined}
                className={`max-w-[88%] sm:max-w-[75%] rounded-3xl px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap break-words ${
                  m.role === "user"
                    ? "text-[#081226] font-medium rounded-br-lg shadow-[0_14px_30px_-14px_rgba(34,211,238,.8)]"
                    : "bg-white/[.04] border border-white/10 rounded-bl-lg"
                }`}
              >
                {m.role === "assistant" && (
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-1.5">ORION AI</span>
                )}
                {m.content}
                {m.role === "assistant" && (
                  <button
                    type="button"
                    className="mt-1.5 inline-flex min-h-[36px] items-center text-xs font-bold text-cyan-300 hover:text-cyan-200"
                    onClick={() => copyAnswer(m.content)}
                  >
                    Copiar resposta
                  </button>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex justify-start" role="status" aria-label="ORION AI está pensando">
              <div className="rounded-3xl rounded-bl-lg px-4 py-3.5 bg-white/[.04] border border-white/10">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-cyan-300 mb-1.5">ORION AI</span>
                <span className="flex gap-1.5" aria-hidden="true">
                  {[0, 1, 2].map((d) => (
                    <span key={d} className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: `${d * 160}ms` }} />
                  ))}
                </span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-400/30 bg-red-400/5 px-4 py-3 text-sm text-red-200" role="alert">
            {error}
          </div>
        )}

        {messages.length > 0 && !sending && (
          <div className="flex flex-wrap gap-2 mt-5" aria-label="Continuar a conversa">
            {FOLLOWUPS.map((s) => (
              <button key={s.label} type="button" className="chip" onClick={() => send(s.prompt)} disabled={sending}>
                {s.label}
              </button>
            ))}
          </div>
        )}

        <form
          className="mt-4 flex items-end gap-2"
          onSubmit={(e) => { e.preventDefault(); send(input); }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Pergunte qualquer coisa ao ORION AI…"
            rows={2}
            maxLength={4000}
            className="flex-1 resize-none"
            aria-label="Sua pergunta para o ORION AI"
          />
          <button type="submit" className="btn btn-shine !px-6 shrink-0" disabled={sending || !input.trim()}>
            {sending ? "Pensando…" : "Enviar"}
          </button>
        </form>
        <p className="hint mt-2">Enter envia · Shift+Enter quebra linha · limite de 30 mensagens por dia (dono sem limite).</p>
      </section>

      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

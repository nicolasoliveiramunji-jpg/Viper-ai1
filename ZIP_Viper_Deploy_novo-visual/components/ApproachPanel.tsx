"use client";
// Painel de abordagem do Hunter (pedido do dono 2026-12-15): por lead,
// a IA gera a mensagem perfeita de WhatsApp — a pessoa copia e cola no
// zap ou abre direto no WhatsApp com o texto pronto. Abre já com o
// modelo de reserva (nunca vazio), gera com IA ao abrir e a cada troca
// de tom/objetivo; se a IA falhar, avisa e mantém o modelo.
import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "./ui/Modal";
import { authedFetch } from "../lib/authed-fetch";
import { waDigits, type Lead } from "../lib/score";
import { isBrazilianMobile } from "../lib/osm-search";
import {
  APPROACH_GOALS,
  APPROACH_TONES,
  fallbackApproach,
  type ApproachGoal,
  type ApproachTone,
} from "../lib/approach";

const SELLER_KEY = "aurora-approach-seller";

export default function ApproachPanel({ lead, onClose, notify }: {
  lead: Lead;
  onClose: () => void;
  notify: (msg: string, kind?: "success" | "error" | "info") => void;
}) {
  const [tone, setTone] = useState<ApproachTone>("direto");
  const [goal, setGoal] = useState<ApproachGoal>("primeira");
  const [sellerName, setSellerName] = useState("");
  const [message, setMessage] = useState(() => fallbackApproach(lead, "direto", "primeira"));
  const [source, setSource] = useState<"ia" | "modelo">("modelo");
  const [note, setNote] = useState("");
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const variationRef = useRef(0);
  const requestRef = useRef(0);
  const editedRef = useRef(false);

  const wa = isBrazilianMobile(lead.whatsapp) ? waDigits(lead.whatsapp)
    : isBrazilianMobile(lead.phone) ? waDigits(lead.phone)
    : lead.whatsapp && lead.whatsapp.replace(/\D/g, "").length >= 10 ? waDigits(lead.whatsapp)
    : (lead.phone || "").trim().startsWith("+") && (lead.phone || "").replace(/\D/g, "").length >= 11 && !(lead.phone || "").replace(/\D/g, "").startsWith("55") ? (lead.phone || "").replace(/\D/g, "")
    : "";
  const place = [lead.niche, [lead.city, lead.state].filter(Boolean).join("/")].filter(Boolean).join(" · ");

  const generate = useCallback(async (
    nextTone: ApproachTone,
    nextGoal: ApproachGoal,
    nextSeller: string,
    bumpVariation: boolean,
  ) => {
    const reqId = ++requestRef.current;
    if (bumpVariation) variationRef.current += 1;
    // Modelo na hora (nunca fica vazio nem esperando), IA por cima.
    setMessage(fallbackApproach(lead, nextTone, nextGoal, nextSeller));
    setSource("modelo");
    setNote("");
    editedRef.current = false;
    setGenerating(true);
    try {
      const res = await authedFetch("/api/hunter/approach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead: {
            name: lead.name, niche: lead.niche, city: lead.city, state: lead.state,
            hasSite: lead.hasSite, instagram: lead.instagram,
            rating: lead.rating ?? null, reviews: lead.reviews ?? null,
            hasWhatsappButton: lead.hasWhatsappButton ?? null,
          },
          tone: nextTone, goal: nextGoal, sellerName: nextSeller,
          variation: variationRef.current,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (requestRef.current !== reqId) return; // trocou de tom no meio
      if (!res.ok || typeof data?.message !== "string" || !data.message.trim()) {
        setNote(typeof data?.error === "string" && data.error
          ? `${data.error} Enquanto isso, usa o modelo pronto abaixo.`
          : "A IA não respondeu agora — usa o modelo pronto abaixo, dá pra editar.");
        return;
      }
      if (!editedRef.current) setMessage(data.message);
      setSource(data.source === "ia" ? "ia" : "modelo");
      setNote(typeof data.note === "string" ? data.note : "");
    } catch {
      if (requestRef.current !== reqId) return;
      setNote("Sem conexão com a IA agora — usa o modelo pronto abaixo, dá pra editar.");
    } finally {
      if (requestRef.current === reqId) setGenerating(false);
    }
  }, [lead]);

  // Ao abrir: lembra o nome de quem vende e já gera a primeira versão.
  useEffect(() => {
    let saved = "";
    try { saved = window.localStorage.getItem(SELLER_KEY) ?? ""; } catch { /* sem storage */ }
    if (saved) setSellerName(saved);
    void generate("direto", "primeira", saved, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickTone(next: ApproachTone) {
    setTone(next);
    void generate(next, goal, sellerName, false);
  }
  function pickGoal(next: ApproachGoal) {
    setGoal(next);
    void generate(tone, next, sellerName, false);
  }
  function saveSeller(value: string) {
    setSellerName(value);
    try { window.localStorage.setItem(SELLER_KEY, value.trim()); } catch { /* sem storage */ }
  }

  async function copy() {
    const text = message.trim();
    if (!text) return;
    try { await navigator.clipboard.writeText(text); }
    catch {
      const textarea = document.createElement("textarea");
      textarea.value = text; textarea.style.position = "fixed"; textarea.style.opacity = "0";
      document.body.appendChild(textarea); textarea.select(); document.execCommand("copy"); textarea.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
    notify("Abordagem copiada — cola lá no WhatsApp. 💬");
  }

  return (
    <Modal title={`💬 Abordar ${lead.name}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {place && <span className="badge badge-gray max-w-full whitespace-normal text-left">{place}</span>}
          <span className={`badge ${lead.hasSite ? "badge-gray" : "badge-green"}`}>{lead.hasSite ? "Com site" : "Sem site encontrado"}</span>
          {wa
            ? <span className="badge badge-green">WhatsApp válido</span>
            : <span className="badge badge-amber">Sem WhatsApp válido — copia e cola onde tiver o número</span>}
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Tom da mensagem</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tom da mensagem">
            {APPROACH_TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chip min-h-[44px] px-3.5 font-bold"
                aria-pressed={tone === t.id}
                title={t.hint}
                onClick={() => pickTone(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Objetivo</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Objetivo da abordagem">
            {APPROACH_GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                className="chip min-h-[44px] px-3.5 font-bold"
                aria-pressed={goal === g.id}
                title={g.hint}
                onClick={() => pickGoal(g.id)}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Seu nome (opcional)</span>
          <input
            value={sellerName}
            onChange={(e) => saveSeller(e.target.value)}
            onBlur={() => void generate(tone, goal, sellerName, false)}
            placeholder="Ex.: Nicolas — a IA se apresenta com ele"
            maxLength={60}
            className="min-h-[48px] w-full"
          />
        </label>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Mensagem pronta</p>
            <span className={`badge ${source === "ia" ? "badge-green" : "badge-gray"}`}>
              {generating ? "✨ IA escrevendo…" : source === "ia" ? "✨ Escrita pela IA" : "Modelo pronto"}
            </span>
          </div>
          <textarea
            value={message}
            onChange={(e) => { editedRef.current = true; setMessage(e.target.value); }}
            rows={6}
            maxLength={1200}
            aria-label="Mensagem de abordagem (editável)"
            className="w-full resize-y leading-relaxed"
          />
          <p className="hint mt-1.5">
            {note || "Confere antes de enviar: a mensagem usa só os dados reais da empresa. Dá pra editar o texto aqui mesmo."}
          </p>
        </div>

        <div className="space-y-2">
          {wa ? (
            <a
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#2ee06f] to-[#0e9f6e] px-5 text-[16px] font-extrabold text-white shadow-[0_14px_30px_-12px_rgba(37,211,102,.9)] transition hover:brightness-110 active:scale-[.98]"
              href={`https://wa.me/${wa}?text=${encodeURIComponent(message.trim())}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Mandar abordagem para o WhatsApp de ${lead.name}`}
            >
              💬 Mandar para o WhatsApp
            </a>
          ) : (
            <button type="button" disabled title="Sem WhatsApp válido na fonte" className="flex min-h-[56px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.04] px-5 text-[15px] font-extrabold text-zinc-400 opacity-60">
              💬 Mandar para o WhatsApp
            </button>
          )}
          <p className="hint text-center">Só abre o WhatsApp com a mensagem pronta — quem clica em enviar é tu.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="btn min-h-[52px] flex-1 px-5"
              onClick={() => void copy()}
              disabled={!message.trim()}
            >
              {copied ? "✓ Copiado!" : "📋 Copiar mensagem"}
            </button>
            <button
              type="button"
              className="btn-ghost min-h-[52px] px-5"
              onClick={() => void generate(tone, goal, sellerName, true)}
              disabled={generating}
            >
              {generating ? "Gerando…" : "↻ Outra versão"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

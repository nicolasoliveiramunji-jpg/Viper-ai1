"use client";
import { useEffect, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import { authedFetch } from "../../lib/authed-fetch";
import { listLeads, type LeadRec } from "../../lib/data";

const STATUS: Record<string, string> = {
  aguardando_autorizacao: "⏳ Aguardando autorização", aguardando_envio: "🕐 Aguardando envio",
  enviada: "✅ Enviada", respondida: "💬 Respondida", falhou: "❌ Falhou", cancelada: "🚫 Cancelada",
};

export default function Mensagger() {
  const [data, setData] = useState<any>(null);
  const [leads, setLeads] = useState<LeadRec[]>([]);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", segment: "", interval: 15, template: "",
    message: "Oi, {empresa}! Vi que vocês não têm uma página de apresentação ou um site. Posso montar uma prévia sem compromisso pra vocês verem?" });

  async function load() {
    try { const r = await authedFetch("/api/mensagger"); setData(await r.json()); } catch { setData({ error: "Sem conexão." }); }
  }
  useEffect(() => { load(); listLeads().then(setLeads).catch(() => {}); }, []);

  async function act(body: any, okText?: string) {
    setMsg("…");
    const r = await authedFetch("/api/mensagger", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setMsg(j.error || okText || (j.note ? j.note : "Pronto ✅"));
    await load(); return j;
  }

  const stats = data?.stats || {};
  const wa = data?.whatsapp;
  const contactByPhone = new Map((data?.contacts || []).map((c: any) => [String(c.phone).replace(/\D/g, ""), c]));

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Prospecção · WhatsApp oficial" title="Mensagger"
        description="Campanhas e mensagens pelo WhatsApp Business oficial — só pra contato que autorizou (opt-in). Quem pedir pra parar é bloqueado na hora." />
      {msg && <div className="card p-3 text-sm">{msg}</div>}
      {data?.setup && <div className="card p-4 text-sm border border-amber-400/40">⚠️ {data.setup}</div>}
      {data?.error && <div className="card p-4 text-sm">{data.error}</div>}

      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 stagger">
        {[["Contatos", stats.contatos ?? 0], ["Autorizados", stats.autorizados ?? 0], ["Enviadas", stats.enviadas ?? 0],
          ["Respondidas", stats.respondidas ?? 0], ["Na fila", stats.aguardando ?? 0], ["Campanhas ativas", stats.campanhasAtivas ?? 0]
        ].map(([l, v]) => <div key={l as string} className="card p-4"><div className="text-2xl font-black">{v as number}</div><div className="text-xs text-zinc-400">{l as string}</div></div>)}
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-bold">🔌 Conexão WhatsApp oficial</h2>
        <p className="text-sm text-zinc-400">{wa?.configured
          ? `Configurado no servidor (${wa.mode === "test" ? "número de teste" : "produção"})${wa.template ? ` · template: ${wa.template}` : ""}.`
          : `Não configurado ainda. Falta nas variáveis da Vercel: ${(wa?.missing || []).join(", ") || "—"}. Nada é simulado.`}</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost min-h-[44px] px-4 text-sm" onClick={async () => { const j = await act({ action: "test" }); setMsg(j.ok ? `✅ Conectado: ${j.display_phone_number || ""} ${j.verified_name || ""}` : `❌ ${j.error || "não conectou"}`); }}>Testar conexão</button>
          <button className="btn min-h-[44px] px-4 text-sm" onClick={() => act({ action: "process" }, "Envio processado ✅")}>▶ Processar próximo da fila</button>
        </div>
        <p className="text-xs text-zinc-500">Webhook pra Meta: <code>/api/mensagger/webhook</code> · Fora da janela de 24h só sai template aprovado.</p>
      </section>

      <section className="card p-5 space-y-3">
        <h2 className="font-bold">📣 Nova campanha</h2>
        <div className="grid md:grid-cols-2 gap-3">
          <input placeholder="Nome da campanha" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Segmento/nicho (opcional)" value={form.segment} onChange={e => setForm({ ...form, segment: e.target.value })} />
          <label className="text-sm text-zinc-400">Intervalo entre envios (min)
            <input type="number" min={1} value={form.interval} onChange={e => setForm({ ...form, interval: Number(e.target.value) })} /></label>
          <input placeholder="Template aprovado (opcional)" value={form.template} onChange={e => setForm({ ...form, template: e.target.value })} />
        </div>
        <textarea rows={3} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
        <p className="text-xs text-zinc-500">Variáveis: {"{empresa}"} {"{cidade}"} {"{categoria}"} · Contato sem autorização entra na fila como “aguardando autorização” e NÃO recebe.</p>
        <button className="btn min-h-[44px] px-5 text-sm" onClick={() => act({ action: "campaign", name: form.name, segment: form.segment, message: form.message, interval_minutes: form.interval, template_name: form.template || null }, "Campanha criada ✅")}>Criar campanha</button>
        {(data?.campaigns || []).map((c: any) => (
          <div key={c.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-sm">
            <b>{c.name}</b><span className="text-zinc-400">{c.status} · a cada {c.interval_minutes} min{c.segment ? ` · ${c.segment}` : ""}</span>
            <span className="flex-1" />
            {c.status === "ativa" && <button className="btn-ghost px-3 py-2 text-xs" onClick={() => act({ action: "campaign_status", id: c.id, status: "pausada" })}>Pausar</button>}
            {c.status === "pausada" && <button className="btn-ghost px-3 py-2 text-xs" onClick={() => act({ action: "campaign_status", id: c.id, status: "ativa" })}>Retomar</button>}
            {c.status !== "cancelada" && <button className="btn-ghost px-3 py-2 text-xs" onClick={() => act({ action: "campaign_status", id: c.id, status: "cancelada" })}>Cancelar</button>}
          </div>))}
      </section>

      <section className="card p-5 space-y-2">
        <h2 className="font-bold">👥 Contatos dos teus leads</h2>
        <p className="text-xs text-zinc-500">Marca “autorizou” só quem realmente aceitou receber mensagem. Sem isso, o Mensagger não envia.</p>
        {leads.filter(l => l.whatsapp || l.phone).slice(0, 60).map(l => {
          const phone = String(l.whatsapp || l.phone).replace(/\D/g, "");
          const c: any = contactByPhone.get(phone) || contactByPhone.get(phone.replace(/^55/, "")) || Array.from(contactByPhone.values()).find((x: any) => String(x.phone).endsWith(phone.slice(-11)));
          const authorized = Boolean(c?.opt_in && !c?.opt_out_at);
          return (
            <div key={l.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2.5 text-sm">
              <div className="min-w-0 flex-1"><b className="block truncate">{l.name}</b>
                <span className="text-xs text-zinc-500">{[l.niche, l.city].filter(Boolean).join(" · ")}{c?.opt_out_at ? " · 🚫 pediu pra parar" : ""}</span></div>
              <button className={`${authorized ? "btn" : "btn-ghost"} px-3 py-2 text-xs min-h-[40px]`}
                onClick={() => act({ action: "contact", lead_id: l.id, name: l.name, phone, niche: l.niche, city: l.city, opt_in: !authorized })}>
                {authorized ? "✅ Autorizou" : "Marcar que autorizou"}</button>
            </div>);
        })}
        {!leads.length && <p className="text-sm text-zinc-400">Nenhum lead salvo ainda — busca no Hunter/Online e salva os leads primeiro.</p>}
      </section>

      <section className="card p-5 space-y-2">
        <h2 className="font-bold">🧾 Fila de mensagens</h2>
        {(data?.queue || []).slice(0, 40).map((q: any) => (
          <div key={q.id} className="flex flex-wrap gap-2 border-t border-white/5 pt-2 text-sm">
            <b>{q.mensagger_contacts?.name || "Contato"}</b>
            <span className="text-zinc-400">{q.mensagger_campaigns?.name}</span>
            <span>{STATUS[q.status] || q.status}</span>
            {q.error && <span className="text-red-300 text-xs">{q.error}</span>}
          </div>))}
        {!(data?.queue || []).length && <p className="text-sm text-zinc-400">Fila vazia.</p>}
      </section>
    </div>
  );
}

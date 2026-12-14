"use client";
// Teste grátis SEM cadastro: gera 1 prévia de site pra pessoa ver como é.
import Link from "next/link";
import { useState } from "react";
import { NICHE_GROUPS } from "../../lib/niches";

export default function TestePage() {
  const [name, setName] = useState("");
  const [niche, setNiche] = useState("Barbearia");
  const [city, setCity] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [loading, setLoading] = useState(false);
  const [html, setHtml] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function generate() {
    if (!name.trim()) { setError("Coloca o nome da empresa pra gerar."); return; }
    setLoading(true); setError(""); setNote("");
    try {
      const r = await fetch("/api/teste/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, niche, city, whatsapp }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || "Não deu pra gerar agora. Tenta de novo.");
      setHtml(d.html); setNote(d.note || "");
    } catch (e: any) { setError(e?.message || "Erro ao gerar."); }
    finally { setLoading(false); }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" className="text-sm text-cyan-300">← Voltar</Link>
        <div className="text-sm text-zinc-400">Já tem conta? <Link href="/login" className="font-bold text-cyan-300">Entrar</Link></div>
      </div>
      <div>
        <p className="eyebrow">🎁 Teste grátis · sem cadastro</p>
        <h1 className="mt-1 text-3xl font-black text-white">Crie um site e veja como fica</h1>
        <p className="mt-2 text-zinc-300">Preenche rapidinho e a AURORA monta a prévia na hora. Sem cartão, sem cadastrar.</p>
      </div>
      <div className="card space-y-4 p-5">
        <label className="block"><span className="text-sm font-bold text-white">Nome da empresa</span>
          <input className="input mt-1 w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Barbearia do Zé" maxLength={120} /></label>
        <label className="block"><span className="text-sm font-bold text-white">Tipo de empresa</span>
          <select className="input mt-1 w-full" value={niche} onChange={(e) => setNiche(e.target.value)}>
            {NICHE_GROUPS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.niches.map((n) => <option key={n} value={n}>{n}</option>)}
              </optgroup>
            ))}
          </select></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-sm font-bold text-white">Cidade</span>
            <input className="input mt-1 w-full" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ex.: Fortaleza/CE" maxLength={80} /></label>
          <label className="block"><span className="text-sm font-bold text-white">WhatsApp (opcional)</span>
            <input className="input mt-1 w-full" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(85) 99999-9999" inputMode="tel" maxLength={20} /></label>
        </div>
        {error && <p className="rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-200">{error}</p>}
        <button className="btn btn-shine min-h-[56px] w-full text-base" onClick={generate} disabled={loading}>
          {loading ? "✨ A IA tá criando seu site…" : "✨ Criar meu site grátis"}
        </button>
        <p className="text-center text-xs text-zinc-500">Prévia de demonstração — publicar e baixar é pra quem tem conta.</p>
      </div>
      {html && (
        <div className="space-y-4">
          {note && <p className="rounded-xl bg-amber-500/15 px-4 py-3 text-sm text-amber-200">{note}</p>}
          <div className="overflow-hidden rounded-3xl border border-cyan-400/30">
            <iframe title="Prévia do site" srcDoc={html} sandbox="" className="h-[70vh] w-full bg-white" />
          </div>
          <div className="card space-y-3 p-5 text-center">
            <h2 className="text-xl font-black text-white">Sua prévia está pronta</h2>
            <p className="text-zinc-300">Cadastra grátis pra publicar esse site, buscar empresas sem site e vender.</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link href="/cadastro" className="btn btn-shine inline-flex min-h-[52px] items-center justify-center px-8">Se cadastrar grátis</Link>
              <Link href="/login" className="inline-flex min-h-[52px] items-center justify-center rounded-full border border-cyan-400/40 px-8 font-bold text-cyan-200">Entrar</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
import { useState } from "react";
const STEPS = ["Empresa", "Modelo", "Texto", "Publicar"];
const THEMES: Record<string, { bg: string; fg: string; ac: string }> = {
  "Escuro verde": { bg: "#060907", fg: "#e8f1ec", ac: "#2bf09a" },
  "Claro limpo": { bg: "#f6f7f5", fg: "#14201a", ac: "#0e9f62" },
  "Escuro dourado": { bg: "#0b0906", fg: "#f3ead9", ac: "#d8a94b" },
};
export default function Studio() {
  const [step, setStep] = useState(1); const [name, setName] = useState(""); const [niche, setNiche] = useState("Barbearia");
  const [theme, setTheme] = useState("Escuro verde"); const [copy, setCopy] = useState(""); const [copied, setCopied] = useState(false);
  const th = THEMES[theme];
  const proposal = `Olá! Sou da Viper AI. Vi que ${name || "[empresa]"} ainda não tem um site profissional. Posso criar um site completo para vocês. Quer ver uma prévia gratuita?`;
  return (
    <div className="space-y-5"><div><h1>Studio</h1><p className="text-sm text-zinc-400 mt-2">Crie o site da empresa em 4 etapas e veja a prévia ao vivo.</p></div>
      <ol className="flex gap-2 flex-wrap">{STEPS.map((s, i) => <li key={s}><button onClick={() => setStep(i + 1)} aria-current={step === i + 1} className={`chip ${step === i + 1 ? "!bg-emerald-500/15 !border-emerald-400 !text-emerald-300" : ""}`}>{i + 1}. {s}</button></li>)}</ol>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          {step === 1 && <><label>Nome da empresa<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Barbearia Corte Fino" /></label><label>Nicho<input value={niche} onChange={e => setNiche(e.target.value)} /></label></>}
          {step === 2 && <div className="space-y-2">{Object.keys(THEMES).map(k => <button key={k} onClick={() => setTheme(k)} className={`w-full text-left rounded-xl border px-4 py-3 flex items-center gap-3 ${theme === k ? "border-emerald-400 bg-emerald-500/10" : "border-white/10"}`}><span className="w-5 h-5 rounded-full" style={{ background: THEMES[k].ac }} />{k}</button>)}</div>}
          {step === 3 && <label>Texto principal<textarea rows={5} value={copy} onChange={e => setCopy(e.target.value)} placeholder="Escreva o texto do site..." /></label>}
          {step === 4 && <p className="leading-relaxed">Site pronto para publicar (demonstração). A publicação real depende da hospedagem configurada (veja o README). Nada é publicado sem você confirmar.</p>}
          <div className="flex gap-2 pt-2"><button className="btn-ghost" onClick={() => setStep(Math.max(1, step - 1))}>Voltar</button><button className="btn" onClick={() => setStep(Math.min(4, step + 1))}>{step === 4 ? "Concluir" : "Avançar"}</button></div>
        </div>
        <div className="card p-3"><div className="rounded-xl overflow-hidden border border-white/10" style={{ background: th.bg, color: th.fg }}>
          <div className="flex justify-between items-center px-5 py-3 text-sm border-b" style={{ borderColor: th.fg + "22" }}><b>{name || "Sua empresa"}</b><span style={{ color: th.ac }}>Contato</span></div>
          <div className="px-6 py-10"><div className="text-xs opacity-60">{niche}</div><h2 className="text-2xl font-bold mt-1 leading-tight">{name || "Sua empresa"}</h2><p className="text-sm opacity-80 mt-3 max-w-xs">{copy || "Seu site profissional, criado com IA."}</p><span className="inline-block mt-5 rounded-lg px-4 py-2 text-sm font-bold" style={{ background: th.ac, color: th.bg }}>Chamar no WhatsApp</span></div>
        </div></div>
      </div>
      <div className="card p-5 space-y-3"><h2 className="font-bold">Mensagem de proposta</h2><p className="text-sm rounded-xl bg-black/40 border border-white/5 p-3 leading-relaxed">{proposal}</p><button className="btn" onClick={() => { navigator.clipboard?.writeText(proposal); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>{copied ? "Copiado" : "Copiar texto"}</button></div>
    </div>
  );
}

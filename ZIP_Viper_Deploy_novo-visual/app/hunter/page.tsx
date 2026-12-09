"use client";
import { useMemo, useState } from "react";
import Radar from "../../components/Radar";
import { NICHE_GROUPS } from "../../lib/niches";
import { demoBusinesses, leadScore } from "../../lib/score";
import { load, save } from "../../lib/store";
const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const FILTERS = [["nosite", "Sem site"], ["nowpp", "Sem botão de WhatsApp"], ["insta", "Com Instagram"]] as const;
export default function Hunter() {
  const [niche, setNiche] = useState("Barbearia");
  const [country, setCountry] = useState("Brasil"); const [state, setState] = useState("CE");
  const [city, setCity] = useState("Não sei"); const [district, setDistrict] = useState("Não sei");
  const [radius, setRadius] = useState("15 km");
  const [results, setResults] = useState<ReturnType<typeof demoBusinesses>>([]);
  const [searched, setSearched] = useState(false);
  const [filters, setFilters] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [toast, setToast] = useState("");
  function search() {
    const r = demoBusinesses(niche, city === "Não sei" ? state : city);
    setResults(r); setSearched(true); setFilters([]);
    save("viper_found", load<number>("viper_found", 0) + r.length);
  }
  function saveLead(r: ReturnType<typeof demoBusinesses>[number], score: number) {
    const leads = load<any[]>("viper_leads", []);
    if (!leads.find(l => l.name === r.name)) { leads.push({ name: r.name, niche, city, stage: "Novo lead", score }); save("viper_leads", leads); }
    setSaved(s => [...s, r.name]); setToast("Lead salvo: " + r.name); setTimeout(() => setToast(""), 2200);
  }
  const rows = useMemo(() => results.map(r => ({ r, s: leadScore(r) })).filter(({ r }) =>
    (!filters.includes("nosite") || !r.hasSite) && (!filters.includes("nowpp") || !r.hasWhatsappButton) && (!filters.includes("insta") || !!r.instagram)
  ).sort((a, b) => b.s.score - a.s.score), [results, filters]);
  const sel = (v: string, set: (x: string) => void, opts: string[]) => <select value={v} onChange={e => set(e.target.value)}>{opts.map(o => <option key={o}>{o}</option>)}</select>;
  return (
    <div className="space-y-5">
      <div><h1>Hunter</h1><p className="text-sm text-zinc-400 mt-2 max-w-2xl">Busque empresas por nicho e região. Os resultados são de <b className="text-zinc-200">demonstração local</b>; para empresas reais, conecte a Google Places API (veja o README).</p></div>
      <div className="grid lg:grid-cols-[1fr_auto] gap-4">
        <div className="card p-5">
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            <label>Nicho<select value={niche} onChange={e => setNiche(e.target.value)}>{NICHE_GROUPS.map(g => (<optgroup key={g.group} label={g.group}>{g.niches.map(n => <option key={n}>{n}</option>)}</optgroup>))}</select></label>
            <label>País{sel(country, setCountry, ["Brasil", "Portugal", "Estados Unidos", "Não sei"])}</label>
            <label>Estado{sel(state, setState, [...UFS, "Não sei"])}</label>
            <label>Cidade{sel(city, setCity, ["Fortaleza", "São Paulo", "Rio de Janeiro", "Não sei"])}</label>
            <label>Bairro{sel(district, setDistrict, ["Centro", "Aldeota", "Meireles", "Não sei"])}</label>
            <label>Raio{sel(radius, setRadius, ["5 km", "15 km", "30 km", "50 km"])}</label>
          </div>
          <button className="btn mt-5 w-full sm:w-auto" onClick={search}>Buscar empresas</button>
        </div>
        <div className="card p-3 grid place-items-center mx-auto lg:mx-0 w-full max-w-[280px]"><Radar size={250} blips={rows.map(({ r, s }) => ({ id: r.id, score: s.score }))} /></div>
      </div>
      {searched && (<>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-zinc-400 mr-2">{rows.length} de {results.length} empresas (demonstração) · {niche} em {city === "Não sei" ? state : city}, raio {radius}</p>
          {FILTERS.map(([k, l]) => <button key={k} className="chip" aria-pressed={filters.includes(k)} onClick={() => setFilters(f => f.includes(k) ? f.filter(x => x !== k) : [...f, k])}>{l}</button>)}
        </div>
        {rows.length === 0 && <div className="card p-6 text-zinc-400">Nenhuma empresa bate com esses filtros. Tire um filtro para ver mais.</div>}
        <div className="space-y-3">{rows.map(({ r, s }, i) => (
          <div key={r.id} className="card p-4 flex flex-col sm:flex-row gap-4 sm:items-center animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
            <div className={`mono w-16 h-16 rounded-full grid place-items-center text-xl font-bold shrink-0 ${s.score >= 80 ? "text-emerald-400 shadow-[0_0_0_2px_#2bf09a,0_0_24px_rgba(43,240,154,.4)]" : s.score >= 60 ? "text-amber-300 shadow-[0_0_0_2px_#ffc24d]" : "text-zinc-400 shadow-[0_0_0_2px_#3a4640]"}`}>{s.score}</div>
            <div className="flex-1 min-w-0 w-full sm:w-auto">
              <div className="font-bold">{r.name} <span className="text-xs font-normal text-zinc-400 ml-1">{s.label}</span></div>
              <div className="text-sm text-zinc-400 mt-0.5 break-words">{r.niche} · {r.city} · ★ {r.rating.toFixed(1)} ({r.reviews} avaliações)</div>
              <div className="text-sm text-zinc-400 break-words">{r.phone} · {r.instagram ?? "sem Instagram"} · <span className={r.hasSite ? "" : "text-emerald-300"}>{r.hasSite ? "Com site" : "Sem site"}</span></div>
              <div className="text-xs text-zinc-500 mt-1">{s.reasons.join(" · ")}</div>
            </div>
            <button className={`${saved.includes(r.name) ? "btn-ghost" : "btn"} w-full sm:w-auto shrink-0`} disabled={saved.includes(r.name)} onClick={() => saveLead(r, s.score)}>{saved.includes(r.name) ? "Lead salvo" : "Salvar lead"}</button>
          </div>))}
        </div>
      </>)}
      {toast && <div role="status" className="fixed bottom-24 md:bottom-6 right-4 card glow px-4 py-3 text-sm text-emerald-300 z-30 animate-rise">{toast}</div>}
    </div>
  );
}

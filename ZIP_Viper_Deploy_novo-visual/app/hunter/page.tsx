"use client";
import { useMemo, useState } from "react";
import Radar from "../../components/Radar";
import ScoreRing from "../../components/ui/ScoreRing";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { NICHE_GROUPS } from "../../lib/niches";
import { demoBusinesses, leadScore, waDigits, type Lead } from "../../lib/score";
import { recordSearch, saveLead } from "../../lib/data";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const POPULAR_NICHES = ["Barbearia", "Restaurante", "Dentista", "Mecânica", "Academia", "Salão de beleza", "Pizzaria", "Clínica médica"];
const CITY_HINTS = ["Fortaleza", "São Paulo", "Rio de Janeiro", "Belo Horizonte", "Salvador", "Recife", "Curitiba", "Porto Alegre", "Brasília", "Goiânia"];
const FILTERS = [["nosite", "Sem site"], ["nowpp", "Sem botão de WhatsApp"], ["insta", "Com Instagram"], ["top", "Nota 4,5 ou mais"]] as const;
const SORTS = [["score", "Maior Lead Score"], ["reviews", "Mais avaliações"], ["rating", "Melhor nota"], ["name", "Nome (A–Z)"]] as const;

export default function Hunter() {
  const [niche, setNiche] = useState("Barbearia");
  const [state, setState] = useState("CE");
  const [city, setCity] = useState("");
  const [radius, setRadius] = useState("15 km");
  const [results, setResults] = useState<Lead[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [filters, setFilters] = useState<string[]>([]);
  const [minScore, setMinScore] = useState(0);
  const [sort, setSort] = useState<string>("score");
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const t = useToastState();
  const place = city.trim() || state;

  async function search() {
    setSearching(true);
    const r = demoBusinesses(niche, place, state);
    try { await recordSearch(niche, place, state, r.length); } catch (e) { t.show("A busca foi feita, mas não foi possível registrá-la na sua conta.", "error"); }
    setResults(r); setSearched(true); setFilters([]); setMinScore(0); setSaved([]); setSearching(false);
  }
  async function save(r: Lead, s: { score: number; reasons: string[] }) {
    setSaving(r.name);
    try {
      const res = await saveLead({ name: r.name, niche, city: place, state, phone: r.phone, whatsapp: r.whatsapp, instagram: r.instagram, rating: r.rating, reviews: r.reviews, hasSite: r.hasSite, score: s.score, scoreReasons: s.reasons });
      setSaved(s => [...s, r.name]);
      t.show(res === "exists" ? `${r.name} já estava nos seus leads.` : `Lead salvo: ${r.name}`, res === "exists" ? "info" : "success");
    } catch (e) { t.show("Não foi possível salvar o lead. Tente de novo.", "error"); }
    finally { setSaving(null); }
  }
  const toggle = (k: string) => setFilters(f => f.includes(k) ? f.filter(x => x !== k) : [...f, k]);

  const scored = useMemo(() => results.map(r => ({ r, s: leadScore(r) })), [results]);
  const rows = useMemo(() => scored.filter(({ r, s }) =>
    (!filters.includes("nosite") || !r.hasSite) && (!filters.includes("nowpp") || !r.hasWhatsappButton) &&
    (!filters.includes("insta") || !!r.instagram) && (!filters.includes("top") || r.rating >= 4.5) && s.score >= minScore
  ).sort((a, b) => sort === "reviews" ? b.r.reviews - a.r.reviews : sort === "rating" ? b.r.rating - a.r.rating : sort === "name" ? a.r.name.localeCompare(b.r.name, "pt-BR") : b.s.score - a.s.score), [scored, filters, minScore, sort]);
  const hot = scored.filter(x => x.s.score >= 80).length, good = scored.filter(x => x.s.score >= 60 && x.s.score < 80).length;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="VIPER Hunter · Prospecção" title="Hunter" description={<>Encontre empresas por nicho e região e ordene pelas que mais valem o contato. Os resultados são de <b className="text-zinc-200">demonstração</b>: para empresas reais, conecte a Google Places API (veja o README).</>} />

      <div className="grid lg:grid-cols-[1fr_auto] gap-4">
        <section className="card card-premium p-5 fade-up" aria-label="Filtros da busca">
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            <label className="sm:col-span-2 md:col-span-1">Nicho
              <select value={niche} onChange={e => setNiche(e.target.value)}>{NICHE_GROUPS.map(g => (<optgroup key={g.group} label={g.group}>{g.niches.map(n => <option key={n}>{n}</option>)}</optgroup>))}</select>
            </label>
            <label>Estado<select value={state} onChange={e => setState(e.target.value)}>{UFS.map(u => <option key={u}>{u}</option>)}</select></label>
            <label>Cidade<input list="hunter-cities" value={city} onChange={e => setCity(e.target.value)} placeholder="Ex.: Fortaleza" /><datalist id="hunter-cities">{CITY_HINTS.map(c => <option key={c} value={c} />)}</datalist></label>
            <label>Raio<select value={radius} onChange={e => setRadius(e.target.value)}>{["5 km", "15 km", "30 km", "50 km"].map(o => <option key={o}>{o}</option>)}</select></label>
          </div>
          <button className="btn btn-shine anim-glow mt-5 w-full sm:w-auto" onClick={search} disabled={searching}>{searching ? "Buscando…" : "Buscar empresas"}</button>
          <div className="flex flex-wrap items-center gap-1.5 mt-4">
            <span className="text-xs text-zinc-500 mr-1">Populares:</span>
            {POPULAR_NICHES.map(n => (
              <button key={n} type="button" className="chip" aria-pressed={niche === n} onClick={() => setNiche(n)}>{n}</button>
            ))}
          </div>
          <p className="hint mt-3">{results.length ? `${niche} em ${place}, raio de ${radius}.` : "Escolha o nicho e a região e toque em Buscar."}</p>
        </section>
        <div className="card p-3 grid place-items-center mx-auto lg:mx-0 w-full max-w-[280px] fade-up-1"><Radar size={250} blips={rows.map(({ r, s }) => ({ id: r.id, score: s.score }))} /></div>
      </div>

      {searching && (
        <div className="space-y-3" role="status" aria-label="Buscando empresas">
          {[0, 1, 2].map(i => (
            <div key={i} className="card p-4 sm:p-5 space-y-3">
              <div className="flex gap-4">
                <div className="skeleton h-[72px] w-[72px] rounded-full shrink-0" />
                <div className="flex-1 space-y-2 pt-1"><div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-4 w-1/3" /></div>
              </div>
              <div className="skeleton h-9 w-full" />
            </div>
          ))}
        </div>
      )}

      {!searched ? (
        <EmptyState title="Faça a sua primeira busca" description="Os resultados aparecem aqui com Lead Score de 0 a 100, telefone e WhatsApp para o contato." />
      ) : (<>
        <section className="card p-4 space-y-3 fade-up-1" aria-label="Refinar resultados">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-300 mr-1"><b className="mono text-emerald-400">{rows.length}</b> de {results.length} empresas</span>
            {hot > 0 && <span className="badge badge-green">{hot} excelente{hot > 1 ? "s" : ""}</span>}
            {good > 0 && <span className="badge badge-amber">{good} boa{good > 1 ? "s" : ""}</span>}
            <span className="badge badge-gray">Demonstração</span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros">{FILTERS.map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={filters.includes(k)} onClick={() => toggle(k)}>{l}</button>)}</div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label>Lead Score mínimo<select value={minScore} onChange={e => setMinScore(Number(e.target.value))}><option value={0}>Todos</option><option value={40}>40 ou mais</option><option value={60}>60 ou mais</option><option value={80}>80 ou mais</option></select></label>
            <label>Ordenar por<select value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
        </section>

        {rows.length > 0 && (
          <section className="card card-premium p-5" aria-label="Top oportunidades desta busca">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="section-title">Top oportunidades desta busca</h2>
                <p className="hint mt-0.5">Os 3 maiores Lead Scores — salve e entre em contato primeiro.</p>
              </div>
              <span className="badge badge-green">Demonstração</span>
            </div>
            <div className="grid md:grid-cols-3 gap-3">
              {rows.slice(0, 3).map(({ r, s }, i) => { const isSaved = saved.includes(r.name); const wa = waDigits(r.whatsapp); return (
                <article key={r.id} className="rounded-2xl border border-white/10 bg-black/30 p-4 animate-rise hover-lift" style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="flex gap-3 items-center">
                    <ScoreRing score={s.score} size={58} />
                    <div className="min-w-0 flex-1">
                      <b className="block break-words leading-snug text-sm">{r.name}</b>
                      <span className="text-xs text-zinc-400 break-words">{r.niche} · {r.city} · ★ {r.rating.toFixed(1)}</span>
                      <span className={`badge mt-1.5 ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {wa && <a className="contact-btn contact-wpp !py-1 !px-2.5 !text-xs" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} !py-1 !px-2.5 !text-xs`} disabled={isSaved || saving === r.name} onClick={() => save(r, s)}>{isSaved ? "Lead salvo" : saving === r.name ? "Salvando…" : "Salvar lead"}</button>
                  </div>
                </article>); })}
            </div>
          </section>
        )}

        {rows.length === 0 && <EmptyState title="Nenhuma empresa com esses filtros" description="Tire um filtro ou diminua o Lead Score mínimo para ver mais." action={<button type="button" className="btn-ghost" onClick={() => { setFilters([]); setMinScore(0); }}>Limpar filtros</button>} />}
        <div className="space-y-3">{rows.map(({ r, s }, i) => {
          const wa = waDigits(r.whatsapp), isSaved = saved.includes(r.name);
          return (
            <article key={r.id} className="card p-4 sm:p-5 animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="flex gap-4">
                <ScoreRing score={s.score} size={72} />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="font-bold text-base leading-tight break-words">{r.name}</h3><span className={`badge ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span></div>
                  <p className="text-sm text-zinc-400 mt-1 break-words">{r.niche} · {r.city} · ★ {r.rating.toFixed(1)} ({r.reviews} avaliações)</p>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className={`badge ${r.hasSite ? "badge-gray" : "badge-green"}`}>{r.hasSite ? "Com site" : "Sem site"}</span>
                    {!r.hasWhatsappButton && <span className="badge badge-green">Sem botão de WhatsApp</span>}
                    <span className="badge badge-gray">{r.instagram ?? "Sem Instagram"}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-4 pt-4 border-t border-white/5">
                <div className="flex flex-wrap gap-2 flex-1">
                  {wa && <a className="contact-btn contact-wpp" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer">WhatsApp · {r.whatsapp}</a>}
                  {r.phone && <a className="contact-btn contact-tel" href={`tel:+${waDigits(r.phone)}`}>Ligar · {r.phone}</a>}
                </div>
                <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} w-full sm:w-auto shrink-0`} disabled={isSaved || saving === r.name} onClick={() => save(r, s)}>{isSaved ? "Lead salvo" : saving === r.name ? "Salvando…" : "Salvar lead"}</button>
              </div>
              <details className="mt-3 group"><summary className="text-xs text-zinc-500 cursor-pointer hover:text-emerald-300 select-none">Por que esse score?</summary><p className="text-xs text-zinc-400 mt-2 leading-relaxed">{s.reasons.join(" · ")}</p></details>
            </article>);
        })}</div>
      </>)}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

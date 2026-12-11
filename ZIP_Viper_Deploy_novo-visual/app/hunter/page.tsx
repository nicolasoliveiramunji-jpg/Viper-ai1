"use client";
import { useEffect, useMemo, useState } from "react";
import Radar from "../../components/Radar";
import ScoreRing from "../../components/ui/ScoreRing";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox } from "../../components/ui/EmptyState";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { NICHE_GROUPS } from "../../lib/niches";
import { CITIES_BY_UF } from "../../lib/groups";
import { leadScore, scoreLabel, waDigits, type Lead } from "../../lib/score";
import { listSearches, recordSearch, saveLead, type SearchRec } from "../../lib/data";

/** Resultado da busca real: Lead + score e motivos calculados no servidor. */
type HunterResult = Lead & { score: number; reasons: string[] };

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
/** Países da busca mundial (nomes em PT-BR, como o Nominatim entende). */
const COUNTRIES = ["Brasil", "Portugal", "Estados Unidos", "Canadá", "México", "Argentina", "Chile", "Colômbia", "Peru", "Uruguai", "Paraguai", "Bolívia", "Venezuela", "Equador", "Espanha", "França", "Itália", "Alemanha", "Reino Unido", "Irlanda", "Países Baixos", "Bélgica", "Suíça", "Áustria", "Polônia", "Grécia", "Turquia", "Rússia", "Ucrânia", "Suécia", "Noruega", "Dinamarca", "Finlândia", "Austrália", "Nova Zelândia", "Japão", "China", "Coreia do Sul", "Índia", "Indonésia", "Tailândia", "Vietnã", "Filipinas", "Malásia", "Singapura", "Emirados Árabes Unidos", "Arábia Saudita", "Israel", "Egito", "Marrocos", "Nigéria", "Quênia", "África do Sul", "Angola", "Moçambique"];
/** Quantos resultados aparecem de cada vez na lista (o resto vem com "Ver mais"). */
const PAGE_SIZE = 30;
const POPULAR_NICHES = ["Barbearia", "Restaurante", "Dentista", "Mecânica", "Academia", "Salão de beleza", "Pizzaria", "Clínica médica"];
const FILTERS = [["nosite", "Sem site"], ["nowpp", "Sem botão de WhatsApp"], ["insta", "Com Instagram"], ["top", "Nota 4,5 ou mais"]] as const;
const SORTS = [["score", "Maior Lead Score"], ["reviews", "Mais avaliações"], ["rating", "Melhor nota"], ["name", "Nome (A–Z)"]] as const;

/** Buscas salvas sem repetir o mesmo nicho+cidade+estado+país — fica a mais recente de cada. */
function dedupSearches(list: SearchRec[]): SearchRec[] {
  const seen = new Set<string>(); const out: SearchRec[] = [];
  for (const s of list) { const k = `${s.niche}|${s.city}|${s.state ?? ""}|${s.country ?? ""}`; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out.slice(0, 8);
}

export default function Hunter() {
  const [niche, setNiche] = useState("Barbearia");
  const [country, setCountry] = useState("Brasil");
  const [state, setState] = useState("CE");
  const [city, setCity] = useState("");
  const [radius, setRadius] = useState("15 km");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const isBrazil = country === "Brasil";
  const [results, setResults] = useState<HunterResult[]>([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [unsupportedNiche, setUnsupportedNiche] = useState(false);
  const [savedSearches, setSavedSearches] = useState<SearchRec[]>([]);
  const [filters, setFilters] = useState<string[]>([]);
  const [minScore, setMinScore] = useState(0);
  const [sort, setSort] = useState<string>("score");
  const [saved, setSaved] = useState<string[]>([]);
  const [saving, setSaving] = useState<string | null>(null);
  const [source, setSource] = useState("openstreetmap");
  const t = useToastState();
  const place = [city.trim() || state, !isBrazil && country ? country : ""].filter(Boolean).join(", ");
  // No Brasil, cidade em lista fechada (mesma lista da página Grupos,
  // lib/groups.ts): capitais + principais cidades do estado escolhido.
  // Cidade vazia = "Não sei" — a busca usa o estado inteiro (contrato
  // da rota intacto: ela recebe uma string de cidade e geocodifica
  // cidade ou estado). Uma cidade salva antes (fora da lista) continua
  // aparecendo como opção, para a busca salva não perder o valor.
  // Fora do Brasil não há lista viável de cidades: campo de texto
  // livre, geocodificado pelo Nominatim (vazio = "Não sei", busca a
  // região inteira). O mesmo vale para o estado/província.
  const cityOptions = useMemo(() => {
    const list = CITIES_BY_UF[state] ?? [];
    return city && !list.includes(city) ? [city, ...list] : list;
  }, [state, city]);

  // Buscas salvas: uma só fonte (recordSearch/listSearches em
  // lib/data.ts, chave viper_searches) — sem espelho local separado.
  useEffect(() => {
    (async () => {
      try { setSavedSearches(dedupSearches(await listSearches())); }
      catch { setSavedSearches([]); }
    })();
  }, []);

  async function search(override?: { niche: string; city: string; state: string; country?: string }) {
    const n = override?.niche ?? niche;
    const co = override ? (override.country ?? "Brasil") : country;
    const st = override?.state ?? state;
    const c = (override ? override.city : city).trim() || st;
    if (override) { setNiche(n); setCountry(co); setState(st); setCity(override.city); }
    setSearching(true); setSearchError(null); setUnsupportedNiche(false); setVisibleCount(PAGE_SIZE);
    try {
      const params = new URLSearchParams({ niche: n, city: c, state: st, country: co, radius_km: String(parseInt(radius, 10) || 15) });
      const res = await fetch(`/api/hunter/search?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSearchError(typeof data?.error === "string" && data.error ? data.error : "Não consegui buscar empresas agora. Tente de novo.");
        setUnsupportedNiche(!!data?.unsupported);
        setResults([]); setSearched(true); setSearching(false);
        return;
      }
      const r: HunterResult[] = Array.isArray(data?.results) ? data.results : [];
      setSource(typeof data?.source === "string" && data.source ? data.source : "openstreetmap");
      try { await recordSearch(n, c, st, r.length, co); } catch (e) { t.show("A busca foi feita, mas não foi possível registrá-la na sua conta.", "error"); }
      // A busca já foi registrada por recordSearch() (chave única
      // viper_searches em lib/data.ts) — relê a lista salva da mesma fonte.
      try { setSavedSearches(dedupSearches(await listSearches())); } catch {}
      setResults(r); setSearched(true); setFilters([]); setMinScore(0); setSaved([]); setSearching(false);
    } catch {
      setSearchError("Não consegui buscar empresas agora. Verifique sua conexão e tente de novo.");
      setResults([]); setSearched(true); setSearching(false);
    }
  }
  async function save(r: Lead, s: { score: number; reasons: string[] }) {
    setSaving(r.name);
    try {
      const res = await saveLead({ name: r.name, niche: r.niche, city: r.city, state: r.state, country: country || undefined, phone: r.phone, whatsapp: r.whatsapp, instagram: r.instagram, website: r.website, rating: r.rating ?? undefined, reviews: r.reviews ?? undefined, hasSite: r.hasSite, score: s.score, scoreReasons: s.reasons });
      setSaved(s => [...s, r.name]);
      t.show(res === "exists" ? `${r.name} já estava nos seus leads.` : `Lead salvo: ${r.name}`, res === "exists" ? "info" : "success");
    } catch (e) { t.show("Não foi possível salvar o lead. Tente de novo.", "error"); }
    finally { setSaving(null); }
  }
  const toggle = (k: string) => setFilters(f => f.includes(k) ? f.filter(x => x !== k) : [...f, k]);

  // O score e os motivos vêm da busca (servidor); leadScore só como
  // segurança, caso um resultado chegue sem eles.
  const scored = useMemo(() => results.map(r => ({
    r,
    s: typeof r.score === "number" && Array.isArray(r.reasons) && r.reasons.length
      ? { score: r.score, label: scoreLabel(r.score), reasons: r.reasons }
      : leadScore(r),
  })), [results]);
  const rows = useMemo(() => scored.filter(({ r, s }) =>
    (!filters.includes("nosite") || !r.hasSite) && (!filters.includes("nowpp") || r.hasWhatsappButton === false) &&
    (!filters.includes("insta") || !!r.instagram) && (!filters.includes("top") || (typeof r.rating === "number" && r.rating >= 4.5)) && s.score >= minScore
  ).sort((a, b) => sort === "reviews" ? (b.r.reviews ?? -1) - (a.r.reviews ?? -1) : sort === "rating" ? (b.r.rating ?? -1) - (a.r.rating ?? -1) : sort === "name" ? a.r.name.localeCompare(b.r.name, "pt-BR") : b.s.score - a.s.score), [scored, filters, minScore, sort]);
  const hot = scored.filter(x => x.s.score >= 80).length, good = scored.filter(x => x.s.score >= 60 && x.s.score < 80).length;

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader eyebrow="VIPER Hunter · Prospecção" title="Hunter" description={<>Empresas reais do <b className="text-zinc-200">OpenStreetMap</b> no mundo todo, ordenadas pelo Lead Score. Telefone e site só aparecem quando estão cadastrados no mapa — confirme os dados antes de ligar.</>} />

      <div className="grid lg:grid-cols-[1fr_auto] gap-4 items-start">
        <section className="card card-premium p-4 sm:p-6 fade-up" aria-label="Filtros da busca">
          <div className="flex items-start gap-3 mb-4 sm:mb-5">
            <span className="icon-chip shrink-0" aria-hidden="true">⌕</span>
            <div className="min-w-0">
              <h2 className="section-title">Buscar empresas</h2>
              <p className="hint mt-0.5">Escolha o nicho e a região — o Hunter ordena quem mais vale o contato.</p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
            <label className="sm:col-span-2 md:col-span-1"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Nicho</span>
              <select value={niche} onChange={e => setNiche(e.target.value)}>{NICHE_GROUPS.map(g => (<optgroup key={g.group} label={g.group}>{g.niches.map(n => <option key={n}>{n}</option>)}</optgroup>))}</select>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">País</span><select value={country} onChange={e => { const v = e.target.value; setCountry(v); setCity(""); setState(v === "Brasil" ? "CE" : ""); }}><option value="">Não sei</option>{COUNTRIES.map(c => <option key={c}>{c}</option>)}</select></label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Estado{isBrazil ? "" : " / província"}</span>{isBrazil ? (
              <select value={state} onChange={e => { setState(e.target.value); setCity(""); }}>{UFS.map(u => <option key={u}>{u}</option>)}</select>
            ) : (
              <input type="text" value={state} onChange={e => setState(e.target.value)} placeholder="Não sei — deixe em branco" />
            )}</label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Cidade</span>{isBrazil ? (
              <select value={city} onChange={e => setCity(e.target.value)}><option value="">Não sei (todo o estado)</option>{cityOptions.map(c => <option key={c} value={c}>{c}</option>)}</select>
            ) : (
              <input type="text" value={city} onChange={e => setCity(e.target.value)} placeholder="Digite a cidade (ou deixe em branco)" />
            )}</label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Raio</span><select value={radius} onChange={e => setRadius(e.target.value)}>{["5 km", "15 km", "30 km", "50 km", "100 km"].map(o => <option key={o}>{o}</option>)}</select></label>
          </div>
          <div className="mt-5">
            <button className="btn btn-shine anim-glow w-full sm:w-auto px-7 max-sm:!py-3.5 max-sm:text-base" onClick={() => search()} disabled={searching}>{searching ? "Buscando…" : "Buscar empresas"}</button>
          </div>
          <div className="divider my-4" aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mr-1">Populares:</span>
            {POPULAR_NICHES.map(n => (
              <button key={n} type="button" className="chip max-sm:!px-3.5 max-sm:!py-2" aria-pressed={niche === n} onClick={() => setNiche(n)}>{n}</button>
            ))}
          </div>
          <p className="hint mt-4">{results.length ? `${niche} em ${place}, raio de ${radius}.` : "Escolha o nicho e a região e toque em Buscar."}</p>
        </section>
        <div className="card p-4 sm:p-5 w-full sm:max-w-[300px] mx-auto lg:mx-0 fade-up-1" aria-label="Radar de empresas">
          <div className="flex items-start gap-3 mb-2">
            <span className="icon-chip shrink-0" aria-hidden="true">◎</span>
            <div className="min-w-0">
              <h2 className="section-title">Radar</h2>
              <p className="hint mt-0.5">Cada ponto é uma empresa da busca atual.</p>
            </div>
          </div>
          <div className="grid place-items-center">
            <Radar size={250} blips={rows.map(({ r, s }) => ({ id: r.id, score: s.score }))} />
          </div>
          <p className="hint text-center mt-1">{rows.length ? `${rows.length} ${rows.length === 1 ? "empresa" : "empresas"} no radar` : "Faça uma busca para ver os pontos."}</p>
        </div>
      </div>

      {savedSearches.length > 0 && (
        <section className="card p-4 sm:p-5 fade-up-1" aria-label="Buscas salvas">
          <div className="mb-3">
            <h2 className="section-title">Buscas salvas</h2>
            <p className="hint mt-0.5">Toque numa busca para rodar de novo com os mesmos filtros.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {savedSearches.map(s => (
              <button key={s.id} type="button" className="chip max-sm:!px-3.5 max-sm:!py-2 max-w-full break-words text-left" disabled={searching} onClick={() => search({ niche: s.niche, city: s.city, state: s.state ?? "", country: s.country })}>
                {s.niche} · {[s.city || s.state, s.country && s.country !== "Brasil" ? s.country : ""].filter(Boolean).join(", ")}{s.count ? ` (${s.count})` : ""}
              </button>
            ))}
          </div>
        </section>
      )}

      {searching && (
        <div className="space-y-3 fade-up" role="status" aria-label="Buscando empresas">
          <div className="flex items-center gap-2 px-1">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <span className="text-sm text-zinc-400">Buscando empresas em {place}…</span>
          </div>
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
        <div className="fade-up-1">
          <EmptyState title="Faça a sua primeira busca" description="Os resultados aparecem aqui com Lead Score de 0 a 100, telefone e WhatsApp para o contato." />
        </div>
      ) : searchError ? (
        <div className="fade-up-1">
          <ErrorBox message={searchError} onRetry={() => search()} />
          {unsupportedNiche && <p className="hint text-center mt-3">Esse nicho ainda não tem cobertura no mapa — escolha outro nicho na lista acima.</p>}
        </div>
      ) : (<>
        <section className="card p-4 sm:p-5 fade-up-1" aria-label="Refinar resultados">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-zinc-300 mr-1"><b className="mono text-emerald-400">{rows.length}</b> de {results.length} empresas</span>
            {hot > 0 && <span className="badge badge-green">{hot} excelente{hot > 1 ? "s" : ""}</span>}
            {good > 0 && <span className="badge badge-amber">{good} boa{good > 1 ? "s" : ""}</span>}
            <span className="badge badge-gray">Fonte: {source === "foursquare" ? "Foursquare" : "OpenStreetMap"}</span>
          </div>
          <p className="hint mt-2">{source === "foursquare" ? "Empresas reais do Foursquare. Telefone e site só aparecem quando estão cadastrados." : "Empresas reais do mapa — © OpenStreetMap contributors. Telefone e site só aparecem quando estão cadastrados."}</p>
          <div className="divider my-4" aria-hidden="true" />
          <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">Filtros rápidos</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros">{FILTERS.map(([k, l]) => <button key={k} type="button" className="chip max-sm:!px-3.5 max-sm:!py-2" aria-pressed={filters.includes(k)} onClick={() => toggle(k)}>{l}</button>)}</div>
          <div className="divider my-4" aria-hidden="true" />
          <div className="grid sm:grid-cols-2 gap-4">
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Lead Score mínimo</span><select value={minScore} onChange={e => setMinScore(Number(e.target.value))}><option value={0}>Todos</option><option value={40}>40 ou mais</option><option value={60}>60 ou mais</option><option value={80}>80 ou mais</option></select></label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Ordenar por</span><select value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          </div>
        </section>

        {rows.length > 0 && (
          <section className="card card-premium p-4 sm:p-6" aria-label="Top oportunidades desta busca">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3 sm:mb-4">
              <div>
                <h2 className="section-title">Top oportunidades desta busca</h2>
                <p className="hint mt-0.5">Os 3 maiores Lead Scores — salve e entre em contato primeiro.</p>
              </div>
              <span className="badge badge-gray shrink-0">Fonte: {source === "foursquare" ? "Foursquare" : "OpenStreetMap"}</span>
            </div>
            <div className="grid md:grid-cols-3 gap-3">
              {rows.slice(0, 3).map(({ r, s }, i) => { const isSaved = saved.includes(r.name); const wa = waDigits(r.whatsapp); return (
                <article key={r.id} className={`rounded-2xl border p-4 animate-rise hover-lift ${i === 0 ? "border-emerald-400/40 bg-emerald-400/[0.05] shadow-[0_0_28px_-12px_rgba(43,240,154,.5)]" : "border-white/10 bg-black/30"}`} style={{ animationDelay: `${i * 60}ms` }}>
                  <div className="flex gap-3 items-start">
                    <ScoreRing score={s.score} size={58} />
                    <div className="min-w-0 flex-1">
                      <b className="block break-words leading-snug text-[15px] text-white">{r.name}</b>
                      <span className="block text-[13px] text-zinc-400 break-words mt-1">{r.niche} · {r.city}{typeof r.rating === "number" ? ` · ★ ${r.rating.toFixed(1)}` : ""}</span>
                      <span className={`badge mt-2 ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span>
                    </div>
                    <span className="mono text-xs font-bold text-emerald-300 shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5" aria-label={`Posição ${i + 1}`}>#{i + 1}</span>
                  </div>
                  <div className="flex gap-2 mt-3.5 pt-3.5 border-t border-white/5">
                    {wa && <a className="contact-btn contact-wpp flex-1 justify-center min-h-[42px] !py-2 !px-3 !text-[13px]" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} flex-1 min-h-[42px] !py-2 !px-3 !text-[13px]`} disabled={isSaved || saving === r.name} onClick={() => save(r, s)}>{isSaved ? "Lead salvo" : saving === r.name ? "Salvando…" : "Salvar lead"}</button>
                  </div>
                </article>); })}
            </div>
          </section>
        )}

        {rows.length === 0 && results.length === 0 && <EmptyState title="Nenhuma empresa encontrada no mapa" description={`Nenhuma empresa de ${niche} foi encontrada no mapa num raio de ${radius} de ${place}. Tente um raio maior, outra cidade ou outro nicho.`} action={<button type="button" className="btn-ghost" onClick={() => search()}>Buscar de novo</button>} />}
        {rows.length === 0 && results.length > 0 && <EmptyState title="Nenhuma empresa com esses filtros" description="Tire um filtro ou diminua o Lead Score mínimo para ver mais." action={<button type="button" className="btn-ghost" onClick={() => { setFilters([]); setMinScore(0); }}>Limpar filtros</button>} />}
        <div className="space-y-3">{rows.slice(0, visibleCount).map(({ r, s }, i) => {
          const wa = waDigits(r.whatsapp), isSaved = saved.includes(r.name);
          return (
            <article key={r.id} className="card p-4 sm:p-5 animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="flex gap-3 sm:gap-4">
                <ScoreRing score={s.score} size={72} />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="font-bold text-[15px] sm:text-base leading-tight break-words text-white">{r.name}</h3><span className={`badge ${s.score >= 80 ? "badge-green" : s.score >= 60 ? "badge-amber" : "badge-gray"}`}>{s.label}</span></div>
                  <p className="text-sm text-zinc-400 mt-1 break-words">{r.niche} · {r.city}{typeof r.rating === "number" ? ` · ★ ${r.rating.toFixed(1)}${typeof r.reviews === "number" && r.reviews > 0 ? ` (${r.reviews} avaliações)` : ""}` : " · sem avaliação no mapa"}</p>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    <span className={`badge ${r.hasSite ? "badge-gray" : "badge-green"}`}>{r.hasSite ? "Com site" : "Sem site"}</span>
                    {r.hasWhatsappButton === false && <span className="badge badge-green">Sem botão de WhatsApp</span>}
                    <span className="badge badge-gray">{r.instagram ?? "Instagram não informado"}</span>
                    {r.website && <a className="badge badge-gray" href={r.website.startsWith("http") ? r.website : `https://${r.website}`} target="_blank" rel="noopener noreferrer">Ver site ↗</a>}
                  </div>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-4 pt-4 border-t border-white/5">
                <div className="flex flex-wrap gap-2 flex-1 min-w-0 w-full sm:w-auto">
                  {wa && <a className="contact-btn contact-wpp flex-1 sm:flex-none justify-center min-h-[44px] sm:min-h-0 break-all" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Olá! Vi a ${r.name} e queria conversar sobre um site profissional para vocês.`)}`} target="_blank" rel="noopener noreferrer">WhatsApp · {r.whatsapp}</a>}
                  {r.phone && <a className="contact-btn contact-tel flex-1 sm:flex-none justify-center min-h-[44px] sm:min-h-0 break-all" href={`tel:+${waDigits(r.phone)}`}>Ligar · {r.phone}</a>}
                  {!r.phone && !r.whatsapp && <span className="text-xs text-zinc-500 self-center">Sem telefone no mapa — confira o contato no site da empresa.</span>}
                </div>
                <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} w-full sm:w-auto shrink-0 max-sm:min-h-[44px]`} disabled={isSaved || saving === r.name} onClick={() => save(r, s)}>{isSaved ? "Lead salvo" : saving === r.name ? "Salvando…" : "Salvar lead"}</button>
              </div>
              <details className="mt-4 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2.5 group"><summary className="flex items-center gap-2 text-xs font-semibold text-zinc-400 cursor-pointer hover:text-emerald-300 select-none"><span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400/70 shrink-0" aria-hidden="true" />Por que esse score?</summary><ul className="mt-2 space-y-1 text-xs text-zinc-400 leading-relaxed"><li><b className="text-zinc-200">35 · Base</b> — todo lead começa com 35 pontos</li>{s.reasons.map((r, i) => <li key={i}>{r}</li>)}<li className="flex items-center justify-between border-t border-white/5 pt-1.5 mt-1.5"><span className="font-bold text-zinc-200">Total</span><b className="mono text-sm text-emerald-400">{s.score}</b></li></ul></details>
            </article>);
        })}</div>
        {rows.length > visibleCount && (
          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="hint">Mostrando {visibleCount} de {rows.length} empresas</p>
            <button type="button" className="btn btn-ghost" onClick={() => setVisibleCount(v => v + PAGE_SIZE)}>Ver mais empresas ({rows.length - visibleCount} restantes)</button>
          </div>
        )}
      </>)}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

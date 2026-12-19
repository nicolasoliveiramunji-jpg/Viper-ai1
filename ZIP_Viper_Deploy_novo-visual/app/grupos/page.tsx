// AURORA Grupos — encontre grupos públicos para divulgar o trabalho e a
// plataforma, como o Hunter, mas para grupos. Filtros SÓ em lista
// Campo de texto livre no topo (escreve "emagrecimento",
// "adestramento", qualquer palavra) + temas de grupos em lista
// completa (lib/group-niches) e filtros opcionais de região.
// HONESTIDADE: links de convite quase não são indexados pelos
// buscadores, então a busca na web (Bing RSS) quase sempre volta vazia
// — e isso é mostrado como está, sem inventar nada. O DIRETÓRIO SALVO
// é a fonte real da página: cada grupo que o dono adiciona fica
// guardado (Supabase `saved_groups`, ou só neste navegador enquanto a
// tabela não existir) e o diretório cresce com o tempo.
"use client";
import { useEffect, useMemo, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import EmptyState, { ErrorBox, SkeletonList } from "../../components/ui/EmptyState";
import ConfirmModal from "../../components/ui/ConfirmModal";
import Toast from "../../components/Toast";
import { useToastState } from "../../components/ui/useToastState";
import { GROUP_NICHE_GROUPS, POPULAR_GROUP_TOPICS, isValidGroupNiche, normalizeTopic } from "../../lib/group-niches";
import { withTimeout } from "../../lib/timeout";
import {
  UFS,
  citiesForState,
  neighborhoodsFor,
  fetchSavedGroups,
  saveGroup,
  updateSavedGroup,
  deleteSavedGroup,
  searchGroupsWeb,
  isInviteUrl,
  normalizeInviteUrl,
  hotColdLabel,
  type GroupPlatform,
  type HotCold,
  type SavedGroup,
  type WebGroupResult,
} from "../../lib/groups";

const PLATFORM_FILTERS: [string, string][] = [["all", "Todas as plataformas"], ["whatsapp", "WhatsApp"], ["telegram", "Telegram"], ["facebook", "Facebook"]];
const HOT_COLD_FILTERS: [string, string][] = [["", "Todos"], ["quente", "Quente"], ["frio", "Frio"], ["none", "Sem classificação"]];

const PITCH_TEMPLATES: { label: string; text: string }[] = [
  {
    label: "Vender site (empresa local)",
    text: "Olá, pessoal! Trabalho criando sites profissionais para empresas daqui da região — com botão de WhatsApp, serviços e fotos, pronto pra receber cliente pelo celular. Quem quiser, monto uma prévia gratuita do site da sua empresa pra você ver como fica, sem compromisso. É só me chamar no privado. Obrigado!",
  },
  {
    label: "Cardápio digital com QR",
    text: "Olá! Faço cardápio digital com QR Code para restaurante, lanchonete e pizzaria: o cliente aponta a câmera na mesa, vê o cardápio e pede direto no WhatsApp. Mudou o preço? Atualiza sem reimprimir nada. Quem tiver interesse, me chama no privado que mostro um exemplo funcionando.",
  },
  {
    label: "Afiliado AURORA AI",
    text: "Pessoal, descobri uma plataforma que encontra empresas sem site na sua cidade e cria o site com IA em minutos — dá pra vender site pra negócio local sem saber programar. Também tem gerador de vídeo pra TikTok Shop e cardápio digital com QR. Quem quiser conhecer, me chama no privado que mando meu link de afiliado (cadastro gratuito pra ser afiliado).",
  },
  {
    label: "Curta e direta",
    text: "Oi! Crio site profissional e cardápio digital com QR Code para empresas daqui. Prévia gratuita pra você ver antes de decidir. Me chama no privado!",
  },
];

const PLATFORM_BADGE: Record<GroupPlatform, string> = { WhatsApp: "badge-green", Telegram: "badge-gray", Facebook: "badge-gray" };

export default function Grupos() {
  const [query, setQuery] = useState("");
  const [niche, setNiche] = useState("");
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [hotCold, setHotCold] = useState("");
  const [platform, setPlatform] = useState("all");

  const [webResults, setWebResults] = useState<WebGroupResult[]>([]);
  const [webSearched, setWebSearched] = useState(false);
  const [webSearching, setWebSearching] = useState(false);
  const [webError, setWebError] = useState<string | null>(null);
  const [webNote, setWebNote] = useState<string | null>(null);
  const [webSources, setWebSources] = useState<{ name: string; status: string; found: number }[]>([]);
  const [savedQuery, setSavedQuery] = useState("");
  const [pitch, setPitch] = useState(0);
  const [pitchText, setPitchText] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);

  const [saved, setSaved] = useState<SavedGroup[]>([]);
  const [savedSource, setSavedSource] = useState<"supabase" | "local">("local");
  const [savedLoading, setSavedLoading] = useState(true);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<SavedGroup | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [addName, setAddName] = useState("");
  const [addNiche, setAddNiche] = useState("Compra e venda local");
  const [addState, setAddState] = useState("CE");
  const [addCity, setAddCity] = useState("");
  const [addNeighborhood, setAddNeighborhood] = useState("Não informado");
  const [addInviteUrl, setAddInviteUrl] = useState("");
  const [addHotCold, setAddHotCold] = useState<HotCold>("");
  const [addNotes, setAddNotes] = useState("");
  const [addSaving, setAddSaving] = useState(false);
  const t = useToastState();

  const cityOptions = useMemo(() => citiesForState(state, saved), [state, saved]);
  const neighborhoodOptions = useMemo(() => neighborhoodsFor(city, saved), [city, saved]);
  const addCityOptions = useMemo(() => citiesForState(addState, saved), [addState, saved]);
  const addNeighborhoodOptions = useMemo(() => neighborhoodsFor(addCity, saved), [addCity, saved]);

  async function loadSaved() {
    setSavedLoading(true);
    setSavedError(null);
    try {
      const r = await withTimeout(fetchSavedGroups(), 8000, "Diretório demorou demais.");
      setSaved(r.groups);
      setSavedSource(r.source);
      setTableMissing(r.tableMissing);
    } catch (e) {
      setSaved([]);
      setSavedSource("local");
      setTableMissing(false);
      setSavedError(e instanceof Error && e.message ? e.message : "Não consegui carregar o diretório.");
    } finally {
      setSavedLoading(false);
    }
  }
  useEffect(() => { loadSaved(); }, []);

  // Cidade/locais inválidos quando o estado muda voltam para "todos".
  useEffect(() => { setCity(""); setNeighborhood(""); }, [state]);
  useEffect(() => { if (addCity && !addCityOptions.includes(addCity)) setAddCity(addCityOptions[0] ?? ""); }, [addState]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredSaved = useMemo(() => [...saved].sort((a, b) => `${a.niche}|${a.city}|${a.name}`.localeCompare(`${b.niche}|${b.city}|${b.name}`, "pt-BR")).filter((g) =>
    (!query.trim() || normalizeTopic(`${g.name} ${g.niche} ${g.city} ${g.neighborhood} ${g.notes}`).includes(normalizeTopic(query))) &&
    (!savedQuery.trim() || `${g.name} ${g.niche} ${g.city} ${g.neighborhood} ${g.notes}`.toLowerCase().includes(savedQuery.trim().toLowerCase())) &&
    (!niche || g.niche === niche) &&
    (!state || g.state === state || (!g.state && state === "")) &&
    (!city || g.city === city) &&
    (!neighborhood || g.neighborhood === neighborhood) &&
    (hotCold === "" || (hotCold === "none" ? g.hotCold === "" : g.hotCold === hotCold)) &&
    (platform === "all" || g.platform.toLowerCase() === platform)
  ), [saved, query, niche, state, city, neighborhood, hotCold, platform, savedQuery]);

  async function searchWeb(topicOverride?: string) {
    const q = (topicOverride ?? query).trim();
    if (!q && !niche) { t.show("Escreva o que você procura (ex.: emagrecimento) ou escolha um tema da lista.", "info"); return; }
    setWebSearching(true); setWebError(null); setWebNote(null);
    try {
      const r = await searchGroupsWeb({ query: q, niche, state, city, platform });
      setWebSources(r.sources ?? []);
      if (r.error) { setWebError(r.error); setWebResults([]); }
      else { setWebResults(r.results); setWebNote(r.note ?? null); }
      setWebSearched(true);
    } catch {
      setWebError("Não consegui buscar grupos na web agora. Verifique sua conexão e tente de novo.");
      setWebResults([]); setWebSearched(true);
    } finally {
      setWebSearching(false);
    }
  }

  async function saveWebResult(r: WebGroupResult) {
    if (!isValidGroupNiche(r.niche) || !r.city) {
      setAddName(r.name); setAddInviteUrl(r.inviteUrl);
      setAddNiche(isValidGroupNiche(r.niche) ? r.niche : "Compra e venda local");
      setAddState(r.state || state || "SP");
      setAddCity(r.city || citiesForState(r.state || state || "SP", saved)[0] || "");
      setAddNeighborhood("Não informado"); setAddNotes("Encontrado na busca na web.");
      setShowAdd(true);
      t.show("Confira o tema e a cidade e toque em Salvar no diretório.", "info");
      return;
    }
    setSavingUrl(r.inviteUrl);
    try {
      const res = await saveGroup({
        platform: r.platform, name: r.name, niche: r.niche, city: r.city, state: r.state,
        neighborhood: "Não informado", inviteUrl: r.inviteUrl, hotCold: "", notes: "Encontrado na busca na web.",
      });
      if (res.status === "exists") t.show(`${r.name} já estava no seu diretório.`, "info");
      else if (res.status === "local") t.show(`Grupo salvo só neste navegador (tabela ainda não criada): ${r.name}`, "info");
      else t.show(`Grupo salvo no diretório: ${r.name}`);
      setSavedIds((s) => [...s, normalizeInviteUrl(r.inviteUrl)]);
      await loadSaved();
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível salvar o grupo. Tente de novo.", "error");
    } finally {
      setSavingUrl(null);
    }
  }

  function openAddForm() {
    setAddNiche(niche && isValidGroupNiche(niche) ? niche : "Compra e venda local");
    setAddState(state || "CE");
    setAddCity(city || citiesForState(state, saved)[0] || "");
    setAddNeighborhood(neighborhood || "Não informado");
    setAddHotCold(hotCold === "quente" || hotCold === "frio" ? hotCold : "");
    setShowAdd(true);
  }

  const addPlatform = isInviteUrl(addInviteUrl);
  async function submitAdd() {
    if (!addPlatform) { t.show("Cole o link de convite direto do grupo (chat.whatsapp.com/…, t.me/… ou facebook.com/groups/…).", "error"); return; }
    if (!addName.trim()) { t.show("Informe o nome do grupo.", "error"); return; }
    if (!addCity) { t.show("Escolha a cidade na lista.", "error"); return; }
    setAddSaving(true);
    try {
      const res = await saveGroup({
        platform: addPlatform, name: addName.trim(), niche: addNiche, city: addCity, state: addState,
        neighborhood: addNeighborhood, inviteUrl: addInviteUrl, hotCold: addHotCold, notes: addNotes.trim(),
      });
      if (res.status === "exists") t.show(`${addName.trim()} já estava no seu diretório.`, "info");
      else if (res.status === "local") t.show(`Grupo salvo só neste navegador (tabela ainda não criada): ${addName.trim()}`, "info");
      else t.show(`Grupo salvo no diretório: ${addName.trim()}`);
      setAddName(""); setAddInviteUrl(""); setAddNotes(""); setAddHotCold("");
      setShowAdd(false);
      await loadSaved();
    } catch (e) {
      t.show(e instanceof Error && e.message ? e.message : "Não foi possível salvar o grupo. Tente de novo.", "error");
    } finally {
      setAddSaving(false);
    }
  }

  async function changeHotCold(g: SavedGroup, value: HotCold) {
    setUpdatingId(g.id);
    const prev = g.hotCold;
    setSaved((s) => s.map((x) => (x.id === g.id ? { ...x, hotCold: value } : x)));
    const ok = await updateSavedGroup(g.id, g.source, { hotCold: value });
    if (!ok) {
      setSaved((s) => s.map((x) => (x.id === g.id ? { ...x, hotCold: prev } : x)));
      t.show("Não foi possível mudar a classificação. Tente de novo.", "error");
    }
    setUpdatingId(null);
  }

  async function removeGroup(g: SavedGroup) {
    setDeletingId(g.id);
    const ok = await deleteSavedGroup(g.id, g.source);
    if (ok) {
      setSaved((s) => s.filter((x) => x.id !== g.id));
      t.show(`Grupo removido do diretório: ${g.name}`);
    } else {
      t.show("Não foi possível remover o grupo. Tente de novo.", "error");
    }
    setDeletingId(null);
  }

  const clearFilters = () => { setQuery(""); setNiche(""); setState(""); setCity(""); setNeighborhood(""); setHotCold(""); setPlatform("all"); };

  return (
    <div className="space-y-5 page-enter">
      <PageHeader
        eyebrow="AURORA Grupos · Divulgação"
        title="Grupos"
        description={<>Escreva o tema que você procura — emagrecimento, adestramento de cães, afiliados, o que for — e guarde grupos para divulgar seu trabalho. <b className="text-zinc-200">Só aparecem links reais</b>; como convites quase não são indexados, o <b className="text-zinc-200">diretório salvo</b> é a parte que cresce com o uso.</>}
        actions={<button type="button" className="btn" onClick={openAddForm}>+ Adicionar grupo</button>}
      />

      <section className="card card-premium p-5 sm:p-6 fade-up" aria-label="Filtros da busca">
        <div className="flex items-start gap-3 mb-5">
          <span className="icon-chip shrink-0" aria-hidden="true">⌕</span>
          <div className="min-w-0">
            <h2 className="section-title">Buscar grupos</h2>
            <p className="hint mt-0.5">Escreva qualquer palavra ou toque num tema. Estado, cidade e os outros filtros são opcionais.</p>
          </div>
        </div>
        <label className="block mb-4">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">O que você procura?</span>
          <input
            className="input mt-0 min-h-[56px] w-full rounded-2xl px-4 text-base"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void searchWeb(); }}
            placeholder="Escreve aqui: emagrecimento, adestramento de cães, afiliados…"
            maxLength={80}
            aria-label="Escrever o tema do grupo que você procura"
          />
        </label>
        <div className="flex flex-wrap gap-2 mb-5" aria-label="Temas populares">
          {POPULAR_GROUP_TOPICS.map((topic) => (
            <button key={topic} type="button" className="chip min-h-[44px] px-3.5 font-semibold" aria-pressed={query === topic}
              onClick={() => { setQuery(topic); void searchWeb(topic); }}>{topic}</button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Tema do grupo (opcional)</span>
            <select value={niche} onChange={(e) => setNiche(e.target.value)}>
              <option value="">Todos os temas</option>
              {GROUP_NICHE_GROUPS.map((g) => (<optgroup key={g.group} label={g.group}>{g.niches.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>))}
            </select>
          </label>
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Estado</span>
            <select value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">Todos os estados</option>
              {UFS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </label>
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Cidade</span>
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">Todas as cidades</option>
              {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Local / bairro</span>
            <select value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}>
              <option value="">Todos os locais</option>
              {neighborhoodOptions.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Quente / frio</span>
            <select value={hotCold} onChange={(e) => setHotCold(e.target.value)}>{HOT_COLD_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Plataforma</span>
            <select value={platform} onChange={(e) => setPlatform(e.target.value)}>{PLATFORM_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <button className="btn btn-shine anim-glow w-full px-7 max-sm:py-3.5 max-sm:text-base sm:w-auto" onClick={() => void searchWeb()} disabled={webSearching}>{webSearching ? "Buscando…" : "Buscar grupos na web"}</button>
          <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={clearFilters}>Limpar tudo</button>
        </div>
        <p className="hint mt-4">A busca na web procura links de convite públicos (WhatsApp, Telegram, Facebook). Como os buscadores quase não indexam convites, o resultado mais comum é nenhum grupo — use o diretório salvo como fonte principal.</p>
      </section>

      {showAdd && (
        <section className="card card-premium p-5 sm:p-6 fade-up" aria-label="Adicionar grupo manualmente">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div className="flex items-start gap-3 min-w-0">
              <span className="icon-chip shrink-0" aria-hidden="true">+</span>
              <div className="min-w-0">
                <h2 className="section-title">Adicionar grupo manualmente</h2>
                <p className="hint mt-0.5">Achou um grupo fora daqui? Cole o convite direto e guarde no diretório — é assim que ele cresce.</p>
              </div>
            </div>
            <button type="button" className="btn-ghost shrink-0 px-4 text-sm" onClick={() => setShowAdd(false)}>Fechar</button>
          </div>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
            <label className="sm:col-span-2 md:col-span-1"><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Nome do grupo</span>
              <input className="input" value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Ex.: Emagrecimento Potirendaba" maxLength={120} />
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Link de convite</span>
              <input className="input" value={addInviteUrl} onChange={(e) => setAddInviteUrl(e.target.value)} placeholder="chat.whatsapp.com/… · t.me/… · facebook.com/groups/…" inputMode="url" />
              {addInviteUrl.trim() !== "" && (
                <span className={`block text-xs mt-1.5 leading-snug ${addPlatform ? "text-[#a5f3fc]" : "text-amber-300"}`}>
                  {addPlatform ? `Link válido — plataforma: ${addPlatform}.` : "Esse link não é um convite direto de grupo. Cole o link de convite (chat.whatsapp.com/…, t.me/… ou facebook.com/groups/…)."}
                </span>
              )}
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Tema do grupo</span>
              <select value={addNiche} onChange={(e) => setAddNiche(e.target.value)}>
                {GROUP_NICHE_GROUPS.map((g) => (<optgroup key={g.group} label={g.group}>{g.niches.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup>))}
              </select>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Estado</span>
              <select value={addState} onChange={(e) => setAddState(e.target.value)}>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Cidade</span>
              <select value={addCity} onChange={(e) => setAddCity(e.target.value)}>
                {addCityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <span className="block text-xs text-zinc-500 mt-1.5 leading-snug">Só cidades da lista — se a sua não aparece, use a mais próxima e anote a cidade exata em Observações.</span>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Local / bairro</span>
              <select value={addNeighborhood} onChange={(e) => setAddNeighborhood(e.target.value)}>
                {addNeighborhoodOptions.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Quente / frio</span>
              <select value={addHotCold} onChange={(e) => setAddHotCold(e.target.value as HotCold)}>
                <option value="">Sem classificação</option>
                <option value="quente">Quente — grupo ativo, vale entrar agora</option>
                <option value="frio">Frio — grupo parado ou pouco ativo</option>
              </select>
              <span className="block text-xs text-zinc-500 mt-1.5 leading-snug">Classificação é sua: marque quente/frio pelo que você viu no grupo, nunca pelo achismo.</span>
            </label>
            <label><span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">Observações</span>
              <input className="input" value={addNotes} onChange={(e) => setAddNotes(e.target.value)} placeholder="Ex.: grupo grande, fala de preços…" maxLength={500} />
            </label>
          </div>
          <div className="mt-5">
            <button className="btn btn-shine w-full px-7 sm:w-auto" onClick={submitAdd} disabled={addSaving || !addPlatform || !addName.trim() || !addCity}>{addSaving ? "Salvando…" : "Salvar no diretório"}</button>
          </div>
        </section>
      )}

      {webSearching && (
        <div className="space-y-3 fade-up" role="status" aria-label="Buscando grupos na web">
          <div className="flex items-center gap-2 px-1">
            <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" aria-hidden="true" />
            <span className="text-sm text-zinc-400">Buscando grupos de {query.trim() || niche || "todos os temas"} em {city || state || "todo o Brasil"}…</span>
          </div>
          {[0, 1].map((i) => <div key={i} className="card p-4 sm:p-5 space-y-3"><div className="skeleton h-5 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-9 w-full" /></div>)}
        </div>
      )}

      {!webSearched && !webSearching && (
        <div className="fade-up-1">
          <EmptyState title="Busque grupos na web ou use o diretório" description="A busca na web procura links de convite públicos. O diretório salvo aqui embaixo é onde ficam os grupos que você já guardou." />
        </div>
      )}
      {webSearched && !webSearching && webError && (
        <div className="fade-up-1"><ErrorBox message={webError} onRetry={searchWeb} /></div>
      )}
      {webSearched && !webSearching && !webError && (
        <section className="space-y-3 fade-up-1" aria-label="Grupos encontrados na web">
          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-sm text-zinc-300"><b className="mono text-[#22d3ee]">{webResults.length}</b> {webResults.length === 1 ? "grupo encontrado" : "grupos encontrados"} na web</span>
            <span className="badge badge-gray">Fonte: busca na web (Bing)</span>
          </div>
          {webNote && <p className="hint px-1 leading-relaxed">{webNote}</p>}
          {webSources.length > 0 && (
            <p className="hint px-1">Fontes tentadas: {webSources.map((src) => `${src.name} — ${src.status}, ${src.found} convite(s)`).join(" · ")}</p>
          )}
          {webResults.length === 0 && (
            <EmptyState title="Nenhum link de convite real na web" description="Para esses filtros, nenhum buscador devolveu um convite direto de grupo. Isso é normal: convites não são indexados. Guarde os grupos que você encontrar no diretório com o botão + Adicionar grupo." />
          )}
          {webResults.map((r, i) => {
            const norm = normalizeInviteUrl(r.inviteUrl);
            const isSaved = savedIds.includes(norm) || saved.some((g) => normalizeInviteUrl(g.inviteUrl) === norm);
            const loc = [r.city, r.state].filter(Boolean).join("/");
            return (
              <article key={norm} className="card p-4 sm:p-5 animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="min-w-0 font-bold text-base leading-tight break-words">{r.name}</h3>
                  <span className={`badge ${PLATFORM_BADGE[r.platform]}`}>{r.platform}</span>
                  <span className="badge badge-gray">Sem classificação</span>
                </div>
                <p className="text-sm text-zinc-400 mt-1 break-words">{r.niche}{loc ? ` · ${loc}` : ""}</p>
                {r.snippet && <p className="text-sm text-zinc-500 mt-2 leading-relaxed break-words">{r.snippet}</p>}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-4 pt-4 border-t border-white/5">
                  <a className="btn-ghost w-full sm:w-auto" href={r.inviteUrl} target="_blank" rel="noopener noreferrer">Abrir grupo ↗</a>
                  <button type="button" className={`${isSaved ? "btn-ghost" : "btn"} w-full sm:w-auto sm:ml-auto shrink-0`} disabled={isSaved || savingUrl === r.inviteUrl} onClick={() => saveWebResult(r)}>
                    {isSaved ? "No diretório ✓" : savingUrl === r.inviteUrl ? "Salvando…" : "Salvar no diretório"}
                  </button>
                </div>
                <p className="hint mt-3">Confira o grupo antes de divulgar — o nome e o link vieram da busca na web.</p>
              </article>
            );
          })}
        </section>
      )}


      <section className="card card-premium p-5 sm:p-6" aria-label="Mensagens prontas de divulgação">
        <p className="eyebrow">Divulgação</p>
        <h2 className="section-title mt-1">Mensagens prontas pra divulgar</h2>
        <p className="hint mt-1 mb-4">Escolha um modelo, ajuste o texto e copie. Só divulgue em grupos que permitem — e peça permissão ao admin quando tiver dúvida. Nada de spam.</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {PITCH_TEMPLATES.map((tpl, i) => (
            <button key={tpl.label} type="button" className="chip min-h-[44px] px-3.5 font-semibold" aria-pressed={pitch === i}
              onClick={() => { setPitch(i); setPitchText(tpl.text); }}>{tpl.label}</button>
          ))}
        </div>
        <textarea className="mt-0 leading-relaxed" value={pitchText || PITCH_TEMPLATES[pitch].text} onChange={(e) => setPitchText(e.target.value)} rows={5} aria-label="Mensagem de divulgação editável" />
        <button type="button" className="btn mt-3 w-full sm:w-auto" onClick={async () => {
          try { await navigator.clipboard.writeText(pitchText || PITCH_TEMPLATES[pitch].text); t.show("Mensagem copiada ✓"); }
          catch { t.show("Não consegui copiar — selecione o texto manualmente.", "error"); }
        }}>Copiar mensagem</button>
      </section>

      <section className="space-y-3" aria-label="Meus grupos salvos">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <h2 className="section-title">Meus grupos salvos</h2>
          <span className="text-sm text-zinc-300"><b className="mono text-[#22d3ee]">{filteredSaved.length}</b> de {saved.length}</span>
          <span className={`badge ${savedSource === "supabase" ? "badge-green" : "badge-gray"}`}>{savedSource === "supabase" ? "Salvo no Supabase" : "Só neste navegador"}</span>
        </div>
        <input className="input mt-0 min-h-[48px] rounded-xl px-4 text-[15px]" value={savedQuery} onChange={(e) => setSavedQuery(e.target.value)} placeholder="Buscar nos meus grupos (nome, tema, cidade…)" aria-label="Buscar nos grupos salvos" />
        {tableMissing && (
          <p className="hint px-1 leading-relaxed">A tabela <span className="mono text-zinc-300">saved_groups</span> ainda não existe no Supabase — os grupos estão guardados só neste navegador. Crie a tabela (o SQL está com o JUBILEU) para sincronizar o diretório na conta.</p>
        )}
        {savedLoading && <SkeletonList rows={2} />}
        {!savedLoading && savedError && (
          <div className="fade-up-1"><ErrorBox message={savedError} onRetry={loadSaved} /></div>
        )}
        {!savedLoading && !savedError && saved.length === 0 && (
          <EmptyState title="Seu diretório está vazio" description="Nenhum grupo salvo ainda. Busque na web e salve os que encontrar, ou adicione manualmente um grupo que você já conhece." action={<button type="button" className="btn" onClick={openAddForm}>+ Adicionar grupo</button>} />
        )}
        {!savedLoading && !savedError && saved.length > 0 && filteredSaved.length === 0 && (
          <EmptyState title="Nenhum grupo salvo com esses filtros" description="Mude o que você escreveu, o tema, a cidade ou o local, ou limpe tudo para ver o diretório inteiro." action={<button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={clearFilters}>Limpar filtros</button>} />
        )}
        {filteredSaved.map((g, i) => (
          <article key={g.id} className="card p-4 sm:p-5 animate-rise hover-lift" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 font-bold text-base leading-tight break-words">{g.name}</h3>
              <span className={`badge ${PLATFORM_BADGE[g.platform]}`}>{g.platform}</span>
              <span className={`badge ${g.hotCold === "quente" ? "badge-green" : g.hotCold === "frio" ? "badge-amber" : "badge-gray"}`}>{hotColdLabel(g.hotCold)}</span>
            </div>
            <p className="text-sm text-zinc-400 mt-1 break-words">{g.niche} · {g.city}{g.state ? `/${g.state}` : ""}{g.neighborhood && g.neighborhood !== "Não informado" ? ` · ${g.neighborhood}` : ""}</p>
            {g.notes && <p className="text-sm text-zinc-500 mt-2 leading-relaxed break-words">{g.notes}</p>}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 mt-4 pt-4 border-t border-white/5">
              <a className="btn-ghost w-full sm:w-auto" href={g.inviteUrl} target="_blank" rel="noopener noreferrer">Abrir grupo ↗</a>
              <button type="button" className="btn-ghost flex-1 text-sm sm:flex-none" onClick={async () => { try { await navigator.clipboard.writeText(g.inviteUrl); t.show("Link do grupo copiado ✓"); } catch { t.show("Não consegui copiar o link.", "error"); } }}>Copiar link</button>
              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                <label className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">Classificar:</span>
                  <select className="mt-0 min-h-[44px] w-auto cursor-pointer px-2.5 text-sm" value={g.hotCold} disabled={updatingId === g.id} onChange={(e) => changeHotCold(g, e.target.value as HotCold)}>
                    <option value="">Sem classificação</option>
                    <option value="quente">Quente</option>
                    <option value="frio">Frio</option>
                  </select>
                </label>
                <button type="button" className="btn-danger px-3.5 text-sm" disabled={deletingId === g.id} onClick={() => setConfirmDelete(g)}>{deletingId === g.id ? "Removendo…" : "Remover"}</button>
              </div>
            </div>
          </article>
        ))}
      </section>

      <p className="hint text-center px-1">Quente/frio é a sua leitura do grupo — marque pelo que você viu lá dentro, nunca pelo achismo. Links de convite são públicos: só divulgue em grupos que permitem divulgação.</p>
      {confirmDelete && (
        <ConfirmModal
          title="Remover grupo do diretório?"
          message={`O grupo “${confirmDelete.name}” sai do seu diretório salvo. O grupo em si continua existindo — só o registro aqui é apagado, sem desfazer.`}
          confirmLabel="Remover grupo"
          busy={deletingId === confirmDelete.id}
          onClose={() => setConfirmDelete(null)}
          onConfirm={() => { const g = confirmDelete; setConfirmDelete(null); void removeGroup(g); }}
        />
      )}
      <Toast toast={t.toast} onClose={t.close} />
    </div>
  );
}

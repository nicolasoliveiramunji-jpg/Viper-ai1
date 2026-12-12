"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import PageHeader from "../../components/ui/PageHeader";
import { ALL_NICHES, NICHE_GROUPS } from "../../lib/niches";
import { listLeads, setLeadHasSite, type LeadRec } from "../../lib/data";
import { publishSite } from "../../lib/sites";
import { waDigits } from "../../lib/score";

const STEPS = [["Empresa", "Dados do negócio"], ["Modelo", "Cores e estilo"], ["Texto", "O que o site diz"], ["Publicar", "Revisar, publicar e baixar"]] as const;
/** UFs (mesma lista do Hunter) e capitais — picklists de Estado e Cidade do Studio. */
const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
/** Nome completo do estado (sem acento, maiúsculo) → UF — para o lead
 * trazer "Ceará" ou "ce" em vez da sigla e não perder o estado. */
const STATE_NAMES: Record<string, string> = {
  "ACRE": "AC", "ALAGOAS": "AL", "AMAPA": "AP", "AMAZONAS": "AM", "BAHIA": "BA",
  "CEARA": "CE", "DISTRITO FEDERAL": "DF", "ESPIRITO SANTO": "ES", "GOIAS": "GO",
  "MARANHAO": "MA", "MATO GROSSO": "MT", "MATO GROSSO DO SUL": "MS",
  "MINAS GERAIS": "MG", "PARA": "PA", "PARAIBA": "PB", "PARANA": "PR",
  "PERNAMBUCO": "PE", "PIAUI": "PI", "RIO DE JANEIRO": "RJ",
  "RIO GRANDE DO NORTE": "RN", "RIO GRANDE DO SUL": "RS", "RONDONIA": "RO",
  "RORAIMA": "RR", "SANTA CATARINA": "SC", "SAO PAULO": "SP", "SERGIPE": "SE",
  "TOCANTINS": "TO",
};
/** Normaliza o estado do lead: "ce", "CE", "Ceará" e "CEARA" viram "CE". */
function normalizeUf(raw: string): string {
  const t = raw.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (UFS.includes(t)) return t;
  return STATE_NAMES[t] ?? "";
}
const CAPITALS = ["Rio Branco", "Maceió", "Macapá", "Manaus", "Salvador", "Fortaleza", "Brasília", "Vitória", "Goiânia", "São Luís", "Cuiabá", "Campo Grande", "Belo Horizonte", "Belém", "João Pessoa", "Curitiba", "Recife", "Teresina", "Rio de Janeiro", "Natal", "Porto Alegre", "Porto Velho", "Boa Vista", "Florianópolis", "São Paulo", "Aracaju", "Palmas"];
/** Orientação curta de cada etapa, mostrada no topo do painel do formulário. */
const STEP_HINTS = [
  "Essas informações aparecem no site e na mensagem de proposta.",
  "Escolha o visual do site — a prévia ao lado atualiza na hora.",
  "Use um modelo pronto ou escreva do seu jeito.",
  "Confira tudo antes de publicar o site online ou baixar o arquivo.",
];
const THEMES: Record<string, { bg: string; fg: string; ac: string; card: string }> = {
  "Escuro verde": { bg: "#060907", fg: "#e8f1ec", ac: "#2bf09a", card: "rgba(255,255,255,.05)" },
  "Claro limpo": { bg: "#f6f7f5", fg: "#14201a", ac: "#0e9f62", card: "rgba(0,0,0,.05)" },
  "Escuro dourado": { bg: "#0b0906", fg: "#f3ead9", ac: "#d8a94b", card: "rgba(255,255,255,.05)" },
};
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export default function Studio() {
  const [step, setStep] = useState(1);
  const [name, setName] = useState(""); const [niche, setNiche] = useState("Barbearia"); const [city, setCity] = useState(""); const [uf, setUf] = useState(""); const [whats, setWhats] = useState("");
  const [theme, setTheme] = useState("Escuro verde");
  const [headline, setHeadline] = useState(""); const [about, setAbout] = useState(""); const [services, setServices] = useState("");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [copied, setCopied] = useState(false);
  /** Lead de origem, quando o Studio foi aberto a partir de um lead (/studio?lead=<id>). */
  const [lead, setLead] = useState<LeadRec | null>(null);
  const [siteDone, setSiteDone] = useState(false);
  /** Publicação online real (POST /api/sites/publish). A URL só existe depois do upload. */
  const [publishing, setPublishing] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  /** true quando algum campo mudou depois da publicação — a URL continua
   * válida, mas pode estar desatualizada (publique de novo após editar). */
  const [publishedStale, setPublishedStale] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  /** Site gerado com IA real (POST /api/studio/generate). null = usa o
   * modelo padrão html(). aiStale = os dados mudaram depois da geração. */
  const [aiHtml, setAiHtml] = useState<string | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStale, setAiStale] = useState(false);
  /** Aviso não-bloqueante quando o site foi gerado/publicado mas a
   * marcação do lead falhou (nunca engolido em silêncio). */
  const [markWarning, setMarkWarning] = useState<string | null>(null);
  /** Estado do lead que não foi reconhecido (ex.: nome desconhecido). */
  const [ufWarning, setUfWarning] = useState<string | null>(null);
  const leadLoadedRef = useRef(false);
  // Pré-preenche o Studio com os dados do lead (?lead=<id>). Lead
  // inexistente ou sem id: abre o formulário em branco, sem erro.
  useEffect(() => {
    if (leadLoadedRef.current) return;
    leadLoadedRef.current = true;
    let id: string | null = null;
    try { id = new URLSearchParams(window.location.search).get("lead"); } catch { /* sem query */ }
    if (!id) return;
    listLeads().then(all => {
      const l = all.find(x => x.id === id);
      if (!l) return;
      setLead(l);
      setName(l.name);
      // Nicho do lead: mesmo fora da lista de nichos, ele é aplicado —
      // o select ganha uma opção extra e um aviso, nunca volta em
      // silêncio para o padrão "Barbearia".
      if (l.niche) setNiche(l.niche);
      setCity(l.city ?? "");
      if (l.state?.trim()) {
        const normUf = normalizeUf(l.state);
        if (normUf) setUf(normUf);
        else setUfWarning(l.state.trim());
      }
      setWhats(l.whatsapp ?? l.phone ?? "");
      const where = l.city?.trim() ? ` em ${l.city.trim()}` : "";
      setHeadline(`${l.niche || "Negócio"} de confiança${where}`);
      setAbout(`A ${l.name.trim()} cuida de cada cliente com atenção e qualidade. Chame no WhatsApp e agende o seu atendimento.`);
      setServices("Atendimento personalizado\nAgendamento pelo WhatsApp\nResultado garantido pela equipe");
    }).catch(() => { /* abre em branco */ });
  }, []);
  /** Volta ao formulário em branco, sem o lead vinculado. */
  function clearLead() {
    setLead(null); setSiteDone(false); setPublishedUrl(null); setPublishedStale(false); setPublishError(null); setMarkWarning(null); setUfWarning(null); setAiHtml(null); setAiError(null); setAiStale(false);
    setName(""); setNiche("Barbearia"); setCity(""); setUf(""); setWhats("");
    setHeadline(""); setAbout(""); setServices("");
    setStep(1);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("lead");
      window.history.replaceState(null, "", url.toString());
    } catch { /* ignora */ }
  }
  const th = THEMES[theme];
  const biz = name.trim() || "Sua empresa";
  const wa = waDigits(whats);
  /** Opções da picklist de Cidade: "Não sei" + capitais + a cidade do lead (quando não é capital). */
  const cityOptions = useMemo(() => {
    const opts = [...CAPITALS];
    if (city && !opts.includes(city)) opts.unshift(city);
    return opts;
  }, [city]);
  /** Nicho do lead fora da lista: vira opção extra no select (mesmo
   * padrão de cityOptions) e mostra aviso — nunca some em silêncio. */
  const nicheOffList = niche.trim() !== "" && !ALL_NICHES.includes(niche);
  /** Mudou qualquer dado do site: a URL publicada (se houver) continua
   * válida, mas fica marcada como possivelmente desatualizada — ela só
   * some quando o usuário republica ou clica em "Começar do zero". */
  useEffect(() => { if (publishedUrl) setPublishedStale(true); if (aiHtml) setAiStale(true); setPublishError(null); }, [name, niche, city, uf, theme, headline, about, services]);
  const list = useMemo(() => services.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 6), [services]);
  const title = headline.trim() || `${niche} com atendimento profissional`;
  const desc = about.trim() || `Conheça a ${biz}${city.trim() ? `, em ${city.trim()}` : ""}. Qualidade, atenção e resultado em cada atendimento.`;
  const proposal = `Olá! Sou da Viper AI. Vi que ${name.trim() || "a sua empresa"} ainda não tem um site profissional. Posso criar um site completo para vocês. Quer ver uma prévia gratuita?`;
  const ready = !!name.trim();

  function suggest() {
    setHeadline(`${niche} de confiança${city.trim() ? ` em ${city.trim()}` : ""}`);
    setAbout(`A ${biz} cuida de cada cliente com atenção e qualidade. Chame no WhatsApp e agende o seu atendimento.`);
    if (!services.trim()) setServices("Atendimento personalizado\nAgendamento pelo WhatsApp\nResultado garantido pela equipe");
  }
  /** Textos modelo prontos por foco — preenchem título, sobre e serviços de uma vez. */
  function applyPreset(kind: "acolhimento" | "promocao" | "premium") {
    const where = city.trim() ? ` em ${city.trim()}` : "";
    if (kind === "acolhimento") {
      setHeadline(`${niche} que recebe você de braços abertos${where}`);
      setAbout(`Na ${biz}, cada cliente é recebido com atenção e carinho. Venha conhecer nosso espaço${where} e sinta a diferença no primeiro atendimento.`);
      setServices("Atendimento acolhedor\nAmbiente confortável\nAgendamento pelo WhatsApp");
    } else if (kind === "promocao") {
      setHeadline(`Oferta especial na ${biz}${where}`);
      setAbout(`Aproveite as condições especiais da ${biz}${where}. Agende pelo WhatsApp e garanta o seu horário — vagas limitadas.`);
      setServices("Condição especial para novos clientes\nAgendamento rápido pelo WhatsApp\nAtendimento no mesmo dia");
    } else {
      setHeadline(`${niche} premium${where} — qualidade em cada detalhe`);
      setAbout(`A ${biz} une técnica, cuidado e os melhores produtos para entregar uma experiência premium${where}. Agende uma visita e descubra.`);
      setServices("Atendimento premium personalizado\nEquipe especializada\nExperiência completa do início ao fim");
    }
  }
  function html(): string {
    const items = (list.length ? list : ["Atendimento personalizado"]).map(s => `<li>${esc(s)}</li>`).join("");
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(biz)}</title><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:${th.bg};color:${th.fg}}header,section,footer{max-width:960px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;align-items:center}a.btn{display:inline-block;background:${th.ac};color:${th.bg};padding:12px 22px;border-radius:12px;font-weight:700;text-decoration:none}h1{font-size:clamp(1.8rem,5vw,3rem);margin:.2em 0}ul{padding-left:1.1em;line-height:1.9}small{opacity:.6}</style></head><body><header><b>${esc(biz)}</b><span style="color:${th.ac}">${esc(niche)}</span></header><section><small>${esc(niche)}${city.trim() ? " · " + esc(city.trim()) : ""}</small><h1>${esc(title)}</h1><p style="max-width:560px;opacity:.85;line-height:1.6">${esc(desc)}</p>${wa ? `<a class="btn" href="https://wa.me/${wa}">Chamar no WhatsApp</a>` : ""}</section><section><h2>Serviços</h2><ul>${items}</ul></section><footer><small>© ${new Date().getFullYear()} ${esc(biz)}</small></footer></body></html>`;
  }
  /** HTML que vale no momento: o gerado pela IA, quando existe; senão o
   * modelo padrão html() (fallback intocado). Download e publicação usam
   * sempre este — nunca html() direto. */
  function currentHtml(): string { return aiHtml ?? html(); }
  /** Gera o site com IA real (POST /api/studio/generate). Em caso de erro,
   * aiHtml fica como está (null → o modelo padrão continua valendo) e o
   * erro amigável da rota aparece na Etapa 3. */
  async function generateWithAi() {
    if (!ready || aiGenerating) return;
    setAiGenerating(true); setAiError(null);
    try {
      let token: string | null = null;
      try {
        const { getSupabase } = await import("../../lib/supabase");
        const sb = getSupabase();
        if (sb) {
          const { data } = await sb.auth.getSession();
          token = data.session?.access_token ?? null;
        }
      } catch {
        /* sem sessão legível: a rota devolve 401 com mensagem amigável */
      }
      let res: Response;
      try {
        res = await fetch("/api/studio/generate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            name: name.trim(),
            niche,
            city: city.trim(),
            uf,
            // País do negócio — decide o idioma do site gerado. Vem do
            // lead quando o Studio foi aberto a partir dele (Hunter
            // mundial); senão, UF brasileira preenchida implica Brasil.
            ...(lead?.country ? { country: lead.country } : uf ? { country: "Brasil" } : {}),
            whatsapp: whats,
            services: list,
            headline: headline.trim(),
            about: about.trim(),
            theme: { bg: th.bg, fg: th.fg, ac: th.ac },
          }),
        });
      } catch {
        setAiError("Não consegui falar com o servidor agora. Verifique a conexão e tente de novo — ou use o modelo padrão.");
        return;
      }
      let data: any = null;
      try { data = await res.json(); } catch { /* corpo vazio */ }
      if (!res.ok) {
        const msg = typeof data?.error === "string" && data.error
          ? data.error
          : "Não foi possível gerar o site com IA agora. Tente de novo — ou use o modelo padrão.";
        // 503 = IA não configurada: a mensagem também oferece o modelo padrão.
        setAiError(res.status === 503 ? `${msg} Você pode continuar com o modelo padrão — ele funciona sem a IA.` : msg);
        return;
      }
      if (typeof data?.html !== "string" || !data.html) {
        setAiError("A IA não devolveu o site. Tente de novo — ou use o modelo padrão.");
        return;
      }
      setAiHtml(data.html); setAiError(null); setAiStale(false);
    } finally {
      setAiGenerating(false);
    }
  }
  async function download() {
    setMarkWarning(null);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([currentHtml()], { type: "text/html" }));
    a.download = (biz.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site") + ".html"; a.click(); URL.revokeObjectURL(a.href);
    // Site gerado a partir de um lead: marca o lead como "com site" para
    // a lista de Leads mostrar o selo "Site criado". O arquivo é apenas
    // baixado — nada é publicado online aqui.
    await markLeadSiteDone(false);
  }
  /** Marca o lead como "com site" (selo "Site criado" na lista de Leads).
   * Falha na marcação NÃO é engolida: vira aviso não-bloqueante no passo 4.
   * Quando o site foi publicado online (published=true), também marca o
   * lead como publicado (setLeadHasPublishedSite, contrato do lote) —
   * SÓ no sucesso da publicação, nunca no download. */
  async function markLeadSiteDone(published: boolean) {
    if (!lead) return;
    try {
      await setLeadHasSite(lead.id, true);
      setSiteDone(true);
      if (published) {
        const mod = await import("../../lib/data");
        const setPublished = (mod as unknown as { setLeadHasPublishedSite?: unknown }).setLeadHasPublishedSite;
        if (typeof setPublished !== "function") throw new Error("função de marcação de publicação indisponível");
        await (setPublished as (id: string, value: boolean) => Promise<void>)(lead.id, true);
      }
    } catch {
      setMarkWarning("Site gerado/publicado, mas não consegui marcar o lead — tente de novo");
    }
  }
  /** Publica o site ONLINE de verdade (upload para o bucket público `sites`).
   * A URL só é mostrada depois do upload bem-sucedido; sem bucket, mostra
   * o erro amigável — nunca afirma que publicou sem ter subido o arquivo. */
  async function publish() {
    if (!ready || publishing) return;
    setPublishing(true); setPublishError(null); setMarkWarning(null);
    try {
      const res = await publishSite({ leadId: lead?.id ?? null, html: currentHtml(), name: biz });
      setPublishedUrl(res.url);
      setPublishedStale(false);
      setAiStale(false);
      await markLeadSiteDone(true);
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : "Não foi possível publicar o site agora.");
    } finally {
      setPublishing(false);
    }
  }

  const checks: [string, boolean][] = [["Nome da empresa", !!name.trim()], ["WhatsApp para contato", !!wa], ["Título do site" + (aiHtml && !headline.trim() ? " (via IA)" : ""), !!aiHtml || !!headline.trim()], ["Pelo menos um serviço" + (aiHtml && list.length === 0 ? " (via IA)" : ""), !!aiHtml || list.length > 0]];
  const doneCount = checks.filter(([, ok]) => ok).length;
  const mobile = device === "mobile";
  return (
    <div className="space-y-5">
      <PageHeader eyebrow="VIPER Studio · Criação com IA" title="VIPER Studio" description="Crie o site da empresa em 4 etapas, confira a prévia e publique online ou baixe o arquivo pronto." />
      {lead && (
        <div className="card-premium p-3 sm:p-4 flex flex-wrap items-center gap-3 fade-up">
          <span className="grid place-items-center w-10 h-10 shrink-0 rounded-xl bg-emerald-400 text-black font-bold text-lg shadow-[0_0_20px_-4px_rgba(43,240,154,.7)]" aria-hidden="true">✦</span>
          <p className="min-w-0 flex-1 text-sm leading-snug">
            <span className="flex flex-wrap items-center gap-2">
              <span>Criando site para <b className="text-white">{lead.name}</b></span>
              {typeof lead.score === "number" && <span className="badge badge-green">Lead Score {lead.score}</span>}
            </span>
            <span className="block text-xs text-zinc-400 mt-1">Dados do lead já preenchidos — revise e ajuste como quiser.</span>
          </p>
          <button type="button" className="btn-ghost !py-2 !px-3 text-xs shrink-0" onClick={clearLead}>Começar do zero</button>
        </div>
      )}
      <nav aria-label="Etapas" className="card p-4 sm:p-5 fade-up">
        <div className="stepper">{STEPS.map(([s, d], i) => (
          <div key={s} className="contents">
            <button type="button" className="step-dot" data-state={step === i + 1 ? "active" : step > i + 1 ? "done" : "todo"} aria-current={step === i + 1 ? "step" : undefined} onClick={() => setStep(i + 1)} aria-label={`Etapa ${i + 1}: ${s}`}>{step > i + 1 ? "✓" : i + 1}</button>
            <span className="hidden sm:flex flex-col leading-tight min-w-0">
              <span className={`text-sm ${step === i + 1 ? "font-bold text-emerald-300" : step > i + 1 ? "font-semibold text-zinc-300" : "text-zinc-500"}`}>{s}</span>
              <span className="text-[11px] text-zinc-600">{d}</span>
            </span>
            {i < STEPS.length - 1 && <span className="step-line" data-done={step > i + 1} />}
          </div>))}</div>
        <div className="flex items-baseline justify-between gap-3 mt-4">
          <p className="text-sm min-w-0"><span className="font-bold text-white">Etapa {step} de 4</span> <span className="text-zinc-400">— {STEPS[step - 1][0]} · {STEPS[step - 1][1]}</span></p>
          <span className="mono text-xs text-emerald-300 shrink-0">{step * 25}%</span>
        </div>
        <div className="funnel-track mt-2" aria-hidden="true"><div className="funnel-seg" style={{ width: `${(step / 4) * 100}%`, background: "linear-gradient(90deg,#2bf09a,#12c47a)" }} /></div>
      </nav>
      <div className="grid lg:grid-cols-[minmax(0,26rem)_1fr] gap-4 items-start">
        <section key={step} className="card p-5 space-y-4 fade-up" aria-label={STEPS[step - 1][0]}>
          <div>
            <span className="eyebrow">Etapa {step} de 4 · {STEPS[step - 1][0]}</span>
            <h2 className="section-title mt-1.5">{STEPS[step - 1][1]}</h2>
            <p className="hint mt-1">{STEP_HINTS[step - 1]}</p>
          </div>
          <div className="border-t border-white/5" aria-hidden="true" />
          {step === 1 && <div className="space-y-3.5">
            <label>Nome da empresa<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Barbearia Corte Fino" /></label>
            <label>Nicho<select value={niche} onChange={e => setNiche(e.target.value)}>{nicheOffList && <option value={niche}>{niche} (fora da lista)</option>}{NICHE_GROUPS.map(g => <optgroup key={g.group} label={g.group}>{g.niches.map(n => <option key={n}>{n}</option>)}</optgroup>)}</select></label>
            {nicheOffList && <p className="hint text-amber-300">Nicho do lead fora da lista — revise antes de publicar.</p>}
            <label>Cidade<select value={city} onChange={e => setCity(e.target.value)}><option value="">Não sei</option>{cityOptions.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>Estado<select value={uf} onChange={e => { setUf(e.target.value); setUfWarning(null); }}><option value="">Não sei</option>{UFS.map(u => <option key={u} value={u}>{u}</option>)}</select></label>
            {ufWarning && <p className="hint text-amber-300">Estado do lead (“{ufWarning}”) não reconhecido — escolha na lista.</p>}
            <label>WhatsApp<input inputMode="tel" value={whats} onChange={e => setWhats(e.target.value)} placeholder="(85) 99999-9999" /></label>
          </div>}
          {step === 2 && <div className="space-y-2.5">{Object.keys(THEMES).map(k => (
            <button key={k} type="button" onClick={() => setTheme(k)} aria-pressed={theme === k} className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-center gap-3 transition hover-lift ${theme === k ? "border-emerald-400 bg-emerald-500/10 shadow-[0_0_24px_-8px_rgba(43,240,154,.5)]" : "border-white/10 hover:border-white/25"}`}>
              <span className="relative w-11 h-11 rounded-xl border border-white/15 shrink-0 overflow-hidden" style={{ background: THEMES[k].bg }} aria-hidden="true">
                <span className="absolute inset-0 grid place-items-center text-base font-bold" style={{ color: THEMES[k].fg }}>Aa</span>
                <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 h-1 w-6 rounded-full" style={{ background: THEMES[k].ac }} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-white truncate">{k}</span>
                <span className="mt-0.5 flex items-center gap-1.5" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full border border-white/25" style={{ background: THEMES[k].bg }} />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: THEMES[k].fg }} />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: THEMES[k].ac }} />
                  <span className="text-[11px] text-zinc-500 ml-1">fundo · texto · destaque</span>
                </span>
              </span>
              {theme === k
                ? <span className="badge badge-green shrink-0">✓ Selecionado</span>
                : <span className="w-5 h-5 rounded-full border border-white/20 shrink-0" aria-hidden="true" />}
            </button>))}
            <p className="hint pt-1">O tema muda as cores do site inteiro — a prévia ao lado mostra na hora.</p>
          </div>}
          {step === 3 && <div className="space-y-3.5">
            <div className="space-y-2">
              <button type="button" className="btn btn-shine anim-glow w-full text-[15px]" onClick={generateWithAi} disabled={aiGenerating || !ready}>{aiGenerating ? "✨ Gerando com IA…" : "✨ Gerar com IA"}</button>
              {!ready && <p className="hint text-center">Preencha o nome da empresa na Etapa 1 para gerar o site com IA.</p>}
              {aiGenerating && <p className="hint text-center">A IA está criando o site… pode levar até uns 3 minutos no pior caso (geralmente bem menos). Não feche esta tela.</p>}
              {aiError && <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug space-y-2">
                <p>{aiError}</p>
                <button type="button" className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => setAiError(null)}>Usar o modelo padrão</button>
              </div>}
              {aiHtml && !aiError && <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-200 leading-snug">✓ Site criado com IA</p>}
              {aiStale && aiHtml && <p className="hint text-amber-300">Os dados mudaram — gere de novo com a IA para atualizar o site.</p>}
            </div>
            <div>
              <p className="text-xs font-bold text-zinc-400 mb-2">Modelos de texto</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className="chip" onClick={() => applyPreset("acolhimento")}>Modelo: Acolhimento</button>
                <button type="button" className="chip" onClick={() => applyPreset("promocao")}>Modelo: Promoção</button>
                <button type="button" className="chip" onClick={() => applyPreset("premium")}>Modelo: Premium</button>
              </div>
            </div>
            <label>Título principal<input value={headline} onChange={e => setHeadline(e.target.value)} placeholder={`${niche} com atendimento profissional`} /></label>
            <label>Sobre a empresa<textarea rows={4} value={about} onChange={e => setAbout(e.target.value)} placeholder="Conte em poucas linhas o que a empresa faz." /></label>
            <label>Serviços (um por linha)<textarea rows={4} value={services} onChange={e => setServices(e.target.value)} placeholder={"Corte masculino\nBarba\nPlataforma de agendamento"} /></label>
            <div>
              <button type="button" className="btn-ghost w-full" onClick={suggest}>Preencher com texto modelo</button>
              <p className="hint mt-2 text-center">Texto modelo pronto (não é gerado por IA); edite como quiser.</p>
            </div>
          </div>}
          {step === 4 && <div className="space-y-3">
            <ul className="space-y-1.5">{checks.map(([l, ok]) => (
              <li key={l} className="flex items-center gap-2.5 text-sm rounded-xl border border-white/5 bg-white/[.02] px-3 py-2.5">
                <span className={`grid place-items-center w-5 h-5 rounded-full text-[11px] shrink-0 ${ok ? "bg-emerald-400 text-black" : "border border-zinc-600 text-zinc-600"}`}>{ok ? "✓" : ""}</span>
                <span className={ok ? "text-zinc-200" : "text-zinc-500"}>{l}</span>
                <span className={`ml-auto badge shrink-0 ${ok ? "badge-green" : "badge-gray"}`}>{ok ? "Pronto" : "Falta"}</span>
              </li>))}
            </ul>
            <p className="hint">{doneCount} de {checks.length} itens prontos{doneCount === checks.length ? " — tudo certo para publicar ou baixar." : "."}</p>
            <button type="button" className="btn btn-shine anim-glow w-full text-[15px]" onClick={publish} disabled={!ready || publishing}>{publishing ? "Publicando…" : "↗ Publicar online"}</button>
            <button type="button" className="btn btn-shine anim-glow w-full text-[15px]" onClick={download} disabled={!ready}>↓ Baixar site (HTML)</button>
            {!ready && <p className="hint text-center">Preencha o nome da empresa na Etapa 1 para liberar a publicação e o download.</p>}
            {publishedUrl && <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-200 leading-snug space-y-1.5">
              <p>{publishedStale ? "Versão publicada (pode estar desatualizada — publique de novo após editar)" : "✓ Site publicado online!"}</p>
              <a href={publishedUrl} target="_blank" rel="noreferrer" className="block font-bold text-white underline underline-offset-2 break-all">Ver site online ↗</a>
              <p className="text-xs text-emerald-200/70 break-all">{publishedUrl}</p>
            </div>}
            {publishError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug">{publishError}</p>}
            {markWarning && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200 leading-snug">⚠ {markWarning}</p>}
            {siteDone && lead && <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-3 py-2.5 text-sm text-emerald-200 leading-snug">✓ Site gerado para <b>{lead.name}</b>{publishedUrl ? " e publicado online" : " e baixado"}. O lead agora mostra “Site criado” na lista de Leads.</p>}
            <p className="hint">Publicar online deixa o site num endereço público da Viper AI. Baixar salva o arquivo HTML no seu aparelho — nada é publicado sem você confirmar.</p>
          </div>}
          <div className="flex gap-2 pt-3 border-t border-white/5">
            <button type="button" className="btn-ghost" onClick={() => setStep(Math.max(1, step - 1))} disabled={step === 1}>← Voltar</button>
            <button type="button" className="btn flex-1" onClick={() => setStep(Math.min(4, step + 1))} disabled={step === 4}>{step === 3 ? "Revisar →" : "Avançar →"}</button>
          </div>
        </section>
        <section className="min-w-0 fade-up-1" aria-label="Prévia do site">
          <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <h2 className="section-title">Prévia ao vivo</h2>
              <span className="badge badge-green"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" aria-hidden="true" /> Ao vivo</span>
              {aiHtml && <span className="badge badge-green">✨ Criado com IA</span>}
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Tamanho da prévia"><button type="button" className="chip" aria-pressed={!mobile} onClick={() => setDevice("desktop")}>Computador</button><button type="button" className="chip" aria-pressed={mobile} onClick={() => setDevice("mobile")}>Celular</button></div>
            {aiHtml && <button type="button" className="chip" onClick={() => { setAiHtml(null); setAiStale(false); setAiError(null); }}>Voltar ao modelo padrão</button>}
          </div>
          <div className="browser-frame mx-auto transition-all duration-300" style={{ maxWidth: mobile ? 340 : "100%" }}>
            <div className="browser-bar">
              <span className="browser-dot" /><span className="browser-dot" /><span className="browser-dot" />
              <span className="browser-url">{publishedUrl ?? "prévia do site"}</span>
              <span className="text-[11px] text-zinc-500 hidden sm:block shrink-0">{mobile ? "Celular" : "Computador"}</span>
            </div>
            {aiHtml ? (
              <iframe srcDoc={aiHtml} sandbox="" title="Prévia do site gerado pela IA" style={{ width: "100%", height: 480, border: 0, display: "block", background: "#fff" }} />
            ) : (
            <div style={{ background: th.bg, color: th.fg }}>
              <div className="flex justify-between items-center gap-3 px-5 py-3.5 text-sm border-b" style={{ borderColor: th.fg + "22" }}>
                <b className="truncate">{biz}</b>
                <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: th.ac, color: th.bg }}>Contato</span>
              </div>
              <div className="px-5 sm:px-8 py-9">
                <div className="text-xs font-bold uppercase tracking-wider opacity-60">{niche}{city.trim() ? ` · ${city.trim()}` : ""}</div>
                <h3 className="text-2xl sm:text-[1.7rem] font-bold mt-2 leading-tight">{title}</h3>
                <p className="text-sm opacity-80 mt-3 max-w-md leading-relaxed">{desc}</p>
                <span className="inline-block mt-6 rounded-lg px-4 py-2.5 text-sm font-bold" style={{ background: th.ac, color: th.bg }}>Chamar no WhatsApp</span>
              </div>
              <div className="px-5 sm:px-8 pb-8">
                <div className="text-xs uppercase tracking-wider opacity-60 mb-3">Serviços</div>
                <div className={`grid gap-2 ${mobile ? "" : "sm:grid-cols-2"}`}>{(list.length ? list : ["Seu primeiro serviço", "Seu segundo serviço"]).map((s, i) => (
                  <div key={i} className="rounded-lg px-3 py-2.5 text-sm flex items-baseline gap-2" style={{ background: th.card, opacity: list.length ? 1 : .5 }}>
                    <span className="font-bold shrink-0" style={{ color: th.ac }}>{String(i + 1).padStart(2, "0")}</span>
                    <span className="min-w-0">{s}</span>
                  </div>))}
                </div>
              </div>
              <div className="px-5 py-3 text-xs opacity-50 border-t flex justify-between gap-3" style={{ borderColor: th.fg + "22" }}>
                <span>© {new Date().getFullYear()} {biz}</span>
                <span className="truncate">{niche}</span>
              </div>
            </div>
            )}
          </div>
          {aiStale && aiHtml && <p className="hint mt-2.5 text-center text-amber-300">Os dados mudaram — gere de novo com a IA para atualizar o site.</p>}
          <p className="hint mt-2.5 text-center">{aiHtml ? "Pré-visualização — mostrando a versão criada com IA; o arquivo baixado usa este mesmo conteúdo." : "Pré-visualização — o arquivo baixado usa este mesmo conteúdo."}</p>
        </section>
      </div>
      <section className="card p-5 space-y-3 fade-up-2 proposal-print-area">
        <div className="flex items-start gap-3">
          <span className="icon-chip" aria-hidden="true">✉</span>
          <div className="min-w-0 flex-1">
            <h2 className="section-title">Mensagem de proposta</h2>
            <p className="hint mt-0.5">Texto pronto para enviar ao cliente — copie e cole no WhatsApp, ou imprima em PDF.</p>
          </div>
          <span className="badge badge-green ml-auto shrink-0 hidden sm:inline-flex">Pronta para enviar</span>
        </div>
        <p className="text-sm rounded-xl bg-black/40 border border-white/5 border-l-2 p-3.5 leading-relaxed" style={{ borderLeftColor: "#2bf09a" }}>{proposal}</p>
        <div className="flex flex-wrap gap-2 no-print">
          <button type="button" className="btn hover-lift w-full sm:w-auto" onClick={() => { navigator.clipboard?.writeText(proposal); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>{copied ? "✓ Copiado" : "Copiar texto"}</button>
          <button type="button" className="btn-ghost hover-lift w-full sm:w-auto" onClick={() => window.print()}>🖨 Imprimir proposta (PDF)</button>
        </div>
        <style>{`@media print { body * { visibility: hidden !important; } .proposal-print-area, .proposal-print-area * { visibility: visible !important; } .proposal-print-area { position: absolute !important; top: 0; left: 0; width: 100%; background: #fff !important; color: #111 !important; border-color: #ccc !important; box-shadow: none !important; } .proposal-print-area p { background: #fff !important; color: #111 !important; border-color: #ccc !important; } .no-print { display: none !important; } .space-y-5 > :not(.proposal-print-area) { display: none !important; } }`}</style>
      </section>
    </div>
  );
}

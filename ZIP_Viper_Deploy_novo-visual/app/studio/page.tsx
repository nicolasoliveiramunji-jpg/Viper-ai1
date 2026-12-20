"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import PageHeader from "../../components/ui/PageHeader";
import { ScoreBadge } from "../../components/ui/ScoreRing";
import TrialBanner, { TrialPaywallModal } from "../../components/TrialBanner";
import { hasActivePaidPlan, notifyTrialChanged, TRIAL_EXHAUSTED_CODE } from "../../lib/trial-shared";
import { loadOwnProfile } from "../../lib/profile";
import { ALL_NICHES, NICHE_GROUPS } from "../../lib/niches";
import { listLeads, setLeadHasSite, type LeadRec } from "../../lib/data";
import { publishSite } from "../../lib/sites";
import { waDigits } from "../../lib/score";
import { SITE_LANGUAGES, SITE_STRINGS, htmlLangFor, languageForCountry, type SiteLang } from "../../lib/site-i18n";
import { SITE_TEMPLATES, renderTemplateSite, MAX_SHOP_PRODUCTS, type TemplateId, type BookingConfig, type ShopConfig } from "../../lib/site-templates";
import { copyText } from "../../lib/clipboard";
import { PHOTO_PLACES, autoDistribute, photoPlaceInfo, photoPlaceLabel, suggestPlace, type PhotoPlace } from "../../lib/photo-placement";

const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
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
function normalizeUf(raw: string): string {
  const t = raw.trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (UFS.includes(t)) return t;
  return STATE_NAMES[t] ?? "";
}
const CAPITALS = ["Rio Branco", "Maceió", "Macapá", "Manaus", "Salvador", "Fortaleza", "Brasília", "Vitória", "Goiânia", "São Luís", "Cuiabá", "Campo Grande", "Belo Horizonte", "Belém", "João Pessoa", "Curitiba", "Recife", "Teresina", "Rio de Janeiro", "Natal", "Porto Alegre", "Porto Velho", "Boa Vista", "Florianópolis", "São Paulo", "Aracaju", "Palmas"];
const THEMES: Record<string, { bg: string; fg: string; ac: string; card: string }> = {
  "Escuro verde": { bg: "#060907", fg: "#e6eefc", ac: "#22d3ee", card: "rgba(255,255,255,.05)" },
  "Claro limpo": { bg: "#f6f7f5", fg: "#14201a", ac: "#0891b2", card: "rgba(0,0,0,.05)" },
  "Escuro dourado": { bg: "#0b0906", fg: "#f3ead9", ac: "#d8a94b", card: "rgba(255,255,255,.05)" },
};
/** Chips de estilo: preenchem a descrição + modelo pronto + tema da IA. */
const STYLE_CHIPS: { label: string; prompt: string; template: TemplateId; theme: string }[] = [
  { label: "Escuro premium", prompt: "visual escuro premium, preto profundo com verde neon, cara de marca forte", template: "dark-premium", theme: "Escuro verde" },
  { label: "Claro e limpo", prompt: "visual claro e limpo, fundo claro, verde suave, leitura fácil", template: "light-clean", theme: "Claro limpo" },
  { label: "Colorido", prompt: "visual colorido e marcante, gradiente roxo e laranja, impossível ignorar", template: "bold-color", theme: "Escuro verde" },
  { label: "Minimalista", prompt: "visual minimalista, branco e preto, muito espaço, elegância sem esforço", template: "minimal", theme: "Claro limpo" },
  { label: "Dourado luxo", prompt: "visual dourado luxo, preto quente com dourado, fonte serifada elegante", template: "luxury-gold", theme: "Escuro dourado" },
  { label: "Vibrante", prompt: "visual vibrante e alegre, rosa e ciano, cantos bem redondos", template: "vibrant", theme: "Claro limpo" },
];

/** Modelos recomendados por nicho (ordem = preferência). Os 3 primeiros
 *  ganham o selo "Recomendado para <nicho>" e a lista é ordenada assim. */
function recommendedTemplateOrder(niche: string): TemplateId[] {
  const n = niche.toLowerCase();
  if (n.includes("barbearia") || n.includes("barber") || n.includes("tatuagem")) return ["luxury-gold", "dark-premium", "minimal", "bold-color", "light-clean", "vibrant"];
  if (n.includes("salão") || n.includes("salao") || n.includes("beleza") || n.includes("cabeleire") || n.includes("estética") || n.includes("estetica") || n.includes("unha")) return ["vibrant", "luxury-gold", "light-clean", "minimal", "dark-premium", "bold-color"];
  if (n.includes("academia") || n.includes("crossfit") || n.includes("personal") || n.includes("luta") || n.includes("esporte")) return ["bold-color", "dark-premium", "vibrant", "luxury-gold", "light-clean", "minimal"];
  if (n.includes("restaurante") || n.includes("pizzaria") || n.includes("hamburg") || n.includes("cafeteria") || n.includes("padaria") || n.includes("lanche") || n.includes("açaí") || n.includes("acai")) return ["bold-color", "luxury-gold", "dark-premium", "light-clean", "vibrant", "minimal"];
  if (n.includes("clínica") || n.includes("clinica") || n.includes("dentista") || n.includes("saúde") || n.includes("saude") || n.includes("médic") || n.includes("medic") || n.includes("fisio")) return ["light-clean", "minimal", "vibrant", "dark-premium", "luxury-gold", "bold-color"];
  if (n.includes("pet") || n.includes("veterin")) return ["vibrant", "light-clean", "bold-color", "minimal", "dark-premium", "luxury-gold"];
  if (n.includes("loja") || n.includes("roupas") || n.includes("mercado") || n.includes("moda") || n.includes("varejo")) return ["bold-color", "vibrant", "minimal", "light-clean", "dark-premium", "luxury-gold"];
  if (n.includes("hotel") || n.includes("pousada") || n.includes("turismo")) return ["luxury-gold", "minimal", "light-clean", "dark-premium", "vibrant", "bold-color"];
  return ["dark-premium", "light-clean", "bold-color", "luxury-gold", "vibrant", "minimal"];
}
/** Termo de busca (inglês) das fotos ilustrativas por nicho. */
function stockQueryFor(niche: string): string {
  const n = niche.toLowerCase();
  if (n.includes("barbearia") || n.includes("barber")) return "barbershop barber haircut";
  if (n.includes("salão") || n.includes("salao") || n.includes("beleza") || n.includes("cabeleire")) return "hair salon beauty";
  if (n.includes("academia") || n.includes("crossfit") || n.includes("personal")) return "gym fitness training";
  if (n.includes("pet") || n.includes("veterin")) return "dog grooming pet shop";
  if (n.includes("restaurante") || n.includes("pizzaria") || n.includes("hamburg")) return "restaurant food dish";
  if (n.includes("cafeteria") || n.includes("padaria")) return "coffee shop bakery";
  if (n.includes("clínica") || n.includes("clinica") || n.includes("dentista") || n.includes("saúde")) return "modern clinic interior";
  if (n.includes("loja") || n.includes("roupas") || n.includes("mercado")) return "retail store shop interior";
  if (n.includes("tatuagem")) return "tattoo studio";
  if (n.includes("hotel") || n.includes("pousada")) return "hotel room hospitality";
  return niche.trim() || "small business";
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Photo Hub: 4 fontes, até 12 fotos; cada foto tem um LUGAR no site. */
const MAX_PHOTOS = 12;
type PhotoSource = "upload" | "company" | "stock" | "ai";
type PhotoFocus = "center" | "top" | "bottom";
interface StudioPhoto { url: string; alt: string; source: PhotoSource; attribution?: string; focus?: PhotoFocus; place: PhotoPlace }
type NewPhoto = Omit<StudioPhoto, "place"> & { place?: PhotoPlace };
/** Produto da Loja do site (nome, preço opcional, foto do hub). */
interface ProductDraft { name: string; price: string; description: string; photoUrl: string }
const DAY_LABELS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const PHOTO_BADGES: Record<PhotoSource, string> = {
  upload: "Empresa",
  company: "Empresa · link",
  stock: "Ilustrativa",
  ai: "IA",
};
const PHOTO_BADGE_TITLES: Record<PhotoSource, string> = {
  upload: "Foto real da empresa (enviada do aparelho)",
  company: "Foto da empresa (link)",
  stock: "Foto ilustrativa do nicho — não é da empresa",
  ai: "Imagem ilustrativa gerada por IA — não é foto da empresa",
};
/** Checklist da fonte 3 (pedir fotos à empresa). */
const ASK_PHOTOS: [string, string][] = [
  ["Fachada", "de frente, de dia, foto deitada (horizontal) — vira a capa"],
  ["Interior", "o espaço amplo, arrumado e bem iluminado"],
  ["Serviço em ação", "atendendo um cliente de verdade"],
  ["Equipe", "quem atende, sorrindo para a câmera"],
  ["Produto / resultado", "o melhor trabalho ou produto, de perto"],
];

export default function Studio() {
  // Duas páginas: /studio = criar (dados + gerar/modelos + prévia);
  // /studio/editar = editar (fotos, textos, cores, agendamento/loja,
  // publicar/baixar). O rascunho na sessão leva o site de uma pra outra.
  const pathname = usePathname();
  const router = useRouter();
  const editMode = (pathname ?? "").startsWith("/studio/editar");
  const [hydrated, setHydrated] = useState(false);
  // Tela única (sem fluxo travado): prévia visível desde o início,
  // inclusive no celular — o botão só esconde se a pessoa quiser.
  const [showPreview, setShowPreview] = useState(true);
  const [name, setName] = useState(""); const [niche, setNiche] = useState("Barbearia"); const [city, setCity] = useState(""); const [uf, setUf] = useState(""); const [whats, setWhats] = useState("");
  const [theme, setTheme] = useState("Escuro verde");
  const [headline, setHeadline] = useState(""); const [about, setAbout] = useState(""); const [services, setServices] = useState("");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [copied, setCopied] = useState(false);
  const [whatsCopied, setWhatsCopied] = useState(false);
  const copyWhats = async () => { if (!whats.trim()) return; const ok = await copyText(whats.trim()); setWhatsCopied(ok); if (ok) setTimeout(() => setWhatsCopied(false), 1800); };
  const [copyError, setCopyError] = useState("");
  const [lead, setLead] = useState<LeadRec | null>(null);
  const [siteDone, setSiteDone] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [publishedStale, setPublishedStale] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [aiHtml, setAiHtml] = useState<string | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  // Fallback honesto: IA falhou → modelo pronto do nicho aplicado na
  // hora, com aviso claro de que NÃO foi a IA. Ninguém fica preso.
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiRetrying, setAiRetrying] = useState(false);
  const [aiElapsed, setAiElapsed] = useState(0);
  useEffect(() => {
    if (!aiGenerating) { setAiElapsed(0); return; }
    const t0 = Date.now();
    const id = setInterval(() => setAiElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [aiGenerating]);
  const [trialPaywall, setTrialPaywall] = useState(false);
  const [aiStale, setAiStale] = useState(false);
  const [markWarning, setMarkWarning] = useState<string | null>(null);
  const [ufWarning, setUfWarning] = useState<string | null>(null);
  // Novos (2026-12-13): descrição livre, idioma, modelo pronto, fotos,
  // cores personalizadas, horários editáveis e ajuste via IA.
  const [userPrompt, setUserPrompt] = useState("");
  const [language, setLanguage] = useState<SiteLang>("pt");
  const [templateId, setTemplateId] = useState<TemplateId | null>(null);
  const [photos, setPhotos] = useState<StudioPhoto[]>([]);
  const photosRef = useRef<StudioPhoto[]>([]);
  const [photoBusy, setPhotoBusy] = useState<PhotoSource | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const [photoLink, setPhotoLink] = useState("");
  const [dropActive, setDropActive] = useState(false);
  const [dragPhotoIdx, setDragPhotoIdx] = useState<number | null>(null);
  const [slotPicker, setSlotPicker] = useState<PhotoPlace | null>(null);
  const pendingPlaceRef = useRef<PhotoPlace | null>(null);
  const [askChecked, setAskChecked] = useState<boolean[]>(ASK_PHOTOS.map(() => true));
  const [askCopied, setAskCopied] = useState(false);
  const [customBg, setCustomBg] = useState("");
  const [customAc, setCustomAc] = useState("");
  const [hoursText, setHoursText] = useState("");
  // Agendamento + Loja nos sites dos clientes (2026-12-14).
  const [bookingOn, setBookingOn] = useState(false);
  const [slotMinutes, setSlotMinutes] = useState(60);
  const [advanceDays, setAdvanceDays] = useState(15);
  const [openHour, setOpenHour] = useState(9);
  const [closeHour, setCloseHour] = useState(18);
  const [bookingDays, setBookingDays] = useState<boolean[]>([true, true, true, true, true, true, false]);
  const [shopOn, setShopOn] = useState(false);
  const [products, setProducts] = useState<ProductDraft[]>([]);
  const [editOpen, setEditOpen] = useState(true);
  const [editInstruction, setEditInstruction] = useState("");
  // Chat de personalização (tela cheia /studio/editar): a pessoa fala
  // o que quer mudar, a IA ajusta pelo mesmo endpoint de geração com
  // editInstruction e a prévia atualiza. Falhou = site atual mantido.
  type ChatMsg = { role: "user" | "ai"; text: string };
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([
    { role: "ai", text: "Pronto! Esse é o seu site. Me fala o que você quer mudar — cor, título, foto de capa, deixar mais premium… eu aplico aqui na hora e você confere na prévia." },
  ]);
  const [chatInput, setChatInput] = useState("");
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const goPersonalizeRef = useRef(false);
  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatMessages, aiGenerating]);
  const leadLoadedRef = useRef(false);
  useEffect(() => {
    if (leadLoadedRef.current) return;
    leadLoadedRef.current = true;
    let id: string | null = null;
    try { id = new URLSearchParams(window.location.search).get("lead"); } catch { /* sem query */ }
    // Rascunho da sessão: restaura também o site gerado (IA/modelo),
    // fotos e ajustes — é o que leva o site de /studio pra /studio/editar.
    try {
      const rawStudio = window.sessionStorage.getItem("aurora-studio-draft");
      const rawTeste = window.sessionStorage.getItem("aurora-teste-draft");
      const d = rawStudio ? JSON.parse(rawStudio) : rawTeste ? JSON.parse(rawTeste) : null;
      if (d && typeof d === "object" && (!id || d.leadId === id)) {
        if (!id) {
          if (typeof d.name === "string" && d.name) setName(d.name);
          if (typeof d.niche === "string" && d.niche) setNiche(d.niche);
          if (typeof d.city === "string") setCity(d.city);
          if (typeof d.uf === "string") setUf(d.uf);
          if (typeof d.whats === "string") setWhats(d.whats);
          if (typeof d.whatsapp === "string" && d.whatsapp) setWhats(d.whatsapp);
          if (typeof d.headline === "string") setHeadline(d.headline);
          if (typeof d.about === "string") setAbout(d.about);
          if (typeof d.services === "string") setServices(d.services);
          if (typeof d.theme === "string" && THEMES[d.theme]) setTheme(d.theme);
          if (typeof d.userPrompt === "string") setUserPrompt(d.userPrompt);
          if (typeof d.hoursText === "string") setHoursText(d.hoursText);
        }
        if (typeof d.aiHtml === "string" && d.aiHtml) setAiHtml(d.aiHtml);
        if (typeof d.templateId === "string" && SITE_TEMPLATES.some(t => t.id === d.templateId)) setTemplateId(d.templateId as TemplateId);
        if (Array.isArray(d.photos)) {
          const restored = d.photos.filter((x: any) => x && typeof x.url === "string" && PHOTO_PLACES.some(pl => pl.id === x.place)).slice(0, MAX_PHOTOS);
          if (restored.length) updatePhotos(() => restored);
        }
        if (typeof d.language === "string" && SITE_LANGUAGES.some(l => l.code === d.language)) setLanguage(d.language as SiteLang);
        if (typeof d.customBg === "string") setCustomBg(d.customBg);
        if (typeof d.customAc === "string") setCustomAc(d.customAc);
        if (typeof d.bookingOn === "boolean") setBookingOn(d.bookingOn);
        if (typeof d.slotMinutes === "number") setSlotMinutes(d.slotMinutes);
        if (typeof d.advanceDays === "number") setAdvanceDays(d.advanceDays);
        if (typeof d.openHour === "number") setOpenHour(d.openHour);
        if (typeof d.closeHour === "number") setCloseHour(d.closeHour);
        if (Array.isArray(d.bookingDays) && d.bookingDays.length === 7) setBookingDays(d.bookingDays.map(Boolean));
        if (typeof d.shopOn === "boolean") setShopOn(d.shopOn);
        if (Array.isArray(d.products)) setProducts(d.products.filter((x: any) => x && typeof x.name === "string").slice(0, MAX_SHOP_PRODUCTS));
        if (typeof d.publishedUrl === "string" && d.publishedUrl) setPublishedUrl(d.publishedUrl);
        if (typeof d.aiNotice === "string" && d.aiNotice) setAiNotice(d.aiNotice);
        if (Array.isArray(d.chatMessages)) {
          const msgs = d.chatMessages.filter((m: any) => m && (m.role === "user" || m.role === "ai") && typeof m.text === "string").slice(-40);
          if (msgs.length) setChatMessages(msgs);
        }
      }
    } catch { /* rascunho ilegível: abre em branco */ }
    setHydrated(true);
    if (!id) return;
    listLeads().then(all => {
      const l = all.find(x => x.id === id);
      if (!l) return;
      setLead(l);
      setName(l.name);
      if (l.niche) setNiche(l.niche);
      setCity(l.city ?? "");
      if (l.state?.trim()) {
        const normUf = normalizeUf(l.state);
        if (normUf) setUf(normUf);
        else setUfWarning(l.state.trim());
      }
      setWhats(l.whatsapp ?? l.phone ?? "");
      // Idioma padrão pelo país do lead (EUA → inglês, Espanha → espanhol…).
      setLanguage(languageForCountry(l.country));
      const where = l.city?.trim() ? ` em ${l.city.trim()}` : "";
      setHeadline(`${l.niche || "Negócio"} de confiança${where}`);
      setAbout(`A ${l.name.trim()} cuida de cada cliente com atenção e qualidade. Chame no WhatsApp e agende o seu atendimento.`);
      setServices("Atendimento personalizado\nAgendamento pelo WhatsApp\nResultado garantido pela equipe");
    }).catch(() => { /* abre em branco */ });
  }, []);
  function clearLead() {
    setLead(null); setSiteDone(false); setPublishedUrl(null); setPublishedStale(false); setPublishError(null); setMarkWarning(null); setUfWarning(null); setAiHtml(null); setAiError(null); setAiNotice(null); setAiStale(false);
    setName(""); setNiche("Barbearia"); setCity(""); setUf(""); setWhats("");
    setHeadline(""); setAbout(""); setServices("");
    setUserPrompt(""); setLanguage("pt"); setTemplateId(null); updatePhotos(() => []); setPhotoError(null); setPhotoNotice(null);
    setPhotoLink(""); setAskChecked(ASK_PHOTOS.map(() => true)); setAskCopied(false); setSlotPicker(null); pendingPlaceRef.current = null;
    setCustomBg(""); setCustomAc(""); setHoursText(""); setEditInstruction("");
    setChatInput(""); setChatMessages([{ role: "ai", text: "Pronto! Esse é o seu site. Me fala o que você quer mudar — cor, título, foto de capa, deixar mais premium… eu aplico aqui na hora e você confere na prévia." }]);
    setBookingOn(false); setSlotMinutes(60); setAdvanceDays(15); setOpenHour(9); setCloseHour(18);
    setBookingDays([true, true, true, true, true, true, false]); setShopOn(false); setProducts([]);
    try { window.sessionStorage.removeItem("aurora-studio-draft"); } catch { /* ignora */ }
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("lead");
      window.history.replaceState(null, "", url.toString());
    } catch { /* ignora */ }
  }
  const th = THEMES[theme];
  const biz = name.trim() || "Sua empresa";
  // WhatsApp: número brasileiro local ganha 55; número já internacional
  // (lead de outro país) fica exatamente como veio.
  const wa = useMemo(() => {
    const d = whats.replace(/\D/g, "");
    if (!d) return "";
    const brazilian = language === "pt" || !!uf || /brasil|brazil/i.test(lead?.country ?? "");
    return brazilian && (d.length === 10 || d.length === 11) ? waDigits(whats) : d;
  }, [whats, language, uf, lead]);
  const cityOptions = useMemo(() => {
    const opts = [...CAPITALS];
    if (city && !opts.includes(city)) opts.unshift(city);
    return opts;
  }, [city]);
  const nicheOffList = niche.trim() !== "" && !ALL_NICHES.includes(niche);
  const photoKey = photos.map(p => `${p.url}:${p.focus ?? "center"}:${p.place}`).join("|");
  useEffect(() => { if (publishedUrl) setPublishedStale(true); if (aiHtml) setAiStale(true); setPublishError(null); },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name, niche, city, uf, whats, theme, headline, about, services, language, userPrompt, templateId, photoKey, customBg, customAc, hoursText, bookingOn, slotMinutes, advanceDays, openHour, closeHour, bookingDays, shopOn, products]);
  // Rascunho do Studio na sessão: trocar de página (/studio <->
  // /studio/editar), de aba ou recarregar não perde nada — inclusive
  // o HTML da IA, o modelo escolhido e as fotos.
  const draftSkipRef = useRef(true);
  useEffect(() => {
    if (draftSkipRef.current) { draftSkipRef.current = false; return; }
    try {
      window.sessionStorage.setItem("aurora-studio-draft", JSON.stringify({
        leadId: lead?.id ?? null,
        name, niche, city, uf, whats, headline, about, services, theme, userPrompt, hoursText,
        aiHtml, templateId, photos, language, customBg, customAc,
        bookingOn, slotMinutes, advanceDays, openHour, closeHour, bookingDays,
        shopOn, products, publishedUrl, aiNotice, chatMessages,
      }));
    } catch { /* segue sem guardar */ }
  }, [lead, name, niche, city, uf, whats, headline, about, services, theme, userPrompt, hoursText,
    aiHtml, templateId, photos, language, customBg, customAc,
    bookingOn, slotMinutes, advanceDays, openHour, closeHour, bookingDays, shopOn, products, publishedUrl, aiNotice, chatMessages]);
  const list = useMemo(() => services.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 6), [services]);
  const title = headline.trim() || `${niche} com atendimento profissional`;
  const desc = about.trim() || `Conheça a ${biz}${city.trim() ? `, em ${city.trim()}` : ""}. Qualidade, atenção e resultado em cada atendimento.`;
  const proposal = `Olá! Sou da AURORA AI. Vi que ${name.trim() || "a sua empresa"} ainda não tem um site profissional. Posso criar um site completo para vocês. Quer ver uma prévia gratuita?`;
  const ready = !!name.trim();
  const strings = SITE_STRINGS[language];

  function suggest() {
    setHeadline(`${niche} de confiança${city.trim() ? ` em ${city.trim()}` : ""}`);
    setAbout(`A ${biz} cuida de cada cliente com atenção e qualidade. Chame no WhatsApp e agende o seu atendimento.`);
    if (!services.trim()) setServices("Atendimento personalizado\nAgendamento pelo WhatsApp\nResultado garantido pela equipe");
  }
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
  function applyStyleChip(chip: typeof STYLE_CHIPS[number]) {
    setTemplateId(chip.template);
    setTheme(chip.theme);
    setUserPrompt(prev => prev.includes(chip.prompt) ? prev : (prev.trim() ? `${prev.trim()}; ${chip.prompt}` : chip.prompt).slice(0, 600));
  }
  /** Modelo padrão simples (fallback de sempre, agora no idioma escolhido). */
  function html(): string {
    const bg = customBg || th.bg, ac = customAc || th.ac;
    const items = (list.length ? list : ["Atendimento personalizado"]).map(s => `<li>${esc(s)}</li>`).join("");
    return `<!doctype html><html lang="${htmlLangFor(language)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(biz)}</title><style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:${bg};color:${th.fg}}header,section,footer{max-width:960px;margin:auto;padding:24px}header{display:flex;justify-content:space-between;align-items:center}a.btn{display:inline-block;background:${ac};color:${bg};padding:12px 22px;border-radius:12px;font-weight:700;text-decoration:none}h1{font-size:clamp(1.8rem,5vw,3rem);margin:.2em 0}ul{padding-left:1.1em;line-height:1.9}small{opacity:.6}</style></head><body><header><b>${esc(biz)}</b><span style="color:${ac}">${esc(niche)}</span></header><section><small>${esc(niche)}${city.trim() ? " · " + esc(city.trim()) : ""}</small><h1>${esc(title)}</h1><p style="max-width:560px;opacity:.85;line-height:1.6">${esc(desc)}</p>${wa ? `<a class="btn" href="https://wa.me/${wa}">${esc(strings.chatWhatsApp)}</a>` : ""}</section><section><h2>${esc(strings.ourServices)}</h2><ul>${items}</ul></section><footer><small>© ${new Date().getFullYear()} ${esc(biz)}</small></footer></body></html>`;
  }
  // Todas as fotos (até 12) vão para o modelo/IA com lugar + corte.
  const photoPayload = useMemo(
    () => photos.map(p => ({ url: p.url, alt: p.alt, attribution: p.attribution, source: p.source, place: p.place, focus: p.focus ?? "center" as PhotoFocus })),
    [photos],
  );
  /** Configs de Agendamento/Loja — mesma forma p/ modelo pronto e IA. */
  const bookingConfig: BookingConfig = {
    enabled: bookingOn, slotMinutes, advanceDays, openHour, closeHour,
    days: bookingDays.map((on, i) => (on ? i + 1 : 0)).filter(Boolean),
  };
  const shopConfig: ShopConfig = {
    enabled: shopOn,
    products: products
      .map(prod => ({
        name: prod.name.trim(),
        ...(prod.price.trim() ? { price: prod.price.trim() } : {}),
        ...(prod.description.trim() ? { description: prod.description.trim() } : {}),
        ...(prod.photoUrl ? { photoUrl: prod.photoUrl } : {}),
      }))
      .filter(prod => prod.name)
      .slice(0, MAX_SHOP_PRODUCTS),
  };
  const shopReady = shopOn && (shopConfig.products?.length ?? 0) > 0;
  /** HTML do modelo pronto escolhido — recalcula ao vivo com os dados. */
  const templateHtml = useMemo(() => templateId ? renderTemplateSite(templateId, {
    name: biz, niche, city: city.trim(), uf, whatsapp: wa,
    headline: headline.trim(), about: about.trim(), services: list,
    hours: hoursText.split("\n").map(h => h.trim()).filter(Boolean),
    photos: photoPayload,
    lang: language,
    ...(bookingOn ? { booking: bookingConfig } : {}),
    ...(shopReady ? { shop: shopConfig } : {}),
    colors: { ...(customBg ? { bg: customBg } : {}), ...(customAc ? { ac: customAc } : {}) },
  }) : null, [templateId, biz, niche, city, uf, wa, headline, about, list, hoursText, photoPayload, language, customBg, customAc, bookingOn, bookingConfig, shopReady, shopConfig]);
  /** HTML que vale: IA > modelo pronto > modelo padrão. */
  function currentHtml(): string { return aiHtml ?? templateHtml ?? html(); }
  const sortedTemplates = useMemo(() => {
    const order = recommendedTemplateOrder(niche);
    return [...SITE_TEMPLATES].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }, [niche]);
  const sourceLabel = aiHtml ? "✨ Criado com IA" : templateId ? `Modelo pronto: ${SITE_TEMPLATES.find(t => t.id === templateId)?.label}` : "Modelo padrão";

  async function authToken(): Promise<string | null> {
    try {
      const { getSupabase } = await import("../../lib/supabase");
      const sb = getSupabase();
      if (sb) {
        const { data } = await sb.auth.getSession();
        return data.session?.access_token ?? null;
      }
    } catch { /* sem sessão legível: a rota devolve 401 amigável */ }
    return null;
  }
  /** IA falhou: aplica já o modelo pronto recomendado do nicho
   *  (ou mantém o escolhido / o site de IA que já existia), com
   *  aviso honesto — a pessoa edita/publica sem ficar presa. */
  function fallbackToTemplate(reason: string): "kept" | "fallback" {
    if (aiHtml) {
      setAiError(`${reason} Seu site criado com IA foi mantido.`);
      return "kept";
    }
    const rec = sortedTemplates[0];
    const applied = templateId ?? rec?.id ?? "dark-premium";
    if (!templateId) setTemplateId(applied);
    const label = SITE_TEMPLATES.find(t => t.id === applied)?.label ?? "pronto";
    setAiError(null);
    setAiStale(false);
    setAiNotice(
      `${reason} Já montamos o site com o modelo pronto “${label}”, recomendado para ${niche || "o seu nicho"} (sem IA). ` +
      "Você pode editar e publicar normalmente — ou tocar em “Gerar site com IA” de novo daqui a pouco."
    );
    return "fallback";
  }
  async function generateWithAi(adjust?: string): Promise<"ai" | "fallback" | "kept" | "paywall" | "busy"> {
    if (!ready || aiGenerating) return "busy";
    setAiGenerating(true); setAiError(null); setAiNotice(null); setAiRetrying(false);
    try {
      const token = await authToken();
      // UMA tentativa só: o servidor já varre a cadeia inteira com
      // teto total de ~70 s. Repetir no cliente dobrava a espera
      // (relato 2026-12-16: 1min30+ gerando). Falhou = modelo pronto
      // honesto na hora. Teto no navegador de 80 s como rede de
      // segurança se a conexão travar.
      for (let attempt = 0; attempt < 1; attempt++) {
        let res: Response;
        try {
          res = await fetch("/api/studio/generate", {
            method: "POST",
            signal: AbortSignal.timeout(80_000),
            headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({
              name: name.trim(), niche, city: city.trim(), uf,
              ...(lead?.country ? { country: lead.country } : uf ? { country: "Brasil" } : {}),
              whatsapp: whats, services: list,
              headline: headline.trim(), about: about.trim(),
              theme: { bg: customBg || th.bg, fg: th.fg, ac: customAc || th.ac },
              language,
              ...(userPrompt.trim() ? { userPrompt: userPrompt.trim().slice(0, 600) } : {}),
              ...(adjust?.trim() ? { editInstruction: adjust.trim().slice(0, 600) } : {}),
              ...(photos.length ? { photos: photoPayload } : {}),
              ...(bookingOn ? { booking: bookingConfig } : {}),
              ...(shopReady ? { shop: shopConfig } : {}),
            }),
          });
        } catch {
          return fallbackToTemplate("Não consegui falar com o servidor agora.");
        }
        let data: any = null;
        try { data = await res.json(); } catch { /* corpo vazio */ }
        if (!res.ok) {
          if (data?.code === TRIAL_EXHAUSTED_CODE) { setTrialPaywall(true); notifyTrialChanged(); }
          const msg = typeof data?.error === "string" && data.error ? data.error : "Não foi possível gerar o site com IA agora.";
          if (data?.code === TRIAL_EXHAUSTED_CODE) return "paywall";
          return fallbackToTemplate(msg);
        }
        if (typeof data?.html !== "string" || !data.html) {
          return fallbackToTemplate("A IA não devolveu o site.");
        }
        if (data?.trial) notifyTrialChanged();
        setAiHtml(data.html); setAiError(null); setAiNotice(null); setAiStale(false);
        if (adjust) setEditInstruction("");
        return "ai";
      }
    } finally { setAiGenerating(false); setAiRetrying(false); }
    return "busy";
  }
  /** Criou o site no /studio → vai direto pra tela cheia de
   *  personalizar. O rascunho da sessão já foi salvo pelo efeito
   *  acima quando este roda (ordem de declaração dos efeitos). */
  async function createAndPersonalize() {
    const status = await generateWithAi();
    if (status === "ai" || status === "fallback") {
      goPersonalizeRef.current = true;
      // Espera um tick pro rascunho gravar o site novo antes de trocar.
      setTimeout(() => router.push("/studio/editar"), 350);
    }
  }
  /** Chat de personalização: manda o pedido pra IA ajustar o site. */
  async function sendChat(raw?: string) {
    const text = (raw ?? chatInput).trim().slice(0, 600);
    if (!text || aiGenerating) return;
    setChatInput("");
    setChatMessages(prev => [...prev, { role: "user", text }]);
    // Trocar foto de capa sem foto no site: orienta em vez de gastar IA.
    if (/foto de capa|trocar a foto|mudar a foto/i.test(text) && photos.length === 0) {
      setChatMessages(prev => [...prev, { role: "ai", text: "Ainda não tem foto no site. Role o painel até “Fotos do site” e envie a foto da empresa (ou busque uma ilustrativa) — ela entra como capa e você vê na prévia. Depois me pede o ajuste que eu aplico." }]);
      document.getElementById("studio-fotos")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const status = await generateWithAi(text);
    const reply =
      status === "ai" ? "Pronto! Apliquei a mudança — confere na prévia. Quer ajustar mais alguma coisa?"
      : status === "fallback" ? "A IA não respondeu agora, então montei com o modelo pronto recomendado pro nicho (sem IA). Você já pode personalizar, publicar ou baixar — ou me pede de novo daqui a pouco."
      : status === "paywall" ? "Seu teste grátis acabou. Com um plano ativo você personaliza sem limite — toque em ver os planos."
      : "Não consegui aplicar agora, mas seu site ficou do jeitinho que estava, nada foi apagado. Tenta me pedir de novo daqui a pouco.";
    setChatMessages(prev => [...prev, { role: "ai", text: reply }]);
  }
  const CHAT_SUGGESTIONS = [
    "Deixar mais premium",
    "Mudar a cor principal",
    "Título maior e mais chamativo",
    "Trocar a foto de capa",
    "Deixar mais escuro",
    "Destacar o botão de WhatsApp",
  ];
  /** Comprime a foto no aparelho (máx. 1280px, JPEG) antes de enviar. */
  async function compressPhoto(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url;
      });
      const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.75);
    } finally { URL.revokeObjectURL(url); }
  }
  // ----- Photo Hub (4 fontes, até 12 fotos, 1ª = capa) -----
  /** Alt automático: empresa+nicho nas reais; "ilustrativa" nas demais. */
  function autoAlt(source: PhotoSource): string {
    if (source === "stock") return `Foto ilustrativa de ${niche}`;
    if (source === "ai") return `Foto ilustrativa gerada por IA — ${niche}`;
    return `${biz} — ${niche}`;
  }
  /** Atualiza as fotos mantendo o espelho síncrono (contagens exatas). */
  function updatePhotos(fn: (prev: StudioPhoto[]) => StudioPhoto[]) {
    photosRef.current = fn(photosRef.current);
    setPhotos(photosRef.current);
  }
  /** Acrescenta fotos novas (sem repetir URL) respeitando o teto de 12.
   *  Lugar: o do slot tocado (pendingPlace) ou sugestão automática. */
  function addPhotos(fresh: NewPhoto[]): number {
    const prev = photosRef.current;
    const seen = new Set(prev.map(x => x.url));
    const room = MAX_PHOTOS - prev.length;
    const incoming = fresh.filter(x => x.url && !seen.has(x.url)).slice(0, Math.max(0, room));
    if (!incoming.length) return 0;
    const target = pendingPlaceRef.current;
    pendingPlaceRef.current = null;
    let current = [...prev];
    const placed: StudioPhoto[] = [];
    incoming.forEach((x, k) => {
      let place: PhotoPlace;
      if (x.place) place = x.place;
      else if (target && (photoPlaceInfo(target).multi || k === 0)) place = target;
      else place = suggestPlace(current, x);
      // Lugar de foto única: quem estava lá vai para a galeria.
      if (!photoPlaceInfo(place).multi) {
        current = current.map(y => (y.place === place ? { ...y, place: "gallery" as PhotoPlace } : y));
      }
      const photo: StudioPhoto = { ...x, place };
      placed.push(photo);
      current = [...current, photo];
    });
    updatePhotos(() => current);
    return placed.length;
  }
  /** Muda o lugar de uma foto (singular desloca a anterior p/ galeria). */
  function setPhotoPlace(i: number, place: PhotoPlace) {
    updatePhotos(prev => prev.map((x, j) => {
      if (j === i) return { ...x, place };
      if (!photoPlaceInfo(place).multi && x.place === place) return { ...x, place: "gallery" as PhotoPlace };
      return x;
    }));
    setPhotoNotice(`✓ Foto ${i + 1} agora vai para: ${photoPlaceLabel(place)}.`);
  }
  function autoDistributePhotos() {
    if (!photosRef.current.length) return;
    const places = autoDistribute(photosRef.current);
    updatePhotos(prev => prev.map((x, i) => ({ ...x, place: places[i] })));
    setPhotoError(null);
    setPhotoNotice("✓ Fotos distribuídas automaticamente — confira no mapa e ajuste tocando nos lugares.");
  }
  /** Tira a foto do lugar (vai p/ galeria); na galeria, remove de vez. */
  function removeFromSlot(i: number) {
    const photo = photosRef.current[i];
    if (!photo) return;
    if (photo.place === "gallery") {
      updatePhotos(prev => prev.filter((_, j) => j !== i));
      setPhotoNotice("Foto removida do site.");
    } else {
      setPhotoPlace(i, "gallery");
    }
  }
  const photosAt = (place: PhotoPlace) => photos.map((p, i) => ({ p, i })).filter(x => x.p.place === place);
  function movePhoto(i: number, dir: -1 | 1) {
    updatePhotos(prev => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }
  /** ★ Capa: a foto escolhida vira o hero (lugar, não posição). */
  function makeHero(i: number) { setPhotoPlace(i, "hero"); }
  function setPhotoFocus(i: number, focus: PhotoFocus) {
    updatePhotos(prev => prev.map((x, j) => (j === i ? { ...x, focus } : x)));
  }
  async function postPhotos(body: Record<string, unknown>): Promise<{ ok: boolean; data: any }> {
    const token = await authToken();
    const res = await fetch("/api/studio/photos", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }).catch(() => null);
    const data: any = res ? await res.json().catch(() => null) : null;
    return { ok: !!res?.ok, data };
  }
  function photoFull(): boolean {
    if (photos.length < MAX_PHOTOS) return false;
    setPhotoError(`Limite de ${MAX_PHOTOS} fotos por site — remova alguma para trocar.`);
    return true;
  }
  /** Fonte 1: enviar fotos da empresa (clique ou arrastar e soltar). */
  async function uploadPhotos(files: FileList | File[] | null) {
    if (!files?.length || photoBusy) return;
    if (photoFull()) return;
    const images = Array.from(files).filter(f => f.type.startsWith("image/"));
    if (!images.length) { setPhotoError("Solte arquivos de imagem (JPG, PNG ou WebP)."); return; }
    const room = MAX_PHOTOS - photos.length;
    setPhotoBusy("upload"); setPhotoError(null); setPhotoNotice(null);
    let sent = 0;
    try {
      for (const file of images.slice(0, room)) {
        let dataUrl: string;
        try { dataUrl = await compressPhoto(file); }
        catch { setPhotoError("Não consegui ler uma das fotos. Tente outra imagem."); continue; }
        const { ok, data } = await postPhotos({ mode: "upload", dataUrl });
        if (!ok || typeof data?.url !== "string") {
          setPhotoError(typeof data?.error === "string" ? data.error : "Não foi possível enviar a foto agora. Tente de novo.");
          continue;
        }
        sent += addPhotos([{ url: data.url, alt: autoAlt("upload"), source: "upload", focus: "center" }]);
      }
      if (sent > 0) setPhotoNotice(sent === 1 ? "✓ Foto da empresa adicionada." : `✓ ${sent} fotos da empresa adicionadas.`);
      if (images.length > room) setPhotoError(`Só cabem mais ${room} foto(s) — o limite é ${MAX_PHOTOS} por site.`);
    } finally { setPhotoBusy(null); }
  }
  /** Fonte 2: importar fotos do site público da empresa pelo link. */
  async function importPhotosFromLink() {
    if (photoBusy || !photoLink.trim()) return;
    if (photoFull()) return;
    setPhotoBusy("company"); setPhotoError(null); setPhotoNotice(null);
    try {
      const room = MAX_PHOTOS - photos.length;
      const { ok, data } = await postPhotos({ mode: "link", url: photoLink.trim(), count: Math.min(room, 8) });
      if (!ok || !Array.isArray(data?.photos) || !data.photos.length) {
        setPhotoError(typeof data?.error === "string" ? data.error : "Não encontrei fotos nesse link. Confira o endereço — ou envie as fotos do aparelho.");
        return;
      }
      const added = addPhotos(data.photos.map((x: any) => ({
        url: String(x.url),
        alt: typeof x.alt === "string" && x.alt.trim() ? x.alt.trim() : autoAlt("company"),
        source: "company" as const, focus: "center" as PhotoFocus,
      })));
      setPhotoNotice(added === 1 ? "✓ 1 foto da empresa importada do link." : `✓ ${added} fotos da empresa importadas do link. Confira e remova as que não servirem.`);
      if (added > 0) setPhotoLink("");
    } finally { setPhotoBusy(null); }
  }
  /** Fonte 4a: fotos ilustrativas reais do nicho (banco livre). */
  async function searchStockPhotos() {
    if (photoBusy) return;
    if (photoFull()) return;
    setPhotoBusy("stock"); setPhotoError(null); setPhotoNotice(null);
    try {
      const room = MAX_PHOTOS - photos.length;
      const { ok, data } = await postPhotos({ mode: "stock", query: stockQueryFor(niche), count: Math.min(room, 6) });
      if (!ok || !Array.isArray(data?.photos) || !data.photos.length) {
        setPhotoError(typeof data?.error === "string" ? data.error : "Nenhuma foto ilustrativa encontrada agora. Tente de novo — ou envie fotos da empresa.");
        return;
      }
      const added = addPhotos(data.photos.map((x: any) => ({
        url: String(x.url), alt: autoAlt("stock"), source: "stock" as const, focus: "center" as PhotoFocus,
        attribution: typeof x.attribution === "string" ? x.attribution : undefined,
      })));
      setPhotoNotice(added === 1 ? "✓ 1 foto ilustrativa do nicho adicionada." : `✓ ${added} fotos ilustrativas do nicho adicionadas.`);
    } finally { setPhotoBusy(null); }
  }
  /** Fonte 4b: foto ilustrativa gerada por IA (pode não ter quota). */
  async function generateAiPhoto() {
    if (photoBusy) return;
    if (photoFull()) return;
    setPhotoBusy("ai"); setPhotoError(null); setPhotoNotice(null);
    try {
      const { ok, data } = await postPhotos({ mode: "ai", niche, name: name.trim(), city: city.trim() });
      if (!ok || !Array.isArray(data?.photos) || !data.photos.length) {
        setPhotoError(typeof data?.error === "string" ? data.error : "Não consegui gerar a foto com IA agora. Use fotos da empresa ou ilustrativas do nicho.");
        return;
      }
      addPhotos(data.photos.map((x: any) => ({
        url: String(x.url), alt: autoAlt("ai"), source: "ai" as const, focus: "center" as PhotoFocus,
        attribution: typeof x.attribution === "string" ? x.attribution : "Imagem ilustrativa gerada por IA (não é foto da empresa)",
      })));
      setPhotoNotice("✓ Foto ilustrativa gerada por IA adicionada.");
    } finally { setPhotoBusy(null); }
  }
  /** Fonte 3: mensagem pronta pedindo as fotos à empresa. */
  const askMessage = useMemo(() => {
    const wanted = ASK_PHOTOS.filter((_, i) => askChecked[i]).map(([label, tip]) => `• ${label} — ${tip}`);
    const list = wanted.length ? wanted.join("\n") : "• As melhores fotos do espaço, do serviço em ação e da equipe";
    return `Olá! Estou montando o site da ${name.trim() || "sua empresa"} e, para ficar profissional, preciso de algumas fotos reais de vocês. Pode me enviar por aqui, do jeito que estiverem no celular?\n\n${list}\n\nDicas rápidas: foto deitada (horizontal) para a capa, luz do dia, sem filtro e sem texto por cima. Se puder, envie no tamanho original (sem print). Obrigado!`;
  }, [askChecked, name]);
  async function download() {
    setMarkWarning(null);
    // Paywall do modelo pronto: baixar HTML de modelo/padrão é recurso
    // de plano ativo (sem isto, o teste virava sites ilimitados pelo
    // modelo). O site gerado com IA no teste pode baixar/publicar.
    if (!aiHtml) {
      const profile = await loadOwnProfile().catch(() => null);
      if (!hasActivePaidPlan(profile)) {
        setTrialPaywall(true);
        setPublishError("Baixar o site do modelo pronto é recurso de plano ativo. No teste grátis você gera 1 site com IA e pode baixar/publicar esse.");
        return;
      }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([currentHtml()], { type: "text/html" }));
    a.download = (biz.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site") + ".html"; a.click(); URL.revokeObjectURL(a.href);
    await markLeadSiteDone(false);
  }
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
    } finally { setPublishing(false); }
  }

  const checks: [string, boolean][] = [["Nome da empresa", !!name.trim()], ["WhatsApp para contato", !!wa], ["Título do site" + ((aiHtml || templateId) && !headline.trim() ? " (automático)" : ""), !!aiHtml || !!templateId || !!headline.trim()], ["Pelo menos um serviço" + ((aiHtml || templateId) && list.length === 0 ? " (automático)" : ""), !!aiHtml || !!templateId || list.length > 0],
    ...(bookingOn ? [["Agendamento pelo WhatsApp (aba Agendar)", !!wa] as [string, boolean]] : []),
    ...(shopOn ? [["Loja no site (aba Loja)", shopReady] as [string, boolean]] : [])];
  const doneCount = checks.filter(([, ok]) => ok).length;
  const mobile = device === "mobile";
  const generated = Boolean(aiHtml || templateId);
  return (
    <div className={editMode && generated ? "flex h-[100dvh] flex-col overflow-hidden bg-[#020617]" : editMode ? "mx-auto max-w-3xl space-y-5 p-4 md:p-8" : "space-y-5"}>
      {!editMode && <>
        <PageHeader eyebrow="AURORA Studio" title="AURORA Studio" description="Preencha o básico, escolha um modelo ou gere com IA. Depois você personaliza em tela cheia conversando com a IA." />
        <TrialBanner />
      </>}
      {editMode && generated && (
        <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-cyan-400/15 bg-[#04102a] px-3 py-2.5 sm:px-4">
          <a href="/studio" className="btn-ghost !px-3 !py-2 text-sm shrink-0">← Voltar</a>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold text-white sm:text-base">✨ Personalizar · {biz}</p>
            <p className="hidden truncate text-[11px] text-zinc-400 sm:block">Converse com a IA no painel e veja a mudança na prévia</p>
          </div>
          <span className="badge badge-green hidden shrink-0 md:inline-flex">{sourceLabel}</span>
          {publishedUrl && !publishedStale && <a href={publishedUrl} target="_blank" rel="noreferrer" className="btn-ghost !px-3 !py-2 text-sm shrink-0">Ver online ↗</a>}
          <button type="button" className="btn-ghost !px-3 !py-2 text-sm shrink-0" onClick={download} disabled={!ready}>↓ Baixar HTML</button>
          <button type="button" className="btn btn-shine !px-4 !py-2 text-sm shrink-0" onClick={publish} disabled={!ready || publishing}>{publishing ? "Publicando…" : "↗ Publicar online"}</button>
        </header>
      )}
      {trialPaywall && <TrialPaywallModal kind="site" onClose={() => setTrialPaywall(false)} />}
      {lead && !(editMode && generated) && (
        <div className="card-premium p-2.5 flex flex-wrap items-center gap-2.5 fade-up">
          <span className="grid place-items-center w-8 h-8 shrink-0 rounded-lg bg-cyan-400 text-black font-bold shadow-[0_0_20px_-4px_rgba(34,211,238,.7)]" aria-hidden="true">✦</span>
          <p className="min-w-0 flex-1 text-sm leading-snug flex flex-wrap items-center gap-2">
            <span>Criando site para <b className="text-white">{lead.name}</b></span>
            {typeof lead.score === "number" && <ScoreBadge score={lead.score} label="" showScore />}
          </p>
          <button type="button" className="btn-ghost !py-2 !px-3 text-xs shrink-0" onClick={clearLead}>Começar do zero</button>
        </div>
      )}
      {generated && !editMode && <nav aria-label="Seções do Studio" className="flex flex-wrap gap-1.5 fade-up">
        <a className="chip" href="#studio-empresa">🏢 Empresa</a>
        <a className="chip" href="#studio-previa">👁 Prévia ao vivo</a>
        <a className="chip" href="/studio/editar">✨ Personalizar em tela cheia</a>
      </nav>}
      {editMode && !hydrated && <p className="hint text-center py-8">Carregando o site…</p>}
      {editMode && hydrated && !generated && <section className="card p-6 text-center space-y-3 fade-up">
        <p className="text-3xl" aria-hidden="true">✨</p>
        <h2 className="section-title">Nenhum site pra editar ainda</h2>
        <p className="hint">Gere um site com IA ou escolha um modelo pronto no Studio — depois você edita aqui.</p>
        <a href="/studio" className="btn btn-shine inline-block">Ir pro Studio e gerar o site</a>
      </section>}

      {/* 1 · Empresa + descrição/estilo + gerar (topo da tela) */}
      {!editMode && <section id="studio-empresa" className="card-premium p-4 sm:p-5 fade-up scroll-mt-4" aria-label="Dados da empresa e descrição do site">
        <div className="max-w-xl">
          <div className="space-y-3.5 min-w-0">
            <div>
              <h2 className="section-title">Dados da empresa</h2>
              <p className="hint mt-0.5">Dados que vão aparecer no site.</p>
            </div>
            <label>Nome da empresa<input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Barbearia Corte Fino" /></label>
            <label>Nicho<select value={niche} onChange={e => setNiche(e.target.value)}>{nicheOffList && <option value={niche}>{niche} (fora da lista)</option>}{NICHE_GROUPS.map(g => <optgroup key={g.group} label={g.group}>{g.niches.map(n => <option key={n}>{n}</option>)}</optgroup>)}</select></label>
            {nicheOffList && <p className="hint text-amber-300">Nicho do lead fora da lista — revise antes de publicar.</p>}
            <label>Cidade<select value={city} onChange={e => setCity(e.target.value)}><option value="">Não sei</option>{cityOptions.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>Estado<select value={uf} onChange={e => { setUf(e.target.value); setUfWarning(null); }}><option value="">Não sei</option>{UFS.map(u => <option key={u} value={u}>{u}</option>)}</select></label>
            {ufWarning && <p className="hint text-amber-300">Estado do lead (“{ufWarning}”) não reconhecido — escolha na lista.</p>}
            <div><label>WhatsApp<input inputMode="tel" value={whats} onChange={e => setWhats(e.target.value)} placeholder="(85) 99999-9999" /></label>{whats.trim() && <button type="button" onClick={() => void copyWhats()} className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/[0.12] px-3 py-2 text-sm font-extrabold text-emerald-100 transition hover:bg-emerald-500/[0.2] active:scale-[.98]">{whatsCopied ? "✓ WhatsApp copiado" : "📋 Copiar WhatsApp"}</button>}</div>
          </div>
            <button type="button" className="btn btn-shine anim-glow w-full !py-4 text-base" onClick={() => void createAndPersonalize()} disabled={aiGenerating || !ready}>
              {aiGenerating ? `✨ Gerando o site com IA… ${aiElapsed}s` : "✨ Gerar site com IA"}
            </button>
            {!ready && <p className="hint text-center">Preencha o nome da empresa acima para gerar o site com IA.</p>}
            {aiGenerating && <p className="hint text-center">{aiRetrying ? "A IA está ocupada — tentando de novo automaticamente…" : aiElapsed < 15 ? "A IA está criando o site com abas… geralmente leva menos de 30 segundos. Não feche esta tela." : aiElapsed < 40 ? "Quase lá — a IA está montando as abas e o visual…" : "A IA está ocupada — se não responder em instantes, monto um modelo pronto na hora (sem IA)."}</p>}
            {aiNotice && !aiGenerating && <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-100 leading-snug space-y-2" role="status">
              <p>⚠️ {aiNotice}</p>
              <button type="button" className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => void createAndPersonalize()} disabled={!ready}>✨ Tentar gerar com IA de novo</button>
            </div>}
            {aiError && <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug space-y-2">
              <p>{aiError}</p>
              <button type="button" className="btn-ghost !py-1.5 !px-3 text-xs" onClick={() => fallbackToTemplate("Tudo bem — sem IA por agora.")}>Usar o modelo pronto do nicho</button>
            </div>}
            {aiHtml && !aiError && <p className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-sm text-[#a5f3fc] leading-snug">✓ Site criado com IA — confira na prévia ao vivo.</p>}
            {aiStale && aiHtml && <p className="hint text-amber-300">Os dados mudaram — gere de novo com a IA para atualizar o site.</p>}
        </div>
      </section>}

      {(!editMode || generated) && <div className={generated && editMode ? "flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[400px_minmax(0,1fr)]" : ""}>
        {/* Coluna de ajustes (no celular fica depois da prévia) */}
        <div className={editMode && generated ? "order-last min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4 lg:order-first lg:h-full lg:flex-none" : "space-y-4 min-w-0 order-last lg:order-first"}>
          {!editMode && !generated && <section id="studio-modelos" className="card p-5 space-y-4 fade-up scroll-mt-4" aria-label="Modelos prontos e cores">
            <div>
              <h2 className="section-title">Modelos prontos para {niche || "o seu nicho"}</h2>
              <p className="hint mt-1">Os recomendados para o nicho vêm primeiro, com selo. Toque num modelo: a prévia muda na hora.</p>
            </div>
            <div className="border-t border-white/5" aria-hidden="true" />
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <p className="text-xs font-bold text-zinc-400">Modelos prontos para {niche || "o seu nicho"} — ordenados pelo que combina com o nicho, sem IA</p>
                <span className="badge badge-green shrink-0">✨ Animado</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="Modelos prontos de site">
                {sortedTemplates.map((tpl, tplIdx) => {
                  const active = templateId === tpl.id && !aiHtml;
                  return (
                  <button key={tpl.id} type="button" aria-pressed={templateId === tpl.id}
                    onClick={() => { setTemplateId(tpl.id); setAiHtml(null); setAiStale(false); setAiNotice(null); }}
                    className={`text-left rounded-2xl border p-2.5 transition hover-lift ${active ? "border-cyan-400 bg-cyan-500/10 shadow-[0_0_28px_-8px_rgba(34,211,238,.55)] ring-1 ring-cyan-400/60" : "border-white/10 hover:border-white/30"}`}>
                    {/* Mini-prévia do site: topo, hero, botão e cards nas cores do modelo */}
                    <span className="relative block h-24 rounded-xl overflow-hidden border border-white/15 mb-2.5 p-2" style={{ background: tpl.swatch[0] }} aria-hidden="true">
                      <span className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded-[4px] shrink-0" style={{ background: tpl.swatch[1] }} />
                        <span className="h-1.5 w-8 rounded-full opacity-70" style={{ background: tpl.swatch[2] }} />
                        <span className="ml-auto flex gap-1">
                          <span className="h-2.5 w-6 rounded-full" style={{ background: tpl.swatch[1] }} />
                          <span className="h-2.5 w-6 rounded-full border border-white/25 opacity-70" style={{ background: tpl.swatch[2] }} />
                        </span>
                      </span>
                      <span className="block mt-2.5 h-2.5 w-3/5 rounded-full" style={{ background: tpl.swatch[2] }} />
                      <span className="block mt-1 h-2.5 w-2/5 rounded-full" style={{ background: tpl.swatch[1] }} />
                      <span className="block mt-1.5 h-1.5 w-4/5 rounded-full opacity-50" style={{ background: tpl.swatch[2] }} />
                      <span className="mt-2 flex items-center gap-1.5">
                        <span className="h-4 w-14 rounded-full shrink-0" style={{ background: tpl.swatch[1] }} />
                        <span className="h-4 w-11 rounded-full border border-white/30 opacity-80" style={{ background: tpl.swatch[2] }} />
                      </span>
                      <span className="absolute left-2 right-2 bottom-2 flex gap-1.5">
                        {[0, 1, 2].map(i => (
                          <span key={i} className="h-4 flex-1 rounded-md border border-white/20 opacity-60" style={{ background: tpl.swatch[2] }} />
                        ))}
                      </span>
                      {active && <span className="absolute top-1.5 right-1.5 w-5 h-5 grid place-items-center rounded-full bg-cyan-400 text-black text-[11px] font-black shadow">✓</span>}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="font-semibold text-white text-sm leading-tight"
                        style={tpl.id === "luxury-gold" || tpl.id === "minimal" ? { fontFamily: "'Palatino Linotype',Palatino,serif" } : undefined}>{tpl.label}</span>
                      {active && <span className="badge badge-green shrink-0">Em uso</span>}
                    </span>
                    <span className="block text-[11px] text-zinc-500 leading-snug mt-0.5">{tpl.desc}</span>
                    {tplIdx < 3 && <span className="badge badge-green mt-1.5">⭐ Recomendado para {niche || "o nicho"}</span>}
                    <span className="flex items-center gap-1 mt-2" aria-hidden="true">
                      {tpl.swatch.map(c => (
                        <span key={c} className="w-3.5 h-3.5 rounded-full border border-white/25" style={{ background: c }} />
                      ))}
                      <span className="text-[10px] text-zinc-500 ml-1">abas · fotos · animação</span>
                    </span>
                  </button>
                  );
                })}
              </div>
              {templateId && <button type="button" className="btn-ghost w-full mt-2 !py-2 text-xs" onClick={() => setTemplateId(null)}>Usar o modelo padrão</button>}
              <p className="hint mt-2">Toque num modelo para gerar o site. Depois você edita e publica.</p>
            </div>
            {generated && <div className="space-y-2.5">
              <p className="text-xs font-bold text-zinc-400">Tema de cores (modelo padrão e base da IA)</p>
              {Object.keys(THEMES).map(k => (
                <button key={k} type="button" onClick={() => setTheme(k)} aria-pressed={theme === k} className={`w-full text-left rounded-xl border px-3.5 py-3 flex items-center gap-3 transition hover-lift ${theme === k ? "border-cyan-400 bg-cyan-500/10" : "border-white/10 hover:border-white/25"}`}>
                  <span className="relative w-11 h-11 rounded-xl border border-white/15 shrink-0 overflow-hidden" style={{ background: THEMES[k].bg }} aria-hidden="true">
                    <span className="absolute inset-0 grid place-items-center text-base font-bold" style={{ color: THEMES[k].fg }}>Aa</span>
                    <span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 h-1 w-6 rounded-full" style={{ background: THEMES[k].ac }} />
                  </span>
                  <span className="min-w-0 flex-1 font-semibold text-white truncate">{k}</span>
                  {theme === k ? <span className="badge badge-green shrink-0">✓ Selecionado</span> : <span className="w-5 h-5 rounded-full border border-white/20 shrink-0" aria-hidden="true" />}
                </button>
              ))}
            </div>}
          </section>}

          {editMode && generated && (
          <section id="studio-chat" className="card-premium space-y-3 p-4 fade-up" aria-label="Personalizar conversando com a IA">
            <div>
              <h2 className="section-title">💬 Personalizar com a IA</h2>
              <p className="hint mt-1">Fala o que você quer mudar no site. A IA aplica e a prévia atualiza na hora.</p>
            </div>
            {aiNotice && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm leading-snug text-amber-100" role="status">⚠️ {aiNotice}</p>}
            <div ref={chatScrollRef} className="h-56 space-y-2 overflow-y-auto pr-1 lg:h-64" aria-live="polite">
              {chatMessages.map((m, i) => (
                <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
                  <p className={m.role === "user"
                    ? "max-w-[88%] rounded-2xl rounded-br-md bg-gradient-to-br from-cyan-400 to-purple-500 px-3.5 py-2.5 text-sm font-semibold leading-snug text-white"
                    : "max-w-[88%] rounded-2xl rounded-bl-md border border-white/10 bg-white/[.06] px-3.5 py-2.5 text-sm leading-snug text-zinc-100"}>{m.text}</p>
                </div>
              ))}
              {aiGenerating && (
                <div className="flex justify-start">
                  <p className="max-w-[88%] rounded-2xl rounded-bl-md border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-2.5 text-sm leading-snug text-[#a5f3fc]">✨ Aplicando no seu site… {aiElapsed}s</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sugestões rápidas de personalização">
              {CHAT_SUGGESTIONS.map(sug => (
                <button key={sug} type="button" className="chip" disabled={aiGenerating} onClick={() => void sendChat(sug)}>{sug}</button>
              ))}
            </div>
            <form className="flex items-end gap-2" onSubmit={e => { e.preventDefault(); void sendChat(); }}>
              <textarea rows={2} maxLength={600} value={chatInput} onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendChat(); } }}
                placeholder="Ex.: deixa o título maior, muda pra roxo e destaca o WhatsApp…"
                aria-label="O que você quer mudar no site" className="min-w-0 flex-1" />
              <button type="submit" className="btn btn-shine shrink-0 !px-4 !py-3" disabled={aiGenerating || !chatInput.trim()}>
                {aiGenerating ? "…" : "Enviar"}
              </button>
            </form>
            <p className="hint">Se a IA falhar, seu site fica como está — nada é apagado. Fotos, textos, cores, agendamento e loja continuam logo abaixo neste painel.</p>
          </section>
          )}

          {editMode && generated && <>
          <section id="studio-fotos" className="card p-5 space-y-4 fade-up scroll-mt-4" aria-label="Fotos do site">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Fotos do site</h2>
                <p className="hint mt-1">Só 3 lugares: <b>capa</b>, <b>sobre</b> e <b>galeria</b>. Toque num lugar pra colocar ou trocar a foto.</p>
              </div>
              <span className="badge badge-green shrink-0" aria-label={`${photos.length} de ${MAX_PHOTOS} fotos`}>{photos.length}/{MAX_PHOTOS}</span>
            </div>

            {/* 3 lugares claros — nada de mapa com 7 caixas repetidas */}
            <div className="space-y-2.5">
              {([
                ["hero", "★ Capa", "A foto grande que abre o site"],
                ["about", "◎ Sobre", "Ao lado do texto sobre a empresa"],
                ["gallery", "▤ Galeria", "Várias fotos na página inicial"],
              ] as [PhotoPlace, string, string][]).map(([place, label, desc]) => {
                const here = photosAt(place);
                return (
                  <div key={place} className="rounded-2xl border border-white/10 bg-white/[.02] p-3 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-white">{label}</p>
                      <p className="hint truncate">{desc}</p>
                      {here.length > 0 && <span className="badge badge-green ml-auto shrink-0">{here.length} foto{here.length > 1 ? "s" : ""}</span>}
                    </div>
                    {here.length > 0 && (
                      <div className="flex gap-2 overflow-x-auto pb-0.5">
                        {here.map(({ p, i }) => (
                          <span key={p.url} className="relative shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.url} alt={p.alt} className="w-24 h-[4.5rem] rounded-xl object-cover border border-white/10 block" />
                            <span title={PHOTO_BADGE_TITLES[p.source]} className="absolute bottom-1 left-1 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-black/70" style={{ color: "#fff" }}>{PHOTO_BADGES[p.source]}</span>
                            <button type="button" onClick={() => removeFromSlot(i)} aria-label={`Remover foto de ${label}`}
                              className="absolute top-1 right-1 w-7 h-7 grid place-items-center rounded-full bg-black/75 text-[11px]" style={{ color: "#fff" }}>✕</button>
                          </span>
                        ))}
                      </div>
                    )}
                    <button type="button" onClick={() => setSlotPicker(place)} disabled={photos.length >= MAX_PHOTOS && place === "gallery"}
                      className="w-full rounded-xl border-2 border-dashed border-cyan-300/40 bg-cyan-400/[.05] hover:bg-cyan-400/[.1] transition px-3 py-3 text-sm font-bold text-cyan-200 cursor-pointer disabled:opacity-40">
                      {here.length === 0 ? `＋ Adicionar foto da ${label.replace(/^[★◎▤] /, "").toLowerCase()}` : place === "gallery" ? "＋ Adicionar outra foto" : "↻ Trocar esta foto"}
                    </button>
                  </div>
                );
              })}
            </div>
            {photos.length > 0 && !photosAt("hero").length && (
              <p className="hint text-amber-300">⚠ A capa está vazia — o site abre sem foto grande. Adicione uma na capa.</p>
            )}
            {photoError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug">{photoError}</p>}
            {photoNotice && <p className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-sm text-[#a5f3fc] leading-snug">{photoNotice}</p>}

            {/* Adicionar: envio é o caminho principal, o resto recolhido */}
            <label
              onDragOver={e => { e.preventDefault(); setDropActive(true); }}
              onDragLeave={() => setDropActive(false)}
              onDrop={e => { e.preventDefault(); setDropActive(false); uploadPhotos(e.dataTransfer.files); }}
              className={`block text-center cursor-pointer rounded-2xl border-2 border-dashed px-3 py-4 transition ${dropActive ? "border-cyan-400 bg-cyan-500/10" : "border-cyan-400/40 hover:border-cyan-300"}`}>
              <span className="block text-sm font-bold text-white">{photoBusy === "upload" ? "Enviando fotos…" : "📷 Enviar fotos da empresa"}</span>
              <span className="hint block mt-1">Toque pra escolher do aparelho ou arraste aqui. Foto real vende mais — pode mandar várias.</span>
              <input type="file" accept="image/*" multiple className="hidden" disabled={!!photoBusy}
                onChange={e => { uploadPhotos(e.target.files); e.target.value = ""; }} />
            </label>

            <details className="rounded-2xl border border-white/10 bg-white/[.02]">
              <summary className="cursor-pointer px-3.5 py-3 text-sm font-bold text-white">Outras formas de adicionar foto</summary>
              <div className="px-3.5 pb-3.5 space-y-3">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-zinc-400">Importar do site da empresa</p>
                  <input className="input" type="url" inputMode="url" value={photoLink} onChange={e => setPhotoLink(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); importPhotosFromLink(); } }}
                    placeholder="https://site-da-empresa.com.br" aria-label="Link do site da empresa" />
                  <button type="button" className="btn-ghost w-full" disabled={!!photoBusy || !photoLink.trim()} onClick={importPhotosFromLink}>
                    {photoBusy === "company" ? "Buscando fotos no link…" : "🔗 Buscar fotos nesse link"}
                  </button>
                  <p className="hint">Instagram e Google Maps bloqueiam — nesses casos salve as fotos no aparelho e envie acima.</p>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-bold text-zinc-400">Completar com ilustrativas (não são da empresa)</p>
                  <button type="button" className="btn-ghost w-full" disabled={!!photoBusy} onClick={searchStockPhotos}>
                    {photoBusy === "stock" ? "Buscando fotos…" : `🔎 Fotos ilustrativas de ${niche || "negócios do nicho"}`}
                  </button>
                  <button type="button" className="btn-ghost w-full" disabled={!!photoBusy} onClick={generateAiPhoto}>
                    {photoBusy === "ai" ? "Gerando foto com IA…" : "✨ Gerar foto ilustrativa com IA"}
                  </button>
                </div>
                <details className="rounded-xl border border-white/10">
                  <summary className="cursor-pointer px-3 py-2.5 text-sm font-bold text-white">Pedir as fotos à empresa no WhatsApp</summary>
                  <div className="px-3 pb-3 space-y-2.5">
                    <ul className="space-y-1.5">
                      {ASK_PHOTOS.map(([label, tip], i) => (
                        <li key={label}>
                          <label className="flex items-start gap-2.5 text-sm cursor-pointer rounded-lg border border-white/5 bg-white/[.02] px-2.5 py-2">
                            <input type="checkbox" checked={askChecked[i]} className="w-4 h-4 mt-0.5 shrink-0 accent-cyan-400"
                              onChange={e => setAskChecked(prev => prev.map((v, j) => (j === i ? e.target.checked : v)))} />
                            <span className="min-w-0"><b className="text-zinc-100">{label}</b> <span className="text-zinc-400">— {tip}</span></span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs rounded-xl bg-black/40 border border-white/5 p-3 leading-relaxed whitespace-pre-line max-h-44 overflow-y-auto text-zinc-300">{askMessage}</p>
                    <div className="flex flex-wrap gap-2">
                      {wa ? (
                        <a className="btn hover-lift flex-1 text-center" href={`https://wa.me/${wa}?text=${encodeURIComponent(askMessage)}`} target="_blank" rel="noreferrer">Pedir no WhatsApp ↗</a>
                      ) : (
                        <p className="hint w-full">Preencha o WhatsApp da empresa em Textos e cores — ou copie a mensagem:</p>
                      )}
                      <button type="button" className="btn-ghost hover-lift flex-1"
                        onClick={async () => { try { await navigator.clipboard.writeText(askMessage); setAskCopied(true); setTimeout(() => setAskCopied(false), 1800); } catch { setCopyError("Não consegui copiar automaticamente — selecione o texto acima e copie manualmente."); } }}>
                        {askCopied ? "✓ Copiado" : "Copiar mensagem"}
                      </button>
                    </div>
                  </div>
                </details>
              </div>
            </details>

            {photos.length > 0 && (
              <details className="rounded-2xl border border-white/10 bg-white/[.02]">
                <summary className="cursor-pointer px-3.5 py-3 text-sm font-bold text-white">Todas as fotos ({photos.length}) — mudar de lugar</summary>
                <div className="px-3.5 pb-3.5 space-y-2">
                  {photos.map((p, i) => (
                    <div key={p.url} className="flex items-center gap-2.5 rounded-xl border border-white/5 bg-black/20 p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.alt} className="w-14 h-11 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-bold text-zinc-300 truncate">{i + 1}. {PHOTO_BADGES[p.source]}</p>
                        <select value={p.place} onChange={e => setPhotoPlace(i, e.target.value as PhotoPlace)}
                          aria-label={`Lugar da foto ${i + 1} no site`}
                          className="text-[11px] rounded-md bg-white/10 max-w-full"
                          style={{ width: "auto", marginTop: 2, padding: "0.25rem 0.3rem", color: "#fff" }}>
                          {PHOTO_PLACES.map(pl => <option key={pl.id} value={pl.id}>{pl.icon} {pl.label}</option>)}
                        </select>
                      </div>
                      <button type="button" aria-label={`Remover foto ${i + 1}`}
                        className="w-9 h-9 grid place-items-center rounded-full bg-white/10 text-xs shrink-0" style={{ color: "#fff" }}
                        onClick={() => updatePhotos(prev => prev.filter((_, j) => j !== i))}>✕</button>
                    </div>
                  ))}
                  <button type="button" className="btn-ghost w-full !py-2 text-xs" onClick={autoDistributePhotos}>✨ Distribuir automaticamente</button>
                </div>
              </details>
            )}
          </section>

          <section id="studio-editar" className="card p-5 space-y-4 fade-up scroll-mt-4" aria-label="Editar o site">
            <div className="flex items-start gap-2 flex-wrap">
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Editar o site</h2>
                <p className="hint mt-1">Idioma, cores, textos, WhatsApp, horários, fotos e ajuste com IA — tudo reflete na prévia.</p>
              </div>
              <button type="button" className="btn-ghost !py-2 !px-3 text-xs shrink-0" aria-expanded={editOpen} onClick={() => setEditOpen(v => !v)}>
                {editOpen ? "▾ Esconder edição" : "✏️ Mostrar edição"}
              </button>
            </div>
            {editOpen && <div className="space-y-3.5">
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
            <label>Idioma do site<select value={language} onChange={e => setLanguage(e.target.value as SiteLang)}>{SITE_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}</select></label>
            <div><label>WhatsApp da empresa<input inputMode="tel" value={whats} onChange={e => setWhats(e.target.value)} placeholder="(85) 99999-9999" /></label>{whats.trim() && <button type="button" onClick={() => void copyWhats()} className="mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/[0.12] px-3 py-2 text-sm font-extrabold text-emerald-100 transition hover:bg-emerald-500/[0.2] active:scale-[.98]">{whatsCopied ? "✓ WhatsApp copiado" : "📋 Copiar WhatsApp"}</button>}</div>
            <a className="btn-ghost w-full text-center block" href="#studio-fotos">📸 Fotos do site ({photos.length}/{MAX_PHOTOS}) — capa, sobre e galeria ↑</a>
              <div className="grid grid-cols-2 gap-3">
                <label>Cor principal<input type="color" value={customAc || th.ac} onChange={e => setCustomAc(e.target.value)} className="!p-1 h-11 cursor-pointer" /></label>
                <label>Cor de fundo<input type="color" value={customBg || th.bg} onChange={e => setCustomBg(e.target.value)} className="!p-1 h-11 cursor-pointer" /></label>
              </div>
              {(customAc || customBg) && <button type="button" className="btn-ghost w-full !py-2 text-xs" onClick={() => { setCustomAc(""); setCustomBg(""); }}>Restaurar as cores do modelo</button>}
              <p className="hint">As cores valem na hora no modelo pronto. No site da IA, valem no próximo ajuste/geração.</p>
              <label>Horários (um por linha)<textarea rows={3} value={hoursText} onChange={e => setHoursText(e.target.value)} placeholder={strings.hoursDefault.join("\n")} /></label>
              <div className="space-y-2">
                <label>Pedir pra IA ajustar<textarea rows={2} maxLength={600} value={editInstruction} onChange={e => setEditInstruction(e.target.value)} placeholder="Ex.: deixa mais escuro, título maior e destaca o serviço de barba…" /></label>
                <button type="button" className="btn w-full" disabled={aiGenerating || !ready || !editInstruction.trim()} onClick={() => generateWithAi(editInstruction)}>
                  {aiGenerating ? "✨ Ajustando com IA…" : "✨ Pedir pra IA ajustar"}
                </button>
                {aiError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug">{aiError}</p>}
              </div>
            </div>}
          </section>

          <section id="studio-agendar-loja" className="card p-5 space-y-4 fade-up scroll-mt-4" aria-label="Agendamento e loja">
            <div>
              <h2 className="section-title">Agendamento e loja</h2>
              <p className="hint mt-1">Ligue as abas Agendar e Loja no site do cliente — pedidos e agendamentos caem no WhatsApp da empresa.</p>
            </div>
            <div className="border-t border-white/5" aria-hidden="true" />
            <div className="space-y-3.5">
            {/* Agendamento pelo WhatsApp: aba Agendar no site do cliente */}
            <div className={`rounded-2xl border p-3.5 space-y-3 transition ${bookingOn ? "border-cyan-300/50 bg-cyan-400/[.05]" : "border-white/10 bg-white/[.02]"}`}>
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={bookingOn} onChange={e => setBookingOn(e.target.checked)} className="mt-1 w-5 h-5 shrink-0 accent-cyan-400" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 flex-wrap">
                    <b className="text-sm text-white">📅 Agendamento pelo WhatsApp</b>
                    {bookingOn && <span className="badge badge-green shrink-0">Aba Agendar no site</span>}
                  </span>
                  <span className="hint block mt-0.5">O site ganha uma aba <b>Agendar</b>: o cliente escolhe o serviço e cai no WhatsApp com a mensagem pronta — ele só completa dia e horário. A confirmação é da empresa, na conversa.</span>
                </span>
              </label>
              {bookingOn && <div className="space-y-3">
                {!wa && <p className="hint text-amber-300">⚠ Preencha o WhatsApp da empresa no topo da tela — sem número, os botões de agendar apontam para a aba Contato.</p>}
                {!list.length && <p className="hint">Sem serviços escritos acima, a aba Agendar usa os serviços padrão do nicho. Escreva os serviços reais para vender melhor.</p>}
                <div>
                  <p className="text-xs font-bold text-zinc-400 mb-1.5">Dias de atendimento</p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias de atendimento">
                    {DAY_LABELS.map((d, i) => (
                      <button key={d} type="button" className="chip min-h-[40px] px-3.5" aria-pressed={bookingDays[i]}
                        onClick={() => setBookingDays(prev => prev.map((v, j) => (j === i ? !v : v)))}>{d}</button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label>Abre às<select value={openHour} onChange={e => setOpenHour(Number(e.target.value))}>
                    {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                  </select></label>
                  <label>Fecha às<select value={closeHour} onChange={e => setCloseHour(Number(e.target.value))}>
                    {Array.from({ length: 24 }, (_, h) => h + 1).map(h => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
                  </select></label>
                  <label>Cada horário dura<select value={slotMinutes} onChange={e => setSlotMinutes(Number(e.target.value))}>
                    {[30, 45, 60, 90].map(m => <option key={m} value={m}>{m} minutos</option>)}
                  </select></label>
                  <label>Agendar com até<select value={advanceDays} onChange={e => setAdvanceDays(Number(e.target.value))}>
                    {[7, 15, 30].map(d => <option key={d} value={d}>{d} dias antes</option>)}
                  </select></label>
                </div>
                <p className="hint">Os horários aparecem como guia na aba Agendar ({String(openHour).padStart(2, "0")}:00–{String(closeHour).padStart(2, "0")}:00, de {slotMinutes} em {slotMinutes} min). Confira os horários escritos no painel “Editar o site” para combinarem.</p>
              </div>}
            </div>
            {/* Loja no site: aba Loja com pedido pelo WhatsApp */}
            <div className={`rounded-2xl border p-3.5 space-y-3 transition ${shopOn ? "border-purple-300/50 bg-purple-400/[.05]" : "border-white/10 bg-white/[.02]"}`}>
              <label className="flex items-start gap-3 cursor-pointer">
                <input type="checkbox" checked={shopOn} onChange={e => { setShopOn(e.target.checked); if (e.target.checked && products.length === 0) setProducts([{ name: "", price: "", description: "", photoUrl: "" }]); }} className="mt-1 w-5 h-5 shrink-0 accent-purple-400" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 flex-wrap">
                    <b className="text-sm text-white">🛍️ Loja no site</b>
                    {shopReady && <span className="badge badge-green shrink-0">Aba Loja · {shopConfig.products?.length} produto(s)</span>}
                  </span>
                  <span className="hint block mt-0.5">O site ganha uma aba <b>Loja</b> com os produtos e botão <b>Pedir no WhatsApp</b> (produto e preço já escritos). Preço em branco aparece como “Consultar” — nunca inventamos preço.</span>
                </span>
              </label>
              {shopOn && <div className="space-y-3">
                {!wa && <p className="hint text-amber-300">⚠ Preencha o WhatsApp da empresa no topo da tela — sem número, os botões de pedir apontam para a aba Contato.</p>}
                {products.map((prod, i) => (
                  <div key={i} className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-zinc-400">Produto {i + 1}</span>
                      <span className="ml-auto flex gap-1">
                        <button type="button" className="btn-ghost !py-1 !px-2 !text-xs" disabled={i === 0} aria-label={`Subir produto ${i + 1}`}
                          onClick={() => setProducts(prev => { const next = [...prev]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; return next; })}>↑</button>
                        <button type="button" className="btn-ghost !py-1 !px-2 !text-xs" disabled={i === products.length - 1} aria-label={`Descer produto ${i + 1}`}
                          onClick={() => setProducts(prev => { const next = [...prev]; [next[i + 1], next[i]] = [next[i], next[i + 1]]; return next; })}>↓</button>
                        <button type="button" className="btn-ghost !py-1 !px-2 !text-xs text-red-300" aria-label={`Remover produto ${i + 1}`}
                          onClick={() => setProducts(prev => prev.filter((_, j) => j !== i))}>Remover</button>
                      </span>
                    </div>
                    <div className="flex gap-2.5">
                      {prod.photoUrl
                        ? /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={prod.photoUrl} alt={prod.name || `Produto ${i + 1}`} className="w-16 h-16 rounded-xl object-cover border border-white/10 shrink-0" />
                        : <span className="w-16 h-16 grid place-items-center rounded-xl border-2 border-dashed border-purple-300/40 bg-purple-400/[.05] text-lg shrink-0" aria-hidden="true">🛍️</span>}
                      <div className="flex-1 min-w-0 space-y-2">
                        <input value={prod.name} maxLength={90} placeholder="Nome do produto"
                          aria-label={`Nome do produto ${i + 1}`}
                          onChange={e => setProducts(prev => prev.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                        <input value={prod.price} maxLength={30} placeholder="Preço (opcional) — ex.: R$ 49,90"
                          aria-label={`Preço do produto ${i + 1} (opcional)`}
                          onChange={e => setProducts(prev => prev.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                      </div>
                    </div>
                    <textarea rows={2} maxLength={220} value={prod.description} placeholder="Descrição curta (opcional)"
                      aria-label={`Descrição do produto ${i + 1}`}
                      onChange={e => setProducts(prev => prev.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                    <label className="block text-xs font-bold text-zinc-400">Foto do produto
                      <select value={prod.photoUrl} aria-label={`Foto do produto ${i + 1}`}
                        onChange={e => setProducts(prev => prev.map((x, j) => (j === i ? { ...x, photoUrl: e.target.value } : x)))}>
                        <option value="">Sem foto (arte do modelo)</option>
                        {photos.map((ph, j) => <option key={ph.url} value={ph.url}>Foto {j + 1} · {photoPlaceLabel(ph.place)} — {ph.alt}</option>)}
                      </select>
                    </label>
                    {photos.length === 0 && <p className="hint">Adicione fotos no painel de fotos (acima) para escolher a foto de cada produto aqui.</p>}
                  </div>
                ))}
                <button type="button" className="btn-ghost w-full" disabled={products.length >= MAX_SHOP_PRODUCTS}
                  onClick={() => setProducts(prev => [...prev, { name: "", price: "", description: "", photoUrl: "" }])}>
                  + Adicionar produto ({products.length}/{MAX_SHOP_PRODUCTS})
                </button>
                {shopOn && !shopReady && <p className="hint text-amber-300">Escreva o nome de pelo menos 1 produto para a aba Loja entrar no site.</p>}
              </div>}
            </div>
            </div>
          </section>

          <section id="studio-publicar" className="card p-5 space-y-3 fade-up scroll-mt-4" aria-label="Publicar e baixar">
            <div>
              <h2 className="section-title">Publicar e baixar</h2>
              <p className="hint mt-1">Confira a lista, publique online ou baixe o HTML.</p>
            </div>
            <div className="border-t border-white/5" aria-hidden="true" />
            <ul className="space-y-1.5">{checks.map(([l, ok]) => (
              <li key={l} className="flex items-center gap-2.5 text-sm rounded-xl border border-white/5 bg-white/[.02] px-3 py-2.5">
                <span className={`grid place-items-center w-5 h-5 rounded-full text-[11px] shrink-0 ${ok ? "bg-cyan-400 text-black" : "border border-zinc-600 text-zinc-600"}`}>{ok ? "✓" : ""}</span>
                <span className={ok ? "text-zinc-200" : "text-zinc-500"}>{l}</span>
                <span className={`ml-auto badge shrink-0 ${ok ? "badge-green" : "badge-gray"}`}>{ok ? "Pronto" : "Falta"}</span>
              </li>))}
            </ul>
            <p className="hint">{doneCount} de {checks.length} itens prontos{doneCount === checks.length ? " — tudo certo para publicar ou baixar." : "."}</p>
            <button type="button" className="btn btn-shine anim-glow w-full text-[15px]" onClick={publish} disabled={!ready || publishing}>{publishing ? "Publicando…" : "↗ Publicar online"}</button>
            <button type="button" className="btn btn-shine anim-glow w-full text-[15px]" onClick={download} disabled={!ready}>↓ Baixar site (HTML)</button>
            {!ready && <p className="hint text-center">Preencha o nome da empresa no topo da tela para liberar a publicação e o download.</p>}
            {publishedUrl && <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-sm text-[#a5f3fc] leading-snug space-y-1.5">
              <p>{publishedStale ? "Versão publicada (pode estar desatualizada — publique de novo após editar)" : "✓ Site publicado online!"}</p>
              <a href={publishedUrl} target="_blank" rel="noreferrer" className="block font-bold text-white underline underline-offset-2 break-all">Ver site online ↗</a>
              <p className="text-xs text-[#a5f3fc]/70 break-all">{publishedUrl}</p>
            </div>}
            {publishError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug">{publishError}</p>}
            {markWarning && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200 leading-snug">⚠ {markWarning}</p>}
            {siteDone && lead && <p className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-sm text-[#a5f3fc] leading-snug">✓ Site gerado para <b>{lead.name}</b>{publishedUrl ? " e publicado online" : " e baixado"}. O lead agora mostra “Site criado” na lista de Leads.</p>}
            <p className="hint">Publicar gera um endereço público. Baixar salva o HTML — nada sai sem você confirmar.</p>
          </section>
          {editMode && generated && <section className="card p-5 space-y-3 fade-up-2 proposal-print-area w-full">
            <div className="flex items-start gap-3">
              <span className="icon-chip" aria-hidden="true">✉</span>
              <div className="min-w-0 flex-1">
                <h2 className="section-title">Mensagem de proposta</h2>
                <p className="hint mt-0.5">Copie e cole no WhatsApp, ou imprima em PDF.</p>
              </div>
              <span className="badge badge-green ml-auto shrink-0 hidden sm:inline-flex">Pronta para enviar</span>
            </div>
            <p className="text-sm rounded-xl bg-black/40 border border-white/5 border-l-2 p-3.5 leading-relaxed" style={{ borderLeftColor: "#22d3ee" }}>{proposal}</p>
            {copyError && <p role="alert" className="text-sm text-red-300 rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2">{copyError}</p>}
            <div className="flex flex-wrap gap-2 no-print">
              <button type="button" className="btn hover-lift w-full sm:w-auto" onClick={async () => { try { await navigator.clipboard.writeText(proposal); setCopied(true); setCopyError(""); setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); setCopyError("Não consegui copiar automaticamente — selecione o texto da proposta e copie manualmente."); } }}>{copied ? "✓ Copiado" : "Copiar texto"}</button>
              <button type="button" className="btn-ghost hover-lift w-full sm:w-auto" onClick={() => window.print()}>🖨 Imprimir proposta (PDF)</button>
            </div>
            <style>{`@media print { body * { visibility: hidden !important; } .proposal-print-area, .proposal-print-area * { visibility: visible !important; } .proposal-print-area { position: absolute !important; top: 0; left: 0; width: 100%; background: #fff !important; color: #111 !important; border-color: #ccc !important; box-shadow: none !important; } .proposal-print-area p { background: #fff !important; color: #111 !important; border-color: #ccc !important; } .no-print { display: none !important; } .space-y-5 > :not(.proposal-print-area) { display: none !important; } }`}</style>
          </section>}
          </>}
        </div>

        {/* Prévia sempre visível (no celular logo depois do topo; botão só esconde se a pessoa quiser) */}
        {generated && <div className={editMode ? "order-first flex h-[44dvh] min-w-0 shrink-0 flex-col space-y-2 p-3 pb-1 sm:p-4 sm:pb-1 lg:order-last lg:h-full lg:min-h-0 lg:p-4 lg:pl-0" : "min-w-0 order-first lg:order-last lg:sticky lg:top-4 space-y-2"}>
          {!editMode && <button type="button" className="btn-ghost w-full" aria-expanded={showPreview} onClick={() => setShowPreview(v => !v)}>
            {showPreview ? "▾ Esconder prévia" : "👁 Ver prévia do site"}
          </button>}
          {showPreview || editMode ? (
        <section id="studio-previa" className={editMode ? "flex min-h-0 min-w-0 flex-1 flex-col fade-up-1" : "min-w-0 fade-up-1 scroll-mt-4"} aria-label="Prévia do site">
          <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="section-title">Prévia ao vivo</h2>
              <span className="badge badge-green"><span className="w-1.5 h-1.5 rounded-full bg-cyan-400 inline-block" aria-hidden="true" /> Ao vivo</span>
              <span className="badge badge-green">{sourceLabel}</span>
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Tamanho da prévia"><button type="button" className="chip" aria-pressed={!mobile} onClick={() => setDevice("desktop")}>Computador</button><button type="button" className="chip" aria-pressed={mobile} onClick={() => setDevice("mobile")}>Celular</button></div>
            {aiHtml && <button type="button" className="chip" onClick={() => { setAiHtml(null); setAiStale(false); setAiError(null); }}>{templateId ? "Usar o modelo pronto" : "Usar o modelo padrão"}</button>}
          </div>
          <div className={editMode ? "browser-frame mx-auto flex min-h-0 w-full flex-1 flex-col transition-all duration-300" : "browser-frame mx-auto transition-all duration-300"} style={{ maxWidth: mobile ? 340 : "100%" }}>
            <div className="browser-bar">
              <span className="browser-dot" /><span className="browser-dot" /><span className="browser-dot" />
              <span className="browser-url">{publishedUrl ?? "prévia do site"}</span>
              <span className="text-[11px] text-zinc-500 hidden sm:block shrink-0">{mobile ? "Celular" : "Computador"}</span>
            </div>
            {(aiHtml || templateHtml) ? (
              <iframe srcDoc={currentHtml()} sandbox="" title="Prévia do site" style={{ width: "100%", height: editMode ? "100%" : 560, minHeight: editMode ? 0 : undefined, flex: editMode ? 1 : undefined, border: 0, display: "block", background: "#fff" }} />
            ) : (
            <div className={editMode ? "min-h-0 flex-1 overflow-y-auto" : undefined} style={{ background: customBg || th.bg, color: th.fg }}>
              <div className="flex justify-between items-center gap-3 px-5 py-3.5 text-sm border-b" style={{ borderColor: th.fg + "22" }}>
                <b className="truncate">{biz}</b>
                <span className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: customAc || th.ac, color: th.bg }}>Contato</span>
              </div>
              <div className="px-5 sm:px-8 py-9">
                <div className="text-xs font-bold uppercase tracking-wider opacity-60">{niche}{city.trim() ? ` · ${city.trim()}` : ""}</div>
                <h3 className="text-2xl sm:text-[1.7rem] font-bold mt-2 leading-tight">{title}</h3>
                <p className="text-sm opacity-80 mt-3 max-w-md leading-relaxed">{desc}</p>
                <span className="inline-block mt-6 rounded-lg px-4 py-2.5 text-sm font-bold" style={{ background: customAc || th.ac, color: th.bg }}>{strings.chatWhatsApp}</span>
              </div>
              <div className="px-5 sm:px-8 pb-8">
                <div className="text-xs uppercase tracking-wider opacity-60 mb-3">{strings.ourServices}</div>
                <div className={`grid gap-2 ${mobile ? "" : "sm:grid-cols-2"}`}>{(list.length ? list : ["Seu primeiro serviço", "Seu segundo serviço"]).map((s, i) => (
                  <div key={i} className="rounded-lg px-3 py-2.5 text-sm flex items-baseline gap-2" style={{ background: th.card, opacity: list.length ? 1 : .5 }}>
                    <span className="font-bold shrink-0" style={{ color: customAc || th.ac }}>{String(i + 1).padStart(2, "0")}</span>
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
          {!editMode && aiStale && aiHtml && <p className="hint mt-2.5 text-center text-amber-300">Os dados mudaram — gere de novo com a IA para atualizar o site.</p>}
          {!editMode && <p className="hint mt-2.5 text-center">Toque nas abas dentro da prévia pra navegar.</p>}
        </section>
          ) : (
            <p className="hint text-center rounded-xl border border-white/10 px-3 py-4">Prévia escondida — toque em “Ver prévia do site” para conferir o site ao vivo.</p>
          )}
        </div>}
      </div>}

      {/* Ações principais sempre à mão depois de gerar */}
      {generated && !editMode && <section className="card-premium p-4 sm:p-5 space-y-3 fade-up" aria-label="Publicar, baixar ou personalizar o site">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="section-title">Site pronto — o que você quer fazer?</h2>
          <span className="badge badge-green">{sourceLabel}</span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <button type="button" className="btn btn-shine anim-glow !py-4 text-base" onClick={publish} disabled={!ready || publishing}>{publishing ? "Publicando…" : "↗ Publicar online"}</button>
          <button type="button" className="btn btn-shine !py-4 text-base" onClick={download} disabled={!ready}>↓ Baixar HTML</button>
          {editMode
            ? <a href="/studio" className="btn-ghost !py-4 text-base text-center">← Voltar pro Studio</a>
            : <a href="/studio/editar" className="btn-ghost !py-4 text-base text-center">✨ Personalizar em tela cheia</a>}
        </div>
        {!editMode && <p className="hint text-center">Em <b>Personalizar</b> você conversa com a IA, troca fotos, textos, cores, horários e liga agendamento/loja — em tela cheia.</p>}
        {publishedUrl && <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2.5 text-sm text-[#a5f3fc] leading-snug space-y-1">
          <p>{publishedStale ? "Versão publicada (pode estar desatualizada — publique de novo após editar)" : "✓ Site publicado online!"}</p>
          <a href={publishedUrl} target="_blank" rel="noreferrer" className="block font-bold text-white underline underline-offset-2 break-all">Ver site online ↗</a>
        </div>}
        {publishError && <p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2.5 text-sm text-red-200 leading-snug">{publishError}</p>}
        {markWarning && <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200 leading-snug">⚠ {markWarning}</p>}
      </section>}

      {slotPicker && (
        <div className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-black/70 backdrop-blur-sm p-0 sm:p-4" role="dialog" aria-modal="true"
          aria-label={`Colocar foto em ${photoPlaceLabel(slotPicker)}`}
          onClick={() => setSlotPicker(null)}>
          <div className="w-full sm:max-w-md max-h-[88svh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-white/15 bg-[#0a1830] p-4 space-y-3 shadow-2xl"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-start gap-2">
              <span className="text-2xl" aria-hidden="true">📸</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-white leading-tight">Foto de {photoPlaceLabel(slotPicker)}</p>
                <p className="text-xs text-zinc-400">{photoPlaceInfo(slotPicker).icon} {photoPlaceLabel(slotPicker)} · {photoPlaceInfo(slotPicker).desc}</p>
              </div>
              <button type="button" className="btn-ghost !py-1.5 !px-2.5 text-xs shrink-0" onClick={() => setSlotPicker(null)} aria-label="Fechar">✕</button>
            </div>
            {photos.length > 0 && (
              <div>
                <p className="text-xs font-bold text-zinc-400 mb-1.5">Usar uma foto que já está no site</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {photos.map((p, i) => (
                    <button key={p.url} type="button" disabled={p.place === slotPicker && !photoPlaceInfo(slotPicker).multi}
                      onClick={() => { setPhotoPlace(i, slotPicker); setSlotPicker(null); }}
                      aria-label={`Usar foto ${i + 1} (${PHOTO_BADGES[p.source]}, hoje em ${photoPlaceLabel(p.place)}) em ${photoPlaceLabel(slotPicker)}`}
                      className="relative h-16 rounded-lg overflow-hidden border border-white/15 hover:border-cyan-300 transition disabled:opacity-40 cursor-pointer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.url} alt={p.alt} className="w-full h-full object-cover" />
                      <span className="absolute inset-x-0 bottom-0 text-[9px] font-bold bg-black/70 py-0.5 truncate px-1" style={{ color: "#fff" }}>{photoPlaceInfo(p.place).short}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-2">
              <p className="text-xs font-bold text-zinc-400">Ou trazer uma foto nova para este lugar</p>
              <label className="block text-center cursor-pointer rounded-xl border-2 border-dashed border-cyan-400/50 bg-cyan-500/[.06] px-3 py-3.5 hover:bg-cyan-500/10 transition">
                <span className="block text-sm font-bold text-white">{photoBusy === "upload" ? "Enviando…" : "📷 Enviar foto da empresa"}</span>
                <span className="hint block mt-0.5">Do aparelho ou computador — entra direto em {photoPlaceLabel(slotPicker)}</span>
                <input type="file" accept="image/*" multiple className="hidden" disabled={!!photoBusy}
                  onChange={e => { pendingPlaceRef.current = slotPicker; setSlotPicker(null); uploadPhotos(e.target.files); e.target.value = ""; }} />
              </label>
              <button type="button" className="btn-ghost w-full" disabled={!!photoBusy}
                onClick={() => { pendingPlaceRef.current = slotPicker; setSlotPicker(null); searchStockPhotos(); }}>
                {photoBusy === "stock" ? "Buscando…" : `🔎 Buscar foto ilustrativa de ${niche || "negócios do nicho"}`}
              </button>
              <button type="button" className="btn-ghost w-full" disabled={!!photoBusy}
                onClick={() => { pendingPlaceRef.current = slotPicker; setSlotPicker(null); generateAiPhoto(); }}>
                {photoBusy === "ai" ? "Gerando…" : "✨ Gerar foto ilustrativa com IA"}
              </button>
              <p className="hint">Também dá para importar do link do site da empresa ou pedir no WhatsApp nas fontes 2 e 3 do painel — depois é só tocar no lugar e escolher a foto.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

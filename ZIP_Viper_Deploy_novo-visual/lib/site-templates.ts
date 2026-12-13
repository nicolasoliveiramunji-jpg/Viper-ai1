// Modelos PRONTOS do VIPER Studio — sites bonitos SEM IA, gerados na
// hora a partir dos dados da empresa. HTML puro + CSS, ZERO JavaScript:
// as ABAS funcionam com radio inputs escondidos + labels (CSS-only),
// então funcionam sob o CSP estrito de /sites/<path> (script-src 'none')
// e em qualquer celular. Fotos só entram com URL fornecida (upload da
// empresa ou foto ilustrativa re-hospedada no bucket `sites`).
// Honestidade: nenhum depoimento inventado (a aba Avaliações convida o
// cliente a avaliar), nenhum preço inventado, horários padrão são
// texto editável ("a confirmar"), nunca horário falso como se fosse real.
import { SITE_STRINGS, htmlLangFor, type SiteLang } from "./site-i18n";

export type TemplateId = "dark-premium" | "light-clean" | "bold-color" | "minimal" | "luxury-gold" | "vibrant";

export interface TemplatePhoto { url: string; alt?: string; attribution?: string }
export interface TemplateSiteData {
  name: string;
  niche?: string;
  city?: string;
  uf?: string;
  /** Só dígitos, com código do país (ex.: 5585999999999). */
  whatsapp?: string;
  headline?: string;
  about?: string;
  services?: string[];
  /** Linhas de horário editáveis (uma por linha). */
  hours?: string[];
  photos?: TemplatePhoto[];
  lang?: SiteLang;
  colors?: { bg?: string; ac?: string };
  attribution?: string;
  testimonials?: { text: string; author: string }[];
}

interface Palette {
  bg: string; surface: string; fg: string; muted: string; ac: string; ac2: string;
  onAc: string; radius: string; font: string; headingFont: string; border: string;
  heroGrad: string; shadow: string;
}

export const SITE_TEMPLATES: { id: TemplateId; label: string; desc: string; swatch: [string, string, string] }[] = [
  { id: "dark-premium", label: "Escuro premium", desc: "Preto profundo com verde neon, cara de marca forte", swatch: ["#0a0d0b", "#2bf09a", "#eef5f0"] },
  { id: "light-clean", label: "Claro e limpo", desc: "Fundo claro, verde suave, leitura fácil", swatch: ["#f7f8f6", "#0e9f62", "#16211b"] },
  { id: "bold-color", label: "Colorido marcante", desc: "Roxo e laranja em gradiente, impossível ignorar", swatch: ["#171233", "#f97316", "#8b5cf6"] },
  { id: "minimal", label: "Minimalista", desc: "Branco, preto e espaço — elegância sem esforço", swatch: ["#ffffff", "#111111", "#e5e5e5"] },
  { id: "luxury-gold", label: "Dourado luxo", desc: "Preto quente com dourado e fonte serifada", swatch: ["#0d0a06", "#d8a94b", "#f5ead2"] },
  { id: "vibrant", label: "Vibrante", desc: "Rosa e ciano alegres, cantos bem redondos", swatch: ["#fff5f8", "#ec4899", "#06b6d4"] },
];

const PALETTES: Record<TemplateId, Palette> = {
  "dark-premium": {
    bg: "#0a0d0b", surface: "#131915", fg: "#eef5f0", muted: "#9db3a6", ac: "#2bf09a", ac2: "#12c47a",
    onAc: "#04120a", radius: "18px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", border: "rgba(255,255,255,.09)",
    heroGrad: "radial-gradient(720px 420px at 85% -10%,rgba(43,240,154,.22),transparent 60%),radial-gradient(560px 380px at -10% 20%,rgba(18,196,122,.14),transparent 60%)",
    shadow: "0 18px 44px -18px rgba(0,0,0,.75)",
  },
  "light-clean": {
    bg: "#f7f8f6", surface: "#ffffff", fg: "#16211b", muted: "#5b6b61", ac: "#0e9f62", ac2: "#2bf09a",
    onAc: "#ffffff", radius: "16px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", border: "rgba(20,40,30,.10)",
    heroGrad: "radial-gradient(720px 420px at 85% -10%,rgba(14,159,98,.16),transparent 60%),radial-gradient(560px 380px at -10% 20%,rgba(43,240,154,.14),transparent 60%)",
    shadow: "0 16px 38px -18px rgba(20,50,35,.28)",
  },
  "bold-color": {
    bg: "#171233", surface: "#221a4a", fg: "#f4f1ff", muted: "#b9b0e0", ac: "#f97316", ac2: "#8b5cf6",
    onAc: "#ffffff", radius: "20px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", border: "rgba(255,255,255,.12)",
    heroGrad: "radial-gradient(760px 460px at 90% -10%,rgba(249,115,22,.35),transparent 60%),radial-gradient(640px 420px at -10% 25%,rgba(139,92,246,.40),transparent 60%)",
    shadow: "0 20px 46px -18px rgba(10,5,40,.8)",
  },
  "minimal": {
    bg: "#ffffff", surface: "#fafafa", fg: "#111111", muted: "#5f5f5f", ac: "#111111", ac2: "#444444",
    onAc: "#ffffff", radius: "8px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "Georgia,'Times New Roman',serif", border: "rgba(0,0,0,.12)",
    heroGrad: "linear-gradient(180deg,#ffffff,#f4f4f4)",
    shadow: "0 10px 28px -16px rgba(0,0,0,.22)",
  },
  "luxury-gold": {
    bg: "#0d0a06", surface: "#1a1409", fg: "#f5ead2", muted: "#c3ab7d", ac: "#d8a94b", ac2: "#a97c2f",
    onAc: "#1a1206", radius: "12px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "Georgia,'Times New Roman',serif", border: "rgba(216,169,75,.22)",
    heroGrad: "radial-gradient(720px 420px at 85% -10%,rgba(216,169,75,.22),transparent 60%),radial-gradient(560px 380px at -10% 20%,rgba(169,124,47,.16),transparent 60%)",
    shadow: "0 18px 44px -18px rgba(0,0,0,.8)",
  },
  "vibrant": {
    bg: "#fff5f8", surface: "#ffffff", fg: "#2b1220", muted: "#7a5568", ac: "#ec4899", ac2: "#06b6d4",
    onAc: "#ffffff", radius: "24px", font: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",
    headingFont: "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif", border: "rgba(236,72,153,.16)",
    heroGrad: "radial-gradient(720px 420px at 85% -10%,rgba(236,72,153,.20),transparent 60%),radial-gradient(560px 380px at -10% 20%,rgba(6,182,212,.20),transparent 60%)",
    shadow: "0 18px 42px -18px rgba(190,24,93,.35)",
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const validHex = (v?: string) => (v && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim() : undefined);
/** Luminância simples p/ escolher texto claro/escuro sobre fundo custom. */
function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) < 140;
}

/** Serviços padrão por nicho (palavra-chave) — pt/en/es completos;
 * fr/de/it usam a lista genérica localizada. Nunca preços. */
const NICHE_SERVICES: { keys: string[]; pt: string[]; en: string[]; es: string[] }[] = [
  { keys: ["barbearia", "barber"], pt: ["Corte degradê com acabamento na navalha", "Barba desenhada com toalha quente", "Corte + barba no mesmo atendimento", "Pigmentação e alinhamento de barba"],
    en: ["Fade haircut with razor finish", "Beard shaping with hot towel", "Haircut + beard in one visit", "Beard tinting and line-up"],
    es: ["Corte degradado con acabado a navaja", "Barba perfilada con toalla caliente", "Corte + barba en la misma visita", "Pigmentación y perfilado de barba"] },
  { keys: ["salão", "salao", "beleza", "cabeleire", "estética", "estetica", "manicure", "sobrancelha"], pt: ["Corte e escova modelada", "Coloração com tratamento pós-química", "Manicure e pedicure completa", "Design de sobrancelha com mapeamento"],
    en: ["Haircut and blowout styling", "Hair color with post-treatment care", "Full manicure and pedicure", "Eyebrow design with face mapping"],
    es: ["Corte y brushing modelado", "Coloración con tratamiento post-químico", "Manicura y pedicura completa", "Diseño de cejas con mapeo facial"] },
  { keys: ["academia", "crossfit", "boxe", "personal", "musculação", "musculacao"], pt: ["Musculação com acompanhamento", "Treino funcional em circuito", "Avaliação física e plano de treino", "Aulas coletivas para todos os níveis"],
    en: ["Weight training with coaching", "Functional circuit training", "Fitness assessment and training plan", "Group classes for all levels"],
    es: ["Musculación con acompañamiento", "Entrenamiento funcional en circuito", "Evaluación física y plan de entrenamiento", "Clases grupales para todos los niveles"] },
  { keys: ["pet", "veterin"], pt: ["Banho e tosa higiênica", "Hidratação de pelagem", "Tosa na tesoura por raça", "Corte de unhas e limpeza de ouvidos"],
    en: ["Bath and hygienic grooming", "Coat hydration treatment", "Breed-standard scissor cut", "Nail trimming and ear cleaning"],
    es: ["Baño y corte higiénico", "Hidratación del pelaje", "Corte a tijera según la raza", "Corte de uñas y limpieza de oídos"] },
  { keys: ["restaurante", "pizzaria", "hamburg", "lanchonete", "cafeteria", "padaria", "sorveteria", "açaí", "acai", "marmita"], pt: ["Pratos feitos na hora", "Opções para almoço e jantar", "Pedidos pelo WhatsApp", "Retirada no local"],
    en: ["Freshly made dishes", "Lunch and dinner options", "Order on WhatsApp", "Pickup at the restaurant"],
    es: ["Platos hechos al momento", "Opciones para almuerzo y cena", "Pedidos por WhatsApp", "Retiro en el local"] },
  { keys: ["clínica", "clinica", "dentista", "saúde", "saude", "fisioterapia", "psicolog", "nutricion", "farmácia", "farmacia", "ótica", "otica"], pt: ["Consulta com hora marcada", "Avaliação inicial completa", "Acompanhamento do tratamento", "Agendamento pelo WhatsApp"],
    en: ["Appointments at a set time", "Complete initial assessment", "Treatment follow-up", "Booking on WhatsApp"],
    es: ["Consulta con cita previa", "Evaluación inicial completa", "Seguimiento del tratamiento", "Reserva por WhatsApp"] },
  { keys: ["loja", "mercado", "papelaria", "floricultura", "joalheria", "móveis", "moveis", "eletrônicos", "eletronicos", "calçados", "calcados", "roupas"], pt: ["Novidades toda semana", "Atendimento pelo WhatsApp", "Reserva de produtos", "Retirada na loja"],
    en: ["New arrivals every week", "Service on WhatsApp", "Product reservations", "In-store pickup"],
    es: ["Novedades cada semana", "Atención por WhatsApp", "Reserva de productos", "Retiro en la tienda"] },
];
const GENERIC_SERVICES: Record<SiteLang, string[]> = {
  pt: ["Atendimento com hora marcada", "Agendamento pelo WhatsApp", "Orçamento sem compromisso", "Atendimento na sua região"],
  en: ["Appointments at a set time", "Booking on WhatsApp", "Free, no-obligation quote", "Service in your area"],
  es: ["Atención con cita previa", "Reserva por WhatsApp", "Presupuesto sin compromiso", "Atención en tu zona"],
  fr: ["Rendez-vous à heure fixe", "Réservation sur WhatsApp", "Devis gratuit et sans engagement", "Service dans votre secteur"],
  de: ["Termine zu festen Zeiten", "Buchung per WhatsApp", "Kostenloses, unverbindliches Angebot", "Service in Ihrer Gegend"],
  it: ["Appuntamenti a orario fisso", "Prenotazione su WhatsApp", "Preventivo gratuito e senza impegno", "Servizio nella tua zona"],
};

export function defaultServicesFor(niche: string, lang: SiteLang): string[] {
  const n = niche.toLowerCase();
  const hit = NICHE_SERVICES.find((g) => g.keys.some((k) => n.includes(k)));
  if (!hit) return GENERIC_SERVICES[lang];
  if (lang === "pt") return hit.pt;
  if (lang === "en") return hit.en;
  if (lang === "es") return hit.es;
  return GENERIC_SERVICES[lang];
}

const TAB_KEYS = ["inicio", "servicos", "sobre", "avaliacoes", "faq", "horarios", "contato"] as const;

export function renderTemplateSite(templateId: TemplateId, data: TemplateSiteData): string {
  const p0 = PALETTES[templateId] ?? PALETTES["dark-premium"];
  const lang: SiteLang = data.lang ?? "pt";
  const t = SITE_STRINGS[lang];
  const bgOverride = validHex(data.colors?.bg);
  const acOverride = validHex(data.colors?.ac);
  const p: Palette = { ...p0 };
  if (bgOverride) {
    p.bg = bgOverride;
    const dark = isDark(bgOverride);
    p.fg = dark ? "#f2f5f3" : "#161c19";
    p.muted = dark ? "#a8b8ae" : "#57665c";
    p.surface = dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.04)";
    p.border = dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.12)";
    p.heroGrad = `radial-gradient(720px 420px at 85% -10%,${p.ac}33,transparent 60%)`;
  }
  if (acOverride) { p.ac = acOverride; p.onAc = isDark(acOverride) ? "#ffffff" : "#101510"; }

  const name = (data.name || "").trim() || "Sua empresa";
  const niche = (data.niche || "").trim();
  const city = (data.city || "").trim();
  const uf = (data.uf || "").trim();
  const place = [city, uf].filter(Boolean).join(" / ");
  const digits = (data.whatsapp || "").replace(/\D/g, "");
  const wa = digits ? `https://wa.me/${digits}` : "";
  const headline = (data.headline || "").trim() || `${niche || name}${place ? ` · ${place}` : ""}`;
  const about = (data.about || "").trim();
  const services = (data.services ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const serviceList = services.length ? services : defaultServicesFor(niche, lang);
  const hours = (data.hours ?? []).map((h) => h.trim()).filter(Boolean);
  const hourLines = hours.length ? hours : t.hoursDefault;
  const photos = (data.photos ?? []).filter((ph) => /^https:\/\//.test(ph.url)).slice(0, 6);
  const heroPhoto = photos[0];
  const gallery = photos.slice(1);
  const year = new Date().getFullYear();
  const initial = esc(name.charAt(0).toUpperCase() || "S");
  const tabLabels = [t.tabs.home, t.tabs.services, t.tabs.about, t.tabs.reviews, t.tabs.faq, t.tabs.hours, t.tabs.contact];

  const waBtn = (label: string, cls = "btn") => (wa ? `<a class="${cls}" href="${wa}">${esc(label)}</a>` : "");
  const img = (ph: TemplatePhoto, cls: string) =>
    `<img class="${cls}" src="${esc(ph.url)}" alt="${esc(ph.alt || name)}" loading="lazy">`;
  const attribution = [photos.some((ph) => ph.attribution) ? t.illustrativePhotos : "", data.attribution, ...photos.map((ph) => ph.attribution)].filter(Boolean).join(" · ");

  const css = `
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font-family:${p.font};background:${p.bg};color:${p.fg};line-height:1.65;overflow-x:hidden;padding-bottom:84px}
::selection{background:${p.ac};color:${p.onAc}}
.tab-radio{position:absolute;opacity:0;pointer-events:none}
header{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:12px;padding:12px 20px;background:${p.bg}f2;backdrop-filter:blur(14px);border-bottom:1px solid ${p.border}}
.logo{width:42px;height:42px;flex:0 0 auto;display:grid;place-items:center;border-radius:12px;font-weight:900;font-size:1.15rem;color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2})}
.brand{min-width:0;flex:1}.brand b{display:block;font-size:1.02rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.brand small{color:${p.muted};font-size:.78rem}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:14px 28px;border-radius:${p.radius};background:linear-gradient(135deg,${p.ac},${p.ac2});color:${p.onAc};font-weight:800;text-decoration:none;box-shadow:${p.shadow};transition:transform .18s,box-shadow .18s}
.btn:hover{transform:translateY(-2px)}
.btn-small{min-height:42px;padding:9px 18px;font-size:.9rem}
.btn-ghost{background:transparent;color:${p.fg};border:1.5px solid ${p.border};box-shadow:none}
.tabbar{position:sticky;top:67px;z-index:29;display:flex;gap:8px;overflow-x:auto;padding:12px 16px;background:${p.bg}f2;backdrop-filter:blur(14px);border-bottom:1px solid ${p.border};scrollbar-width:none}
.tabbar::-webkit-scrollbar{display:none}
.tabbar label{flex:0 0 auto;cursor:pointer;padding:9px 18px;border-radius:999px;border:1.5px solid ${p.border};color:${p.muted};font-weight:700;font-size:.92rem;transition:all .18s}
.tabbar label:hover{color:${p.fg};border-color:${p.ac}}
${TAB_KEYS.map((k) => `#tab-${k}:checked ~ .tabbar label[for="tab-${k}"]{background:linear-gradient(135deg,${p.ac},${p.ac2});color:${p.onAc};border-color:transparent}`).join("\n")}
${TAB_KEYS.map((k) => `#tab-${k}:focus-visible ~ .tabbar label[for="tab-${k}"]{outline:2.5px solid ${p.ac};outline-offset:2px}`).join("\n")}
.panel{display:none;max-width:1080px;margin:0 auto;padding:44px 20px 64px;animation:fade .45s ease both}
${TAB_KEYS.map((k) => `#tab-${k}:checked ~ main .panel-${k}{display:block}`).join("\n")}
@keyframes fade{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.panel{animation:none}.btn{transition:none}}
.hero{position:relative;border-radius:calc(${p.radius} + 10px);padding:clamp(36px,7vw,72px) clamp(22px,5vw,56px);background:${p.heroGrad},${p.surface};border:1px solid ${p.border};box-shadow:${p.shadow};overflow:hidden}
.eyebrow{text-transform:uppercase;letter-spacing:.16em;font-size:.76rem;font-weight:800;color:${p.ac}}
h1{font-family:${p.headingFont};font-size:clamp(2.1rem,6vw,3.6rem);line-height:1.04;margin:.35em 0;font-weight:850}
h2{font-family:${p.headingFont};font-size:clamp(1.6rem,4vw,2.3rem);line-height:1.15;margin:.3em 0 .5em;font-weight:800}
.lead{font-size:1.08rem;color:${p.muted};max-width:620px}
.cta-row{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:24px}
.chip{padding:6px 14px;border-radius:999px;border:1px solid ${p.border};font-size:.82rem;font-weight:700;color:${p.muted}}
.hero-img{width:100%;height:clamp(220px,42vw,420px);object-fit:cover;border-radius:${p.radius};margin-top:30px;display:block}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));margin-top:26px}
.card{background:${p.surface};border:1px solid ${p.border};border-radius:${p.radius};padding:26px;box-shadow:${p.shadow};transition:transform .18s,border-color .18s}
.card:hover{transform:translateY(-4px);border-color:${p.ac}}
.card .num{font-weight:900;color:${p.ac};font-size:.85rem;letter-spacing:.1em}
.card h3{margin:.4em 0 .3em;font-size:1.08rem}
.card p{margin:0;color:${p.muted};font-size:.95rem}
.gallery{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));margin-top:22px}
.gallery img{width:100%;height:220px;object-fit:cover;border-radius:${p.radius};display:block}
.note{color:${p.muted};font-size:.85rem;margin-top:14px}
.steps{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));margin-top:24px}
details{background:${p.surface};border:1px solid ${p.border};border-radius:${p.radius};padding:18px 22px;margin-top:12px}
summary{cursor:pointer;font-weight:750;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";float:right;color:${p.ac};font-weight:900}
details[open] summary::after{content:"−"}
details p{color:${p.muted};margin:.6em 0 0}
.hours{max-width:560px;margin-top:22px}
.hours div{display:flex;justify-content:space-between;gap:16px;padding:14px 4px;border-bottom:1px solid ${p.border};font-weight:600}
.stars{color:${p.ac};font-size:1.5rem;letter-spacing:.2em}
.contact-card{text-align:center;border-radius:calc(${p.radius} + 10px);padding:clamp(36px,7vw,64px) 24px;background:${p.heroGrad},${p.surface};border:1px solid ${p.border};box-shadow:${p.shadow}}
.contact-card .lead{margin-inline:auto}
footer{max-width:1080px;margin:0 auto;padding:28px 20px 10px;color:${p.muted};font-size:.88rem;border-top:1px solid ${p.border}}
.float-wa{position:fixed;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));z-index:40;display:inline-flex;align-items:center;gap:8px;padding:14px 22px;border-radius:999px;background:#25d366;color:#06281a;font-weight:850;text-decoration:none;box-shadow:0 16px 36px -10px rgba(0,0,0,.55)}
@media (max-width:640px){.panel{padding:30px 16px 52px}.btn{width:100%}.cta-row{flex-direction:column}.header-cta{display:none}.tabbar{top:67px}}
`.trim();

  const serviceCards = serviceList.map((s, i) =>
    `<article class="card"><span class="num">${String(i + 1).padStart(2, "0")}</span><h3>${esc(s)}</h3></article>`).join("");
  const diffCards = t.differentials.map(([h, b]) =>
    `<article class="card"><h3>${esc(h)}</h3><p>${esc(b)}</p></article>`).join("");
  const stepCards = t.howItWorks.map((s, i) =>
    `<article class="card"><span class="num">${i + 1}</span><h3>${esc(s)}</h3></article>`).join("");
  const faqItems = t.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
  const hourRows = hourLines.map((h) => {
    const parts = h.split(/\s+[—–-]\s+|\s*:\s*/);
    return parts.length > 1
      ? `<div><span>${esc(parts[0])}</span><span>${esc(parts.slice(1).join(" — "))}</span></div>`
      : `<div><span>${esc(h)}</span></div>`;
  }).join("");
  const reviewsBody = (data.testimonials ?? []).length
    ? `<div class="grid">${data.testimonials!.map((x) => `<article class="card"><div class="stars">★★★★★</div><p>“${esc(x.text)}”</p><h3>${esc(x.author)}</h3></article>`).join("")}</div>`
    : `<div class="card" style="text-align:center;padding:44px 26px"><div class="stars">☆☆☆☆☆</div><h3>${esc(t.reviewsInvite)}</h3><p>${esc(t.reviewsInviteSub)}</p>${wa ? `<p style="margin-top:18px">${waBtn(t.chatWhatsApp)}</p>` : ""}</div>`;

  return `<!doctype html>
<html lang="${htmlLangFor(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)}${niche ? ` — ${esc(niche)}` : ""}${place ? ` · ${esc(place)}` : ""}</title>
<meta name="description" content="${esc(headline)}${place ? ` · ${esc(place)}` : ""}">
<style>${css}</style>
</head>
<body>
${TAB_KEYS.map((k, i) => `<input class="tab-radio" type="radio" name="viper-tab" id="tab-${k}"${i === 0 ? " checked" : ""}>`).join("\n")}
<header>
<span class="logo" aria-hidden="true">${initial}</span>
<span class="brand"><b>${esc(name)}</b><small>${esc([niche, place].filter(Boolean).join(" · "))}</small></span>
${wa ? `<span class="header-cta">${waBtn(t.bookWhatsApp, "btn btn-small")}</span>` : ""}
</header>
<nav class="tabbar" aria-label="Menu">
${TAB_KEYS.map((k, i) => `<label for="tab-${k}">${esc(tabLabels[i])}</label>`).join("\n")}
</nav>
<main>
<section class="panel panel-inicio" id="inicio">
<div class="hero">
<span class="eyebrow">${esc([niche, place].filter(Boolean).join(" · ") || name)}</span>
<h1>${esc(headline)}</h1>
${about ? `<p class="lead">${esc(about)}</p>` : ""}
<div class="cta-row">${waBtn(t.bookWhatsApp)}<label class="btn btn-ghost" for="tab-servicos" style="cursor:pointer">${esc(t.viewServices)}</label></div>
<div class="chips">${[niche, place].filter(Boolean).map((c) => `<span class="chip">${esc(c)}</span>`).join("")}</div>
${heroPhoto ? img(heroPhoto, "hero-img") : ""}
</div>
<h2 style="margin-top:44px">${esc(t.differentialsTitle)}</h2>
<div class="grid">${diffCards}</div>
</section>
<section class="panel panel-servicos" id="servicos">
<span class="eyebrow">${esc(t.tabs.services)}</span>
<h2>${esc(t.ourServices)}</h2>
<p class="lead">${esc(t.servicesIntro)}</p>
<div class="grid">${serviceCards}</div>
${wa ? `<div class="cta-row">${waBtn(t.bookWhatsApp)}</div>` : ""}
</section>
<section class="panel panel-sobre" id="sobre">
<span class="eyebrow">${esc(t.tabs.about)}</span>
<h2>${esc(t.aboutTitle)}</h2>
${about ? `<p class="lead">${esc(about)}</p>` : `<p class="lead">${esc(name)}${place ? ` · ${esc(place)}` : ""}</p>`}
<h2 style="margin-top:40px">${esc(t.howItWorksTitle)}</h2>
<div class="steps">${stepCards}</div>
${gallery.length ? `<h2 style="margin-top:40px">${esc(t.galleryTitle)}</h2><div class="gallery">${gallery.map((ph) => img(ph, "")).join("")}</div>` : ""}
</section>
<section class="panel panel-avaliacoes" id="avaliacoes">
<span class="eyebrow">${esc(t.tabs.reviews)}</span>
<h2>${esc(t.reviewsTitle)}</h2>
${reviewsBody}
</section>
<section class="panel panel-faq" id="faq">
<span class="eyebrow">${esc(t.tabs.faq)}</span>
<h2>${esc(t.faqTitle)}</h2>
${faqItems}
</section>
<section class="panel panel-horarios" id="horarios">
<span class="eyebrow">${esc(t.tabs.hours)}</span>
<h2>${esc(t.hoursTitle)}</h2>
<div class="hours">${hourRows}</div>
<p class="note">${esc(t.hoursNote)}</p>
${wa ? `<div class="cta-row">${waBtn(t.chatWhatsApp)}</div>` : ""}
</section>
<section class="panel panel-contato" id="contato">
<div class="contact-card">
<span class="eyebrow">${esc(t.tabs.contact)}</span>
<h2>${esc(t.contactTitle)}</h2>
<p class="lead">${esc(t.contactSub)}</p>
${place ? `<p class="note"><b>${esc(t.locationLabel)}:</b> ${esc(place)}</p>` : ""}
${wa ? `<div class="cta-row" style="justify-content:center">${waBtn(t.bookWhatsApp)}</div>` : ""}
</div>
</section>
</main>
<footer>
<p>© ${year} ${esc(name)}${place ? ` · ${esc(place)}` : ""}. ${esc(t.footerNote)}</p>
${attribution ? `<p>${esc(attribution)}</p>` : ""}
</footer>
${wa ? `<a class="float-wa" href="${wa}">${esc(t.chatWhatsApp)}</a>` : ""}
</body>
</html>`;
}

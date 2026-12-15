// Modelos PRONTOS do AURORA Studio — sites premium SEM IA, gerados na
// hora a partir dos dados da empresa. HTML puro + CSS, ZERO JavaScript:
// as ABAS funcionam com radio inputs escondidos + labels (CSS-only),
// então funcionam sob o CSP estrito de /sites/<path> (script-src 'none')
// e em qualquer celular. Fotos só entram com URL fornecida (upload da
// empresa ou foto ilustrativa re-hospedada no bucket `sites`); os únicos
// destinos externos são as fotos fornecidas e wa.me.
// Direção de arte: o TEMPLATE escolhido continua reconhecível (fundo,
// superfícies e clima), e o NICHO afina acento, tipografia, raio e
// padrão (barbearia dourado escuro, salão rosé serifado, academia lima
// caixa-alta, pet teal arredondado, restaurante terracota, saúde azul…).
// Cor customizada do usuário sempre vence o nicho.
// Animação: sistema CSS puro MUITO animado (coreografia do hero por
// palavra, reveal ao rolar em toda seção + rodapé, parallax em camadas,
// marquee dupla, tilt/glow nos cards, FAQ suave) — zero JS, só
// transform/opacity no caminho quente, reduced-motion desliga tudo.
// Honestidade: nenhum depoimento inventado (a aba Avaliações convida o
// cliente a avaliar), nenhum preço inventado, nenhuma estatística
// inventada (a faixa de números só usa dados reais: nº de serviços
// listados, cidade, atendimento com hora marcada), horários padrão são
// texto editável ("a confirmar"), nunca horário falso como se fosse real.
import { SITE_STRINGS, htmlLangFor, type SiteLang } from "./site-i18n";
import { isPhotoPlace, type PhotoPlace } from "./photo-placement";

export type TemplateId = "dark-premium" | "light-clean" | "bold-color" | "minimal" | "luxury-gold" | "vibrant";

export interface TemplatePhoto { url: string; alt?: string; attribution?: string; /** object-position da foto (ex.: "50% 22%"); até 12 fotos. */ focus?: string; /** Lugar escolhido pelo dono no Studio; se alguma foto tem place, todos são respeitados exatamente (sem place = galeria). Sem nenhum place, vale o posicional legado (1ª = hero). */ place?: PhotoPlace }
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
  /** Agendamento pelo WhatsApp (aba Agendar). Sem JS no site: cada
   * serviço é um link wa.me pré-preenchido e o cliente completa
   * dia/horário na conversa — nunca finge reserva confirmada. */
  booking?: BookingConfig;
  /** Loja no site (aba Loja): produtos com pedido pelo WhatsApp. */
  shop?: ShopConfig;
}

/** Config do agendamento (viaja na requisição de geração; sem tabela). */
export interface BookingConfig {
  enabled: boolean;
  /** Duração/intervalo de cada horário (min): 30, 45, 60 ou 90. */
  slotMinutes?: number;
  /** Antecedência máxima p/ agendar (dias): 7, 15 ou 30. */
  advanceDays?: number;
  /** Janela de horários exibida nos chips (hora cheia 0–23). */
  openHour?: number;
  closeHour?: number;
  /** Dias de atendimento: 1=segunda … 7=domingo. Vazio = seg–sáb. */
  days?: number[];
}

export interface ShopProduct {
  name: string;
  /** Preço como o dono digitou (ex.: "R$ 49,90"). Vazio = "Consultar"
   * — preço nunca é inventado. */
  price?: string;
  description?: string;
  /** Foto do produto (URL https do hub de fotos/upload). */
  photoUrl?: string;
}

export interface ShopConfig {
  enabled: boolean;
  products?: ShopProduct[];
}

/** Limite de produtos da loja do site. */
export const MAX_SHOP_PRODUCTS = 24;

/** Horários-guia (chips) a partir da janela + intervalo configurados. */
export function bookingSlots(cfg: BookingConfig): string[] {
  const step = [30, 45, 60, 90].includes(cfg.slotMinutes ?? 0) ? cfg.slotMinutes! : 60;
  const open = Math.min(23, Math.max(0, Math.floor(cfg.openHour ?? 9)));
  const close = Math.min(24, Math.max(open + 1, Math.floor(cfg.closeHour ?? 18)));
  const out: string[] = [];
  for (let m = open * 60; m < close * 60 && out.length < 24; m += step) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return out;
}

/** Dias de atendimento válidos (1=seg…7=dom); padrão seg–sáb. */
export function bookingDays(cfg: BookingConfig): number[] {
  const days = Array.from(new Set((cfg.days ?? []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))).sort((a, b) => a - b);
  return days.length ? days : [1, 2, 3, 4, 5, 6];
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
  { id: "luxury-gold", label: "Dourado luxo", desc: "Preto quente com dourado e fonte serifada", swatch: ["#0b0b0c", "#e3b341", "#f4efe6"] },
  { id: "vibrant", label: "Vibrante", desc: "Rosa e ciano alegres, cantos bem redondos", swatch: ["#fff5f8", "#ec4899", "#06b6d4"] },
];

/* Tipografia premium sem fonte externa (nunca Georgia display):
 * corpo humanista, display condensado/editorial/geométrico por nicho e
 * serifada editorial só na palavra itálica de acento dos títulos. */
const SANS = "'Avenir Next','Segoe UI',system-ui,-apple-system,'Helvetica Neue',sans-serif";
const SERIF = "'Iowan Old Style','Palatino Linotype',Palatino,'Book Antiqua',serif";
const CONDENSED = "'Avenir Next Condensed','Arial Narrow','Helvetica Neue Condensed',system-ui,sans-serif";
const GEOMETRIC = "'Avenir Next',Futura,'Trebuchet MS',system-ui,sans-serif";

const PALETTES: Record<TemplateId, Palette> = {
  "dark-premium": {
    bg: "#0a0d0b", surface: "#131915", fg: "#eef5f0", muted: "#a7bcae", ac: "#2bf09a", ac2: "#12c47a",
    onAc: "#04120a", radius: "24px", font: SANS, headingFont: SANS, border: "rgba(255,255,255,.10)",
    heroGrad: "radial-gradient(760px 440px at 88% -12%,rgba(43,240,154,.24),transparent 62%),radial-gradient(580px 400px at -12% 22%,rgba(18,196,122,.15),transparent 62%)",
    shadow: "0 22px 50px -20px rgba(0,0,0,.78)",
  },
  "light-clean": {
    bg: "#f6f8f5", surface: "#ffffff", fg: "#14211a", muted: "#4f6156", ac: "#0b8a55", ac2: "#12c47a",
    onAc: "#ffffff", radius: "22px", font: SANS, headingFont: SANS, border: "rgba(20,40,30,.11)",
    heroGrad: "radial-gradient(760px 440px at 88% -12%,rgba(11,138,85,.17),transparent 62%),radial-gradient(580px 400px at -12% 22%,rgba(43,240,154,.15),transparent 62%)",
    shadow: "0 18px 42px -20px rgba(20,50,35,.30)",
  },
  "bold-color": {
    bg: "#150f30", surface: "#211947", fg: "#f5f2ff", muted: "#c0b6e6", ac: "#f97316", ac2: "#8b5cf6",
    onAc: "#ffffff", radius: "26px", font: SANS, headingFont: SANS, border: "rgba(255,255,255,.13)",
    heroGrad: "radial-gradient(800px 480px at 92% -12%,rgba(249,115,22,.38),transparent 62%),radial-gradient(660px 440px at -12% 26%,rgba(139,92,246,.42),transparent 62%)",
    shadow: "0 24px 52px -20px rgba(8,4,36,.85)",
  },
  "minimal": {
    bg: "#ffffff", surface: "#fafafa", fg: "#111111", muted: "#555555", ac: "#111111", ac2: "#444444",
    onAc: "#ffffff", radius: "20px", font: SANS, headingFont: SERIF, border: "rgba(0,0,0,.13)",
    heroGrad: "linear-gradient(180deg,#ffffff,#f3f3f3)",
    shadow: "0 12px 32px -18px rgba(0,0,0,.24)",
  },
  "luxury-gold": {
    bg: "#0b0b0c", surface: "#161618", fg: "#f4efe6", muted: "#c9c2b4", ac: "#e3b341", ac2: "#9a5b2e",
    onAc: "#1c1204", radius: "24px", font: SANS, headingFont: SERIF, border: "rgba(227,179,65,.22)",
    heroGrad: "radial-gradient(760px 440px at 88% -12%,rgba(227,179,65,.16),transparent 62%),radial-gradient(580px 400px at -12% 22%,rgba(154,91,46,.12),transparent 62%)",
    shadow: "0 22px 50px -20px rgba(0,0,0,.82)",
  },
  "vibrant": {
    bg: "#fff5f8", surface: "#ffffff", fg: "#2b1220", muted: "#6e4a5e", ac: "#db2777", ac2: "#0891b2",
    onAc: "#ffffff", radius: "28px", font: SANS, headingFont: SANS, border: "rgba(219,39,119,.17)",
    heroGrad: "radial-gradient(760px 440px at 88% -12%,rgba(219,39,119,.20),transparent 62%),radial-gradient(580px 400px at -12% 22%,rgba(8,145,178,.20),transparent 62%)",
    shadow: "0 20px 46px -20px rgba(190,24,93,.38)",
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
function rgba(hex: string, a: number): string {
  const h = validHex(hex);
  if (!h) return `rgba(0,0,0,${a})`;
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* ------------------------------------------------------------------ */
/* Direção de arte por nicho                                           */
/* ------------------------------------------------------------------ */

type Pattern = "diag" | "dots" | "grid" | "rings" | "none";
interface NicheArt {
  id: string;
  keys: string[];
  /** Acento p/ template escuro / claro (contraste garantido nos dois). */
  acDark: string; ac2Dark: string; onAcDark: string;
  acLight: string; ac2Light: string; onAcLight: string;
  /** Tom sutil de fundo (só templates escuros/claro-clean; template manda). */
  bgDark?: string; surfaceDark?: string;
  heading: string; radius: string; upper: boolean; tracking: string;
  pattern: Pattern; icon: string;
}

const NICHE_ART: NicheArt[] = [
  { id: "barbearia", keys: ["barbearia", "barber", "barbeiro"],
    acDark: "#e8a33d", ac2Dark: "#9a5b2e", onAcDark: "#1c1204",
    acLight: "#8a4d0f", ac2Light: "#9a5b2e", onAcLight: "#ffffff",
    bgDark: "#0a0a0b", surfaceDark: "#141416",
    heading: CONDENSED, radius: "24px", upper: false, tracking: "-.01em", pattern: "diag", icon: "scissors" },
  { id: "salao", keys: ["salão", "salao", "beleza", "cabeleire", "estética", "estetica", "manicure", "sobrancelha", "maquiagem", "depilação", "depilacao"],
    acDark: "#f0a6c0", ac2Dark: "#c96f92", onAcDark: "#2a0e1a",
    acLight: "#be185d", ac2Light: "#9d4e6e", onAcLight: "#ffffff",
    bgDark: "#120a0e", surfaceDark: "#1f1219",
    heading: SERIF, radius: "26px", upper: false, tracking: "-.015em", pattern: "rings", icon: "sparkles" },
  { id: "academia", keys: ["academia", "crossfit", "boxe", "personal", "musculação", "musculacao", "pilates", "yoga", "artes marciais", "jiu"],
    acDark: "#b8e62e", ac2Dark: "#f97316", onAcDark: "#17260a",
    acLight: "#4d7c0f", ac2Light: "#ea580c", onAcLight: "#ffffff",
    bgDark: "#0a0c07", surfaceDark: "#151a10",
    heading: CONDENSED, radius: "22px", upper: false, tracking: "-.01em", pattern: "diag", icon: "dumbbell" },
  { id: "pet", keys: ["pet", "veterin", "banho e tosa"],
    acDark: "#2dd4bf", ac2Dark: "#f59e0b", onAcDark: "#04231e",
    acLight: "#0f766e", ac2Light: "#d97706", onAcLight: "#ffffff",
    bgDark: "#071110", surfaceDark: "#0f1e1b",
    heading: GEOMETRIC, radius: "28px", upper: false, tracking: "-.015em", pattern: "dots", icon: "paw" },
  { id: "restaurante", keys: ["restaurante", "pizzaria", "hamburg", "lanchonete", "cafeteria", "padaria", "sorveteria", "açaí", "acai", "marmita", "bar ", "espetinho", "sushi", "doceria", "confeitaria"],
    acDark: "#ff9a5c", ac2Dark: "#c2410c", onAcDark: "#2a1204",
    acLight: "#c2410c", ac2Light: "#9a3412", onAcLight: "#ffffff",
    bgDark: "#120b07", surfaceDark: "#20140c",
    heading: SERIF, radius: "24px", upper: false, tracking: "-.015em", pattern: "dots", icon: "utensils" },
  { id: "saude", keys: ["clínica", "clinica", "dentista", "odonto", "saúde", "saude", "fisioterapia", "psicolog", "nutricion", "farmácia", "farmacia", "ótica", "otica", "médic", "medic"],
    acDark: "#4cc3ff", ac2Dark: "#2563eb", onAcDark: "#04182b",
    acLight: "#0369a1", ac2Light: "#1d4ed8", onAcLight: "#ffffff",
    bgDark: "#070d14", surfaceDark: "#0e1a26",
    heading: GEOMETRIC, radius: "24px", upper: false, tracking: "-.02em", pattern: "grid", icon: "pulse" },
  { id: "auto", keys: ["oficina", "mecânic", "mecanic", "auto center", "borracharia", "lava", "funilaria", "peças", "pecas"],
    acDark: "#ff7847", ac2Dark: "#dc2626", onAcDark: "#260b02",
    acLight: "#c2410c", ac2Light: "#b91c1c", onAcLight: "#ffffff",
    bgDark: "#0e0a08", surfaceDark: "#1c130e",
    heading: CONDENSED, radius: "22px", upper: false, tracking: "-.01em", pattern: "diag", icon: "wrench" },
  { id: "juridico", keys: ["advocacia", "advogad", "jurídic", "juridic", "contabilidade", "contador", "consultoria"],
    acDark: "#c9a86a", ac2Dark: "#31517d", onAcDark: "#171006",
    acLight: "#8a6a2f", ac2Light: "#1e3a5f", onAcLight: "#ffffff",
    bgDark: "#090c12", surfaceDark: "#121926",
    heading: SERIF, radius: "20px", upper: false, tracking: "-.015em", pattern: "grid", icon: "scale" },
  { id: "educacao", keys: ["escola", "curso", "reforço", "reforco", "aulas", "idiomas", "ensino"],
    acDark: "#a5b4fc", ac2Dark: "#f59e0b", onAcDark: "#141233",
    acLight: "#4338ca", ac2Light: "#b45309", onAcLight: "#ffffff",
    bgDark: "#0a0a16", surfaceDark: "#15152a",
    heading: GEOMETRIC, radius: "24px", upper: false, tracking: "-.02em", pattern: "dots", icon: "book" },
  { id: "imobiliaria", keys: ["imobiliária", "imobiliaria", "imóveis", "imoveis", "corretor"],
    acDark: "#34d399", ac2Dark: "#0f766e", onAcDark: "#04231a",
    acLight: "#047857", ac2Light: "#0f766e", onAcLight: "#ffffff",
    bgDark: "#07100c", surfaceDark: "#0f1d16",
    heading: SERIF, radius: "22px", upper: false, tracking: "-.015em", pattern: "grid", icon: "home" },
  { id: "loja", keys: ["loja", "mercado", "papelaria", "floricultura", "joalheria", "móveis", "moveis", "eletrônicos", "eletronicos", "calçados", "calcados", "roupas", "moda", "boutique"],
    acDark: "#c4b5fd", ac2Dark: "#ec4899", onAcDark: "#1d1233",
    acLight: "#6d28d9", ac2Light: "#be185d", onAcLight: "#ffffff",
    heading: GEOMETRIC, radius: "24px", upper: false, tracking: "-.02em", pattern: "dots", icon: "bag" },
];

function artFor(niche: string): NicheArt | undefined {
  const n = norm(niche);
  if (!n) return undefined;
  return NICHE_ART.find((a) => a.keys.some((k) => n.includes(norm(k))));
}

/* ------------------------------------------------------------------ */
/* Ícones SVG (stroke, sem emoji, sem fonte externa)                   */
/* ------------------------------------------------------------------ */

const ICON_PATHS: Record<string, string> = {
  scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/>',
  sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  dumbbell: '<path d="M6.5 6.5v11"/><path d="M3.5 9v6"/><path d="M17.5 6.5v11"/><path d="M20.5 9v6"/><path d="M6.5 12h11"/>',
  paw: '<circle cx="5.5" cy="10" r="1.8"/><circle cx="9.5" cy="5.8" r="1.9"/><circle cx="14.5" cy="5.8" r="1.9"/><circle cx="18.5" cy="10" r="1.8"/><path d="M12 11.5c3 0 5.5 2.6 5.5 5.2 0 1.9-1.4 3-3.2 3-1 0-1.5-.4-2.3-.4s-1.3.4-2.3.4c-1.8 0-3.2-1.1-3.2-3C6.5 14.1 9 11.5 12 11.5z"/>',
  utensils: '<path d="M7 2v20"/><path d="M4 2v6a3 3 0 0 0 6 0V2"/><path d="M17 2c-1.7 1.8-2.5 4.6-2.5 7.5 0 2 .8 3.5 2.5 3.5v9"/>',
  pulse: '<path d="M12 20.5S3.5 15.4 3.5 9.3A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 8.5 3.3c0 6.1-8.5 11.2-8.5 11.2z"/><path d="M4 12h4l1.8-3 2.6 5L14.2 12H20"/>',
  wrench: '<path d="M14.7 6.3a4.5 4.5 0 0 0-6 5.6L3 17.6V21h3.4l5.7-5.7a4.5 4.5 0 0 0 5.6-6L14.5 12l-2.5-2.5z"/>',
  scale: '<path d="M12 3v18"/><path d="M5 21h14"/><path d="M12 6H5m7 0h7"/><path d="M5 6l-2.5 6a3.6 3.6 0 0 0 5 0z"/><path d="M19 6l-2.5 6a3.6 3.6 0 0 0 5 0z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9.5 21v-6h5v6"/>',
  bag: '<path d="M5 8h14l-1.2 12.2a1.8 1.8 0 0 1-1.8 1.8H8a1.8 1.8 0 0 1-1.8-1.8z"/><path d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9.5 15.5 2 2 3.5-3.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  pin: '<path d="M12 21.5S5 15.8 5 10a7 7 0 0 1 14 0c0 5.8-7 11.5-7 11.5z"/><circle cx="12" cy="10" r="2.8"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 21l2-5.6A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.8-4.4 4.2 1 6L12 16.8 6.6 19.6l1-6L3.2 9.4l6.1-.8z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8.2 12.4 2.6 2.6 5-5.4"/>',
  shield: '<path d="M12 3l7 2.6v5.6c0 4.8-3 8-7 9.8-4-1.8-7-5-7-9.8V5.6z"/><path d="m9 11.8 2.2 2.2 3.8-4"/>',
  leaf: '<path d="M5 19C5 10 11 4.5 20 4c.5 9-5 15-13 15"/><path d="M5 19c1.5-5 4.5-8.5 9-10.5"/>',
  bolt: '<path d="M13 2 4.5 13.5H11L9.5 22 19 10h-6.5z"/>',
  flame: '<path d="M12 22c4.4 0 7.5-3 7.5-7.3 0-3-1.8-5.2-3.4-7C14.6 6 13.4 4.3 13.2 2c-3 1.8-4.7 4.6-4.9 7.4-.1 1.2.1 2.3.6 3.3-.9-.6-1.7-1.6-2.1-2.9-1.4 1.5-2.3 3.4-2.3 5.2C4.5 19 7.6 22 12 22z"/>',
  droplet: '<path d="M12 3s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z"/>',
  brush: '<path d="M14.5 4.5 19.5 9.5 11 18H6v-5z"/><path d="M12.5 6.5l5 5"/><path d="M6 18c-1.2 1-2 2.2-2.2 3.8C5.4 21.6 6.8 20.6 8 19.4"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14.5c1 1.4 2.4 2 4 2s3-.6 4-2"/><path d="M9 9.5h.01M15 9.5h.01"/>',
  car: '<path d="M4 16 5.6 9.8A2 2 0 0 1 7.5 8.3h9a2 2 0 0 1 1.9 1.5L20 16"/><path d="M3 16h18v4h-2.5M3 20h2.5"/><circle cx="7.5" cy="18" r="1.8"/><circle cx="16.5" cy="18" r="1.8"/><path d="M9.3 18h5.4"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="9" r="1.1"/><circle cx="12.5" cy="7" r="1.1"/><circle cx="16" cy="10" r="1.1"/><path d="M12 21c-1 0-1.6-.8-1.6-1.6 0-1 .8-1.4 1.9-1.4H15a6 6 0 0 0 6-6"/>',
};
const icon = (name: string, cls = "ic") =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] ?? ICON_PATHS.check}</svg>`;

/** Ícone por palavra-chave do nome do serviço (multilíngue). */
const SERVICE_ICON_KEYS: [string[], string][] = [
  [["barba", "beard", "navalha", "razor"], "scissors"],
  [["corte", "cabelo", "hair", "escova", "blowout", "coloracao", "color", "mecha", "pigment"], "scissors"],
  [["sobrancelha", "eyebrow", "maquiagem", "makeup", "estetica", "facial", "limpeza de pele"], "sparkles"],
  [["manicure", "pedicure", "unha", "nail"], "sparkles"],
  [["treino", "musculacao", "funcional", "crossfit", "academia", "training", "workout", "aula coletiva", "class"], "dumbbell"],
  [["banho", "tosa", "grooming", "pelagem", "coat", "pet"], "paw"],
  [["pizza", "hamburg", "prato", "dish", "almoco", "jantar", "lunch", "dinner", "comida", "food", "cardapio", "menu"], "utensils"],
  [["consulta", "avaliacao", "assessment", "tratamento", "treatment", "saude", "health", "dente", "tooth"], "pulse"],
  [["hidratacao", "hydration"], "droplet"],
  [["pintura", "paint", "design", "arte"], "palette"],
  [["carro", "car", "mecanica", "oficina", "oleo", "freio"], "wrench"],
  [["entrega", "delivery", "retirada", "pickup", "pedido", "order"], "bag"],
  [["agendamento", "booking", "hora marcada", "appointment", "reserva"], "calendar"],
  [["orcamento", "quote", "preco", "price"], "chat"],
];
function iconForService(service: string, art: NicheArt | undefined, i: number): string {
  const s = norm(service);
  const hit = SERVICE_ICON_KEYS.find(([keys]) => keys.some((k) => s.includes(k)));
  if (hit) return hit[1];
  const cycle = [art?.icon ?? "check", "star", "check", "shield", "leaf", "bolt"];
  return cycle[i % cycle.length];
}

/* ------------------------------------------------------------------ */
/* Serviços padrão + descrições concretas por nicho (pt/en/es)         */
/* ------------------------------------------------------------------ */

interface NicheServices { id: string; pt: string[]; en: string[]; es: string[]; descPt: string[]; descEn: string[]; descEs: string[] }
const NICHE_SERVICES: NicheServices[] = [
  { id: "barbearia",
    pt: ["Corte degradê com acabamento na navalha", "Barba desenhada com toalha quente", "Corte + barba no mesmo atendimento", "Pigmentação e alinhamento de barba"],
    en: ["Fade haircut with razor finish", "Beard shaping with hot towel", "Haircut + beard in one visit", "Beard tinting and line-up"],
    es: ["Corte degradado con acabado a navaja", "Barba perfilada con toalla caliente", "Corte + barba en la misma visita", "Pigmentación y perfilado de barba"],
    descPt: ["Degradê limpo, contorno marcado e finalização na navalha para sair pronto.", "Desenho respeitando o formato do rosto, com toalha quente e óleo finalizador.", "Os dois serviços em uma visita só: você sai alinhado da cabeça à barba.", "Preenche falhas, marca o desenho e devolve presença à barba."],
    descEn: ["A clean fade, sharp edges and a razor finish — leave ready for anything.", "Shaped to your face, with a hot towel and finishing oil.", "Both services in a single visit: sharp from hair to beard.", "Fills in gaps, defines the lines and brings your beard back to life."],
    descEs: ["Degradado limpio, contorno marcado y acabado a navaja para salir listo.", "Diseño según tu rostro, con toalla caliente y aceite finalizador.", "Ambos servicios en una sola visita: impecable de la cabeza a la barba.", "Rellena huecos, marca el diseño y le devuelve presencia a tu barba."] },
  { id: "salao",
    pt: ["Corte e escova modelada", "Coloração com tratamento pós-química", "Manicure e pedicure completa", "Design de sobrancelha com mapeamento"],
    en: ["Haircut and blowout styling", "Hair color with post-treatment care", "Full manicure and pedicure", "Eyebrow design with face mapping"],
    es: ["Corte y brushing modelado", "Coloración con tratamiento post-químico", "Manicura y pedicura completa", "Diseño de cejas con mapeo facial"],
    descPt: ["Corte pensado para o seu tipo de fio, com escova que valoriza o movimento.", "Cor nova sem abrir mão da saúde do fio: tratamento logo após a química.", "Cutícula, formato e esmaltação com acabamento caprichado, mãos e pés.", "Mapeamento do rosto para desenhar a sobrancelha que combina com você."],
    descEn: ["A cut designed for your hair type, finished with a blowout full of movement.", "New color without sacrificing hair health: treatment right after coloring.", "Cuticle care, shaping and polish with a careful finish, hands and feet.", "Face mapping to design the eyebrow shape that truly suits you."],
    descEs: ["Corte pensado para tu tipo de cabello, con brushing que realza el movimiento.", "Color nuevo sin descuidar la salud del cabello: tratamiento tras el proceso.", "Cutícula, forma y esmaltado con acabado cuidadoso, manos y pies.", "Mapeo facial para diseñar las cejas que combinan contigo."] },
  { id: "academia",
    pt: ["Musculação com acompanhamento", "Treino funcional em circuito", "Avaliação física e plano de treino", "Aulas coletivas para todos os níveis"],
    en: ["Weight training with coaching", "Functional circuit training", "Fitness assessment and training plan", "Group classes for all levels"],
    es: ["Musculación con acompañamiento", "Entrenamiento funcional en circuito", "Evaluación física y plan de entrenamiento", "Clases grupales para todos los niveles"],
    descPt: ["Treino montado para o seu objetivo, com correção de execução no salão.", "Circuito dinâmico para condicionamento, força e gasto calórico.", "Medidas, testes e um plano claro para você saber exatamente o que fazer.", "Energia de grupo com adaptação para quem está começando ou já treina forte."],
    descEn: ["A program built around your goal, with form checks on the gym floor.", "A dynamic circuit for conditioning, strength and calorie burn.", "Measurements, tests and a clear plan so you know exactly what to do.", "Group energy with adaptations for beginners and advanced athletes alike."],
    descEs: ["Entrenamiento según tu objetivo, con corrección de técnica en sala.", "Circuito dinámico para condición física, fuerza y quema de calorías.", "Medidas, pruebas y un plan claro para saber exactamente qué hacer.", "Energía de grupo con adaptación para principiantes y avanzados."] },
  { id: "pet",
    pt: ["Banho e tosa higiênica", "Hidratação de pelagem", "Tosa na tesoura por raça", "Corte de unhas e limpeza de ouvidos"],
    en: ["Bath and hygienic grooming", "Coat hydration treatment", "Breed-standard scissor cut", "Nail trimming and ear cleaning"],
    es: ["Baño y corte higiénico", "Hidratación del pelaje", "Corte a tijera según la raza", "Corte de uñas y limpieza de oídos"],
    descPt: ["Banho completo com tosa higiênica para o seu pet voltar cheiroso e confortável.", "Tratamento que devolve brilho e maciez, sem pesar na pelagem.", "Corte desenhado na tesoura respeitando o padrão e o charme da raça.", "Cuidados rápidos e delicados para a rotina de saúde do seu pet."],
    descEn: ["A full bath with hygienic trim so your pet comes home fresh and comfy.", "A treatment that restores shine and softness without weighing the coat down.", "A scissor cut shaped to the breed standard and its natural charm.", "Quick, gentle care for your pet's everyday health routine."],
    descEs: ["Baño completo con corte higiénico para que tu mascota vuelva fresca y cómoda.", "Tratamiento que devuelve brillo y suavidad sin apelmazar el pelaje.", "Corte a tijera según el estándar y el encanto de la raza.", "Cuidados rápidos y delicados para la rutina de salud de tu mascota."] },
  { id: "restaurante",
    pt: ["Pratos feitos na hora", "Opções para almoço e jantar", "Pedidos pelo WhatsApp", "Retirada no local"],
    en: ["Freshly made dishes", "Lunch and dinner options", "Order on WhatsApp", "Pickup at the restaurant"],
    es: ["Platos hechos al momento", "Opciones para almuerzo y cena", "Pedidos por WhatsApp", "Retiro en el local"],
    descPt: ["Nada de comida esperando: seu pedido é preparado quando você pede.", "Cardápio pensado para a refeição do dia a dia e para a noite também.", "Peça em poucos toques, confirme pelo WhatsApp e só aguarde ficar pronto.", "Passe, pegue seu pedido quentinho e aproveite onde quiser."],
    descEn: ["No food sitting around: your order is made when you ask for it.", "A menu made for everyday lunches and for dinner too.", "Order in a few taps, confirm on WhatsApp and just wait for it to be ready.", "Stop by, grab your order while it's hot and enjoy it anywhere."],
    descEs: ["Nada de comida esperando: tu pedido se prepara cuando lo pides.", "Menú pensado para el almuerzo de cada día y también para la cena.", "Pide en pocos toques, confirma por WhatsApp y espera a que esté listo.", "Pasa, recoge tu pedido calentito y disfrútalo donde quieras."] },
  { id: "saude",
    pt: ["Consulta com hora marcada", "Avaliação inicial completa", "Acompanhamento do tratamento", "Agendamento pelo WhatsApp"],
    en: ["Appointments at a set time", "Complete initial assessment", "Treatment follow-up", "Booking on WhatsApp"],
    es: ["Consulta con cita previa", "Evaluación inicial completa", "Seguimiento del tratamiento", "Reserva por WhatsApp"],
    descPt: ["Horário reservado para você, sem sala de espera cheia.", "Primeira conversa completa para entender seu caso e montar o plano certo.", "Retornos e ajustes ao longo do caminho, com você sabendo cada passo.", "Marque, remarque e tire dúvidas direto pelo WhatsApp."],
    descEn: ["A time reserved just for you — no crowded waiting room.", "A thorough first visit to understand your case and build the right plan.", "Check-ins and adjustments along the way, with every step explained.", "Book, reschedule and ask questions right on WhatsApp."],
    descEs: ["Horario reservado para ti, sin sala de espera llena.", "Primera visita completa para entender tu caso y armar el plan correcto.", "Controles y ajustes en el camino, con cada paso explicado.", "Reserva, reprograma y resuelve dudas directo por WhatsApp."] },
  { id: "auto",
    pt: ["Revisão completa do veículo", "Troca de óleo e filtros", "Freios e suspensão", "Diagnóstico pelo WhatsApp"],
    en: ["Full vehicle inspection", "Oil and filter change", "Brakes and suspension", "Diagnosis on WhatsApp"],
    es: ["Revisión completa del vehículo", "Cambio de aceite y filtros", "Frenos y suspensión", "Diagnóstico por WhatsApp"],
    descPt: ["Checagem dos itens de segurança para você rodar tranquilo.", "Óleo e filtros trocados no prazo certo para proteger o motor.", "Freio firme e suspensão revisada: segurança que você sente ao dirigir.", "Descreva o problema pelo WhatsApp e receba a orientação inicial."],
    descEn: ["Safety items checked so you can drive with peace of mind.", "Oil and filters changed on schedule to protect your engine.", "Firm brakes and checked suspension: safety you can feel.", "Describe the problem on WhatsApp and get initial guidance."],
    descEs: ["Revisión de los ítems de seguridad para manejar tranquilo.", "Aceite y filtros cambiados a tiempo para proteger el motor.", "Frenos firmes y suspensión revisada: seguridad que se siente.", "Describe el problema por WhatsApp y recibe la orientación inicial."] },
  { id: "juridico",
    pt: ["Primeira conversa de avaliação", "Análise do seu caso", "Acompanhamento próximo", "Atendimento pelo WhatsApp"],
    en: ["Initial assessment conversation", "Review of your case", "Close follow-up", "Service on WhatsApp"],
    es: ["Primera conversación de evaluación", "Análisis de tu caso", "Seguimiento cercano", "Atención por WhatsApp"],
    descPt: ["Entendemos sua situação antes de qualquer compromisso.", "Estudo cuidadoso do caso para indicar o melhor caminho.", "Você acompanha cada etapa, sem ficar no escuro.", "Tire dúvidas e agende pelo WhatsApp, com sigilo."],
    descEn: ["We understand your situation before any commitment.", "A careful review of your case to point the best path.", "You follow every step — never left in the dark.", "Ask questions and book on WhatsApp, in confidence."],
    descEs: ["Entendemos tu situación antes de cualquier compromiso.", "Estudio cuidadoso del caso para indicar el mejor camino.", "Acompañas cada etapa, sin quedarte a oscuras.", "Resuelve dudas y agenda por WhatsApp, con confidencialidad."] },
  { id: "educacao",
    pt: ["Aulas para todos os níveis", "Turmas reduzidas", "Material de apoio incluso", "Matrícula pelo WhatsApp"],
    en: ["Classes for all levels", "Small groups", "Study materials included", "Enroll on WhatsApp"],
    es: ["Clases para todos los niveles", "Grupos reducidos", "Material de apoyo incluido", "Inscripción por WhatsApp"],
    descPt: ["Do primeiro passo ao avançado, no seu ritmo.", "Poucos alunos por turma para atenção de verdade.", "Você recebe o material para estudar também em casa.", "Garanta sua vaga em poucos toques pelo WhatsApp."],
    descEn: ["From first steps to advanced, at your pace.", "Few students per class for real attention.", "Materials included so you can study at home too.", "Secure your spot in a few taps on WhatsApp."],
    descEs: ["Del primer paso al nivel avanzado, a tu ritmo.", "Pocos alumnos por grupo para atención de verdad.", "Material incluido para estudiar también en casa.", "Asegura tu cupo en pocos toques por WhatsApp."] },
  { id: "imobiliaria",
    pt: ["Imóveis para compra e aluguel", "Avaliação do seu imóvel", "Visitas agendadas", "Atendimento pelo WhatsApp"],
    en: ["Homes for sale and rent", "Property valuation", "Scheduled visits", "Service on WhatsApp"],
    es: ["Inmuebles en venta y alquiler", "Valuación de tu inmueble", "Visitas programadas", "Atención por WhatsApp"],
    descPt: ["Opções selecionadas na região para o seu momento de vida.", "Análise de mercado para precificar com segurança.", "Visite nos horários que funcionam para você.", "Receba opções e tire dúvidas direto pelo WhatsApp."],
    descEn: ["Selected options in the area for your stage of life.", "Market analysis to price with confidence.", "Visit at times that work for you.", "Get options and answers right on WhatsApp."],
    descEs: ["Opciones seleccionadas en la zona para tu momento de vida.", "Análisis de mercado para poner precio con seguridad.", "Visita en los horarios que te convienen.", "Recibe opciones y resuelve dudas por WhatsApp."] },
  { id: "loja",
    pt: ["Novidades toda semana", "Atendimento pelo WhatsApp", "Reserva de produtos", "Retirada na loja"],
    en: ["New arrivals every week", "Service on WhatsApp", "Product reservations", "In-store pickup"],
    es: ["Novedades cada semana", "Atención por WhatsApp", "Reserva de productos", "Retiro en la tienda"],
    descPt: ["Sempre tem algo novo chegando: passe para conferir.", "Pergunte preço, tamanho e disponibilidade sem sair de casa.", "Viu algo do seu interesse? Reservamos para você buscar com calma.", "Compre pelo WhatsApp e retire na loja quando passar."],
    descEn: ["There's always something new arriving — come take a look.", "Ask about price, size and availability from home.", "Saw something you like? We'll hold it for you.", "Buy on WhatsApp and pick up in store whenever you pass by."],
    descEs: ["Siempre llega algo nuevo: pasa a verlo.", "Pregunta precio, talle y disponibilidad sin salir de casa.", "¿Viste algo que te gustó? Te lo reservamos.", "Compra por WhatsApp y retira en la tienda cuando pases."] },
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
  const art = artFor(niche);
  const hit = art ? NICHE_SERVICES.find((g) => g.id === art.id) : undefined;
  if (!hit) return GENERIC_SERVICES[lang];
  if (lang === "pt") return hit.pt;
  if (lang === "en") return hit.en;
  if (lang === "es") return hit.es;
  return GENERIC_SERVICES[lang];
}

/** Descrições honestas p/ serviços digitados pelo usuário: palavra-chave
 * conhecida gera descrição concreta; senão, convite localizado p/ confirmar
 * detalhes/valores no WhatsApp (nunca inventa preço, prazo ou resultado). */
const DESC_KEYWORDS: { keys: string[]; pt: string; en: string; es: string }[] = [
  { keys: ["barba", "beard"], pt: "Desenho e acabamento pensados para o formato do seu rosto.", en: "Shaping and finish designed around your face.", es: "Diseño y acabado pensados para tu rostro." },
  { keys: ["corte", "cabelo", "haircut", "hair"], pt: "Corte feito sob medida para o seu estilo e tipo de fio.", en: "A cut tailored to your style and hair type.", es: "Corte a medida de tu estilo y tipo de cabello." },
  { keys: ["escova", "blowout", "brushing"], pt: "Modelagem que valoriza o movimento e o brilho do cabelo.", en: "Styling that brings out movement and shine.", es: "Modelado que realza el movimiento y el brillo." },
  { keys: ["coloracao", "mecha", "tintura", "color"], pt: "Cor aplicada com cuidado e tratamento para proteger os fios.", en: "Color applied with care, plus treatment to protect your hair.", es: "Color aplicado con cuidado y tratamiento para proteger el cabello." },
  { keys: ["manicure", "pedicure", "unha", "nail"], pt: "Cuidado completo com cutícula, formato e esmaltação caprichada.", en: "Complete care: cuticle, shaping and a careful polish.", es: "Cuidado completo: cutícula, forma y esmaltado cuidadoso." },
  { keys: ["sobrancelha", "eyebrow", "ceja"], pt: "Desenho que respeita a harmonia do seu rosto.", en: "A shape that respects your face's harmony.", es: "Diseño que respeta la armonía de tu rostro." },
  { keys: ["banho", "bath", "bano"], pt: "Banho completo para voltar cheiroso, limpo e confortável.", en: "A full bath to come home fresh, clean and comfy.", es: "Baño completo para volver fresco, limpio y cómodo." },
  { keys: ["tosa", "grooming"], pt: "Tosa caprichada, respeitando o pelo e o conforto do pet.", en: "Careful grooming that respects coat and comfort.", es: "Corte cuidadoso, respetando el pelaje y la comodidad." },
  { keys: ["treino", "musculacao", "training", "workout", "funcional"], pt: "Treino orientado para o seu objetivo, com execução corrigida.", en: "Coached training for your goal, with form checked.", es: "Entrenamiento orientado a tu objetivo, con técnica corregida." },
  { keys: ["aula", "class", "clase", "curso"], pt: "Aulas pensadas para você evoluir no seu ritmo.", en: "Classes designed for progress at your pace.", es: "Clases pensadas para avanzar a tu ritmo." },
  { keys: ["consulta", "appointment", "cita"], pt: "Atendimento com hora marcada, sem espera desnecessária.", en: "A set appointment time, no unnecessary waiting.", es: "Atención con cita previa, sin esperas innecesarias." },
  { keys: ["avaliacao", "assessment", "evaluacion"], pt: "Avaliação completa para montar o plano certo para você.", en: "A complete assessment to build the right plan for you.", es: "Evaluación completa para armar el plan correcto para ti." },
  { keys: ["pizza", "hamburg", "lanche", "prato", "dish"], pt: "Preparado na hora do pedido, do jeitinho que você gosta.", en: "Made when you order, just the way you like it.", es: "Preparado al momento del pedido, como te gusta." },
  { keys: ["entrega", "delivery", "retirada", "pickup"], pt: "Combine pelo WhatsApp o melhor jeito de receber.", en: "Arrange the best way to receive it on WhatsApp.", es: "Coordina por WhatsApp la mejor forma de recibirlo." },
  { keys: ["orcamento", "quote", "presupuesto"], pt: "Peça seu orçamento sem compromisso pelo WhatsApp.", en: "Ask for a no-obligation quote on WhatsApp.", es: "Pide tu presupuesto sin compromiso por WhatsApp." },
  { keys: ["limpeza", "cleaning", "limpieza"], pt: "Limpeza caprichada, feita com atenção aos detalhes.", en: "Thorough cleaning with attention to detail.", es: "Limpieza cuidadosa, con atención al detalle." },
  { keys: ["massagem", "massage", "masaje"], pt: "Momento de relaxamento para soltar o corpo e a mente.", en: "A relaxing break to unwind body and mind.", es: "Un momento de relax para soltar cuerpo y mente." },
];
const GENERIC_DESC: Record<SiteLang, string[]> = {
  pt: ["Feito com atenção aos detalhes. Chame no WhatsApp para confirmar horários e valores.",
       "Atendimento cuidadoso, do começo ao fim. Pergunte os detalhes pelo WhatsApp.",
       "Agende pelo WhatsApp e receba todas as informações antes do atendimento."],
  en: ["Done with attention to detail. Message us on WhatsApp to confirm times and prices.",
       "Careful service from start to finish. Ask for details on WhatsApp.",
       "Book on WhatsApp and get all the information before your visit."],
  es: ["Hecho con atención al detalle. Escríbenos por WhatsApp para confirmar horarios y precios.",
       "Atención cuidadosa, de principio a fin. Pregunta los detalles por WhatsApp.",
       "Reserva por WhatsApp y recibe toda la información antes de tu visita."],
  fr: ["Réalisé avec soin et attention aux détails. Écrivez-nous sur WhatsApp pour confirmer horaires et tarifs.",
       "Un service soigné, du début à la fin. Demandez les détails sur WhatsApp.",
       "Réservez sur WhatsApp et recevez toutes les informations avant votre visite."],
  de: ["Mit Liebe zum Detail ausgeführt. Schreiben Sie uns per WhatsApp für Zeiten und Preise.",
       "Sorgfältiger Service von Anfang bis Ende. Fragen Sie per WhatsApp nach Details.",
       "Buchen Sie per WhatsApp und erhalten Sie alle Informationen vor Ihrem Termin."],
  it: ["Fatto con attenzione ai dettagli. Scrivici su WhatsApp per confermare orari e prezzi.",
       "Servizio curato, dall'inizio alla fine. Chiedi i dettagli su WhatsApp.",
       "Prenota su WhatsApp e ricevi tutte le informazioni prima della visita."],
};

/* Diferenciais concretos por nicho (pt/en/es); demais idiomas/genérico
 * usam os diferenciais de SITE_STRINGS. */
const NICHE_DIFFS: Record<string, { pt: [string, string][]; en: [string, string][]; es: [string, string][] }> = {
  barbearia: {
    pt: [["Hora marcada, sem fila", "Agende pelo WhatsApp e chegue na sua hora — nada de esperar na cadeira dos outros."], ["Acabamento na navalha", "Contorno limpo e finalização caprichada em todo corte e barba."], ["Estilo sob medida", "O corte é pensado para o seu rosto, seu fio e sua rotina."]],
    en: [["Booked time, no queue", "Book on WhatsApp and arrive at your time — no waiting around."], ["Razor finish", "Clean edges and a careful finish on every cut and beard."], ["Style made for you", "Your cut is designed for your face, hair and routine."]],
    es: [["Cita previa, sin fila", "Reserva por WhatsApp y llega a tu hora, sin esperar."], ["Acabado a navaja", "Contorno limpio y acabado cuidadoso en cada corte y barba."], ["Estilo a tu medida", "El corte se piensa para tu rostro, tu cabello y tu rutina."]] },
  salao: {
    pt: [["Cuidado com a saúde do fio", "Química e cor sempre acompanhadas de tratamento."], ["Horário reservado para você", "Agende pelo WhatsApp e seja atendida sem pressa."], ["Resultado que combina com você", "Corte e cor pensados para o seu rosto e seu estilo de vida."]],
    en: [["Hair health first", "Color and chemical services always paired with treatment."], ["Your time, reserved", "Book on WhatsApp and enjoy unhurried care."], ["A look that suits you", "Cut and color designed for your face and lifestyle."]],
    es: [["Cuidado de la salud del cabello", "Química y color siempre con tratamiento."], ["Horario reservado para ti", "Reserva por WhatsApp y atiéndete sin prisa."], ["Un resultado que combina contigo", "Corte y color pensados para tu rostro y tu estilo."]] },
  academia: {
    pt: [["Plano para o seu objetivo", "Treino montado para emagrecer, ganhar massa ou condicionar — sem receita genérica."], ["Acompanhamento no salão", "Execução corrigida para treinar seguro e evoluir de verdade."], ["Comece no seu nível", "Adaptação para iniciantes e desafio para quem já treina forte."]],
    en: [["A plan for your goal", "Training built to lose fat, build muscle or get fit — no generic templates."], ["Coaching on the floor", "Form checked so you train safely and truly progress."], ["Start at your level", "Adaptations for beginners, challenge for the advanced."]],
    es: [["Plan para tu objetivo", "Entrenamiento para bajar grasa, ganar músculo o condicionar, sin recetas genéricas."], ["Acompañamiento en sala", "Técnica corregida para entrenar seguro y progresar de verdad."], ["Empieza en tu nivel", "Adaptación para principiantes y desafío para avanzados."]] },
  pet: {
    pt: [["Carinho em cada banho", "Manuseio delicado para o pet se sentir seguro do começo ao fim."], ["Hora marcada", "Agende pelo WhatsApp e evite espera estressante para o seu pet."], ["Volta cheiroso e feliz", "Banho, tosa e cuidados com acabamento caprichado."]],
    en: [["Gentle in every bath", "Careful handling so your pet feels safe from start to finish."], ["Booked times", "Book on WhatsApp and skip stressful waiting for your pet."], ["Home fresh and happy", "Bath, grooming and care with a careful finish."]],
    es: [["Cariño en cada baño", "Manejo delicado para que tu mascota se sienta segura."], ["Cita previa", "Reserva por WhatsApp y evita esperas estresantes."], ["Vuelve fresco y feliz", "Baño, corte y cuidados con acabado cuidadoso."]] },
  restaurante: {
    pt: [["Feito na hora", "Seu pedido sai fresquinho, preparado quando você pede."], ["Peça pelo WhatsApp", "Cardápio, pedido e confirmação em poucos toques."], ["Sabor de comida de verdade", "Receitas caprichadas para o almoço e para o jantar."]],
    en: [["Made fresh", "Your order comes out fresh, prepared when you ask."], ["Order on WhatsApp", "Menu, order and confirmation in a few taps."], ["Real food flavor", "Careful recipes for lunch and dinner."]],
    es: [["Hecho al momento", "Tu pedido sale fresco, preparado cuando lo pides."], ["Pide por WhatsApp", "Menú, pedido y confirmación en pocos toques."], ["Sabor de comida de verdad", "Recetas cuidadosas para almuerzo y cena."]] },
  saude: {
    pt: [["Hora marcada de verdade", "Seu horário reservado, sem sala de espera cheia."], ["Plano claro desde o início", "Você entende o tratamento e cada próximo passo."], ["Acompanhamento próximo", "Retornos e dúvidas resolvidas também pelo WhatsApp."]],
    en: [["Real appointment times", "Your slot reserved — no crowded waiting room."], ["A clear plan from day one", "You understand the treatment and every next step."], ["Close follow-up", "Check-ins and questions handled on WhatsApp too."]],
    es: [["Citas puntuales de verdad", "Tu horario reservado, sin sala de espera llena."], ["Plan claro desde el inicio", "Entiendes el tratamiento y cada paso siguiente."], ["Seguimiento cercano", "Controles y dudas también por WhatsApp."]] },
};

/* Rótulos novos (fora de SITE_STRINGS) nos 6 idiomas. */
interface ExtraStrings {
  featured: string; bookThis: string; askWhats: string; byAppointment: string;
  listedServices: string; localCare: string; explore: string; menu: string; teamTitle: string;
  hoursSummary: string; waHello: (service: string) => string; waHelloGeneric: string;
}
const EXTRA: Record<SiteLang, ExtraStrings> = {
  pt: { teamTitle: "Equipe e ambiente", featured: "Destaque da casa", bookThis: "Agendar este serviço", askWhats: "Perguntar no WhatsApp", byAppointment: "Atendimento com hora marcada", listedServices: "serviços para você escolher", localCare: "perto de você", explore: "Explore", menu: "Menu", hoursSummary: "Horários", waHello: (s) => `Olá! Quero agendar: ${s}`, waHelloGeneric: "Olá! Vim pelo site e quero mais informações." },
  en: { teamTitle: "Team and space", featured: "House favorite", bookThis: "Book this service", askWhats: "Ask on WhatsApp", byAppointment: "By appointment", listedServices: "services to choose from", localCare: "close to you", explore: "Explore", menu: "Menu", hoursSummary: "Hours", waHello: (s) => `Hi! I'd like to book: ${s}`, waHelloGeneric: "Hi! I found you through the website and would like more information." },
  es: { teamTitle: "Equipo y ambiente", featured: "Destacado de la casa", bookThis: "Reservar este servicio", askWhats: "Preguntar por WhatsApp", byAppointment: "Atención con cita previa", listedServices: "servicios para elegir", localCare: "cerca de ti", explore: "Explora", menu: "Menú", hoursSummary: "Horarios", waHello: (s) => `¡Hola! Quiero reservar: ${s}`, waHelloGeneric: "¡Hola! Vengo del sitio web y quiero más información." },
  fr: { teamTitle: "Équipe et ambiance", featured: "Le favori de la maison", bookThis: "Réserver ce service", askWhats: "Demander sur WhatsApp", byAppointment: "Sur rendez-vous", listedServices: "services au choix", localCare: "près de chez vous", explore: "Explorer", menu: "Menu", hoursSummary: "Horaires", waHello: (s) => `Bonjour ! Je souhaite réserver : ${s}`, waHelloGeneric: "Bonjour ! Je vous ai trouvé via le site et je souhaite plus d'informations." },
  de: { teamTitle: "Team und Räume", featured: "Beliebt bei uns", bookThis: "Diese Leistung buchen", askWhats: "Per WhatsApp fragen", byAppointment: "Mit Termin", listedServices: "Leistungen zur Auswahl", localCare: "in Ihrer Nähe", explore: "Entdecken", menu: "Menü", hoursSummary: "Öffnungszeiten", waHello: (s) => `Hallo! Ich möchte buchen: ${s}`, waHelloGeneric: "Hallo! Ich habe Sie über die Website gefunden und hätte gern mehr Informationen." },
  it: { teamTitle: "Team e ambiente", featured: "Il preferito della casa", bookThis: "Prenota questo servizio", askWhats: "Chiedi su WhatsApp", byAppointment: "Su appuntamento", listedServices: "servizi tra cui scegliere", localCare: "vicino a te", explore: "Esplora", menu: "Menu", hoursSummary: "Orari", waHello: (s) => `Ciao! Vorrei prenotare: ${s}`, waHelloGeneric: "Ciao! Vi ho trovato tramite il sito e vorrei maggiori informazioni." },
};

/* Rótulos de Agendamento + Loja nos 6 idiomas (local: site-i18n é de
 * outro dono; a IA recebe os mesmos textos via lib/ai-generate). */
export interface BookingShopStrings {
  bookTab: string; shopTab: string;
  bookTitle: string; bookIntro: string; chooseService: string;
  openDays: string; timeGuide: string; advance: (days: number) => string;
  confirmNote: string; bookCta: string;
  waBook: (service: string) => string;
  shopTitle: string; shopIntro: string; orderCta: string; askPrice: string;
  waOrder: (product: string, price?: string) => string;
  productsCount: string; dayNames: string[]; // seg..dom
}
export const BOOKING_SHOP_STRINGS: Record<SiteLang, BookingShopStrings> = {
  pt: {
    bookTab: "Agendar", shopTab: "Loja",
    bookTitle: "Agende seu horário", bookIntro: "Escolha o serviço, toque em agendar e complete o dia e o horário que você prefere na conversa do WhatsApp.",
    chooseService: "Escolha o serviço", openDays: "Dias de atendimento", timeGuide: "Horários de atendimento",
    advance: (d) => `Agende com até ${d} dias de antecedência`,
    confirmNote: "O horário só fica reservado depois que a empresa confirmar no WhatsApp.",
    bookCta: "Agendar pelo WhatsApp",
    waBook: (svc) => `Olá! Quero agendar: ${svc}. Meu dia e horário de preferência: `,
    shopTitle: "Nossa loja", shopIntro: "Escolha um produto e peça pelo WhatsApp — confirmamos disponibilidade e entrega na conversa.",
    orderCta: "Pedir no WhatsApp", askPrice: "Consultar",
    waOrder: (prod, price) => `Olá! Quero pedir: ${prod}${price ? ` (${price})` : ""}. Ainda está disponível?`,
    productsCount: "produtos na loja",
    dayNames: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
  },
  en: {
    bookTab: "Book", shopTab: "Shop",
    bookTitle: "Book your appointment", bookIntro: "Pick a service, tap to book, and add your preferred day and time in the WhatsApp chat.",
    chooseService: "Choose a service", openDays: "Open days", timeGuide: "Appointment times",
    advance: (d) => `Book up to ${d} days ahead`,
    confirmNote: "Your slot is only reserved once we confirm it on WhatsApp.",
    bookCta: "Book on WhatsApp",
    waBook: (svc) => `Hi! I'd like to book: ${svc}. My preferred day and time: `,
    shopTitle: "Our shop", shopIntro: "Pick a product and order on WhatsApp — we'll confirm availability and delivery in the chat.",
    orderCta: "Order on WhatsApp", askPrice: "Ask for price",
    waOrder: (prod, price) => `Hi! I'd like to order: ${prod}${price ? ` (${price})` : ""}. Is it still available?`,
    productsCount: "products in the shop",
    dayNames: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  },
  es: {
    bookTab: "Reservar", shopTab: "Tienda",
    bookTitle: "Reserva tu horario", bookIntro: "Elige el servicio, toca reservar y completa el día y la hora que prefieres en la conversación de WhatsApp.",
    chooseService: "Elige el servicio", openDays: "Días de atención", timeGuide: "Horarios de atención",
    advance: (d) => `Reserva con hasta ${d} días de anticipación`,
    confirmNote: "El horario solo queda reservado cuando la empresa lo confirma por WhatsApp.",
    bookCta: "Reservar por WhatsApp",
    waBook: (svc) => `¡Hola! Quiero reservar: ${svc}. Mi día y hora de preferencia: `,
    shopTitle: "Nuestra tienda", shopIntro: "Elige un producto y pídelo por WhatsApp: confirmamos disponibilidad y entrega en la conversación.",
    orderCta: "Pedir por WhatsApp", askPrice: "Consultar",
    waOrder: (prod, price) => `¡Hola! Quiero pedir: ${prod}${price ? ` (${price})` : ""}. ¿Sigue disponible?`,
    productsCount: "productos en la tienda",
    dayNames: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
  },
  fr: {
    bookTab: "Réserver", shopTab: "Boutique",
    bookTitle: "Réservez votre créneau", bookIntro: "Choisissez le service, touchez réserver et indiquez votre jour et horaire préférés dans la conversation WhatsApp.",
    chooseService: "Choisissez le service", openDays: "Jours d'ouverture", timeGuide: "Horaires de rendez-vous",
    advance: (d) => `Réservez jusqu'à ${d} jours à l'avance`,
    confirmNote: "Le créneau n'est réservé qu'après confirmation de l'entreprise sur WhatsApp.",
    bookCta: "Réserver sur WhatsApp",
    waBook: (svc) => `Bonjour ! Je souhaite réserver : ${svc}. Mon jour et horaire préférés : `,
    shopTitle: "Notre boutique", shopIntro: "Choisissez un produit et commandez sur WhatsApp — nous confirmerons la disponibilité et la livraison dans la conversation.",
    orderCta: "Commander sur WhatsApp", askPrice: "Prix sur demande",
    waOrder: (prod, price) => `Bonjour ! Je souhaite commander : ${prod}${price ? ` (${price})` : ""}. Est-ce encore disponible ?`,
    productsCount: "produits en boutique",
    dayNames: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  },
  de: {
    bookTab: "Termin", shopTab: "Shop",
    bookTitle: "Termin buchen", bookIntro: "Leistung wählen, auf Buchen tippen und Wunschtag und -zeit im WhatsApp-Chat ergänzen.",
    chooseService: "Leistung wählen", openDays: "Öffnungstage", timeGuide: "Terminzeiten",
    advance: (d) => `Bis zu ${d} Tage im Voraus buchen`,
    confirmNote: "Der Termin ist erst reserviert, wenn wir ihn per WhatsApp bestätigen.",
    bookCta: "Per WhatsApp buchen",
    waBook: (svc) => `Hallo! Ich möchte buchen: ${svc}. Mein Wunschtag und meine Wunschzeit: `,
    shopTitle: "Unser Shop", shopIntro: "Produkt wählen und per WhatsApp bestellen — Verfügbarkeit und Lieferung bestätigen wir im Chat.",
    orderCta: "Per WhatsApp bestellen", askPrice: "Preis anfragen",
    waOrder: (prod, price) => `Hallo! Ich möchte bestellen: ${prod}${price ? ` (${price})` : ""}. Ist es noch verfügbar?`,
    productsCount: "Produkte im Shop",
    dayNames: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
  },
  it: {
    bookTab: "Prenota", shopTab: "Negozio",
    bookTitle: "Prenota il tuo orario", bookIntro: "Scegli il servizio, tocca prenota e completa giorno e orario preferiti nella chat WhatsApp.",
    chooseService: "Scegli il servizio", openDays: "Giorni di apertura", timeGuide: "Orari degli appuntamenti",
    advance: (d) => `Prenota fino a ${d} giorni prima`,
    confirmNote: "L'orario è riservato solo dopo la conferma dell'azienda su WhatsApp.",
    bookCta: "Prenota su WhatsApp",
    waBook: (svc) => `Ciao! Vorrei prenotare: ${svc}. Il mio giorno e orario preferiti: `,
    shopTitle: "Il nostro negozio", shopIntro: "Scegli un prodotto e ordinalo su WhatsApp: confermeremo disponibilità e consegna in chat.",
    orderCta: "Ordina su WhatsApp", askPrice: "Prezzo su richiesta",
    waOrder: (prod, price) => `Ciao! Vorrei ordinare: ${prod}${price ? ` (${price})` : ""}. È ancora disponibile?`,
    productsCount: "prodotti nel negozio",
    dayNames: ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"],
  },
};

const BASE_TAB_KEYS = ["inicio", "servicos", "sobre", "avaliacoes", "faq", "horarios", "contato"] as const;
type TabKey = (typeof BASE_TAB_KEYS)[number] | "agendar" | "loja";

export function renderTemplateSite(templateId: TemplateId, data: TemplateSiteData): string {
  const p0 = PALETTES[templateId] ?? PALETTES["dark-premium"];
  const lang: SiteLang = data.lang ?? "pt";
  const t = SITE_STRINGS[lang];
  const x = EXTRA[lang];
  const niche = (data.niche || "").trim();
  const art = artFor(niche);
  const p: Palette = { ...p0 };

  /* --- mistura template × nicho (template reconhecível, nicho afina) --- */
  const templateDark = isDark(p0.bg);
  let upper = false;
  let tracking = "-.015em";
  let pattern: Pattern = "none";
  if (art) {
    pattern = art.pattern;
    upper = art.upper;
    tracking = art.tracking;
    if (templateId === "minimal") {
      // Minimalista continua monocromático: nicho só mexe em tipo/raio/padrão.
      p.headingFont = art.heading;
      p.radius = art.id === "pet" ? "24px" : "20px";
      upper = false;
    } else if (templateId === "bold-color") {
      // Colorido mantém laranja/roxo; nicho entra como segunda cor do gradiente.
      p.ac2 = art.acDark;
      p.headingFont = art.heading;
      p.radius = art.radius;
    } else {
      if (templateDark) {
        p.ac = art.acDark; p.ac2 = art.ac2Dark; p.onAc = art.onAcDark;
        if (art.bgDark && (templateId === "dark-premium" || templateId === "luxury-gold")) {
          p.bg = art.bgDark; p.surface = art.surfaceDark ?? p.surface;
        }
      } else {
        p.ac = art.acLight; p.ac2 = art.ac2Light; p.onAc = art.onAcLight;
      }
      // luxury-gold mantém a serifada do template; demais seguem o nicho.
      p.headingFont = templateId === "luxury-gold" ? SERIF : art.heading;
      p.radius = templateId === "vibrant" ? "28px" : art.radius;
      p.heroGrad = `radial-gradient(800px 470px at 90% -12%,${rgba(p.ac, templateDark ? 0.17 : 0.13)},transparent 62%),radial-gradient(600px 410px at -12% 24%,${rgba(p.ac2, templateDark ? 0.13 : 0.10)},transparent 62%)`;
      p.border = templateDark ? rgba(p.ac, 0.20) : rgba(p.ac, 0.20);
    }
  }
  /* --- cores do usuário vencem tudo --- */
  const bgOverride = validHex(data.colors?.bg);
  const acOverride = validHex(data.colors?.ac);
  if (bgOverride) {
    p.bg = bgOverride;
    const dark = isDark(bgOverride);
    p.fg = dark ? "#f2f5f3" : "#161c19";
    p.muted = dark ? "#aebdb4" : "#4d5c52";
    p.surface = dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.045)";
    p.border = dark ? "rgba(255,255,255,.13)" : "rgba(0,0,0,.13)";
    p.heroGrad = `radial-gradient(800px 470px at 90% -12%,${rgba(p.ac, 0.22)},transparent 62%)`;
  }
  if (acOverride) { p.ac = acOverride; p.ac2 = acOverride; p.onAc = isDark(acOverride) ? "#ffffff" : "#101510"; }

  const dark = isDark(validHex(p.bg) ?? "#000000");
  const name = (data.name || "").trim() || "Sua empresa";
  const city = (data.city || "").trim();
  const uf = (data.uf || "").trim();
  const place = [city, uf].filter(Boolean).join(" / ");
  const digits = (data.whatsapp || "").replace(/\D/g, "");
  const wa = digits ? `https://wa.me/${digits}` : "";
  const waLink = (msg: string) => (wa ? `${wa}?text=${encodeURIComponent(msg)}` : "");
  const headline = (data.headline || "").trim() || `${niche || name}${place ? ` · ${place}` : ""}`;
  const about = (data.about || "").trim();
  const userServices = (data.services ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const usingDefaults = userServices.length === 0;
  const serviceList = usingDefaults ? defaultServicesFor(niche, lang) : userServices;
  const hours = (data.hours ?? []).map((h) => h.trim()).filter(Boolean);
  const hourLines = hours.length ? hours : t.hoursDefault;
  const photos = (data.photos ?? []).filter((ph) => /^https:\/\//.test(ph.url)).slice(0, 12);
  /* Lugares das fotos: se ALGUMA foto tem `place` (escolha do dono no
   * Studio), respeita EXATAMENTE — hero só a foto da capa (sem capa =
   * arte CSS no hero, nunca rouba outra foto), destaque/sobre/contato
   * a primeira do lugar, serviços/equipe/galeria todas do lugar, foto
   * sem lugar vai p/ galeria e duplicata de lugar singular também vai
   * p/ galeria (nenhuma foto se perde). Sem NENHUM place, comportamento
   * posicional legado idêntico ao anterior. */
  const hasPlaces = photos.some((ph) => isPhotoPlace(ph.place));
  let heroPhoto: TemplatePhoto | undefined;
  let featuredPhoto: TemplatePhoto | undefined;
  let aboutPhoto: TemplatePhoto | undefined;
  let contactPhoto: TemplatePhoto | undefined;
  let servicesPhotos: TemplatePhoto[] = [];
  let teamPhotos: TemplatePhoto[] = [];
  let gallery: TemplatePhoto[] = [];
  let aboutGallery: TemplatePhoto[] = [];
  if (hasPlaces) {
    for (const ph of photos) {
      switch (ph.place) {
        case "hero": if (!heroPhoto) heroPhoto = ph; else gallery.push(ph); break;
        case "featured": if (!featuredPhoto) featuredPhoto = ph; else gallery.push(ph); break;
        case "about": if (!aboutPhoto) aboutPhoto = ph; else gallery.push(ph); break;
        case "contact": if (!contactPhoto) contactPhoto = ph; else gallery.push(ph); break;
        case "services": servicesPhotos.push(ph); break;
        case "team": teamPhotos.push(ph); break;
        default: gallery.push(ph); break; // gallery + sem lugar
      }
    }
  } else {
    heroPhoto = photos[0];
    featuredPhoto = photos[1];
    gallery = photos.slice(featuredPhoto ? 2 : 1, 8);
    aboutGallery = photos.slice(9).length ? photos.slice(9) : photos.slice(1);
    aboutPhoto = photos[8] ?? featuredPhoto ?? heroPhoto;
  }
  const year = new Date().getFullYear();
  const initial = esc(name.charAt(0).toUpperCase() || "S");
  /* Agendamento/Loja: abas extras logo após Serviços, só quando o dono
   * ligou no Studio (loja exige pelo menos 1 produto com nome). */
  const bs = BOOKING_SHOP_STRINGS[lang];
  const booking = data.booking?.enabled ? data.booking : undefined;
  const shopProducts = (data.shop?.enabled ? (data.shop.products ?? []) : [])
    .map((prod) => ({
      name: (prod.name || "").trim().slice(0, 90),
      price: (prod.price || "").trim().slice(0, 30),
      description: (prod.description || "").trim().slice(0, 220),
      photoUrl: /^https:\/\//.test(prod.photoUrl || "") ? prod.photoUrl! : "",
    }))
    .filter((prod) => prod.name)
    .slice(0, MAX_SHOP_PRODUCTS);
  const shopOn = shopProducts.length > 0;
  const tabKeys: TabKey[] = [
    "inicio", "servicos",
    ...(booking ? (["agendar"] as TabKey[]) : []),
    ...(shopOn ? (["loja"] as TabKey[]) : []),
    "sobre", "avaliacoes", "faq", "horarios", "contato",
  ];
  const tabLabelOf: Record<TabKey, string> = {
    inicio: t.tabs.home, servicos: t.tabs.services, agendar: bs.bookTab, loja: bs.shopTab,
    sobre: t.tabs.about, avaliacoes: t.tabs.reviews, faq: t.tabs.faq, horarios: t.tabs.hours, contato: t.tabs.contact,
  };
  const tabLabels = tabKeys.map((k) => tabLabelOf[k]);
  const nicheIcon = art?.icon ?? "sparkles";

  const descriptionFor = (service: string, i: number): string => {
    if (usingDefaults && art && (lang === "pt" || lang === "en" || lang === "es")) {
      const hit = NICHE_SERVICES.find((g) => g.id === art.id);
      const desc = hit ? (lang === "pt" ? hit.descPt : lang === "en" ? hit.descEn : hit.descEs)[i] : undefined;
      if (desc) return desc;
    }
    const s = norm(service);
    const kw = DESC_KEYWORDS.find((d) => d.keys.some((k) => s.includes(k)));
    if (kw && (lang === "pt" || lang === "en" || lang === "es")) return kw[lang];
    return GENERIC_DESC[lang][i % GENERIC_DESC[lang].length];
  };

  const diffs: [string, string][] = (() => {
    const nd = art ? NICHE_DIFFS[art.id] : undefined;
    if (nd && (lang === "pt" || lang === "en" || lang === "es")) return nd[lang];
    return t.differentials;
  })();
  const diffIcons = ["calendar", nicheIcon, "pin"];

  const patternCss =
    pattern === "diag" ? `repeating-linear-gradient(115deg,${rgba(p.ac, dark ? 0.13 : 0.10)} 0 2px,transparent 2px 22px)` :
    pattern === "dots" ? `radial-gradient(${rgba(p.ac, dark ? 0.30 : 0.22)} 1.6px,transparent 1.7px)` :
    pattern === "grid" ? `linear-gradient(${rgba(p.ac, dark ? 0.14 : 0.10)} 1px,transparent 1px),linear-gradient(90deg,${rgba(p.ac, dark ? 0.14 : 0.10)} 1px,transparent 1px)` :
    pattern === "rings" ? `repeating-radial-gradient(circle at 85% 15%,transparent 0 34px,${rgba(p.ac, dark ? 0.16 : 0.12)} 34px 35.5px)` :
    "none";
  const patternSize = pattern === "dots" ? "22px 22px" : pattern === "grid" ? "34px 34px" : "auto";
  const headTransform = "none"; // caixa mista sempre; uppercase só eyebrow/labels
  void upper;
  const acSoft = rgba(p.ac, dark ? 0.14 : 0.10);
  const acSofter = rgba(p.ac, dark ? 0.08 : 0.06);

  const css = `
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font-family:${p.font};background:${p.bg};color:${p.fg};line-height:1.65;overflow-x:hidden;-webkit-font-smoothing:antialiased}
::selection{background:${p.ac};color:${p.onAc}}
a:focus-visible,label:focus-visible,summary:focus-visible{outline:2.5px solid ${p.ac};outline-offset:3px;border-radius:6px}
.ic{width:22px;height:22px;flex:0 0 auto}
.tab-radio{position:absolute;opacity:0;pointer-events:none}
header{position:sticky;top:0;z-index:40;display:flex;align-items:center;gap:12px;padding:11px 20px;background:${rgba(validHex(p.bg) ?? "#000000", 0.88)};backdrop-filter:blur(16px) saturate(1.3);-webkit-backdrop-filter:blur(16px) saturate(1.3);border-bottom:1px solid ${p.border}}
.logo{width:44px;height:44px;flex:0 0 auto;display:grid;place-items:center;border-radius:calc(${p.radius} * .62);font-family:${p.headingFont};font-weight:900;font-size:1.25rem;color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2});box-shadow:0 10px 24px -10px ${rgba(p.ac, 0.75)},inset 0 1px 0 rgba(255,255,255,.35)}
.brand{min-width:0;flex:1}.brand b{display:block;font-size:1.04rem;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:-.01em}
.brand small{color:${p.muted};font-size:.78rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.btn{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:56px;padding:15px 32px;border-radius:999px;background:linear-gradient(135deg,${p.ac},${p.ac2});color:${p.onAc};font-weight:850;font-size:1rem;text-decoration:none;box-shadow:0 16px 34px -14px ${rgba(p.ac, 0.8)},inset 0 1px 0 rgba(255,255,255,.3);transition:transform .18s,box-shadow .18s;cursor:pointer;text-align:center}
.btn:hover{transform:translateY(-3px) scale(1.035);box-shadow:0 24px 46px -14px ${rgba(p.ac, 0.95)},inset 0 1px 0 rgba(255,255,255,.3)}
.btn::before{content:"";position:absolute;inset:0;border-radius:inherit;background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.6),transparent 62%);transform:scale(.25);opacity:0;transition:transform .45s cubic-bezier(.22,.8,.32,1),opacity .45s;pointer-events:none}
.btn:active::before{transform:scale(1.7);opacity:.85;transition:transform .18s ease-out,opacity .18s ease-out}
.btn:active{transform:translateY(0) scale(.965)}
.btn::after{content:"";position:absolute;top:0;bottom:0;left:0;width:55%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.45),transparent);transform:translateX(-170%) skewX(-20deg);transition:transform .55s ease;pointer-events:none}
.btn:hover::after{transform:translateX(330%) skewX(-20deg)}
.btn .ic{width:20px;height:20px}
.btn-small{min-height:44px;padding:10px 20px;font-size:.92rem}
.btn-ghost{background:${acSofter};color:${p.fg};border:1.5px solid ${p.border};box-shadow:none}
.btn-ghost:hover{border-color:${p.ac}}
.btn-wa{background:linear-gradient(135deg,#2be07a,#12b76a);color:#04240f;box-shadow:0 16px 34px -14px rgba(18,183,106,.8)}
.tabbar{position:sticky;top:67px;z-index:39;display:flex;gap:8px;overflow-x:auto;padding:11px 16px;background:${rgba(validHex(p.bg) ?? "#000000", 0.88)};backdrop-filter:blur(16px) saturate(1.3);-webkit-backdrop-filter:blur(16px) saturate(1.3);border-bottom:1px solid ${p.border};scrollbar-width:none}
.tabbar::-webkit-scrollbar{display:none}
.tabbar label{position:relative;overflow:hidden;flex:0 0 auto;cursor:pointer;padding:9px 19px;border-radius:999px;border:1.5px solid ${p.border};color:${p.muted};font-weight:750;font-size:.92rem;transition:all .18s;background:${acSofter}}
.tabbar label:hover{color:${p.fg};border-color:${p.ac};transform:translateY(-1px)}
${tabKeys.map((k) => `#tab-${k}:checked ~ .tabbar label[for="tab-${k}"]{background:linear-gradient(135deg,${p.ac},${p.ac2});color:${p.onAc};border-color:transparent;box-shadow:0 10px 24px -10px ${rgba(p.ac, 0.85)};animation:tabPop .42s cubic-bezier(.22,.8,.32,1)}#tab-${k}:checked ~ .tabbar label[for="tab-${k}"]::after{transform:scaleX(1)}#tab-${k}:checked ~ main .panel-${k}{animation:panelIn .6s cubic-bezier(.22,.8,.32,1) both}`).join("\n")}
${tabKeys.map((k) => `#tab-${k}:focus-visible ~ .tabbar label[for="tab-${k}"]{outline:2.5px solid ${p.ac};outline-offset:2px}`).join("\n")}
.tabbar label::after{content:"";position:absolute;left:16px;right:16px;bottom:5px;height:2.5px;border-radius:2px;background:currentColor;opacity:.75;transform:scaleX(0);transform-origin:left;transition:transform .4s cubic-bezier(.22,.8,.32,1)}
.panel{display:none;position:relative;max-width:1160px;margin:0 auto;padding:44px 20px 80px}
.panel>*{animation:rise .75s cubic-bezier(.22,.8,.32,1) both}
.panel>*:nth-child(even){animation-name:riseLeft}
.panel>*:nth-child(2){animation-delay:.07s}.panel>*:nth-child(3){animation-delay:.14s}.panel>*:nth-child(4){animation-delay:.21s}.panel>*:nth-child(5){animation-delay:.28s}.panel>*:nth-child(6){animation-delay:.35s}.panel>*:nth-child(7){animation-delay:.42s}.panel>*:nth-child(n+8){animation-delay:.49s}
@keyframes rise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
@keyframes riseLeft{from{opacity:0;transform:translateX(-30px)}to{opacity:1;transform:none}}
@keyframes panelIn{from{opacity:0;transform:translateY(18px) scale(.995)}to{opacity:1;transform:none}}
${tabKeys.map((k) => `#tab-${k}:checked ~ main .panel-${k}{display:block}`).join("\n")}
@keyframes fade{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
.eyebrow{display:inline-flex;align-items:center;gap:8px;text-transform:uppercase;letter-spacing:.17em;font-size:.74rem;font-weight:850;color:${p.ac}}
.eyebrow::before{content:"";width:26px;height:2.5px;border-radius:2px;background:linear-gradient(90deg,${p.ac},${p.ac2})}
h1{font-family:${p.headingFont};font-size:clamp(3rem,8.2vw,5.9rem);line-height:.98;margin:.3em 0 .36em;font-weight:900;letter-spacing:${tracking};text-transform:${headTransform};text-wrap:balance;font-stretch:condensed}
h1 em,h2 em{font-family:${SERIF};font-style:italic;font-weight:600;letter-spacing:-.01em;color:${p.ac}}
h2{font-family:${p.headingFont};font-size:clamp(2.1rem,5vw,3.3rem);line-height:1.05;margin:.28em 0 .45em;font-weight:880;letter-spacing:${tracking};text-transform:${headTransform};text-wrap:balance;font-stretch:condensed}
h3{letter-spacing:-.01em}
.lead{font-size:1.15rem;color:${p.muted};max-width:600px;margin:0}
.section-head{margin-top:56px;max-width:680px}
.hero{position:relative;border-radius:calc(${p.radius} + 8px);background:${p.heroGrad},${p.surface};border:1px solid ${p.border};box-shadow:${p.shadow};overflow:hidden;display:grid;grid-template-columns:1.12fr .88fr;min-height:580px}
.hero::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:.32;pointer-events:none;mask-image:linear-gradient(100deg,transparent 30%,#000 95%);-webkit-mask-image:linear-gradient(100deg,transparent 30%,#000 95%)}
.hero-copy{position:relative;z-index:2;padding:clamp(40px,6vw,72px) clamp(24px,5vw,60px) clamp(48px,6vw,68px);display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start}
.meta-row{display:flex;flex-wrap:wrap;gap:8px 20px;margin-top:28px;padding-top:20px;border-top:1px solid ${p.border};color:${p.muted};font-size:.9rem;font-weight:700;width:100%}
.meta-row span{display:inline-flex;align-items:center;gap:7px}.meta-row .ic{width:16px;height:16px;color:${p.ac}}
.scroll-cue{position:absolute;left:50%;bottom:14px;z-index:3;width:22px;height:34px;margin-left:-11px;border:1.5px solid ${p.border};border-radius:999px;display:grid;justify-items:center;padding-top:7px;pointer-events:none}
.scroll-cue::after{content:"";width:4px;height:8px;border-radius:4px;background:${p.ac};animation:cue 2.2s ease-in-out infinite}
@keyframes cue{0%,100%{transform:translateY(0);opacity:1}55%{transform:translateY(9px);opacity:.25}}
.glass-card{position:absolute;right:20px;bottom:20px;z-index:2;max-width:min(300px,82%);padding:18px 20px;border-radius:22px;background:${rgba(validHex(p.bg) ?? "#000000", 0.62)};color:${p.fg};border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(16px) saturate(1.35);-webkit-backdrop-filter:blur(16px) saturate(1.35);box-shadow:0 24px 48px -20px rgba(0,0,0,.6)}
.glass-card small{display:block;text-transform:uppercase;letter-spacing:.16em;font-size:.68rem;font-weight:850;color:${p.ac};margin-bottom:5px}
.glass-card b{display:block;font-size:1.02rem;line-height:1.35}
.glass-card a,.glass-card label{display:inline-flex;align-items:center;gap:7px;margin-top:11px;font-weight:850;color:${p.ac};text-decoration:none;cursor:pointer;font-size:.92rem}
.glass-card .ic{width:16px;height:16px}
.hero-media{position:relative;min-height:320px;overflow:hidden}
.hero-media img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.08) contrast(1.04)}
.hero-media::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,${p.surface} 0%,transparent 26%),linear-gradient(0deg,rgba(0,0,0,.34),transparent 42%);pointer-events:none}
.hero-badge{position:absolute;left:18px;bottom:18px;z-index:2;display:inline-flex;align-items:center;gap:8px;padding:9px 16px;border-radius:999px;background:rgba(10,10,12,.62);color:#fff;font-weight:750;font-size:.86rem;backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.25)}
.hero-badge .ic{width:17px;height:17px;color:${p.ac}}
.hero-art{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(420px 320px at 70% 30%,${rgba(p.ac, dark ? 0.34 : 0.26)},transparent 65%),radial-gradient(360px 300px at 25% 85%,${rgba(p.ac2, dark ? 0.30 : 0.22)},transparent 65%)}
.hero-art .big-initial{font-family:${p.headingFont};font-size:clamp(9rem,22vw,15rem);font-weight:900;line-height:1;color:transparent;background:linear-gradient(160deg,${p.ac},${p.ac2});-webkit-background-clip:text;background-clip:text;opacity:.92;filter:drop-shadow(0 24px 44px ${rgba(p.ac, 0.45)})}
.hero-art .ring{position:absolute;border:1.5px solid ${rgba(p.ac, 0.4)};border-radius:50%}
.hero-art .ring.r1{width:340px;height:340px}.hero-art .ring.r2{width:470px;height:470px;border-style:dashed;opacity:.55}
.float-chip{position:absolute;z-index:2;display:inline-flex;align-items:center;gap:7px;max-width:78%;padding:9px 15px;border-radius:999px;background:${rgba(validHex(p.bg) ?? "#000000", 0.78)};border:1px solid ${p.border};font-weight:750;font-size:.83rem;backdrop-filter:blur(8px);box-shadow:${p.shadow};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.float-chip .ic{width:16px;height:16px;color:${p.ac}}
.fc1{top:22px;left:20px}.fc2{top:22px;right:20px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.chip{display:inline-flex;align-items:center;gap:7px;padding:7px 15px;border-radius:999px;border:1px solid ${p.border};background:${acSofter};font-size:.83rem;font-weight:750;color:${p.fg}}
.chip .ic{width:15px;height:15px;color:${p.ac}}
.cta-row{display:flex;flex-wrap:wrap;gap:12px;margin-top:30px}
.trust{display:flex;flex-wrap:wrap;gap:8px 22px;margin-top:24px;color:${p.muted};font-size:.9rem;font-weight:650}
.trust span{display:inline-flex;align-items:center;gap:7px}
.trust .ic{width:17px;height:17px;color:${p.ac}}
.marquee{margin-top:22px;border-radius:calc(${p.radius} + 6px);border:1px solid ${p.border};background:linear-gradient(90deg,${acSoft},${acSofter});overflow:hidden;padding:13px 0 11px;display:grid;gap:7px;mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
.marquee-track{display:flex;gap:0;width:max-content;animation:scroll 24s linear infinite;will-change:transform}
.marquee-track.rev{animation:scrollRev 31s linear infinite}
.marquee:hover .marquee-track{animation-play-state:paused}
.marquee-track span{display:inline-flex;align-items:center;gap:26px;padding-right:26px;font-family:${p.headingFont};font-weight:780;font-size:1.05rem;white-space:nowrap;text-transform:none;letter-spacing:-.01em}
.marquee-track.rev span{font-size:.98rem;color:transparent;-webkit-text-stroke:1px ${rgba(p.ac, 0.85)}}
.marquee-track i{width:8px;height:8px;border-radius:50%;background:linear-gradient(135deg,${p.ac},${p.ac2});flex:0 0 auto}
.marquee-track.rev i{background:linear-gradient(135deg,${p.ac2},${p.ac});border-radius:2px;transform:rotate(45deg)}
@keyframes scrollRev{from{transform:translateX(-50%)}to{transform:translateX(0)}}
@keyframes scroll{to{transform:translateX(-50%)}}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:22px}
.stat{background:linear-gradient(${p.surface},${p.surface}) padding-box,linear-gradient(135deg,${p.ac},${p.ac2},${p.ac}) border-box;background-size:100% 100%,300% 300%;border:1.5px solid transparent;animation:borderFlow 6s linear infinite;transition:transform .35s cubic-bezier(.22,.8,.32,1),box-shadow .35s;border-radius:${p.radius};padding:22px 20px;text-align:center;box-shadow:${p.shadow};position:relative;overflow:hidden}
.stat:hover{transform:translateY(-6px) scale(1.03);box-shadow:0 28px 52px -22px ${rgba(p.ac, 0.6)}}
.stat::before{content:"";position:absolute;inset:0 0 auto;height:3.5px;background:linear-gradient(90deg,${p.ac},${p.ac2})}
.stat b{display:block;font-family:${p.headingFont};font-size:clamp(1.5rem,4vw,2.15rem);font-weight:900;line-height:1.1;color:${p.ac}}
.stat span{color:${p.muted};font-size:.86rem;font-weight:650}
.grid,.steps,.book-grid,.shop-grid{perspective:1100px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,255px),1fr));margin-top:26px}
.card{position:relative;background:linear-gradient(${p.surface},${p.surface}) padding-box,linear-gradient(135deg,${p.ac},${p.ac2},${p.ac},${p.ac2}) border-box;background-size:100% 100%,300% 300%;border:1.5px solid transparent;animation:borderFlow 7s linear infinite;border-radius:${p.radius};padding:30px 28px;box-shadow:${p.shadow},inset 0 1px 0 rgba(255,255,255,.06);transition:transform .3s cubic-bezier(.22,.8,.32,1),border-color .3s,box-shadow .3s;display:flex;flex-direction:column;overflow:hidden}
.card::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:0;transition:opacity .25s;pointer-events:none}
.card:hover{transform:translateY(-9px) rotateX(3.5deg) rotateY(-3.5deg) scale(1.02);box-shadow:0 34px 64px -24px ${rgba(p.ac, 0.55)},0 30px 60px -24px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08)}
.grid>.card:nth-child(even):hover,.book-grid>.card:nth-child(even):hover,.shop-grid>.card:nth-child(even):hover{transform:translateY(-9px) rotateX(3.5deg) rotateY(3.5deg) scale(1.02)}
.card:hover::before{opacity:.5}
.card::after{content:"";position:absolute;top:0;bottom:0;left:0;width:45%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.14),transparent);transform:translateX(-190%) skewX(-20deg);transition:transform .7s ease;pointer-events:none;z-index:1}
.card:hover::after{transform:translateX(360%) skewX(-20deg)}
.card .icon-wrap{transition:transform .35s cubic-bezier(.22,.8,.32,1)}
.card:hover .icon-wrap{transform:rotate(-6deg) scale(1.1)}
.card .icon-wrap{width:54px;height:54px;border-radius:calc(${p.radius} * .72);display:grid;place-items:center;color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2});box-shadow:0 12px 26px -12px ${rgba(p.ac, 0.85)};margin-bottom:18px;position:relative}
.card .icon-wrap .ic{width:26px;height:26px}
.card .num{position:absolute;top:20px;right:24px;font-family:${p.headingFont};font-weight:900;color:${rgba(p.ac, 0.4)};font-size:1.05rem}
.card h3{margin:0 0 .4em;font-size:1.14rem;line-height:1.32;position:relative}
.card p{margin:0;color:${p.muted};font-size:.96rem;position:relative;flex:1}
.card-link{margin-top:20px;display:inline-flex;align-items:center;gap:8px;font-weight:850;color:${p.ac};text-decoration:none;font-size:.95rem;position:relative;cursor:pointer}
.card-link .ic{width:18px;height:18px;transition:transform .18s}
.card-link:hover .ic{transform:translateX(4px)}
.service-list{margin-top:30px;border-top:1px solid ${p.border}}
.service-row{position:relative;overflow:hidden;display:grid;grid-template-columns:72px 1fr auto;gap:22px;align-items:center;padding:28px 18px;border-bottom:1px solid ${p.border};border-radius:20px;transition:background .3s,transform .3s cubic-bezier(.22,.8,.32,1)}
.service-row::before{content:"";position:absolute;left:0;top:12%;bottom:12%;width:4px;border-radius:4px;background:linear-gradient(180deg,${p.ac},${p.ac2});transform:scaleY(0);transform-origin:top;transition:transform .4s cubic-bezier(.22,.8,.32,1)}
.service-row:hover{background:${acSofter};transform:translateX(10px)}
.service-row:hover::before{transform:scaleY(1)}
.service-row .row-body h3{transition:transform .35s cubic-bezier(.22,.8,.32,1)}
.service-row:hover .row-body h3{transform:translateX(5px)}
.service-row .row-num{font-family:${SERIF};font-style:italic;font-size:1.7rem;font-weight:600;color:${p.ac};line-height:1}
.service-row h3{margin:0 0 .3em;font-family:${p.headingFont};font-size:clamp(1.3rem,2.6vw,1.7rem);line-height:1.15;letter-spacing:${tracking}}
.service-row p{margin:0;color:${p.muted};max-width:620px}
.row-cta{display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border-radius:999px;border:1.5px solid ${rgba(p.ac, 0.55)};color:${p.fg};font-weight:850;text-decoration:none;cursor:pointer;white-space:nowrap;transition:background .25s,transform .25s}
.row-cta:hover{background:${p.ac};color:${p.onAc};transform:translateY(-2px) scale(1.045)}
.row-cta .ic{width:17px;height:17px}
.featured{position:relative;margin-top:26px;border-radius:calc(${p.radius} + 10px);padding:clamp(30px,5vw,48px);background:${p.heroGrad},linear-gradient(135deg,${acSoft},${acSofter});border:1.5px solid ${rgba(p.ac, 0.55)};box-shadow:${p.shadow};overflow:hidden;display:grid;grid-template-columns:auto 1fr;gap:26px;align-items:center}
.featured.has-photo{grid-template-columns:.92fr 1.08fr;padding:0;gap:0}
.featured-media{position:relative;min-height:340px;height:100%;overflow:hidden}
.featured-media img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.07) contrast(1.03);transition:transform .9s cubic-bezier(.22,.8,.32,1)}
.featured:hover .featured-media img{transform:scale(1.07)}
.featured-media::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.3),transparent 45%)}
.featured.has-photo .featured-body{padding:clamp(30px,5vw,52px)}
.featured::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:.6;pointer-events:none}
.featured .icon-wrap{width:88px;height:88px;border-radius:calc(${p.radius} * .9);display:grid;place-items:center;color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2});box-shadow:0 20px 40px -16px ${rgba(p.ac, 0.9)};position:relative}
.featured .icon-wrap .ic{width:44px;height:44px}
.featured-body{position:relative}
.featured-tag{display:inline-flex;align-items:center;gap:7px;padding:5px 14px;border-radius:999px;background:${p.ac};color:${p.onAc};font-size:.74rem;font-weight:900;letter-spacing:.12em;text-transform:uppercase}
.featured-tag .ic{width:14px;height:14px}
.featured h3{font-family:${p.headingFont};font-size:clamp(1.8rem,4vw,2.6rem);margin:.45em 0 .3em;line-height:1.16;font-weight:850;text-transform:${headTransform};letter-spacing:${tracking}}
.featured p{color:${p.muted};margin:0;max-width:560px;font-size:1.02rem}
.featured .cta-row{margin-top:22px}
.split{display:grid;grid-template-columns:1.05fr .95fr;gap:34px;align-items:center;margin-top:10px}
.split-media{position:relative;border-radius:calc(${p.radius} + 10px);overflow:hidden;min-height:360px;border:1px solid ${p.border};box-shadow:${p.shadow};background:${p.heroGrad},${p.surface}}
.split-media img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.07) contrast(1.03);transition:transform .9s cubic-bezier(.22,.8,.32,1)}
.split-media:hover img{transform:scale(1.06)}
.split-media::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(0,0,0,.3),transparent 45%);pointer-events:none}
.steps{position:relative;display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));margin-top:30px;counter-reset:step}
.steps::before{content:"";position:absolute;top:52px;left:8%;right:8%;height:1.5px;background:linear-gradient(90deg,transparent,${rgba(p.ac, 0.55)},transparent);pointer-events:none}
.step{position:relative;background:${p.surface};border:1px solid ${p.border};border-radius:${p.radius};padding:28px 26px;box-shadow:${p.shadow}}
.step b{position:relative;z-index:1;display:grid;place-items:center;width:50px;height:50px;border-radius:50%;font-family:${SERIF};font-style:italic;font-size:1.15rem;color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2});margin-bottom:16px;box-shadow:0 12px 26px -12px ${rgba(p.ac, 0.85)}}
.step h3{margin:0;font-size:1.05rem;line-height:1.45}
.gallery{columns:3;column-gap:16px;margin-top:26px}
.gallery figure{margin:0 0 16px;break-inside:avoid;border-radius:${p.radius};overflow:hidden;border:1px solid ${p.border};box-shadow:${p.shadow};position:relative}
.gallery img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;display:block;filter:saturate(1.06) contrast(1.03);transition:transform .6s cubic-bezier(.22,.8,.32,1)}
.gallery figure:nth-child(3n+1) img{aspect-ratio:3/4}
.gallery figure:nth-child(4n+2) img{aspect-ratio:1/1}
.gallery figure:nth-child(5n+3) img{aspect-ratio:16/10}
.gallery figcaption{position:absolute;left:0;right:0;bottom:0;z-index:1;padding:34px 18px 14px;color:#fff;font-size:.86rem;font-weight:720;background:linear-gradient(0deg,rgba(0,0,0,.55),transparent)}
.gallery figure:hover img{transform:scale(1.07)}
.gallery figure::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,${rgba(p.ac, 0.28)},transparent 55%);opacity:0;transition:opacity .3s;pointer-events:none}
.gallery figure:hover::after{opacity:1}
/* Fotos por lugar (Studio): thumbs nas linhas de serviço, faixa de
   fotos de serviços, equipe/ambiente no Sobre e fundo do contato. */
.service-row.has-photo{grid-template-columns:72px 148px 1fr auto}
.service-thumb{position:relative;border-radius:calc(${p.radius} * .78);overflow:hidden;border:1px solid ${p.border};box-shadow:${p.shadow};aspect-ratio:4/3;background:linear-gradient(100deg,${p.surface} 40%,${acSoft} 50%,${p.surface} 60%);background-size:200% 100%;animation:shimmer 1.7s linear infinite}
.service-thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.06) contrast(1.03);transition:transform .7s cubic-bezier(.22,.8,.32,1)}
.service-row:hover .service-thumb img{transform:scale(1.09)}
.service-thumb::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,${rgba(p.ac, 0.22)},transparent 55%);opacity:0;transition:opacity .3s;pointer-events:none}
.service-row:hover .service-thumb::after{opacity:1}
.photo-strip{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:16px;margin-top:26px}
.photo-strip figure{margin:0;border-radius:${p.radius};overflow:hidden;border:1px solid ${p.border};box-shadow:${p.shadow};position:relative;background:linear-gradient(100deg,${p.surface} 40%,${acSoft} 50%,${p.surface} 60%);background-size:200% 100%;animation:shimmer 1.7s linear infinite}
.photo-strip img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;display:block;filter:saturate(1.06) contrast(1.03);transition:transform .6s cubic-bezier(.22,.8,.32,1)}
.photo-strip figure:nth-child(3n+1) img{aspect-ratio:16/10}
.photo-strip figcaption{position:absolute;left:0;right:0;bottom:0;z-index:1;padding:34px 18px 14px;color:#fff;font-size:.86rem;font-weight:720;background:linear-gradient(0deg,rgba(0,0,0,.55),transparent);transform:translateY(7px);opacity:.88;transition:transform .35s,opacity .35s}
.photo-strip figure:hover img{transform:scale(1.07)}
.photo-strip figure:hover figcaption{transform:none;opacity:1}
.photo-strip figure::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,${rgba(p.ac, 0.28)},transparent 55%);opacity:0;transition:opacity .3s;pointer-events:none}
.photo-strip figure:hover::after{opacity:1}
.team-gallery{margin-top:26px}
.contact-band.has-photo{background:#101214;color:#fff}
.contact-band .contact-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.05) contrast(1.03)}
.contact-band .contact-scrim{position:absolute;inset:0;background:linear-gradient(135deg,rgba(0,0,0,.72),rgba(0,0,0,.46) 55%,${rgba(p.ac, 0.34)}),linear-gradient(0deg,rgba(0,0,0,.55),transparent 55%);pointer-events:none}
.contact-band.has-photo>*{position:relative;z-index:2}
.contact-band.has-photo>.contact-bg,.contact-band.has-photo>.contact-scrim{position:absolute;z-index:0}
.contact-band.has-photo>.contact-scrim{z-index:1}
.contact-band.has-photo .eyebrow{color:#fff}
.contact-band.has-photo .eyebrow::before{background:linear-gradient(90deg,#fff,${p.ac})}
.contact-band.has-photo .lead{color:#fff;opacity:.96;text-shadow:0 2px 18px rgba(0,0,0,.55)}
.contact-band.has-photo h2{text-shadow:0 3px 26px rgba(0,0,0,.6)}
.contact-band.has-photo .contact-meta{text-shadow:0 2px 14px rgba(0,0,0,.65)}
@media (max-width:860px){
  .service-row.has-photo{grid-template-columns:52px 104px 1fr}
  .service-row.has-photo .row-cta{grid-column:3}
}
@media (max-width:640px){
  .service-row.has-photo{grid-template-columns:44px 1fr;gap:14px}
  .service-row.has-photo .row-body{grid-column:2}
  .service-row.has-photo .service-thumb{grid-column:1/-1;aspect-ratio:16/9}
  .service-row.has-photo .row-cta{grid-column:2}
  .photo-strip{grid-template-columns:1fr 1fr;gap:10px}
}
.note{color:${p.muted};font-size:.87rem;margin-top:14px}
details{background:${p.surface};border:1px solid ${p.border};border-radius:${p.radius};padding:20px 24px;margin-top:12px;box-shadow:${p.shadow};transition:border-color .2s}
details[open]{border-color:${rgba(p.ac, 0.55)}}
summary{cursor:pointer;font-weight:780;list-style:none;display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:1.02rem}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";flex:0 0 auto;width:30px;height:30px;display:grid;place-items:center;border-radius:50%;background:${acSoft};color:${p.ac};font-weight:900;font-size:1.1rem;transition:transform .25s}
details[open] summary::after{content:"−";transform:rotate(180deg)}
.faq-body{display:grid;grid-template-rows:0fr;transition:grid-template-rows .5s cubic-bezier(.22,.8,.32,1)}
details[open] .faq-body{grid-template-rows:1fr}
.faq-body>p{overflow:hidden;min-height:0;color:${p.muted};margin:0;max-width:760px}
details[open] .faq-body>p{margin-top:.7em}
@supports selector(::details-content){details::details-content{display:grid;grid-template-rows:0fr;content-visibility:hidden;transition:grid-template-rows .5s cubic-bezier(.22,.8,.32,1),content-visibility .5s allow-discrete}details[open]::details-content{grid-template-rows:1fr;content-visibility:visible}}
.hours-wrap{display:grid;grid-template-columns:.9fr 1.1fr;gap:20px;margin-top:26px;align-items:stretch}
.hours-side{border-radius:calc(${p.radius} + 8px);padding:34px 30px;background:linear-gradient(150deg,${p.ac},${p.ac2});color:${p.onAc};box-shadow:${p.shadow};position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:flex-start;justify-content:center}
.hours-side::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:.35}
.hours-side .ic{width:44px;height:44px;position:relative}
.hours-side h3{font-family:${p.headingFont};font-size:1.55rem;margin:.5em 0 .3em;position:relative;text-transform:${headTransform}}
.hours-side p{margin:0;opacity:.92;position:relative;font-weight:600}
.hours-card{background:${p.surface};border:1px solid ${p.border};border-radius:calc(${p.radius} + 8px);padding:14px 28px;box-shadow:${p.shadow}}
.hours-card div{display:flex;justify-content:space-between;gap:18px;padding:17px 2px;border-bottom:1px dashed ${p.border};font-weight:650;align-items:baseline}
.hours-card div:last-child{border-bottom:none}
.hours-card div span:last-child{color:${p.ac};font-weight:820;text-align:right}
.stars{color:${p.ac};font-size:1.45rem;letter-spacing:.22em;line-height:1}
.review-card .quote{font-family:${SERIF};font-style:italic;font-size:1.18rem;line-height:1.55;color:${p.fg};margin:16px 0 20px;flex:1}
@media (min-width:861px){.grid .review-card:nth-child(2){transform:translateY(26px)}.grid .review-card:nth-child(2):hover{transform:translateY(20px)}}
.review-card .author{display:flex;align-items:center;gap:12px;font-weight:820}
.review-card .author i{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-family:${p.headingFont};color:${p.onAc};background:linear-gradient(135deg,${p.ac},${p.ac2})}
.reviews-invite{text-align:center;padding:clamp(38px,7vw,60px) 28px;background:${p.heroGrad},${p.surface}}
.reviews-invite .stars{font-size:2.1rem}
.reviews-invite h3{font-family:${p.headingFont};font-size:clamp(1.4rem,3.4vw,1.9rem);margin:.6em auto .35em;max-width:520px}
.reviews-invite p{max-width:520px;margin:0 auto;flex:none}
.reviews-invite .cta-row{justify-content:center}
.contact-band{position:relative;text-align:center;border-radius:calc(${p.radius} + 14px);padding:clamp(42px,8vw,72px) 26px;background:linear-gradient(140deg,${p.ac},${p.ac2});color:${p.onAc};box-shadow:${p.shadow};overflow:hidden}
.contact-band::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:.4}
.contact-band .eyebrow{color:${p.onAc}}
.contact-band .eyebrow::before{background:${p.onAc}}
.contact-band h2{position:relative}
.contact-band .lead{margin-inline:auto;color:${p.onAc};opacity:.94;position:relative;font-weight:600}
.contact-band .cta-row{justify-content:center;position:relative}
.contact-band .btn{background:${dark ? "#0c0f0d" : "#ffffff"};color:${dark ? "#ffffff" : "#14211a"};box-shadow:0 18px 38px -16px rgba(0,0,0,.55)}
.contact-meta{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 28px;margin-top:26px;font-weight:750;position:relative}
.contact-meta span{display:inline-flex;align-items:center;gap:8px}
.contact-meta .ic{width:18px;height:18px}
footer{border-top:1px solid ${p.border};background:${acSofter};margin-top:10px}
.footer-inner{max-width:1120px;margin:0 auto;padding:52px 20px 30px;display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:36px}
.footer-brand{display:flex;gap:14px;align-items:flex-start}
.footer-brand b{font-family:${p.headingFont};font-size:1.2rem;display:block;line-height:1.3}
.footer-brand p{color:${p.muted};margin:.45em 0 0;font-size:.93rem;max-width:340px}
footer h4{margin:0 0 16px;font-size:.78rem;letter-spacing:.16em;text-transform:uppercase;color:${p.ac}}
.footer-nav{display:flex;flex-direction:column;gap:10px;align-items:flex-start}
.footer-nav label{cursor:pointer;color:${p.muted};font-weight:680;transition:color .15s,transform .15s}
.footer-nav label:hover{color:${p.fg};transform:translateX(3px)}
.footer-info{display:flex;flex-direction:column;gap:12px;color:${p.muted};font-weight:640;font-size:.95rem}
.footer-info span,.footer-info a{display:inline-flex;align-items:flex-start;gap:9px;color:${p.muted};text-decoration:none}
.footer-info a:hover{color:${p.fg}}
.footer-info .ic{width:18px;height:18px;color:${p.ac};margin-top:2px}
.footer-bottom{max-width:1120px;margin:0 auto;padding:20px;border-top:1px solid ${p.border};color:${p.muted};font-size:.86rem;display:flex;flex-wrap:wrap;gap:6px 22px;justify-content:space-between}
.float-wa{position:fixed;right:20px;bottom:calc(20px + env(safe-area-inset-bottom));z-index:50;display:inline-flex;align-items:center;gap:9px;padding:15px 24px;border-radius:999px;background:linear-gradient(135deg,#2be07a,#12b76a);color:#04240f;font-weight:880;text-decoration:none;box-shadow:0 18px 40px -12px rgba(0,0,0,.55);transition:transform .18s}
.float-wa:hover{transform:translateY(-3px)}
.float-wa .ic{width:21px;height:21px}
.mobile-cta{display:none}
@media (max-width:860px){
  .hero{grid-template-columns:1fr;min-height:0}
  .hero-media{min-height:340px;order:-1}
  .featured.has-photo{grid-template-columns:1fr}
  .featured-media{min-height:280px}
  .gallery{columns:2}
  .service-row{grid-template-columns:52px 1fr;padding:24px 12px}
  .row-cta{grid-column:2;justify-self:start}
  .hero-media::after{background:linear-gradient(0deg,${p.surface} 0%,transparent 40%),linear-gradient(0deg,rgba(0,0,0,.35),transparent 55%)}
  .split{grid-template-columns:1fr}
  .split-media{min-height:280px}
  .hours-wrap{grid-template-columns:1fr}
  .footer-inner{grid-template-columns:1fr 1fr}
}
@media (max-width:640px){
  body{padding-bottom:calc(86px + env(safe-area-inset-bottom))}
  .panel{padding:28px 16px 56px}
  .header-cta{display:none}
  .tabbar{top:67px;padding:10px 12px}
  .hero-copy{padding:30px 22px 34px}
  .hero-media{min-height:262px}
  .cta-row{flex-direction:column;align-items:stretch;width:100%}
  .cta-row .btn{width:100%}
  .featured{grid-template-columns:1fr;gap:20px}
  .featured .icon-wrap{width:68px;height:68px}
  .featured .icon-wrap .ic{width:34px;height:34px}
  .stats{grid-template-columns:1fr 1fr 1fr;gap:9px}
  .stat{padding:16px 8px}
  .stat span{font-size:.74rem}
  .footer-inner{grid-template-columns:1fr;padding:42px 20px 24px}
  .float-wa{display:none}
  .mobile-cta{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:50;display:grid;grid-template-columns:1.35fr 1fr;gap:10px;padding:10px;border-radius:calc(${p.radius} + 8px);background:${rgba(validHex(p.bg) ?? "#000000", 0.9)};backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border:1px solid ${p.border};box-shadow:0 22px 48px -16px rgba(0,0,0,.6)}
  .mobile-cta a,.mobile-cta label{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;border-radius:${p.radius};font-weight:870;text-decoration:none;cursor:pointer;text-align:center;font-size:.97rem}
  .mobile-cta .mc-wa{background:linear-gradient(135deg,#2be07a,#12b76a);color:#04240f}
  .mobile-cta .mc-services{background:${acSoft};color:${p.fg};border:1.5px solid ${rgba(p.ac, 0.5)}}
  .mobile-cta .ic{width:20px;height:20px}
}

/* Agendamento + Loja (abas extras, CSS puro, sem JS) */
.book-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));margin-top:26px}
.book-card{padding:26px 24px}
.book-card .dur{display:inline-flex;align-items:center;gap:6px;margin-top:14px;padding:5px 12px;border-radius:999px;background:${acSoft};color:${p.fg};font-size:.78rem;font-weight:800}
.book-card .dur .ic{width:14px;height:14px;color:${p.ac}}
.book-card .card-link{margin-top:auto;padding-top:18px}
.book-meta{margin-top:26px;border-radius:calc(${p.radius} + 8px);background:${p.heroGrad},${p.surface};border:1px solid ${p.border};box-shadow:${p.shadow};padding:clamp(24px,4vw,36px);position:relative;overflow:hidden}
.book-meta::before{content:"";position:absolute;inset:0;background-image:${patternCss};background-size:${patternSize};opacity:.4;pointer-events:none}
.book-meta>*{position:relative}
.book-meta h3{margin:0 0 12px;font-size:.8rem;letter-spacing:.16em;text-transform:uppercase;color:${p.ac};display:flex;align-items:center;gap:8px}
.book-meta h3 .ic{width:17px;height:17px}
.day-chips,.slot-chips{display:flex;flex-wrap:wrap;gap:8px}
.day-chip{padding:8px 16px;border-radius:999px;border:1.5px solid ${rgba(p.ac, 0.55)};background:${acSofter};font-weight:800;font-size:.9rem}
.day-chip.off{border-color:${p.border};color:${p.muted};opacity:.55;text-decoration:line-through}
.slot-chip{padding:8px 15px;border-radius:14px;border:1px solid ${p.border};background:${p.surface};font-weight:750;font-size:.92rem;font-variant-numeric:tabular-nums;transition:transform .2s,border-color .2s}
.slot-chip:hover{transform:translateY(-2px);border-color:${p.ac}}
.book-note{display:flex;gap:10px;align-items:flex-start;margin-top:20px;padding:15px 18px;border-radius:${p.radius};background:${acSofter};border:1px dashed ${rgba(p.ac, 0.55)};color:${p.muted};font-size:.93rem;font-weight:650}
.book-note .ic{width:19px;height:19px;color:${p.ac};margin-top:2px}
.shop-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));margin-top:26px}
.product-card{padding:0}
.product-media{position:relative;aspect-ratio:4/3;overflow:hidden;background:linear-gradient(100deg,${p.surface} 40%,${acSoft} 50%,${p.surface} 60%);background-size:200% 100%;animation:shimmer 1.7s linear infinite}
.product-media img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;filter:saturate(1.06) contrast(1.03);transition:transform .7s cubic-bezier(.22,.8,.32,1)}
.product-card:hover .product-media img{transform:scale(1.08)}
.product-art{position:absolute;inset:0;display:grid;place-items:center;background:radial-gradient(300px 220px at 75% 20%,${rgba(p.ac, dark ? 0.32 : 0.24)},transparent 65%),radial-gradient(260px 200px at 15% 90%,${rgba(p.ac2, dark ? 0.28 : 0.20)},transparent 65%)}
.product-art .ic{width:64px;height:64px;color:${p.ac};opacity:.85}
.product-price{position:absolute;left:14px;bottom:14px;z-index:2;padding:7px 15px;border-radius:999px;background:linear-gradient(135deg,${p.ac},${p.ac2});color:${p.onAc};font-weight:900;font-size:.95rem;box-shadow:0 12px 26px -12px rgba(0,0,0,.55)}
.product-price.ask{background:${rgba(validHex(p.bg) ?? "#000000", 0.78)};color:${p.fg};border:1px solid ${p.border};backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.product-body{padding:20px 22px 22px;display:flex;flex-direction:column;flex:1;position:relative}
.product-body h3{margin:0 0 .35em;font-size:1.08rem;line-height:1.32}
.product-body p{margin:0;color:${p.muted};font-size:.93rem;flex:1}
.product-body .row-cta{margin-top:16px;justify-content:center}
@media (max-width:640px){
  .shop-grid{grid-template-columns:1fr 1fr;gap:10px}
  .product-body{padding:14px 14px 16px}
  .product-body h3{font-size:.98rem}
  .product-body p{font-size:.85rem}
  .product-body .row-cta{padding:11px 10px;font-size:.85rem}
  .book-grid{grid-template-columns:1fr}
}

/* ===== Sistema de animação MUITO animado (CSS puro, zero JS) =====
   Coreografia do hero por palavra, reveal ao rolar em toda seção e no
   rodapé, parallax em camadas, marquee dupla, tilt/glow, FAQ suave.
   Caminho quente só transform/opacity; reveal usa fill backwards p/
   nunca travar hover (tilt/slide) depois de entrar. Sem suporte a
   animation-timeline, tudo cai p/ entrada escalonada por tempo. */
@property --n{syntax:"<integer>";initial-value:0;inherits:false}
@keyframes heroIn{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
@keyframes wordIn{0%{opacity:0;transform:translateY(.62em) rotate(3deg) scale(.94)}60%{opacity:1}100%{opacity:1;transform:none}}
@keyframes badgePop{0%{opacity:0;transform:scale(.55) rotate(-4deg)}65%{opacity:1;transform:scale(1.1) rotate(1.5deg)}100%{opacity:1;transform:none}}
@keyframes btnIn{from{opacity:0;transform:translateY(24px) scale(.94)}to{opacity:1;transform:none}}
@keyframes headerIn{from{opacity:0;transform:translateY(-100%)}to{opacity:1;transform:none}}
@keyframes labelIn{from{opacity:0;transform:translateY(12px) scale(.92)}to{opacity:1;transform:none}}
@keyframes revealUp{from{opacity:0;transform:translateY(38px) scale(.985)}to{opacity:1;transform:none}}
@keyframes revealLeft{from{opacity:0;transform:translateX(-48px)}to{opacity:1;transform:none}}
@keyframes revealRight{from{opacity:0;transform:translateX(48px)}to{opacity:1;transform:none}}
@keyframes revealZoom{from{opacity:0;transform:translateY(26px) scale(.92)}to{opacity:1;transform:none}}
@keyframes meshDrift{from{transform:translate3d(-3%,-2%,0) scale(1)}to{transform:translate3d(3%,2.5%,0) scale(1.1)}}
@keyframes floatY{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
@keyframes floatY2{0%,100%{transform:translateY(0) rotate(-1.4deg)}50%{transform:translateY(-11px) rotate(1.4deg)}}
@keyframes orbFloat{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(14px,-20px,0) scale(1.12)}}
@keyframes kenBurns{from{transform:scale(1.08) translate(0,0) rotate(0deg)}to{transform:scale(1.25) translate(-1.8%,-2.4%) rotate(.6deg)}}
@keyframes spinSlow{to{transform:rotate(360deg)}}
@keyframes tabPop{0%{transform:scale(.9)}55%{transform:scale(1.08)}100%{transform:scale(1)}}
@keyframes pulseRing{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.24);opacity:0}}
@keyframes ringPulse{0%{transform:scale(.9);opacity:.85}70%,100%{transform:scale(1.03);opacity:0}}
@keyframes pulseDot{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.6);opacity:.5}}
@keyframes shimmer{from{background-position:180% 0}to{background-position:-80% 0}}
@keyframes shineLoop{0%{transform:translateX(-180%) skewX(-20deg)}42%,100%{transform:translateX(340%) skewX(-20deg)}}
@keyframes lineGrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes countUp{from{--n:0}to{--n:var(--target)}}
@keyframes fadeSlide{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes popIn{0%{opacity:0;transform:scale(.65)}60%{transform:scale(1.13)}100%{opacity:1;transform:scale(1)}}
@keyframes badgeFloat{0%{opacity:0;transform:translateY(14px) scale(.6)}9%{opacity:1;transform:translateY(0) scale(1.09)}14%{transform:translateY(0) scale(1)}57%{transform:translateY(-9px) scale(1)}100%{opacity:1;transform:translateY(0) scale(1)}}
@keyframes glassFloat{0%{opacity:0;transform:translateY(28px) scale(.93)}10%{opacity:1;transform:translateY(0) scale(1.02)}15%{transform:translateY(0) scale(1)}57%{transform:translateY(-9px) scale(1)}100%{opacity:1;transform:translateY(0) scale(1)}}
@keyframes gradText{to{background-position:220% 0}}
@keyframes borderFlow{to{background-position:0 0,300% 0}}
@keyframes gradSlide{to{background-position:200% 0}}
@keyframes waveSlide{to{background-position:22px 0}}
@keyframes cueBounce{0%,100%{transform:translateY(0)}50%{transform:translateY(8px)}}
@keyframes starLife{0%{opacity:0;transform:scale(.6) rotate(-6deg)}18%{opacity:1;transform:scale(1.12) rotate(2deg)}26%,100%{opacity:1;transform:scale(1) rotate(0deg)}55%{transform:scale(1.05) rotate(-1deg)}}
@keyframes ctaGlow{0%,100%{box-shadow:0 16px 34px -14px ${rgba(p.ac, 0.65)},inset 0 1px 0 rgba(255,255,255,.3)}50%{box-shadow:0 20px 48px -10px ${rgba(p.ac, 1)},inset 0 1px 0 rgba(255,255,255,.45)}}
@keyframes ctaGlowWa{0%,100%{box-shadow:0 16px 34px -14px rgba(18,183,106,.65),inset 0 1px 0 rgba(255,255,255,.3)}50%{box-shadow:0 20px 48px -10px rgba(18,183,106,1),inset 0 1px 0 rgba(255,255,255,.45)}}
@keyframes mobileCtaLife{0%{opacity:0;transform:translateY(150%)}7%{opacity:1;transform:translateY(-8px)}11%{transform:translateY(3px)}15%,62%{opacity:1;transform:translateY(0) rotate(0deg)}66%{transform:translateY(-3px) rotate(-1.15deg)}70%{transform:translateY(-3px) rotate(1.15deg)}74%{transform:translateY(-1px) rotate(-.7deg)}78%,100%{opacity:1;transform:translateY(0) rotate(0deg)}}
/* --- Entrada do topo: header desce, abas pipocam escalonadas --- */
header{animation:headerIn .7s cubic-bezier(.22,.8,.32,1) both}
.tabbar{animation:fadeSlide .6s .18s cubic-bezier(.22,.8,.32,1) backwards}
.tabbar label{animation:labelIn .55s cubic-bezier(.22,.8,.32,1) backwards}
.tabbar label:nth-child(2){animation-delay:.24s}.tabbar label:nth-child(3){animation-delay:.3s}.tabbar label:nth-child(4){animation-delay:.36s}.tabbar label:nth-child(5){animation-delay:.42s}.tabbar label:nth-child(6){animation-delay:.48s}.tabbar label:nth-child(7){animation-delay:.54s}.tabbar label:nth-child(n+8){animation-delay:.6s}
.logo{animation:popIn .65s .15s cubic-bezier(.34,1.56,.64,1) backwards;transition:transform .4s cubic-bezier(.22,.8,.32,1)}
header:hover .logo,.footer-brand:hover .logo{transform:rotate(-8deg) scale(1.09)}
/* --- Coreografia do hero: badge pop, palavras, lead, CTAs, meta --- */
.hero-copy>*{animation:heroIn .9s cubic-bezier(.22,.8,.32,1) both}
.hero-copy>*:nth-child(2){animation-delay:.1s}.hero-copy>*:nth-child(3){animation-delay:.42s}
.hero-copy>*:nth-child(4){animation-delay:.54s}.hero-copy>*:nth-child(5){animation-delay:.68s}.hero-copy>*:nth-child(6){animation-delay:.8s}
.hero-copy>.eyebrow{animation:badgePop .7s cubic-bezier(.34,1.56,.64,1) both}
.hero-copy .eyebrow::after{content:"";width:7px;height:7px;border-radius:50%;background:${p.ac2};animation:pulseDot 1.7s ease-in-out infinite}
h1 .hw{display:inline-block;animation:wordIn .85s cubic-bezier(.22,.8,.32,1) both;animation-delay:calc(.16s + var(--i) * .1s)}
.meta-row span{animation:heroIn .7s cubic-bezier(.22,.8,.32,1) backwards}
.meta-row span:nth-child(1){animation-delay:.78s}.meta-row span:nth-child(2){animation-delay:.88s}.meta-row span:nth-child(3){animation-delay:.98s}.meta-row span:nth-child(4){animation-delay:1.08s}
.cta-row .btn{animation:btnIn .7s cubic-bezier(.22,.8,.32,1) backwards}
.cta-row .btn:nth-child(2){animation-delay:.12s}.cta-row .btn:nth-child(3){animation-delay:.24s}
/* CTA magnético: brilho em loop + anel pulsante + glow + hover scale */
.hero-copy .cta-row .btn,.contact-band .btn{animation:btnIn .7s cubic-bezier(.22,.8,.32,1) backwards,ctaGlow 2.6s ease-in-out 1.3s infinite}
.hero-copy .cta-row .btn-wa{animation:btnIn .7s cubic-bezier(.22,.8,.32,1) backwards,ctaGlowWa 2.6s ease-in-out 1.3s infinite}
.hero-copy .cta-row .btn:nth-child(2){animation-delay:.62s,1.45s}
.hero-copy .cta-row .btn::after,.contact-band .btn::after{animation:shineLoop 3.4s ease-in-out infinite}
.hero-copy .cta-row .btn:hover::after,.contact-band .btn:hover::after{animation-duration:.85s}
.hero-copy .cta-row .btn:first-child::before{border:2px solid rgba(255,255,255,.75);background:none;animation:ringPulse 2.4s ease-out infinite}
.hero-copy .cta-row .btn:first-child:active::before{animation:none;background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.6),transparent 62%);border:none}
.scroll-cue{animation:cueBounce 2s ease-in-out infinite}
.scroll-cue::before{content:"";position:absolute;bottom:5px;width:7px;height:7px;border-right:2px solid ${p.ac};border-bottom:2px solid ${p.ac};transform:rotate(45deg)}
/* --- Texto em gradiente animado (acento dos títulos + inicial) --- */
h1 em,h2 em{background:linear-gradient(100deg,${p.ac},${p.ac2},${p.ac});background-size:220% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:gradText 4.5s linear infinite}
.hero-art .big-initial{background-size:220% 220%;animation:floatY 8s ease-in-out infinite,gradText 7s linear infinite}
/* --- Camadas do hero: mesh, padrão, orbes flutuantes, foto viva --- */
.hero::after{content:"";position:absolute;inset:-18%;z-index:1;pointer-events:none;background:radial-gradient(430px 300px at 78% 16%,${rgba(p.ac, dark ? 0.26 : 0.20)},transparent 65%),radial-gradient(390px 290px at 10% 90%,${rgba(p.ac2, dark ? 0.22 : 0.16)},transparent 65%);animation:meshDrift 13s ease-in-out infinite alternate}
.hero-media{z-index:0}
.hero-media img{animation:kenBurns 16s ease-in-out infinite alternate;will-change:transform}
.contact-band .contact-bg{animation:kenBurns 18s ease-in-out infinite alternate}
.orb{position:absolute;z-index:1;border-radius:50%;pointer-events:none;opacity:.8;background:radial-gradient(circle at 32% 32%,rgba(255,255,255,.55),${rgba(p.ac, 0.55)} 42%,transparent 72%)}
.orb.o1{width:122px;height:122px;top:7%;left:45%;animation:orbFloat 7s ease-in-out infinite}
.orb.o2{width:66px;height:66px;top:62%;left:2.5%;background:radial-gradient(circle at 32% 32%,rgba(255,255,255,.55),${rgba(p.ac2, 0.55)} 42%,transparent 72%);animation:orbFloat 9s ease-in-out -2.5s infinite reverse}
.orb.o3{width:40px;height:40px;top:16%;right:5.5%;animation:orbFloat 6s ease-in-out -1.2s infinite}
.glass-card{animation:glassFloat 6s ease-in-out .75s infinite both}
.hero-badge{animation:badgeFloat 6.5s ease-in-out .55s infinite both}
.float-chip{animation:badgeFloat 6.5s ease-in-out .45s infinite both}
.float-chip.fc2{animation-delay:.85s}
.float-chip.fc1{max-width:54%}.float-chip.fc2{max-width:42%}
.hero-art .ring.r2{animation:spinSlow 42s linear infinite}
.hero-art .ring.r1{animation:floatY2 7.5s ease-in-out infinite}
.featured .icon-wrap{animation:floatY2 6s ease-in-out infinite}
.featured-tag{animation:floatY 5s ease-in-out infinite}
.featured-tag::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;animation:pulseDot 1.7s ease-in-out infinite}
/* Acento flutuante das seções + blobs nos blocos grandes */
.section-head{position:relative;z-index:0}
.section-head::after{content:"";position:absolute;z-index:-1;right:-30px;top:-34px;width:132px;height:132px;border-radius:50%;pointer-events:none;background:radial-gradient(circle,${rgba(p.ac, dark ? 0.30 : 0.22)},transparent 68%);animation:floatY2 9s ease-in-out infinite}
.featured::after,.book-meta::after{content:"";position:absolute;right:-70px;top:-90px;width:260px;height:260px;border-radius:50%;pointer-events:none;background:radial-gradient(circle,${rgba(p.ac2, dark ? 0.34 : 0.24)},transparent 68%);animation:orbFloat 10s ease-in-out infinite}
.featured::after,.book-meta::after{z-index:0}
.featured-body,.featured-media,.book-meta>*{position:relative;z-index:1}
.eyebrow::before{transform-origin:left;animation:lineGrow .85s cubic-bezier(.22,.8,.32,1) both}
.stars{animation:starLife 4.5s ease-in-out infinite}
details{transition:border-color .25s,transform .3s cubic-bezier(.22,.8,.32,1)}
details:hover{transform:translateY(-2px)}
details[open] .faq-body>p{animation:fadeSlide .45s ease both}
.steps::before{transform-origin:left;animation:lineGrow 1.4s .35s cubic-bezier(.22,.8,.32,1) both}
.step{transition:transform .35s cubic-bezier(.22,.8,.32,1),box-shadow .35s}
.step:hover{transform:translateY(-7px) rotateX(3deg) scale(1.02);box-shadow:0 30px 56px -24px ${rgba(p.ac, 0.55)}}
.step b{animation:popIn .6s cubic-bezier(.34,1.56,.64,1) backwards}
.step:nth-child(2) b{animation-delay:.12s}.step:nth-child(3) b{animation-delay:.24s}.step:nth-child(n+4) b{animation-delay:.36s}
.step b::after{content:"";position:absolute;inset:0;border-radius:50%;border:2px solid ${rgba(p.ac, 0.7)};animation:pulseRing 2.6s ease-out infinite;pointer-events:none}
.service-row .row-num{transition:transform .35s cubic-bezier(.22,.8,.32,1)}
.service-row:hover .row-num{transform:scale(1.18) rotate(-4deg)}
.row-cta .ic{transition:transform .3s cubic-bezier(.22,.8,.32,1)}
.row-cta:hover .ic{transform:translateX(5px) rotate(-8deg)}
.card-link .ic{transition:transform .3s cubic-bezier(.22,.8,.32,1)}
.card-link:hover .ic{transform:translateX(5px)}
.chip,.day-chip,.slot-chip{animation:popIn .55s cubic-bezier(.34,1.56,.64,1) backwards}
.chip:nth-child(2),.day-chip:nth-child(2),.slot-chip:nth-child(2){animation-delay:.07s}
.chip:nth-child(3),.day-chip:nth-child(3),.slot-chip:nth-child(3){animation-delay:.14s}
.chip:nth-child(n+4),.day-chip:nth-child(n+4),.slot-chip:nth-child(n+4){animation-delay:.21s}
.chip{transition:transform .25s,border-color .25s}
.chip:hover{transform:translateY(-3px) scale(1.05);border-color:${p.ac}}
.day-chip{transition:transform .25s}
.day-chip:hover{transform:translateY(-3px) rotate(-2deg) scale(1.06)}
.slot-chip:hover{transform:translateY(-3px) scale(1.07)}
.hours-card .hour-row{animation:fadeSlide .6s cubic-bezier(.22,.8,.32,1) backwards;transition:background .25s,padding-left .3s cubic-bezier(.22,.8,.32,1)}
.hours-card .hour-row:nth-child(2){animation-delay:.08s}.hours-card .hour-row:nth-child(3){animation-delay:.16s}.hours-card .hour-row:nth-child(4){animation-delay:.24s}.hours-card .hour-row:nth-child(n+5){animation-delay:.32s}
.hours-card .hour-row:hover{background:${acSofter};padding-left:10px}
.product-price{animation:popIn .6s .18s cubic-bezier(.34,1.56,.64,1) backwards;transition:transform .35s cubic-bezier(.22,.8,.32,1)}
.product-card:hover .product-price{transform:scale(1.1) rotate(-3deg)}
.product-art .ic{animation:floatY2 5.5s ease-in-out infinite}
.gallery figcaption{transform:translateY(7px);opacity:.88;transition:transform .45s cubic-bezier(.22,.8,.32,1),opacity .45s}
.gallery figure:hover figcaption{transform:none;opacity:1}
.float-wa{animation:popIn .65s .8s cubic-bezier(.34,1.56,.64,1) backwards}
.float-wa::before{content:"";position:absolute;inset:0;border-radius:999px;border:2px solid rgba(43,224,122,.8);animation:pulseRing 2.2s ease-out infinite;pointer-events:none}
.float-wa:hover{transform:translateY(-3px) scale(1.04)}
.contact-band::after{content:"";position:absolute;inset:-25%;pointer-events:none;background:radial-gradient(460px 300px at 82% 8%,rgba(255,255,255,.28),transparent 65%),radial-gradient(420px 300px at 8% 96%,rgba(255,255,255,.18),transparent 65%);animation:meshDrift 11s ease-in-out infinite alternate}
.hours-side::after{content:"";position:absolute;inset:-25%;pointer-events:none;background:radial-gradient(360px 260px at 88% 0%,rgba(255,255,255,.30),transparent 65%);animation:meshDrift 10s ease-in-out infinite alternate}
/* Divisor ondulado deslizante + linha gradiente do rodapé */
.wave-divider{height:15px;margin:46px 6px 0;background-image:radial-gradient(circle,${rgba(p.ac, 0.75)} 2.3px,transparent 2.8px);background-size:22px 15px;background-repeat:repeat-x;background-position:0 50%;animation:waveSlide 1.6s linear infinite;mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent);-webkit-mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent)}
footer{position:relative}
footer::before{content:"";position:absolute;left:0;right:0;top:-1px;height:3px;background:linear-gradient(90deg,${p.ac},${p.ac2},${p.ac});background-size:200% 100%;animation:gradSlide 5s linear infinite}
/* Shimmer atrás das fotos enquanto carregam */
.hero-media,.featured-media,.split-media{background:linear-gradient(100deg,${p.surface} 40%,${acSoft} 50%,${p.surface} 60%);background-size:200% 100%;animation:shimmer 1.7s linear infinite}
.gallery img{background:linear-gradient(100deg,${p.surface} 40%,${acSoft} 50%,${p.surface} 60%);background-size:200% 100%;animation:shimmer 1.7s linear infinite}
/* Hover de imagem: zoom + giro leve (só mouse/trackpad fino) */
@media (hover:hover) and (pointer:fine){
  .gallery figure:hover img,.photo-strip figure:hover img{transform:scale(1.11) rotate(.7deg)}
  .featured:hover .featured-media img,.split-media:hover img{transform:scale(1.1) rotate(.6deg)}
  .product-card:hover .product-media img{transform:scale(1.11) rotate(.7deg)}
  .service-row:hover .service-thumb img{transform:scale(1.12) rotate(.7deg)}
  .gallery figcaption,.photo-strip figcaption{transform:translateY(108%);opacity:0}
  .gallery figure:hover figcaption,.photo-strip figure:hover figcaption{transform:none;opacity:1}
  .gallery figure::after,.photo-strip figure::after{transform:translateY(48%);transition:transform .5s cubic-bezier(.22,.8,.32,1),opacity .4s}
  .gallery figure:hover::after,.photo-strip figure:hover::after{transform:none;opacity:1}
}
/* Reveal: fallback por tempo (aba abre -> blocos sobem escalonados).
   Cards/stats combinam reveal + borda gradiente animada. */
.reveal{animation:revealUp .8s cubic-bezier(.22,.8,.32,1) backwards}
.reveal-left{animation-name:revealLeft}
.reveal-right{animation-name:revealRight}
.reveal-zoom{animation-name:revealZoom}
.card.reveal{animation:revealUp .8s cubic-bezier(.22,.8,.32,1) backwards,borderFlow 7s linear infinite}
.card.reveal-zoom{animation-name:revealZoom,borderFlow}
.stat.reveal{animation:revealUp .8s cubic-bezier(.22,.8,.32,1) backwards,borderFlow 6s linear infinite}
.grid>.reveal:nth-child(2),.steps>.reveal:nth-child(2),.stats>.reveal:nth-child(2),.book-grid>.reveal:nth-child(2),.shop-grid>.reveal:nth-child(2){animation-delay:.09s,0s}
.grid>.reveal:nth-child(3),.steps>.reveal:nth-child(3),.stats>.reveal:nth-child(3),.book-grid>.reveal:nth-child(3),.shop-grid>.reveal:nth-child(3){animation-delay:.18s,0s}
.grid>.reveal:nth-child(n+4),.steps>.reveal:nth-child(n+4),.book-grid>.reveal:nth-child(n+4),.shop-grid>.reveal:nth-child(n+4){animation-delay:.27s,0s}
.service-list>.reveal:nth-child(2){animation-delay:.08s}
.service-list>.reveal:nth-child(3){animation-delay:.16s}
.service-list>.reveal:nth-child(n+4){animation-delay:.24s}
.gallery>.reveal:nth-child(2),.photo-strip>.reveal:nth-child(2){animation-delay:.09s}
.gallery>.reveal:nth-child(3),.photo-strip>.reveal:nth-child(3){animation-delay:.18s}
.gallery>.reveal:nth-child(n+4),.photo-strip>.reveal:nth-child(n+4){animation-delay:.27s}
.footer-inner>.reveal:nth-child(2){animation-delay:.12s}
.footer-inner>.reveal:nth-child(3){animation-delay:.24s}
.stat b{animation:popIn .7s .25s cubic-bezier(.34,1.56,.64,1) backwards}
/* Reveal ao rolar + contador honesto preso ao scroll (só números
   reais: nº de serviços/produtos listados) onde há suporte. */
@supports (animation-timeline:view()){
  .reveal{animation:revealUp linear backwards;animation-timeline:view();animation-range:entry 0% entry 60%;animation-delay:0s!important}
  .reveal-left{animation-name:revealLeft}
  .reveal-right{animation-name:revealRight}
  .reveal-zoom{animation-name:revealZoom}
  .card.reveal{animation:revealUp linear backwards,borderFlow 7s linear infinite;animation-timeline:view(),auto;animation-range:entry 0% entry 60%,normal;animation-delay:0s,0s}
  .stat.reveal{animation:revealUp linear backwards,borderFlow 6s linear infinite;animation-timeline:view(),auto;animation-range:entry 0% entry 60%,normal;animation-delay:0s,0s}
  .section-head::after{animation:accentParallax linear both;animation-timeline:view();animation-range:entry 0% exit 100%}
  @keyframes accentParallax{from{transform:translateY(38px)}to{transform:translateY(-38px)}}
  .stat b.count{position:relative;counter-reset:num var(--n);animation:countUp linear both;animation-timeline:view();animation-range:entry 0% entry 60%}
  .stat b.count span{opacity:0}
  .stat b.count::after{content:counter(num);position:absolute;inset:0;display:grid;place-items:center}
}
/* Parallax em camadas ao rolar (foto, padrão, mesh e orbes em
   velocidades diferentes) onde há suporte. */
@supports (animation-timeline:scroll()){
  .hero-media img{animation:heroParallax linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  @keyframes heroParallax{from{transform:scale(1.27) translateY(-4.6%) rotate(-.4deg)}to{transform:scale(1.27) translateY(4.6%) rotate(.4deg)}}
  .hero::before{animation:patternParallax linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  @keyframes patternParallax{from{transform:translateY(-26px) scale(1.08)}to{transform:translateY(46px) scale(1.08)}}
  .hero::after{animation:meshParallax linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  @keyframes meshParallax{from{transform:translate3d(-3%,-4%,0) scale(1)}to{transform:translate3d(3%,5%,0) scale(1.12)}}
  .orb.o1{animation:orbParallax1 linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  .orb.o2{animation:orbParallax2 linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  .orb.o3{animation:orbParallax3 linear both;animation-timeline:scroll(root block);animation-range:0 760px}
  @keyframes orbParallax1{from{transform:translate3d(0,26px,0) scale(1)}to{transform:translate3d(-24px,-84px,0) scale(1.14)}}
  @keyframes orbParallax2{from{transform:translate3d(0,-18px,0) scale(1)}to{transform:translate3d(20px,64px,0) scale(.92)}}
  @keyframes orbParallax3{from{transform:translate3d(0,16px,0) scale(1)}to{transform:translate3d(12px,-58px,0) scale(1.2)}}
}
/* CTA fixo mobile: entra quicando e balança de tempos em tempos */
@media (max-width:640px){
  .mobile-cta{animation:mobileCtaLife 7s cubic-bezier(.22,.8,.32,1) .45s infinite both}
  .mobile-cta .mc-wa{position:relative;overflow:hidden}
  .mobile-cta .mc-wa::before{content:"";position:absolute;inset:0;border-radius:inherit;border:2px solid rgba(255,255,255,.75);animation:ringPulse 2.4s ease-out infinite;pointer-events:none}
  .mobile-cta .mc-wa::after{content:"";position:absolute;top:0;bottom:0;left:0;width:55%;background:linear-gradient(105deg,transparent,rgba(255,255,255,.45),transparent);animation:shineLoop 3.4s ease-in-out infinite;pointer-events:none}
  .mobile-cta a,.mobile-cta label{transition:transform .18s}
  .mobile-cta a:active,.mobile-cta label:active{transform:scale(.95)}
  .orb.o1{width:76px;height:76px;top:4%;left:auto;right:7%}
  .orb.o2{display:none}
  .float-chip.fc2{display:none}
  .hero-media img{animation-duration:20s}
  .card.reveal{animation-duration:.8s,14s}
  .stat.reveal{animation-duration:.8s,12s}
  .wave-divider{margin-top:34px}
  .section-head::after{width:92px;height:92px;right:-16px}
}
/* Toque/sem hover: sem tilt nem slide preso no tap */
@supports not (-webkit-text-stroke:1px black){.marquee-track.rev span{color:${p.muted}}}
@media (hover:none),(pointer:coarse){
  .card.reveal{animation-duration:.8s,16s}
  .stat.reveal{animation-duration:.8s,14s}
  .card:hover,.grid>.card:nth-child(even):hover,.book-grid>.card:nth-child(even):hover,.shop-grid>.card:nth-child(even):hover,.step:hover{transform:none}
  .service-row:hover{transform:none}
  .btn:hover{transform:none}
  .stat:hover{transform:none}
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
  .marquee-track{flex-wrap:wrap;width:auto}
  .stat b.count span{opacity:1}
  .stat b.count::after{content:none}
  html{scroll-behavior:auto}
}
`.trim();

  const waBtn = (label: string, cls = "btn btn-wa", msg = x.waHelloGeneric) =>
    (wa ? `<a class="${cls}" href="${esc(waLink(msg))}">${icon("chat")}${esc(label)}</a>` : "");
  const focusOf = (ph: TemplatePhoto, fallback = "center") => {
    const f = (ph.focus || "").trim().slice(0, 40);
    return /^[a-z0-9% .\-]+$/i.test(f) ? f : fallback;
  };
  const img = (ph: TemplatePhoto, cls = "", eager = false) =>
    `<img${cls ? ` class="${cls}"` : ""} src="${esc(ph.url)}" alt="${esc(ph.alt || name)}" style="object-position:${esc(focusOf(ph, eager ? "center 30%" : "center"))}"${eager ? "" : ' loading="lazy"'}>`;
  /* Palavra de acento do h1: a palavra significativa mais longa da
   * primeira parte do título vira <em> itálico serifado accent. */
  /* Título do hero palavra por palavra (stagger via --i, CSS puro);
   * a palavra significativa mais longa vira o <em> gradiente animado. */
  const accentHeadline = (text: string) => {
    const head = text.split("·")[0].trim() || text;
    const words = head.split(/\s+/).filter((w) => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "").length >= 4);
    const word = words.sort((a, b) => b.length - a.length)[0];
    const bare = (w: string) => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
    let wi = 0;
    let accentUsed = false;
    return text.split(/(\s+)/).map((part) => {
      if (!part.trim()) return part;
      const isAccent = !!word && !accentUsed && bare(part) === bare(word);
      if (isAccent) accentUsed = true;
      return `<span class="hw" style="--i:${wi++}">${isAccent ? `<em>${esc(part)}</em>` : esc(part)}</span>`;
    }).join("");
  };
  const attribution = [photos.some((ph) => ph.attribution) ? t.illustrativePhotos : "", data.attribution, ...photos.map((ph) => ph.attribution)].filter(Boolean).join(" · ");

  const serviceRow = (svc: string, i: number) => {
    // Fotos do lugar "services" viram thumb das linhas (na ordem);
    // as que sobrarem vão p/ faixa de fotos abaixo da lista.
    const thumb = servicesPhotos[i - 1];
    return `
<article class="service-row reveal${thumb ? " has-photo" : ""}">
  <span class="row-num">${String(i + 1).padStart(2, "0")}</span>
  ${thumb ? `<div class="service-thumb">${img(thumb)}</div>` : ""}
  <div class="row-body"><h3>${esc(svc)}</h3><p>${esc(descriptionFor(svc, i))}</p></div>
  ${wa ? `<a class="row-cta" href="${esc(waLink(x.waHello(svc)))}">${esc(x.bookThis)}${icon("chat")}</a>`
       : `<label class="row-cta" for="tab-contato">${esc(x.bookThis)}${icon("chat")}</label>`}
</article>`;
  };
  // Fotos de serviços além das linhas (ou sem linhas) — faixa própria,
  // para nenhuma foto do lugar "services" ficar de fora.
  const servicesStripPhotos = servicesPhotos.slice(Math.max(0, serviceList.length - 1));
  const servicesStrip = servicesStripPhotos.length
    ? `<div class="photo-strip">${servicesStripPhotos.map((ph) => `<figure class="reveal reveal-zoom">${img(ph)}${ph.alt ? `<figcaption>${esc(ph.alt)}</figcaption>` : ""}</figure>`).join("")}</div>`
    : "";

  const featuredCard = serviceList.length ? `
<article class="featured reveal reveal-zoom${featuredPhoto ? " has-photo" : ""}">
  ${featuredPhoto ? `<div class="featured-media">${img(featuredPhoto)}</div>` : `<span class="icon-wrap">${icon(iconForService(serviceList[0], art, 0))}</span>`}
  <div class="featured-body">
    <span class="featured-tag">${icon("star")}${esc(x.featured)}</span>
    <h3>${esc(serviceList[0])}</h3>
    <p>${esc(descriptionFor(serviceList[0], 0))}</p>
    <div class="cta-row">${wa ? waBtn(x.bookThis, "btn btn-wa", x.waHello(serviceList[0])) : `<label class="btn" for="tab-contato">${esc(x.bookThis)}</label>`}<label class="btn btn-ghost" for="tab-servicos">${esc(t.viewServices)}</label></div>
  </div>
</article>` : "";

  const diffCards = diffs.map(([h, b], i) => `
<article class="card reveal">
  <span class="icon-wrap">${icon(diffIcons[i % diffIcons.length])}</span>
  <h3>${esc(h)}</h3><p>${esc(b)}</p>
</article>`).join("");

  const stepCards = t.howItWorks.map((s, i) =>
    `<article class="step reveal"><b>${i + 1}</b><h3>${esc(s)}</h3></article>`).join("");

  const faqItems = t.faq.map(([q, a]) => `<details class="reveal"><summary>${esc(q)}</summary><div class="faq-body"><p>${esc(a)}</p></div></details>`).join("");

  const hourRows = hourLines.map((h) => {
    const parts = h.split(/\s+[—–]\s+|\s+-\s+|\s*:\s*/);
    return parts.length > 1
      ? `<div class="hour-row"><span>${esc(parts[0])}</span><span>${esc(parts.slice(1).join(" — "))}</span></div>`
      : `<div class="hour-row"><span>${esc(h)}</span></div>`;
  }).join("");
  const hoursSummary = hourLines[0] ?? "";

  const reviewsBody = (data.testimonials ?? []).length
    ? `<div class="grid">${data.testimonials!.map((r) => `
<article class="card review-card reveal">
  <div class="stars" aria-hidden="true">★★★★★</div>
  <p class="quote">“${esc(r.text)}”</p>
  <span class="author"><i>${esc((r.author || "?").charAt(0).toUpperCase())}</i>${esc(r.author)}</span>
</article>`).join("")}</div>`
    : `<div class="card reviews-invite reveal reveal-zoom">
  <div class="stars" aria-hidden="true">☆☆☆☆☆</div>
  <h3>${esc(t.reviewsInvite)}</h3>
  <p>${esc(t.reviewsInviteSub)}</p>
  ${wa ? `<div class="cta-row">${waBtn(t.chatWhatsApp)}</div>` : ""}
</div>`;


  /* Aba Agendar: serviços (mesma lista) como cards-link wa.me com o
   * serviço já escrito; dia/horário o cliente completa na conversa.
   * Chips de dia/horário são GUIA visual (sem JS não há como montar a
   * mensagem) e o aviso deixa claro que só reserva após confirmação. */
  const advanceDays = [7, 15, 30].includes(booking?.advanceDays ?? 0) ? booking!.advanceDays! : 15;
  const slotMinutes = [30, 45, 60, 90].includes(booking?.slotMinutes ?? 0) ? booking!.slotMinutes! : 60;
  const bookingPanel = booking ? `
<section class="panel panel-agendar" id="agendar">
<span class="eyebrow">${esc(bs.bookTab)}</span>
<h2>${esc(bs.bookTitle)}</h2>
<p class="lead">${esc(bs.bookIntro)}</p>
<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(bs.chooseService)}</span></div>
<div class="book-grid">${serviceList.map((svc, i) => `
<article class="card book-card reveal">
  <span class="icon-wrap">${icon(iconForService(svc, art, i))}</span>
  <span class="num">${String(i + 1).padStart(2, "0")}</span>
  <h3>${esc(svc)}</h3>
  <p>${esc(descriptionFor(svc, i))}</p>
  <span class="dur">${icon("clock")}${slotMinutes} min</span>
  ${wa ? `<a class="card-link" href="${esc(waLink(bs.waBook(svc)))}">${esc(bs.bookCta)}${icon("chat")}</a>`
       : `<label class="card-link" for="tab-contato">${esc(bs.bookCta)}${icon("chat")}</label>`}
</article>`).join("")}</div>
<div class="book-meta reveal reveal-zoom">
  <h3>${icon("calendar")}${esc(bs.openDays)}</h3>
  <div class="day-chips">${bs.dayNames.map((d, i) => `<span class="day-chip${bookingDays(booking).includes(i + 1) ? "" : " off"}">${esc(d)}</span>`).join("")}</div>
  <h3 style="margin-top:22px">${icon("clock")}${esc(bs.timeGuide)}</h3>
  <div class="slot-chips">${bookingSlots(booking).map((slot) => `<span class="slot-chip">${slot}</span>`).join("")}</div>
  <div class="chips"><span class="chip">${icon("calendar")}${esc(bs.advance(advanceDays))}</span>${hoursSummary ? `<span class="chip">${icon("clock")}${esc(hoursSummary)}</span>` : ""}</div>
  <p class="book-note">${icon("shield")}<span>${esc(bs.confirmNote)}</span></p>
  ${wa ? `<div class="cta-row">${waBtn(bs.bookCta, "btn btn-wa", bs.waBook(serviceList[0] ?? bs.bookTab))}</div>` : ""}
</div>
</section>` : "";

  /* Aba Loja: produtos do dono; preço vazio = "Consultar" (nunca
   * inventado); pedido cai no WhatsApp com produto + preço escritos. */
  const shopPanel = shopOn ? `
<section class="panel panel-loja" id="loja">
<span class="eyebrow">${esc(bs.shopTab)}</span>
<h2>${esc(bs.shopTitle)}</h2>
<p class="lead">${esc(bs.shopIntro)}</p>
<div class="shop-grid">${shopProducts.map((prod) => `
<article class="card product-card reveal">
  <div class="product-media">${prod.photoUrl
    ? `<img src="${esc(prod.photoUrl)}" alt="${esc(prod.name)}" loading="lazy">`
    : `<span class="product-art" aria-hidden="true">${icon("bag")}</span>`}<span class="product-price${prod.price ? "" : " ask"}">${esc(prod.price || bs.askPrice)}</span></div>
  <div class="product-body">
    <h3>${esc(prod.name)}</h3>
    ${prod.description ? `<p>${esc(prod.description)}</p>` : `<p></p>`}
    ${wa ? `<a class="row-cta" href="${esc(waLink(bs.waOrder(prod.name, prod.price || undefined)))}">${esc(bs.orderCta)}${icon("chat")}</a>`
         : `<label class="row-cta" for="tab-contato">${esc(bs.orderCta)}${icon("chat")}</label>`}
  </div>
</article>`).join("")}</div>
${wa ? `<div class="cta-row">${waBtn(t.chatWhatsApp)}</div>` : ""}
</section>` : "";

  const glassCard = serviceList[0] ? `<div class="glass-card"><small>${esc(x.featured)}</small><b>${esc(serviceList[0])}</b>${wa ? `<a href="${esc(waLink(x.waHello(serviceList[0])))}">${esc(x.bookThis)}${icon("chat")}</a>` : `<label for="tab-contato">${esc(x.bookThis)}${icon("chat")}</label>`}</div>` : "";
  const floatChips = `${serviceList[1] ? `<span class="float-chip fc1">${icon(iconForService(serviceList[1], art, 1))}${esc(serviceList[1])}</span>` : ""}<span class="float-chip fc2">${icon("calendar")}${esc(x.byAppointment)}</span>`;
  const heroMedia = heroPhoto
    ? `<div class="hero-media">${img(heroPhoto, "", true)}${floatChips}${place ? `<span class="hero-badge">${icon("pin")}${esc(place)}</span>` : ""}${glassCard}</div>`
    : `<div class="hero-media"><div class="hero-art" aria-hidden="true"><span class="ring r2"></span><span class="ring r1"></span><span class="big-initial">${initial}</span></div>${floatChips}${glassCard}</div>`;

  const aboutMedia = aboutPhoto;
  const galleryFigure = (ph: TemplatePhoto) =>
    `<figure class="reveal reveal-zoom">${img(ph)}${ph.alt ? `<figcaption>${esc(ph.alt)}</figcaption>` : ""}</figure>`;
  const marqueeItems = serviceList.map((s) => `<span>${esc(s)}<i></i></span>`).join("");
  const marqueeItemsRev = [...serviceList].reverse().map((s) => `<span>${esc(s)}<i></i></span>`).join("");
  const marqueeRepeats = Math.max(1, Math.ceil(7 / Math.max(1, serviceList.length)));
  const marqueeHalf = marqueeItems.repeat(marqueeRepeats);
  const marqueeHalfRev = marqueeItemsRev.repeat(marqueeRepeats);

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
${tabKeys.map((k, i) => `<input class="tab-radio" type="radio" name="viper-tab" id="tab-${k}"${i === 0 ? " checked" : ""}>`).join("\n")}
<header>
<span class="logo" aria-hidden="true">${initial}</span>
<span class="brand"><b>${esc(name)}</b><small>${esc([niche, place].filter(Boolean).join(" · "))}</small></span>
${wa ? `<span class="header-cta">${waBtn(t.bookWhatsApp, "btn btn-small btn-wa")}</span>` : ""}
</header>
<nav class="tabbar" aria-label="${esc(x.menu)}">
${tabKeys.map((k, i) => `<label for="tab-${k}">${esc(tabLabels[i])}</label>`).join("\n")}
</nav>
<main>
<section class="panel panel-inicio" id="inicio">
<div class="hero">
<div class="hero-copy">
<span class="eyebrow">${esc([niche, place].filter(Boolean).join(" · ") || name)}</span>
<h1>${accentHeadline(headline)}</h1>
${about ? `<p class="lead">${esc(about)}</p>` : `<p class="lead">${esc(t.servicesIntro)}</p>`}
<div class="cta-row">${waBtn(t.bookWhatsApp)}${booking ? `<label class="btn btn-ghost" for="tab-agendar">${esc(bs.bookTab)}</label>` : `<label class="btn btn-ghost" for="tab-servicos">${esc(t.viewServices)}</label>`}</div>
<div class="meta-row">${place ? `<span>${icon("pin")}${esc(place)}</span>` : ""}<span>${icon("calendar")}${esc(x.byAppointment)}</span>${serviceList[0] ? `<span>${icon(iconForService(serviceList[0], art, 0))}${esc(serviceList[0])}</span>` : ""}${wa ? `<span>${icon("chat")}WhatsApp</span>` : ""}</div>
</div>
${heroMedia}
<span class="orb o1" aria-hidden="true"></span><span class="orb o2" aria-hidden="true"></span><span class="orb o3" aria-hidden="true"></span>
<span class="scroll-cue" aria-hidden="true"></span>
</div>
<div class="marquee reveal" aria-hidden="true"><div class="marquee-track">${marqueeHalf}${marqueeHalf}</div><div class="marquee-track rev">${marqueeHalfRev}${marqueeHalfRev}</div></div>
<div class="stats">
<div class="stat reveal"><b class="count" style="--target:${serviceList.length}" aria-label="${serviceList.length}"><span>${serviceList.length}</span></b><span>${esc(x.listedServices)}</span></div>
<div class="stat reveal"><b>${esc(place ? city : (niche || name))}</b><span>${esc(place ? x.localCare : x.byAppointment)}</span></div>
${shopOn ? `<div class="stat reveal"><b class="count" style="--target:${shopProducts.length}" aria-label="${shopProducts.length}"><span>${shopProducts.length}</span></b><span>${esc(bs.productsCount)}</span></div>` : `<div class="stat reveal"><b>${esc(wa ? "WhatsApp" : x.menu)}</b><span>${esc(wa ? x.askWhats : t.viewServices)}</span></div>`}
</div>
${featuredCard}
<div class="wave-divider reveal" aria-hidden="true"></div>
<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(name)}</span><h2>${esc(t.differentialsTitle)}</h2></div>
<div class="grid">${diffCards}</div>
${gallery.length ? `<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(t.tabs.about)}</span><h2>${esc(t.galleryTitle)}</h2></div><div class="gallery">${gallery.map(galleryFigure).join("")}</div>` : ""}
</section>
<section class="panel panel-servicos" id="servicos">
<span class="eyebrow">${esc(t.tabs.services)}</span>
<h2>${esc(t.ourServices)}</h2>
<p class="lead">${esc(t.servicesIntro)}</p>
${featuredCard}
${serviceList.length > 1 ? `<div class="service-list">${serviceList.slice(1).map((svc, i) => serviceRow(svc, i + 1)).join("")}</div>` : ""}
${servicesStrip}
${wa ? `<div class="cta-row">${waBtn(t.bookWhatsApp)}</div>` : ""}
</section>
${bookingPanel}${shopPanel}
<section class="panel panel-sobre" id="sobre">
<div class="split">
<div class="reveal reveal-left">
<span class="eyebrow">${esc(t.tabs.about)}</span>
<h2>${esc(t.aboutTitle)}</h2>
${about ? `<p class="lead">${esc(about)}</p>` : `<p class="lead">${esc(name)}${niche ? ` — ${esc(niche)}` : ""}${place ? ` · ${esc(place)}` : ""}. ${esc(t.servicesIntro)}</p>`}
<div class="chips">${niche ? `<span class="chip">${icon(nicheIcon)}${esc(niche)}</span>` : ""}${place ? `<span class="chip">${icon("pin")}${esc(place)}</span>` : ""}<span class="chip">${icon("calendar")}${esc(x.byAppointment)}</span></div>
${wa ? `<div class="cta-row">${waBtn(t.chatWhatsApp)}</div>` : ""}
</div>
<div class="split-media reveal reveal-zoom">${aboutMedia ? img(aboutMedia) : `<div class="hero-art" aria-hidden="true"><span class="ring r2"></span><span class="ring r1"></span><span class="big-initial">${initial}</span></div>`}</div>
</div>
<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(t.tabs.services)}</span><h2>${esc(t.howItWorksTitle)}</h2></div>
<div class="steps">${stepCards}</div>
${teamPhotos.length ? `<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(t.tabs.about)}</span><h2>${esc(x.teamTitle)}</h2></div><div class="gallery team-gallery">${teamPhotos.map(galleryFigure).join("")}</div>` : ""}
${aboutGallery.length ? `<div class="section-head reveal reveal-left"><span class="eyebrow">${esc(name)}</span><h2>${esc(t.galleryTitle)}</h2></div><div class="gallery">${aboutGallery.map(galleryFigure).join("")}</div>` : ""}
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
${wa ? `<div class="cta-row">${waBtn(x.askWhats)}</div>` : ""}
</section>
<section class="panel panel-horarios" id="horarios">
<span class="eyebrow">${esc(t.tabs.hours)}</span>
<h2>${esc(t.hoursTitle)}</h2>
<div class="hours-wrap">
<div class="hours-side reveal">${icon("clock")}<h3>${esc(x.hoursSummary)}</h3><p>${esc(t.hoursNote)}</p>${wa ? `<div class="cta-row">${waBtn(t.chatWhatsApp, "btn")}</div>` : ""}</div>
<div class="hours-card reveal">${hourRows}</div>
</div>
</section>
<section class="panel panel-contato" id="contato">
<div class="contact-band reveal reveal-zoom${contactPhoto ? " has-photo" : ""}">
${contactPhoto ? `${img(contactPhoto, "contact-bg")}<span class="contact-scrim" aria-hidden="true"></span>` : ""}
<span class="eyebrow">${esc(t.tabs.contact)}</span>
<h2>${esc(t.contactTitle)}</h2>
<p class="lead">${esc(t.contactSub)}</p>
<div class="contact-meta">${place ? `<span>${icon("pin")}${esc(t.locationLabel)}: ${esc(place)}</span>` : ""}${hoursSummary ? `<span>${icon("clock")}${esc(hoursSummary)}</span>` : ""}</div>
${wa ? `<div class="cta-row">${waBtn(t.bookWhatsApp, "btn")}</div>` : ""}
</div>
</section>
</main>
<footer>
<div class="footer-inner">
<div class="footer-brand reveal reveal-left"><span class="logo" aria-hidden="true">${initial}</span><div><b>${esc(name)}</b><p>${esc([niche, place].filter(Boolean).join(" · ") || headline)}${about ? ` — ${esc(about)}` : ""}</p></div></div>
<div class="reveal"><h4>${esc(x.explore)}</h4><nav class="footer-nav" aria-label="${esc(x.menu)}">${tabKeys.map((k, i) => `<label for="tab-${k}">${esc(tabLabels[i])}</label>`).join("")}</nav></div>
<div class="reveal reveal-right"><h4>${esc(t.tabs.contact)}</h4><div class="footer-info">${place ? `<span>${icon("pin")}${esc(place)}</span>` : ""}${hoursSummary ? `<span>${icon("clock")}${esc(hoursSummary)}</span>` : ""}${wa ? `<a href="${esc(waLink(x.waHelloGeneric))}">${icon("chat")}${esc(t.chatWhatsApp)}</a>` : ""}<span>${icon("calendar")}${esc(x.byAppointment)}</span></div></div>
</div>
<div class="footer-bottom reveal"><span>© ${year} ${esc(name)}${place ? ` · ${esc(place)}` : ""}. ${esc(t.footerNote)}</span>${attribution ? `<span>${esc(attribution)}</span>` : ""}</div>
</footer>
${wa ? `<a class="float-wa" href="${esc(waLink(x.waHelloGeneric))}">${icon("chat")}${esc(t.chatWhatsApp)}</a>` : ""}
<div class="mobile-cta">${wa ? `<a class="mc-wa" href="${esc(waLink(x.waHelloGeneric))}">${icon("chat")}WhatsApp</a>` : `<label class="mc-wa" for="tab-contato">${icon("chat")}${esc(t.tabs.contact)}</label>`}${booking ? `<label class="mc-services" for="tab-agendar">${icon("calendar")}${esc(bs.bookTab)}</label>` : shopOn ? `<label class="mc-services" for="tab-loja">${icon("bag")}${esc(bs.shopTab)}</label>` : `<label class="mc-services" for="tab-servicos">${icon(nicheIcon)}${esc(t.tabs.services)}</label>`}</div>
</body>
</html>`;
}

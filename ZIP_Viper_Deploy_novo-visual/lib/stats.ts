export type Sale = { id?: string; client: string; amount: number; date: string };
/** Data local YYYY-MM-DD (não UTC: à noite no Brasil o UTC já virou o dia). */
export const localDateISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/**
 * Valor digitado em pt-BR -> número. Aceita "100", "100,50", "1.000,00",
 * "R$ 1.000,00" e "100.50". Retorna NaN para texto inválido.
 * (Antes: parseFloat(amount.replace(",", ".")) transformava "1.000,00"
 * em 1 e "R$ 100" em NaN — venda registrada errada ou recusada.)
 */
export function parseAmountBRL(raw: string): number {
  const t = raw.replace(/[R$\s]/gi, "");
  if (!t || !/^-?[\d.,]+$/.test(t)) return NaN;
  let n: string;
  if (t.includes(",")) n = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) n = t.replace(/\./g, "");
  else n = t;
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
}
export const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const iso = localDateISO;
// Faturamento real a partir das vendas registradas (nada inventado)
export function totals(sales: Sale[]) {
  const now = new Date(); const today = iso(now);
  const week = iso(new Date(now.getTime() - 6 * 864e5)); const month = today.slice(0, 7);
  const sum = (f: (s: Sale) => boolean) => sales.filter(f).reduce((a, s) => a + (s.amount || 0), 0);
  return { hoje: sum(s => s.date === today), semana: sum(s => s.date >= week && s.date <= today), mes: sum(s => s.date.startsWith(month)), total: sum(() => true) };
}
/** Faturamento por dia nos últimos `days` dias (a partir das vendas reais). */
export function dailyRevenue(sales: Sale[], days = 14): { date: string; label: string; value: number }[] {
  const out: { date: string; label: string; value: number }[] = [];
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const d = iso(new Date(now - i * 864e5));
    out.push({ date: d, label: d.slice(8, 10) + "/" + d.slice(5, 7), value: sales.filter(s => s.date === d).reduce((a, s) => a + (s.amount || 0), 0) });
  }
  return out;
}
export type SalesPeriod = "dia" | "semana" | "mes" | "ano";
export interface SalesBucket { key: string; label: string; fullLabel: string; value: number; count: number }
export interface SalesSeries {
  buckets: SalesBucket[];
  /** Total da janela atual e da janela anterior de mesmo tamanho. */
  total: number; prevTotal: number; count: number;
  peak: SalesBucket | null;
  /** Média por bucket (por dia/semana/mês/ano conforme o período). */
  average: number;
}
const MONTHS_PT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTHS_PT_FULL = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** Segunda-feira (00:00 local) da semana de `d`. */
function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
/**
 * Série de faturamento p/ o gráfico da AURORA Sales, só com vendas reais:
 * dia = últimos 14 dias · semana = últimas 12 semanas (seg–dom) ·
 * mes = últimos 12 meses · ano = últimos 5 anos.
 * `prevTotal` é a janela imediatamente anterior, do mesmo tamanho,
 * para a comparação honesta (nada é inventado: sem venda = zero).
 */
export function salesSeries(sales: Sale[], period: SalesPeriod, now = new Date()): SalesSeries {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  type Slot = { start: Date; key: string; label: string; fullLabel: string };
  const slots: Slot[] = [];
  let prevStart: Date, curStart: Date, curEnd: Date;
  if (period === "dia") {
    curEnd = new Date(today); curEnd.setDate(curEnd.getDate() + 1);
    curStart = new Date(today); curStart.setDate(curStart.getDate() - 13);
    prevStart = new Date(curStart); prevStart.setDate(prevStart.getDate() - 14);
    for (let i = 0; i < 14; i++) {
      const d = new Date(curStart); d.setDate(d.getDate() + i);
      slots.push({ start: d, key: iso(d), label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`, fullLabel: d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short" }).replace(/\./g, "") });
    }
  } else if (period === "semana") {
    const mon = mondayOf(today);
    curStart = new Date(mon); curStart.setDate(curStart.getDate() - 11 * 7);
    curEnd = new Date(mon); curEnd.setDate(curEnd.getDate() + 7);
    prevStart = new Date(curStart); prevStart.setDate(prevStart.getDate() - 12 * 7);
    for (let i = 0; i < 12; i++) {
      const d = new Date(curStart); d.setDate(d.getDate() + i * 7);
      const end = new Date(d); end.setDate(end.getDate() + 6);
      const dm = (x: Date) => `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}`;
      slots.push({ start: d, key: iso(d), label: dm(d), fullLabel: `Semana de ${dm(d)} a ${dm(end)}` });
    }
  } else if (period === "mes") {
    curStart = new Date(today.getFullYear(), today.getMonth() - 11, 1);
    curEnd = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    prevStart = new Date(today.getFullYear(), today.getMonth() - 23, 1);
    for (let i = 0; i < 12; i++) {
      const d = new Date(curStart.getFullYear(), curStart.getMonth() + i, 1);
      slots.push({ start: d, key: iso(d).slice(0, 7), label: MONTHS_PT[d.getMonth()], fullLabel: `${MONTHS_PT_FULL[d.getMonth()]} de ${d.getFullYear()}` });
    }
  } else {
    curStart = new Date(today.getFullYear() - 4, 0, 1);
    curEnd = new Date(today.getFullYear() + 1, 0, 1);
    prevStart = new Date(today.getFullYear() - 9, 0, 1);
    for (let i = 0; i < 5; i++) {
      const d = new Date(curStart.getFullYear() + i, 0, 1);
      slots.push({ start: d, key: String(d.getFullYear()), label: String(d.getFullYear()), fullLabel: `Ano de ${d.getFullYear()}` });
    }
  }
  const buckets: SalesBucket[] = slots.map(s => ({ key: s.key, label: s.label, fullLabel: s.fullLabel, value: 0, count: 0 }));
  let prevTotal = 0;
  for (const s of sales) {
    const [y, m, d] = (s.date || "").slice(0, 10).split("-").map(Number);
    if (!y || !m || !d) continue;
    const when = new Date(y, m - 1, d);
    if (when >= prevStart && when < curStart) { prevTotal += s.amount || 0; continue; }
    if (when < curStart || when >= curEnd) continue;
    // Último slot cujo início é <= data da venda.
    let idx = 0;
    for (let i = 0; i < slots.length; i++) if (when >= slots[i].start) idx = i;
    buckets[idx].value += s.amount || 0;
    buckets[idx].count += 1;
  }
  const total = buckets.reduce((a, b) => a + b.value, 0);
  const count = buckets.reduce((a, b) => a + b.count, 0);
  const peak = buckets.reduce<SalesBucket | null>((best, b) => (b.value > 0 && (!best || b.value > best.value) ? b : best), null);
  return { buckets, total, prevTotal, count, peak, average: buckets.length ? total / buckets.length : 0 };
}
export const fmtDateBr = (d: string) => d.split("-").reverse().join("/");
/** "há 5 min", "há 2 h", "ontem"… a partir de uma data ISO. */
export function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return "";
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "ontem" : d < 30 ? `há ${d} dias` : new Date(t).toLocaleDateString("pt-BR");
}

/* =====================================================================
 * AURORA Analytics — estatísticas de sites/cardápios publicados.
 * Contagem leve e sem dados pessoais: só agregados diários por página
 * (visitas + cliques no WhatsApp). Nenhum IP, user-agent ou cookie é
 * gravado — ver app/api/stats/_server.ts e a migration
 * ~/workspace/aurora-stats-migration.sql.
 * Este bloco é PURO (sem imports de servidor): lib/stats.ts também é
 * importado por páginas cliente (vendas/metas), então nada de service
 * role aqui. A parte de servidor vive em app/api/stats/_server.ts.
 * ===================================================================== */

export type SiteStatKind = "view" | "whatsapp";

/** Linha do dashboard (GET /api/stats/summary). */
export interface SiteStatRow {
  /** Nome do arquivo publicado (ex.: "bronze-...-....html") — chave única. */
  path: string;
  title: string;
  kind: "site" | "menu";
  url: string | null;
  views: number;
  whatsappClicks: number;
  /** whatsappClicks / views em % (0 quando não houve visita). */
  conversion: number;
}

export interface SiteStatsSummary {
  days: number;
  /** true quando a tabela de estatísticas ainda não existe no Supabase. */
  tableMissing: boolean;
  totals: { views: number; whatsappClicks: number; conversion: number; pages: number };
  rows: SiteStatRow[];
  /** Série diária (mais antigo → hoje) para o gráfico de barras. */
  series: { date: string; label: string; views: number; whatsappClicks: number }[];
}

/** Caminhos de objeto do bucket `sites`: slug-stamp-rand.html (lib/sites.ts). */
export const SAFE_SITE_PATH = /^[a-z0-9][a-z0-9-]{0,120}\.html$/;
export const isSafeSitePath = (p: unknown): p is string =>
  typeof p === "string" && SAFE_SITE_PATH.test(p);

/** Extrai o path publicado de uma URL /sites/<path> (ou devolve null). */
export function pathFromSiteUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = url.match(/\/sites\/([a-z0-9][a-z0-9-]{0,120}\.html)(?:[?#]|$)/i);
  return m ? m[1].toLowerCase() : null;
}

/** Título legível a partir do path: tira stamp/rand finais e capitaliza. */
export function prettifySitePath(path: string): string {
  const base = path.replace(/\.html$/i, "").replace(/^cardapio-/, "");
  const words = base.split("-").filter(Boolean);
  // Remove os 2 últimos segmentos (stamp base36 + rand) quando parecem gerados.
  const trimmed =
    words.length > 2 && /^[a-z0-9]{6,}$/.test(words[words.length - 2]) && /^[a-z0-9]{4,8}$/.test(words[words.length - 1])
      ? words.slice(0, -2)
      : words;
  const title = trimmed.join(" ").trim();
  return title ? title.charAt(0).toUpperCase() + title.slice(1) : "Site publicado";
}

/** Conversão visitas → WhatsApp em % com 1 casa (0 sem visitas). */
export const conversionPct = (views: number, clicks: number): number =>
  views > 0 ? Math.round((clicks / views) * 1000) / 10 : 0;

/** Teto do texto pré-preenchido do WhatsApp (anti-abuso no redirector). */
export const WA_TEXT_MAX = 1000;
/** Número válido p/ wa.me: só dígitos, 8–15 (E.164 sem o +). */
export const isValidWaNumber = (n: unknown): n is string =>
  typeof n === "string" && /^\d{8,15}$/.test(n);

/**
 * Reescreve os links de WhatsApp do HTML publicado para o redirector
 * contador /api/stats/wa?slug=<path>&to=<numero>&text=<texto>, que
 * conta o clique e faz 302 para o wa.me original (mesmo número/texto).
 * Cobre wa.me/<num>?text=, api.whatsapp.com/send?phone=&text= e
 * whatsapp://send?phone=&text=, com & ou &amp; no href.
 * Idempotente: links já reescritos não casam com os padrões e ficam
 * como estão. Número inválido → link original intocado (nunca quebra
 * o botão do cliente). Sem JS: é só troca de href.
 */
export function rewriteWhatsAppLinks(html: string, path: string): string {
  if (!html || !isSafeSitePath(path)) return html;
  const slug = encodeURIComponent(path);
  const build = (to: string, rawText: string | undefined): string | null => {
    const digits = to.replace(/\D/g, "");
    if (!isValidWaNumber(digits)) return null;
    let text = "";
    if (rawText) {
      try { text = decodeURIComponent(rawText.replace(/\+/g, " ")); } catch { text = rawText; }
      text = text.slice(0, WA_TEXT_MAX);
    }
    return `/api/stats/wa?slug=${slug}&amp;to=${digits}${text ? `&amp;text=${encodeURIComponent(text)}` : ""}`;
  };
  // Formulário de pedido do cardápio (<form method="get"
  // action="https://wa.me/<num>"> com textarea name="text"): um GET
  // de formulário SUBSTITUI a query da action pelos campos, então
  // slug/to na URL se perderiam. Reescreve a action p/ o redirector
  // e injeta slug/to como campos ocultos — conta e redireciona igual.
  let out = html.replace(
    /(<form\b[^>]*?\baction=)(["'])https?:\/\/wa\.me\/(\+?[\d\s()-]{8,20})\2([^>]*>)/gi,
    (whole, pre: string, quote: string, num: string, rest: string) => {
      const digits = num.replace(/\D/g, "");
      if (!isValidWaNumber(digits)) return whole;
      return `${pre}${quote}/api/stats/wa${quote}${rest}<input type="hidden" name="slug" value="${path}"><input type="hidden" name="to" value="${digits}">`;
    }
  );
  // wa.me/<numero>[?text=...]
  out = out.replace(
    /https?:\/\/wa\.me\/(\+?[\d\s()-]{8,20})(?:\?text=([^"'<>\s]*))?/gi,
    (whole, num: string, text?: string) => build(num, text) ?? whole
  );
  // api.whatsapp.com/send?phone=<num>[&text=...] (ordem phone/text varia)
  out = out.replace(
    /https?:\/\/api\.whatsapp\.com\/send\?([^"'<>\s]*)/gi,
    (whole, qs: string) => {
      const params = new URLSearchParams(qs.replace(/&amp;/g, "&"));
      return build(params.get("phone") ?? "", params.get("text") ?? undefined) ?? whole;
    }
  );
  // whatsapp://send?phone=<num>[&text=...]
  out = out.replace(
    /whatsapp:\/\/send\?([^"'<>\s]*)/gi,
    (whole, qs: string) => {
      const params = new URLSearchParams(qs.replace(/&amp;/g, "&"));
      return build(params.get("phone") ?? "", params.get("text") ?? undefined) ?? whole;
    }
  );
  return out;
}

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

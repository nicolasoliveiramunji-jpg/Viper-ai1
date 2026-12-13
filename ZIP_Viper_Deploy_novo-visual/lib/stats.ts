export type Sale = { client: string; amount: number; method: string; date: string };
export const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const iso = (d: Date) => d.toISOString().slice(0, 10);
// Faturamento real a partir das vendas registradas (nada inventado)
export function totals(sales: Sale[]) {
  const now = new Date(); const today = iso(now);
  const week = iso(new Date(now.getTime() - 6 * 864e5)); const month = today.slice(0, 7);
  const sum = (f: (s: Sale) => boolean) => sales.filter(f).reduce((a, s) => a + (s.amount || 0), 0);
  return { hoje: sum(s => s.date === today), semana: sum(s => s.date >= week && s.date <= today), mes: sum(s => s.date.startsWith(month)), total: sum(() => true) };
}

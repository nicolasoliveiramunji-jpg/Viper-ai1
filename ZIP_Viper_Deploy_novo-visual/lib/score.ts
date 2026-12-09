export type Lead = { id: string; name: string; niche: string; city: string; state?: string; phone?: string; whatsapp?: string; instagram?: string; rating: number; reviews: number; hasSite: boolean; hasWhatsappButton: boolean; };
export function hashStr(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
// Deterministico: mesmo lead, sempre o mesmo score. Nada de Math.random().
export function leadScore(l: Lead): { score: number; label: string; reasons: string[] } {
  let score = 35; const reasons: string[] = [];
  if (!l.hasSite) { score += 30; reasons.push("+30 Sem site identificado"); } else { score -= 5; reasons.push("-5 Já possui site"); }
  if (!l.hasWhatsappButton) { score += 15; reasons.push("+15 Sem botão de WhatsApp no site"); }
  if (l.instagram) { score += 5; reasons.push("+5 Instagram ativo"); } else { score -= 5; reasons.push("-5 Sem Instagram"); }
  if (l.rating >= 4.5) { score += 10; reasons.push("+10 Avaliação alta dos clientes"); }
  else if (l.rating < 3.5) { score -= 5; reasons.push("-5 Avaliação baixa"); }
  if (l.reviews >= 50) { score += 5; reasons.push("+5 Muitas avaliações"); }
  if (l.phone) { score += 5; reasons.push("+5 Contato verificado"); }
  score = Math.max(0, Math.min(100, score));
  const label = score >= 80 ? "Oportunidade excelente" : score >= 60 ? "Boa oportunidade" : score >= 40 ? "Oportunidade moderada" : score >= 20 ? "Lead frio" : "Baixa prioridade";
  return { score, label, reasons };
}
/** DDD da capital de cada estado (para o telefone de demonstração não parecer de outro lugar). */
export const DDD_BY_UF: Record<string, string> = { AC: "68", AL: "82", AP: "96", AM: "92", BA: "71", CE: "85", DF: "61", ES: "27", GO: "62", MA: "98", MT: "65", MS: "67", MG: "31", PA: "91", PB: "83", PR: "41", PE: "81", PI: "86", RJ: "21", RN: "84", RS: "51", RO: "69", RR: "95", SC: "48", SP: "11", SE: "79", TO: "63" };
/** Resultados de DEMONSTRAÇÃO (não são empresas reais). Para empresas reais, conecte a Google Places API. */
export function demoBusinesses(niche: string, city: string, state = "CE"): Lead[] {
  const names = ["Corte Fino","Estrela","Primavera","Central","Vip","Top","Ideal","Nobre","Real","Master"];
  const ddd = DDD_BY_UF[state] ?? "85";
  return names.slice(0, 6).map((n, i) => {
    const h = hashStr(niche + city + n);
    const num = `(${ddd}) 9${8000 + (h % 1999)}-${1000 + (h % 8999)}`;
    const lead: Lead = { id: `${niche}-${state}-${city}-${i}`, name: `${niche} ${n}`, niche, city: city || "Não informada", state, phone: num, whatsapp: num, instagram: h % 3 ? `@${niche.toLowerCase().replace(/[^a-z0-9]/g, "")}.${n.toLowerCase().replace(/\s/g, "")}` : undefined, rating: 3.5 + ((h % 15) / 10), reviews: 5 + (h % 120), hasSite: h % 3 === 0, hasWhatsappButton: h % 2 === 0 };
    return lead;
  });
}
/** Só dígitos do telefone com DDI 55 (para links tel: e wa.me). */
export const waDigits = (p?: string) => { const d = (p ?? "").replace(/\D/g, ""); return d ? (d.startsWith("55") ? d : "55" + d) : ""; };

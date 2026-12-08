export type Lead = { id: string; name: string; niche: string; city: string; phone?: string; whatsapp?: string; instagram?: string; rating: number; reviews: number; hasSite: boolean; hasWhatsappButton: boolean; };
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
export function demoBusinesses(niche: string, city: string): Lead[] {
  const names = ["Corte Fino","Estrela","Primavera","Central","Vip","Top","Ideal","Nobre","Real","Master"];
  return names.slice(0, 6).map((n, i) => {
    const h = hashStr(niche + city + n);
    const lead: Lead = { id: `${niche}-${i}`, name: `${niche} ${n}`, niche, city: city || "Não informada", phone: `(85) 9${8000 + (h % 1999)}-${1000 + (h % 8999)}`, whatsapp: `(85) 9${8000 + (h % 1999)}-${1000 + (h % 8999)}`, instagram: h % 3 ? `@${niche.toLowerCase().replace(/\s/g,"")}.${n.toLowerCase()}` : undefined, rating: 3.5 + ((h % 15) / 10), reviews: 5 + (h % 120), hasSite: h % 3 === 0, hasWhatsappButton: h % 2 === 0 };
    return lead;
  });
}

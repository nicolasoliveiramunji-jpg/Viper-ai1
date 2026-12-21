export type Lead = {
  id: string; name: string; niche: string; city: string; state?: string;
  phone?: string; whatsapp?: string; instagram?: string; website?: string;
  /** Só quando a fonte informa (OSM contact:email / Foursquare). Nunca inventado. */
  email?: string;
  /** Foto real da empresa vinda da fonte (OSM image / Foursquare photos / og:image do site ou Instagram público). Sem foto = placeholder. */
  photoUrl?: string;
  /** "profile" = foto de perfil/logo (Instagram/Facebook); "photo" = foto/capa. */
  photoKind?: "photo" | "profile";
  address?: string; source?: string; sources?: string[]; sourceUrl?: string;
  rating?: number | null; reviews?: number | null;
  /** Coordenadas reais da fonte (OSM/Foursquare/Photon/Nominatim), quando informadas. */
  lat?: number; lon?: number;
  hasSite: boolean; hasWhatsappButton?: boolean | null;
};
export function hashStr(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
/** Rótulo do score — mesmas faixas do leadScore. */
export function scoreLabel(score: number): string {
  return score >= 80 ? "Oportunidade excelente" : score >= 60 ? "Boa oportunidade" : score >= 40 ? "Oportunidade moderada" : score >= 20 ? "Lead frio" : "Baixa prioridade";
}
// Pontuação "sem inventar dados" (2026-12-09): a busca real (OpenStreetMap)
// não devolve avaliação, nº de avaliações, Instagram nem botão de WhatsApp.
// Tudo que não existe no mapa é DESCONHECIDO — nunca inventado e nunca
// penalizado: sem avaliação não é "avaliação baixa", sem Instagram não é
// "-5", e botão de WhatsApp não verificado não ganha +15. Só o que foi
// verificado entra na conta. Base 35 e faixas 80/60/40/20 não mudaram.
// Deterministico: mesmo lead, sempre o mesmo score. Nada de Math.random().
export function leadScore(l: Lead): { score: number; label: string; reasons: string[] } {
  let score = 35; const reasons: string[] = [];
  if (!l.hasSite) { score += 30; reasons.push("+30 Sem site identificado nas fontes — confirmar antes de ligar"); } else { score -= 5; reasons.push("-5 Já possui site"); }
  if (l.hasWhatsappButton === false) { score += 15; reasons.push("+15 Sem botão de WhatsApp no site"); }
  else if (l.hasWhatsappButton === undefined || l.hasWhatsappButton === null) { reasons.push("Botão de WhatsApp não verificado"); }
  if (l.instagram) { score += 5; reasons.push("+5 Instagram ativo"); }
  if (typeof l.rating === "number") {
    if (l.rating >= 4.5) { score += 10; reasons.push("+10 Avaliação alta dos clientes"); }
    else if (l.rating < 3.5) { score -= 5; reasons.push("-5 Avaliação baixa"); }
  }
  if (typeof l.reviews === "number" && l.reviews >= 50) { score += 5; reasons.push("+5 Muitas avaliações"); }
  if (l.phone) { score += 5; reasons.push("+5 Contato verificado"); }
  // O máximo teórico bruto é 105 (35 + 30 + 15 + 5 + 10 + 5 + 5): sem o
  // ajuste abaixo, base + motivos somaria 105 e o Total mostraria 100.
  const raw = score;
  score = Math.max(0, Math.min(100, score));
  if (raw > 100) reasons.push(`-${raw - 100} Limitado ao máximo de 100`);
  return { score, label: scoreLabel(score), reasons };
}
/** Só dígitos do telefone com DDI 55 (para links tel: e wa.me). */
export const waDigits = (p?: string) => { const d = (p ?? "").replace(/\D/g, ""); return d ? (d.startsWith("55") ? d : "55" + d) : ""; };

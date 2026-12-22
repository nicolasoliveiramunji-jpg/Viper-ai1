// AURORA Hunter — abordagem no WhatsApp (pedido do dono 2026-12-15).
// Painel por lead: a IA gera a mensagem perfeita pra copiar e colar
// no zap. Este módulo é compartilhado cliente/servidor: tons,
// objetivos e o modelo de reserva (fallback) usado quando a IA falha
// — a abordagem nunca fica vazia. Nenhuma afirmação inventada: só os
// dados reais do lead entram, e "sem site" vira "não encontrei um
// site" (é o que a fonte sabe, não uma certeza absoluta).

export type ApproachTone = "direto" | "amigavel" | "profissional" | "curto";
export type ApproachGoal = "primeira" | "previa" | "followup";

export const APPROACH_TONES: { id: ApproachTone; label: string; hint: string }[] = [
  { id: "profissional", label: "Universal", hint: "curta e profissional, serve para todos os nichos" },
];

export const APPROACH_GOALS: { id: ApproachGoal; label: string; hint: string }[] = [
  { id: "primeira", label: "Primeira abordagem", hint: "primeiro contato com a empresa" },
  { id: "previa", label: "Mostrar prévia", hint: "prévia pronta, com tease pra ver" },
  { id: "followup", label: "Follow-up", hint: "já chamou antes e não responderam" },
];

export interface ApproachLead {
  name: string;
  niche?: string;
  city?: string;
  state?: string;
  hasSite?: boolean;
  instagram?: string;
  rating?: number | null;
  reviews?: number | null;
  hasWhatsappButton?: boolean | null;
}

const clean = (v: unknown, max = 120) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

export function sanitizeApproachLead(raw: any): ApproachLead | null {
  const name = clean(raw?.name, 140);
  if (!name) return null;
  const rating = typeof raw?.rating === "number" && raw.rating >= 0 && raw.rating <= 5 ? raw.rating : null;
  const reviews = typeof raw?.reviews === "number" && raw.reviews >= 0 ? Math.floor(raw.reviews) : null;
  return {
    name,
    niche: clean(raw?.niche, 80) || undefined,
    city: clean(raw?.city, 80) || undefined,
    state: clean(raw?.state, 40) || undefined,
    hasSite: typeof raw?.hasSite === "boolean" ? raw.hasSite : undefined,
    instagram: clean(raw?.instagram, 80) || undefined,
    rating,
    reviews,
    hasWhatsappButton: typeof raw?.hasWhatsappButton === "boolean" ? raw.hasWhatsappButton : null,
  };
}

export const isApproachTone = (v: unknown): v is ApproachTone =>
  v === "direto" || v === "amigavel" || v === "profissional" || v === "curto";
export const isApproachGoal = (v: unknown): v is ApproachGoal =>
  v === "primeira" || v === "previa" || v === "followup";

/** Fatos reais do lead, em texto — base do prompt e do modelo. */
export function approachFacts(lead: ApproachLead): string[] {
  const facts: string[] = [`Empresa: ${lead.name}`];
  if (lead.niche) facts.push(`Nicho: ${lead.niche}`);
  const place = [lead.city, lead.state].filter(Boolean).join("/");
  if (place) facts.push(`Cidade: ${place}`);
  if (lead.hasSite === false) facts.push("Site: nenhum site foi encontrado nas fontes públicas (diga 'não encontrei um site', nunca afirme com certeza absoluta)");
  else if (lead.hasSite === true) facts.push("Site: a empresa já tem um site (a oferta é melhorar/refazer, não criar do zero)");
  if (lead.hasWhatsappButton === false) facts.push("O site atual não tem botão de WhatsApp visível");
  if (typeof lead.rating === "number") facts.push(`Avaliação pública: ${lead.rating.toFixed(1)}${typeof lead.reviews === "number" && lead.reviews > 0 ? ` com ${lead.reviews} avaliações` : ""}`);
  if (lead.instagram) facts.push(`Instagram: ${lead.instagram}`);
  return facts;
}

/**
 * Cláusula de observação específica, montada SÓ com fatos reais do
 * lead (começa em minúscula, sem ponto final, pra encaixar nos
 * modelos). Prioridade: o fato mais concreto e curioso primeiro —
 * botão de WhatsApp que não achei, avaliação boa sem site achado,
 * Instagram sem site, busca do nicho na cidade, avaliação, site
 * atual, e por último nicho/cidade. "Sem site" é sempre "não
 * encontrei", nunca certeza absoluta.
 */
function hookClause(lead: ApproachLead): string {
  const name = lead.name;
  const niche = lead.niche ? lead.niche.toLowerCase() : "";
  const city = lead.city ?? "";
  const semSite = lead.hasSite === false;
  const comSite = lead.hasSite === true;
  const rating = typeof lead.rating === "number" && lead.rating >= 4
    ? lead.rating.toFixed(1).replace(".", ",")
    : "";
  const reviews = typeof lead.reviews === "number" && lead.reviews > 0
    ? ` em ${lead.reviews} avaliações`
    : "";

  if (comSite && lead.hasWhatsappButton === false) {
    return `entrei no site da ${name} e não achei um botão de WhatsApp fácil de tocar`;
  }
  if (semSite && rating) {
    return `a ${name} tem ${rating} de avaliação${reviews}, mas não encontrei um site dela`;
  }
  if (semSite && lead.instagram) {
    return `vi o Instagram da ${name}, mas não encontrei um site dela`;
  }
  if (semSite && niche && city) {
    return `quem procura ${niche} em ${city} pode cair em outra empresa antes de chegar na ${name}`;
  }
  if (semSite) {
    return `não encontrei um site da ${name}${city ? ` em ${city}` : ""}`;
  }
  if (rating) {
    return comSite
      ? `a ${name} tem ${rating} de avaliação${reviews}, e o site pode acompanhar esse nível`
      : `a ${name} tem ${rating} de avaliação${reviews} — e fiquei curioso com uma coisa`;
  }
  if (lead.instagram) {
    return `vi o Instagram da ${name} e fiquei pensando em quem procura vocês fora dele`;
  }
  if (comSite) {
    return `passei pelo site da ${name} e vi um jeito mais direto de levar a pessoa até o WhatsApp`;
  }
  return `vi a ${name}${niche ? `, de ${niche}` : ""}${city ? `, em ${city}` : ""}, e fiquei curioso com uma coisa`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Modelo de reserva: mensagem pronta sem IA, montada só com os dados
 * reais do lead. É o que aparece na hora ao abrir o painel e o que
 * volta se a IA falhar — rotulado honestamente na tela.
 *
 * Estrutura de curiosidade (todos os tons × objetivos, 3–4 linhas
 * curtas de WhatsApp): 1) observação específica real, 2) lacuna
 * aberta — a ideia/prévia é melhor vista do que descrita, 3)
 * pergunta fácil de responder sim. Nada de preço, urgência,
 * promessa ou abertura genérica de vendedor.
 */
export function fallbackApproach(
  lead: ApproachLead,
  _tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
): string {
  // ABORDAGEM UNIVERSAL (pedido do Nicolas, 2026-12-22): uma mensagem
  // curta e profissional que serve para TODOS os nichos — sem emoji,
  // sem termo específico de nicho (nada de cardápio/agendamento/etc.),
  // sem preço e sem promessa. Só muda o nome da empresa, o nome de
  // quem envia (opcional) e o objetivo.
  const name = lead.name;
  const seller = sellerName.trim();
  const greet = seller ? `Olá, tudo bem? Sou ${seller}.` : "Olá, tudo bem?";
  const semSite = lead.hasSite !== true;
  const observation = semSite
    ? `Vi que a ${name} ainda não tem uma página de apresentação ou um site.`
    : `Vi o site da ${name} e tive uma ideia para deixar a apresentação mais profissional.`;
  if (goal === "previa") {
    return [
      greet,
      observation,
      `Montei uma prévia para vocês avaliarem, sem compromisso. Posso enviar aqui?`,
    ].join("\n");
  }
  if (goal === "followup") {
    return [
      greet,
      `Passando para retomar: ${observation.charAt(0).toLowerCase()}${observation.slice(1)}`,
      "Posso montar uma prévia sem compromisso para vocês avaliarem?",
    ].join("\n");
  }
  return [
    greet,
    observation,
    "Posso montar uma prévia sem compromisso para vocês avaliarem?",
  ].join("\n");
}

/** Prompt pra IA: gancho de curiosidade, só fatos reais, sem spam. */
export function approachPrompt(
  lead: ApproachLead,
  _tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
  _variation = 0,
): string {
  const goalText: Record<ApproachGoal, string> = {
    primeira: "primeiro contato: a prévia ainda NÃO existe, termine pedindo permissão para montar uma prévia sem compromisso",
    previa: "a prévia já foi montada: termine pedindo permissão para enviar aqui, sem compromisso",
    followup: "follow-up sem cobrança: retome em uma frase e termine pedindo permissão para montar uma prévia sem compromisso",
  };
  return [
    "Escreva UMA mensagem de WhatsApp UNIVERSAL, curta e profissional, que sirva para qualquer nicho de empresa local.",
    "Fatos reais (use só isto, não invente nada):",
    ...approachFacts(lead).map((f) => `- ${f}`),
    sellerName.trim() ? `- Nome de quem envia: ${sellerName.trim()}` : "- Sem nome de quem envia: não invente nome",
    `Objetivo: ${goalText[goal]}.`,
    "FORMATO OBRIGATÓRIO, exatamente 3 linhas:",
    sellerName.trim() ? `1) Olá, tudo bem? Sou ${sellerName.trim()}.` : "1) Olá, tudo bem?",
    lead.hasSite === true
      ? `2) Vi o site da ${lead.name} e tive uma ideia para deixar a apresentação mais profissional.`
      : `2) Vi que a ${lead.name} ainda não tem uma página de apresentação ou um site.`,
    goal === "previa"
      ? "3) Montei uma prévia para vocês avaliarem, sem compromisso. Posso enviar aqui?"
      : "3) Posso montar uma prévia sem compromisso para vocês avaliarem?",
    "PROIBIDO: emoji, gíria, termo específico de nicho (cardápio, agendamento, pedido, reserva), preço, desconto, urgência, promessa de resultado, link, hashtag, mais de 3 linhas.",
    "Responda SOMENTE com as 3 linhas da mensagem, sem aspas e sem explicação.",
  ].join("\n");
}

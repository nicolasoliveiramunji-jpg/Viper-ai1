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
  { id: "direto", label: "🎯 Direto", hint: "vai ao ponto, sem enrolar" },
  { id: "amigavel", label: "😊 Amigável", hint: "leve, como conversa" },
  { id: "profissional", label: "💼 Profissional", hint: "formal e confiável" },
  { id: "curto", label: "⚡ Curtinha", hint: "2–3 linhas, fácil de responder" },
];

export const APPROACH_GOALS: { id: ApproachGoal; label: string; hint: string }[] = [
  { id: "primeira", label: "Primeira abordagem", hint: "primeiro contato com a empresa" },
  { id: "previa", label: "Mostrar prévia", hint: "você já fez (ou vai fazer) uma prévia do site" },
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
 * Modelo de reserva: mensagem pronta sem IA, montada só com os dados
 * reais do lead. É o que aparece na hora ao abrir o painel e o que
 * volta se a IA falhar — rotulado honestamente na tela.
 */
export function fallbackApproach(
  lead: ApproachLead,
  tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
): string {
  const name = lead.name;
  const niche = lead.niche ? lead.niche.toLowerCase() : "";
  const place = [lead.city, lead.state].filter(Boolean).join("/");
  const intro = sellerName.trim() ? `Meu nome é ${sellerName.trim()}. ` : "";
  const semSite = lead.hasSite === false;
  const comSite = lead.hasSite === true;
  const ratingLine = typeof lead.rating === "number" && lead.rating >= 4
    ? ` Vi que vocês têm avaliação ${lead.rating.toFixed(1)} — parabéns pelo trabalho!`
    : "";

  if (goal === "followup") {
    if (tone === "curto") return `Oi! Passando de novo por aqui 🙂 Conseguiu ver minha mensagem sobre um site pra ${name}? Posso te mandar uma prévia sem compromisso.`;
    if (tone === "profissional") return `Olá, tudo bem? Retomando meu contato anterior: trabalho com criação de sites para empresas${place ? ` de ${place}` : ""} e gostaria de apresentar uma proposta para a ${name}, sem compromisso. Posso enviar uma prévia para vocês avaliarem?`;
    return `Oi, tudo bem? 🙂 Te chamei esses dias sobre um site pra ${name} e passei aqui de novo pra não deixar passar. Posso te mandar uma prévia pronta pra tu ver como ficaria, sem compromisso nenhum. Topa?`;
  }

  if (goal === "previa") {
    if (tone === "curto") return `Oi! Fiz uma prévia de site pra ${name} 🙂 Posso te mandar pra tu ver? Sem compromisso.`;
    if (tone === "profissional") return `Olá, tudo bem? ${intro}Preparei uma prévia de site para a ${name}${niche ? `, pensada para o ramo de ${niche}` : ""}, para vocês visualizarem como ficaria. Posso enviar o link aqui mesmo, sem compromisso?`;
    if (tone === "amigavel") return `Oi! Tudo bem? 🙂 ${intro}Eu montei uma prévia de site pra ${name} pra vocês verem como ficaria${place ? ` aqui em ${place}` : ""}. Quer que eu te mande? É sem compromisso, só pra conhecer mesmo.`;
    return `Olá! ${intro}Montei uma prévia de site para a ${name}. Posso te enviar para você ver como ficou? Sem compromisso.`;
  }

  // Primeira abordagem
  const gancho = semSite
    ? `Procurei um site da ${name} e não encontrei — quem pesquisa no Google acaba caindo no concorrente.`
    : comSite
      ? `Vi o site da ${name} e acredito que dá pra deixar ele bem mais moderno e fácil de chamar no WhatsApp.`
      : `Conheci a ${name}${place ? ` aqui de ${place}` : ""} e queria te mostrar uma ideia.`;
  if (tone === "curto") {
    return semSite
      ? `Oi! Vi que a ${name} ainda não tem site 🙂 Trabalho com isso e posso te mandar uma prévia pronta, sem compromisso. Topa ver?`
      : `Oi! Trabalho com sites pra empresas${niche ? ` de ${niche}` : ""} e queria te mostrar uma prévia pra ${name}, sem compromisso. Posso mandar?`;
  }
  if (tone === "profissional") {
    return `Olá, tudo bem? ${intro}Trabalho com criação de sites profissionais para empresas${place ? ` de ${place}` : ""}. ${gancho}${ratingLine} Posso preparar uma prévia do site da ${name} para vocês avaliarem, sem compromisso?`;
  }
  if (tone === "amigavel") {
    return `Oi! Tudo bem? 🙂 ${intro}${gancho}${ratingLine} Eu faço site pra empresa${niche ? ` de ${niche}` : ""} e posso montar uma prévia pra ${name} pra tu ver como ficaria, sem compromisso nenhum. Quer que eu mande?`;
  }
  return `Olá! ${intro}${gancho} Faço sites para empresas e posso te mandar uma prévia pronta da ${name} para você avaliar, sem compromisso. Posso enviar?`;
}

/** Prompt pra IA: só a mensagem, sem inventar nada além dos fatos. */
export function approachPrompt(
  lead: ApproachLead,
  tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
  variation = 0,
): string {
  const toneText: Record<ApproachTone, string> = {
    direto: "direto e objetivo, sem enrolação, frases curtas",
    amigavel: "amigável e leve, como conversa de WhatsApp, pode usar no máximo 1 emoji",
    profissional: "profissional e educado, sem gíria e sem emoji",
    curto: "bem curtinha: no máximo 3 linhas, fácil de responder com sim/não",
  };
  const goalText: Record<ApproachGoal, string> = {
    primeira: "primeiro contato: apresente-se, mostre o problema/oportunidade e termine pedindo permissão para enviar uma prévia do site, sem compromisso",
    previa: "você já preparou uma prévia do site da empresa e quer permissão para enviar o link aqui no WhatsApp, sem compromisso",
    followup: "follow-up educado de quem já chamou antes e não teve resposta: retome sem cobrar, relembre a prévia sem compromisso e facilite a resposta",
  };
  return [
    "Escreva UMA mensagem de WhatsApp em português brasileiro para abordar esta empresa e vender a criação de um site profissional.",
    "",
    "Fatos reais (use só o que estiver aqui; NÃO invente avaliação, clientes, resultados, preços, prazos nem promessas de ganho):",
    ...approachFacts(lead).map((f) => `- ${f}`),
    sellerName.trim() ? `- Nome de quem envia: ${sellerName.trim()} (apresente-se com esse nome)` : "- Quem envia não informou o nome: não invente um nome",
    "",
    `Tom: ${toneText[tone]}.`,
    `Objetivo: ${goalText[goal]}.`,
    variation > 0 ? "Faça uma versão diferente das anteriores: outra abertura e outras palavras." : "",
    "Regras: no máximo 5 linhas curtas; termine com uma pergunta fácil de responder; nada de spam, urgência falsa ou 'última chance'; se a empresa não tem site encontrado, diga 'não encontrei um site' em vez de afirmar que não existe.",
    "Responda SOMENTE com o texto da mensagem, sem título, sem aspas e sem explicação.",
  ].filter(Boolean).join("\n");
}

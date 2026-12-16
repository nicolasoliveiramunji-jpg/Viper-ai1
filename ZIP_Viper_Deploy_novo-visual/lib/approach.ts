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
  { id: "direto", label: "🎯 Direto", hint: "gancho direto, sem enrolar" },
  { id: "amigavel", label: "😊 Amigável", hint: "leve, como conversa" },
  { id: "profissional", label: "💼 Profissional", hint: "formal e confiável" },
  { id: "curto", label: "⚡ Curtinha", hint: "3 linhas curtas, fácil de responder" },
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
  tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
): string {
  const name = lead.name;
  const clause = hookClause(lead);
  const seller = sellerName.trim();
  const greet: Record<ApproachTone, string> = {
    direto: seller ? `Oi, sou ${seller}.` : "Oi, tudo bem?",
    amigavel: seller ? `Oi! Sou ${seller} 🙂` : "Oi! Tudo bem? 🙂",
    profissional: seller ? `Olá, tudo bem? Sou ${seller}.` : "Olá, tudo bem?",
    curto: seller ? `Oi, sou ${seller}!` : "Oi!",
  };
  const lines = (...ls: string[]) => ls.join("\n");

  if (goal === "previa") {
    // A prévia já existe (premissa do objetivo): tease sem entregar
    // o visual por texto — a curiosidade é ver, não ler a descrição.
    if (tone === "curto") return lines(
      `${greet.curto} ${cap(clause)}.`,
      "Montei uma prévia pra vocês — prefiro mostrar do que descrever.",
      "Posso mandar aqui?",
    );
    if (tone === "profissional") return lines(
      greet.profissional,
      `${cap(clause)}.`,
      `Montei uma prévia de site para a ${name}; ela é mais fácil de avaliar vendo do que por descrição.`,
      "Posso enviar aqui, sem compromisso?",
    );
    if (tone === "amigavel") return lines(
      greet.amigavel,
      `${cap(clause)}.`,
      `Acabei montando uma prévia pra vocês... e ficou bem a cara da ${name}.`,
      "Quer que eu mande aqui pra você ver?",
    );
    return lines(
      greet.direto,
      `${cap(clause)}.`,
      "Montei uma prévia pra vocês — por texto, ela perde a melhor parte.",
      "Posso mandar aqui pra você ver?",
    );
  }

  if (goal === "followup") {
    // Reabre a lacuna sem cobrar nem culpar: a ideia ficou na
    // cabeça de quem vende, e sair é fácil ("se não curtir...").
    if (tone === "curto") return lines(
      `${greet.curto} Aquela ideia pra ${name} ainda tá de pé por aqui.`,
      `${cap(clause)}.`,
      "Posso te mostrar uma prévia?",
    );
    if (tone === "profissional") return lines(
      greet.profissional,
      `Retomo o contato porque ${clause}.`,
      "Acredito que vale vocês verem uma alternativa visual para a empresa.",
      "Posso preparar uma prévia para vocês avaliarem, sem compromisso?",
    );
    if (tone === "amigavel") return lines(
      `${greet.amigavel} Passei de novo porque aquela ideia pra ${name} não saiu da minha cabeça.`,
      `Vi que ${clause}.`,
      "E a prévia que imaginei combina demais com isso.",
      "Quer dar uma olhada? Se não curtir, sem problema nenhum.",
    );
    return lines(
      `${greet.direto} Voltei porque aquela ideia pra ${name} ficou na minha cabeça.`,
      `Ainda mais depois de ver que ${clause}.`,
      "Posso montar uma prévia pra você ver, sem compromisso?",
    );
  }

  // Primeira abordagem: observação real → lacuna → sim fácil.
  // A prévia ainda NÃO existe aqui: o pedido é permissão pra montar.
  if (tone === "curto") return lines(
    `${greet.curto} ${cap(clause)}.`,
    "Tive uma ideia pra vocês — mais fácil mostrar do que explicar.",
    "Posso montar uma prévia pra você ver?",
  );
  if (tone === "profissional") return lines(
    greet.profissional,
    `${cap(clause)}.`,
    "Tive uma ideia de apresentação para a empresa, mas ela funciona melhor sendo vista do que descrita.",
    "Posso montar uma prévia para vocês avaliarem, sem compromisso?",
  );
  if (tone === "amigavel") return lines(
    greet.amigavel,
    `${cap(clause)}.`,
    "Fiquei imaginando uma página de vocês... a ideia ficou boa demais pra guardar só pra mim.",
    "Quer que eu monte uma prévia pra você ver? Sem compromisso.",
  );
  return lines(
    greet.direto,
    `${cap(clause)}.`,
    "Tive uma ideia bem visual pra vocês — por texto, perde a graça.",
    "Posso montar uma prévia pra você ver como ficaria?",
  );
}

/** Prompt pra IA: gancho de curiosidade, só fatos reais, sem spam. */
export function approachPrompt(
  lead: ApproachLead,
  tone: ApproachTone,
  goal: ApproachGoal,
  sellerName = "",
  variation = 0,
): string {
  const toneText: Record<ApproachTone, string> = {
    direto: "direto e objetivo, frases curtas, sem emoji e sem rodeio",
    amigavel: "amigável e leve, como conversa de WhatsApp, no máximo 1 emoji",
    profissional: "profissional e educado, sem gíria e sem emoji",
    curto: "bem curtinha: exatamente 3 linhas curtas, fácil de responder com sim/não",
  };
  const goalText: Record<ApproachGoal, string> = {
    primeira: "primeiro contato. A prévia ainda NÃO existe: termine pedindo permissão para MONTAR uma prévia. Nunca diga que já fez/montou/preparou a prévia",
    previa: "a prévia do site já foi montada: faça tease dela (melhor ver do que ler a descrição) e termine pedindo permissão para ENVIAR aqui no WhatsApp",
    followup: "follow-up de quem já chamou antes e não teve resposta: reabra a curiosidade sem cobrar, sem culpar e sem 'você não respondeu'; facilite a saída ('se não curtir, sem problema')",
  };
  // Ângulo de variação: gira a cada nova geração pra não repetir a
  // mesma abertura. Ângulo sem fato que o sustente cai pra observação.
  const hasRating = typeof lead.rating === "number" && lead.rating >= 4;
  const canCompetitor = lead.hasSite === false && !!lead.niche && !!lead.city;
  const angles = [
    "ÂNGULO — observação específica: abra com o fato real mais concreto do lead (avaliação, Instagram, site não encontrado, botão de WhatsApp ausente), como quem reparou de verdade, não como vendedor em massa",
    canCompetitor
      ? "ÂNGULO — curiosidade da busca: abra com a pergunta/hipótese de quem procura o nicho na cidade e pode cair em outra empresa antes (hipótese com 'pode', nunca afirme que o concorrente aparece ou vende mais)"
      : "ÂNGULO — observação específica: abra com o fato real mais concreto do lead, como quem reparou de verdade, não como vendedor em massa",
    "ÂNGULO — tease da prévia primeiro: abra pela lacuna ('tive uma ideia pra vocês que por texto perde a graça' ou equivalente com suas palavras), traga a observação real logo em seguida e feche pedindo o sim",
    hasRating
      ? "ÂNGULO — elogio da avaliação: abra elogiando a avaliação real (número exato dos fatos) e conecte com a lacuna — nota boa assim merece ser fácil de encontrar/ver"
      : "ÂNGULO — observação específica: abra com o fato real mais concreto do lead, como quem reparou de verdade, não como vendedor em massa",
  ];
  const angle = angles[Math.abs(Math.floor(variation)) % angles.length];

  return [
    "Escreva UMA mensagem de WhatsApp em português brasileiro para abordar esta empresa sobre um site profissional. A mensagem precisa gerar CURIOSIDADE: a pessoa tem que querer ver a prévia, não ler um anúncio.",
    "",
    "Fatos reais (use só o que estiver aqui; NÃO invente avaliação, seguidores, clientes, resultados, preços, prazos nem promessas):",
    ...approachFacts(lead).map((f) => `- ${f}`),
    sellerName.trim()
      ? `- Nome de quem envia: ${sellerName.trim()} (se apresente de forma integrada na primeira linha, ex. 'Oi, sou ${sellerName.trim()}', sem linha separada de apresentação formal)`
      : "- Quem envia não informou o nome: não invente um nome",
    "",
    `Tom: ${toneText[tone]}.`,
    `Objetivo: ${goalText[goal]}.`,
    angle + ".",
    variation > 0 ? "Esta é uma nova versão: abertura e palavras diferentes das anteriores, mantendo a estrutura abaixo." : "",
    "",
    "FÓRMULA DO GANCHO (nesta ordem):",
    "1) OBSERVAÇÃO ESPECÍFICA — um fato real desta empresa (nome + avaliação/Instagram/nicho/cidade/site não encontrado), dito como quem reparou nela de verdade;",
    "2) LACUNA ABERTA — uma ideia/prévia que é melhor vista do que descrita ('por texto perde a graça', 'prefiro mostrar do que explicar'); não descreva o site inteiro nem entregue tudo na mensagem;",
    "3) PERGUNTA DE SIM FÁCIL — última linha, curta, respondível com sim/não ('Posso mandar aqui?', 'Quer que eu monte uma prévia pra você ver?').",
    "",
    "FORMATO: 3 a 4 linhas curtas separadas por quebra de linha (\\n), cada linha com até ~90 caracteres, total até ~420 caracteres. Sem parágrafo corrido, sem lista, sem título, sem link, sem hashtag.",
    "PROIBIDO: aberturas genéricas de vendedor — 'Trabalho com criação de sites', 'Trabalho com sites', 'Venho apresentar', 'Gostaria de apresentar uma proposta', 'Espero que esteja bem', 'Meu nome é X e trabalho com...'. Também proibido: preço/desconto/grátis, urgência ('só hoje', 'última chance', 'imperdível'), promessa ('mais clientes', 'vai vender mais', 'primeiro no Google', garantia), prazo, exclamações repetidas, CAIXA ALTA de spam. 'Sem compromisso' no máximo uma vez.",
    "VERDADE: se nenhum site foi encontrado, diga 'não encontrei um site' (nunca 'vocês não têm site'); se a empresa já tem site, a ideia é melhorar/refazer, nunca criar do zero nem dizer que não encontrou site; avaliação só com o número exato dos fatos.",
    "Responda SOMENTE com o texto da mensagem, com as quebras de linha, sem aspas e sem explicação.",
  ].filter(Boolean).join("\n");
}

// AURORA Digital — cardápio digital com QR Code (pedido do dono 2026-12-13).
// Arquivo puro (sem servidor/navegador): tipos, modelos por nicho,
// validação, formatação de preço e o HTML público do cardápio.
// HONESTIDADE: os modelos por nicho são EXEMPLOS editáveis (preços de
// exemplo para ajustar) — nunca são apresentados como cardápio real de
// nenhum restaurante. O HTML publicado não roda JavaScript (mesma regra
// dos sites do Studio): navegação por âncoras + links wa.me.

export type MenuBadgeId = "vegetariano" | "picante" | "sem-gluten" | "novo";

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  /** Preço em reais (número). 0 = sem preço exibido ("consultar"). */
  price: number;
  photoUrl: string;
  highlight: boolean;
  /** Selos do item; valores só de MENU_BADGES ("vegetariano" etc.). */
  badges: string[];
  /** Preço antigo ("de R$X por R$Y"). 0 = nenhum; só exibe se > price. */
  compareAtPrice: number;
  /** Pedidos personalizados do item (ex.: "Sem cebola", "Extra queijo"):
   *  gerados pela IA ou escritos à mão; cada um vira link de pedido no WhatsApp. */
  options: string[];
}

export interface MenuCategory {
  id: string;
  name: string;
  items: MenuItem[];
}

export interface MenuData {
  name: string;
  tagline: string;
  whatsapp: string;
  logoUrl: string;
  /** Foto de capa do topo (Supabase Storage). "" = degradê animado. */
  coverUrl: string;
  /** Faixa de promoção (letreiro). "" = usa os destaques. */
  promoText: string;
  /** Horário de funcionamento (texto livre curto). */
  hours: string;
  /** Entrega/retirada (texto livre curto). */
  deliveryInfo: string;
  /** true = mostra "Aceita Pix" no cardápio. */
  pixNote: boolean;
  /** Endereço (texto livre curto). */
  address: string;
  /** Cor principal do cardápio (#rrggbb). */
  theme: string;
  categories: MenuCategory[];
}

export interface MenuRow {
  id: string;
  name: string;
  url: string;
  path: string;
  data: MenuData;
  createdAt: string | null;
  updatedAt: string | null;
}

export const MENU_LIMITS = {
  name: 80,
  tagline: 140,
  categoryName: 60,
  itemName: 90,
  itemDescription: 240,
  categories: 12,
  itemsTotal: 120,
  itemsPerCategory: 40,
  priceMax: 100000,
  menusPerUser: 50,
  promoText: 120,
  hours: 120,
  deliveryInfo: 160,
  address: 160,
  badgesPerItem: 4,
  optionsPerItem: 6,
  option: 40,
};

/** Selos que o construtor pode ligar/desligar em cada item. */
export const MENU_BADGES: { id: MenuBadgeId; label: string; emoji: string }[] = [
  { id: "vegetariano", label: "Vegetariano", emoji: "🌱" },
  { id: "picante", label: "Picante", emoji: "🌶️" },
  { id: "sem-gluten", label: "Sem glúten", emoji: "🌾" },
  { id: "novo", label: "Novo", emoji: "✨" },
];

const MENU_BADGE_IDS = new Set<string>(MENU_BADGES.map((b) => b.id));

export const MENU_THEMES: { id: string; label: string; color: string }[] = [
  { id: "venom", label: "Ciano Aurora", color: "#0891b2" },
  { id: "tomate", label: "Vermelho tomate", color: "#d92b2b" },
  { id: "laranja", label: "Laranja", color: "#ea7a12" },
  { id: "dourado", label: "Dourado", color: "#b8860b" },
  { id: "roxo", label: "Roxo", color: "#7c3aed" },
  { id: "azul", label: "Azul", color: "#2563eb" },
  { id: "rosa", label: "Rosa", color: "#db2777" },
  { id: "preto", label: "Preto premium", color: "#171717" },
];

let seq = 0;
export function newMenuId(prefix = "m"): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyMenu(): MenuData {
  return {
    name: "",
    tagline: "",
    whatsapp: "",
    logoUrl: "",
    coverUrl: "",
    promoText: "",
    hours: "",
    deliveryInfo: "",
    pixNote: false,
    address: "",
    theme: MENU_THEMES[1].color,
    categories: [
      {
        id: newMenuId("cat"),
        name: "Mais pedidos",
        items: [{ id: newMenuId("item"), name: "", description: "", price: 0, photoUrl: "", highlight: false, badges: [], compareAtPrice: 0, options: [] }],
      },
    ],
  };
}

/** "1.000,00" / "49,90" / "R$ 25" / "25.50" → número. NaN se inválido. */
export function parsePriceBRL(raw: string): number {
  let s = (raw ?? "").trim().replace(/R\$\s*/i, "").replace(/\s+/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Só dígitos; 10/11 dígitos ganham o 55 do Brasil. "" se inválido. */
export function normalizeWhatsapp(raw: string): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length >= 12 && digits.length <= 15) return digits;
  return "";
}

function isSafePhotoUrl(url: string): boolean {
  // O CSP da página publicada só libera imagens do Supabase Storage.
  return /^https:\/\/[a-z0-9-]+\.supabase\.co\//i.test(url);
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/**
 * Valida e limpa o cardápio vindo do cliente. Devolve { menu } ou
 * { error } em PT-BR. Fotos fora do Storage são descartadas (não
 * quebram a publicação); itens sem nome são removidos.
 */
export function sanitizeMenu(raw: any): { menu: MenuData } | { error: string } {
  const name = cleanText(raw?.name, MENU_LIMITS.name);
  if (!name) return { error: "Informe o nome do restaurante/lanchonete." };
  const whatsapp = normalizeWhatsapp(typeof raw?.whatsapp === "string" ? raw.whatsapp : "");
  if (!whatsapp) return { error: "Informe um WhatsApp válido com DDD (ex.: 85 99999-9999) para receber os pedidos." };
  const themeRaw = typeof raw?.theme === "string" ? raw.theme.trim() : "";
  const theme = /^#[0-9a-fA-F]{6}$/.test(themeRaw) ? themeRaw.toLowerCase() : MENU_THEMES[1].color;
  const logoUrl = typeof raw?.logoUrl === "string" && isSafePhotoUrl(raw.logoUrl.trim()) ? raw.logoUrl.trim() : "";
  // Dados antigos salvos podem não ter os campos novos: tudo cai no padrão.
  const coverUrl = typeof raw?.coverUrl === "string" && isSafePhotoUrl(raw.coverUrl.trim()) ? raw.coverUrl.trim() : "";

  const rawCats = Array.isArray(raw?.categories) ? raw.categories : [];
  if (rawCats.length === 0) return { error: "Adicione pelo menos uma categoria com itens." };
  if (rawCats.length > MENU_LIMITS.categories) {
    return { error: `Limite de ${MENU_LIMITS.categories} categorias por cardápio.` };
  }
  const categories: MenuCategory[] = [];
  let totalItems = 0;
  for (const rc of rawCats) {
    const catName = cleanText(rc?.name, MENU_LIMITS.categoryName) || "Categoria";
    const rawItems = Array.isArray(rc?.items) ? rc.items : [];
    const items: MenuItem[] = [];
    for (const ri of rawItems.slice(0, MENU_LIMITS.itemsPerCategory)) {
      const itemName = cleanText(ri?.name, MENU_LIMITS.itemName);
      if (!itemName) continue;
      const priceNum = typeof ri?.price === "number" ? ri.price : parsePriceBRL(String(ri?.price ?? ""));
      const price = Number.isFinite(priceNum) && priceNum > 0 ? Math.min(priceNum, MENU_LIMITS.priceMax) : 0;
      const roundedPrice = Math.round(price * 100) / 100;
      const compareNum = typeof ri?.compareAtPrice === "number" ? ri.compareAtPrice : parsePriceBRL(String(ri?.compareAtPrice ?? ""));
      const compareAt = Number.isFinite(compareNum) && compareNum > 0 ? Math.round(Math.min(compareNum, MENU_LIMITS.priceMax) * 100) / 100 : 0;
      const badges: string[] = Array.isArray(ri?.badges)
        ? Array.from(new Set<string>(ri.badges.filter((b: unknown): b is string => typeof b === "string" && MENU_BADGE_IDS.has(b)))).slice(0, MENU_LIMITS.badgesPerItem)
        : [];
      const options: string[] = Array.isArray(ri?.options)
        ? Array.from(new Set<string>(ri.options.map((o: unknown) => cleanText(o, MENU_LIMITS.option)).filter(Boolean))).slice(0, MENU_LIMITS.optionsPerItem)
        : [];
      items.push({
        id: cleanText(ri?.id, 60) || newMenuId("item"),
        name: itemName,
        description: cleanText(ri?.description, MENU_LIMITS.itemDescription),
        price: roundedPrice,
        photoUrl: typeof ri?.photoUrl === "string" && isSafePhotoUrl(ri.photoUrl.trim()) ? ri.photoUrl.trim() : "",
        highlight: ri?.highlight === true,
        badges,
        // "De/por" só faz sentido com preço antigo maior que o atual.
        compareAtPrice: compareAt > roundedPrice ? compareAt : 0,
        options,
      });
      totalItems += 1;
    }
    if (items.length > 0) {
      categories.push({ id: cleanText(rc?.id, 60) || newMenuId("cat"), name: catName, items });
    }
  }
  if (categories.length === 0 || totalItems === 0) {
    return { error: "Adicione pelo menos um item com nome no cardápio." };
  }
  if (totalItems > MENU_LIMITS.itemsTotal) {
    return { error: `Limite de ${MENU_LIMITS.itemsTotal} itens por cardápio.` };
  }
  return {
    menu: {
      name,
      tagline: cleanText(raw?.tagline, MENU_LIMITS.tagline),
      whatsapp,
      logoUrl,
      coverUrl,
      promoText: cleanText(raw?.promoText, MENU_LIMITS.promoText),
      hours: cleanText(raw?.hours, MENU_LIMITS.hours),
      deliveryInfo: cleanText(raw?.deliveryInfo, MENU_LIMITS.deliveryInfo),
      pixNote: raw?.pixNote === true,
      address: cleanText(raw?.address, MENU_LIMITS.address),
      theme,
      categories,
    },
  };
}

/* ---- Modelos de exemplo por nicho (preços de EXEMPLO, ajustar) ---- */

// [nome, descrição, preço, destaque?, selos?, preço antigo?] — tudo EXEMPLO editável.
type TemplateItem = [string, string, number, boolean?, string[]?, number?];
type TemplateCat = [string, TemplateItem[]];

export const MENU_TEMPLATES: { id: string; label: string; theme: string; tagline: string; categories: TemplateCat[] }[] = [
  {
    id: "pizzaria",
    label: "Pizzaria",
    theme: "#d92b2b",
    tagline: "Pizza artesanal saindo do forno",
    categories: [
      ["Pizzas salgadas", [
        ["Pizza Margherita", "Molho de tomate, mussarela, manjericão fresco e azeite", 44.9, true, ["vegetariano"], 54.9],
        ["Pizza Calabresa", "Calabresa fatiada, cebola, mussarela e orégano", 49.9],
        ["Pizza Frango com Catupiry", "Frango desfiado, catupiry cremoso e mussarela", 54.9],
        ["Pizza Portuguesa", "Presunto, ovo, cebola, ervilha, mussarela e azeitona", 52.9],
      ]],
      ["Pizzas doces", [
        ["Pizza Chocolate com Morango", "Chocolate ao leite e morangos frescos", 42.9],
        ["Pizza Banana com Canela", "Banana, açúcar, canela e mussarela", 39.9, false, ["vegetariano"]],
      ]],
      ["Bebidas", [
        ["Refrigerante 2L", "Coca-Cola, Guaraná ou Fanta", 14.9],
        ["Suco natural 500ml", "Laranja, maracujá ou abacaxi", 12.9],
      ]],
    ],
  },
  {
    id: "lanchonete",
    label: "Lanchonete / Hambúrguer",
    theme: "#ea7a12",
    tagline: "Lanche caprichado, preço justo",
    categories: [
      ["Lanches", [
        ["X-Burger", "Hambúrguer 120g, queijo, alface, tomate e maionese da casa", 22.9, true],
        ["X-Bacon", "Hambúrguer 120g, bacon crocante, queijo e barbecue", 27.9, false, ["novo"], 32.9],
        ["X-Tudo", "Hambúrguer, ovo, bacon, presunto, queijo e salada", 32.9],
        ["Hot Dog Completo", "Salsicha, purê, milho, batata palha e molhos", 16.9],
      ]],
      ["Porções", [
        ["Batata frita média", "Crocante, com cheddar e bacon", 24.9, false, ["picante"]],
        ["Anéis de cebola", "Porção com molho especial", 19.9],
      ]],
      ["Bebidas", [
        ["Refrigerante lata", "350ml gelado", 6.9],
        ["Milk-shake", "Chocolate, morango ou ovomaltine 400ml", 18.9],
      ]],
    ],
  },
  {
    id: "acai",
    label: "Açaí / Sorveteria",
    theme: "#7c3aed",
    tagline: "Açaí cremoso do seu jeito",
    categories: [
      ["Açaí", [
        ["Açaí 300ml", "Com leite ninho, leite condensado e granola", 18.9, true],
        ["Açaí 500ml", "Com banana, morango, leite ninho e paçoca", 26.9, false, ["vegetariano"], 31.9],
        ["Açaí 700ml", "Monte com até 5 acompanhamentos", 34.9],
      ]],
      ["Sorvetes", [
        ["Casquinha", "Baunilha, chocolate ou mista", 7.9],
        ["Pote 500ml", "Vários sabores para levar", 24.9],
      ]],
      ["Adicionais", [
        ["Nutella", "Colher generosa", 6.9],
        ["Morango fresco", "Porção de morangos", 5.9],
      ]],
    ],
  },
  {
    id: "restaurante",
    label: "Restaurante / Marmita",
    theme: "#0891b2",
    tagline: "Comida caseira todo dia",
    categories: [
      ["Pratos do dia", [
        ["Frango grelhado", "Arroz, feijão, salada e farofa", 24.9, true],
        ["Bife acebolado", "Arroz, feijão, fritas e vinagrete", 29.9],
        ["Peixe frito", "Arroz, pirão, salada e limão", 34.9, false, ["novo"]],
      ]],
      ["Marmitas", [
        ["Marmita média", "Monte com 1 proteína e 3 acompanhamentos", 19.9],
        ["Marmita grande", "Monte com 2 proteínas e 4 acompanhamentos", 26.9],
      ]],
      ["Bebidas", [
        ["Suco do dia", "500ml natural", 9.9],
        ["Refrigerante lata", "350ml gelado", 6.9],
      ]],
    ],
  },
  {
    id: "cafeteria",
    label: "Cafeteria / Padaria",
    theme: "#b8860b",
    tagline: "Café fresquinho e quitutes",
    categories: [
      ["Cafés", [
        ["Espresso", "Intenso e encorpado", 7.9],
        ["Cappuccino", "Com leite vaporizado e canela", 13.9, true],
        ["Café gelado", "Com leite e calda de caramelo", 15.9],
      ]],
      ["Quitutes", [
        ["Pão de queijo (6 un.)", "Saindo do forno", 12.9, false, ["vegetariano"]],
        ["Bolo do dia (fatia)", "Pergunte o sabor de hoje", 11.9],
        ["Croissant recheado", "Presunto e queijo ou chocolate", 14.9],
      ]],
    ],
  },
  {
    id: "sushi",
    label: "Japonês / Sushi",
    theme: "#171717",
    tagline: "Peixe fresco todos os dias",
    categories: [
      ["Combinados", [
        ["Combinado 20 peças", "Sushis e sashimis variados do chef", 59.9, true],
        ["Combinado 40 peças", "Para compartilhar", 109.9],
      ]],
      ["Temakis", [
        ["Temaki Salmão", "Salmão, cream cheese e cebolinha", 29.9],
        ["Temaki Atum", "Atum fresco e maionese apimentada", 31.9, false, ["picante"], 36.9],
      ]],
      ["Quentes", [
        ["Yakisoba de frango", "Macarrão, legumes e molho especial", 34.9],
        ["Guioza (6 un.)", "Suíno, grelhado na chapa", 24.9],
      ]],
    ],
  },
  {
    // EXEMPLO editável (preços/selos de exemplo, ajustar antes de publicar).
    id: "churrascaria",
    label: "Churrascaria / Espetinho",
    theme: "#991b1b",
    tagline: "Espetinho na brasa, do seu jeito",
    categories: [
      ["Espetinhos", [
        ["Espetinho de picanha", "Na brasa, com farofa e vinagrete", 18.9, true, ["novo"], 22.9],
        ["Espetinho de fraldinha", "Macia, com molho de alho da casa", 16.9],
        ["Espetinho de queijo coalho", "Dourado na brasa com melado", 12.9, false, ["vegetariano"]],
        ["Espetinho de coração", "Temperado, com farofa crocante", 13.9],
      ]],
      ["Porções", [
        ["Batata rústica", "Com alecrim e maionese defumada", 24.9],
        ["Mandioca frita", "Crocante por fora, macia por dentro", 21.9, false, ["vegetariano"]],
      ]],
      ["Bebidas", [
        ["Refrigerante lata", "350ml bem gelado", 6.9],
        ["Suco natural 500ml", "Laranja, limão ou maracujá", 11.9],
      ]],
    ],
  },
  {
    // EXEMPLO editável (preços/selos de exemplo, ajustar antes de publicar).
    id: "doceria",
    label: "Doceria / Confeitaria",
    theme: "#db2777",
    tagline: "Doces feitos com carinho todo dia",
    categories: [
      ["Bolos e tortas", [
        ["Bolo de chocolate (fatia)", "Massa fofinha com cobertura cremosa", 14.9, true, ["novo"], 17.9],
        ["Torta de limão (fatia)", "Base crocante e merengue dourado", 15.9],
        ["Bolo de cenoura (fatia)", "Com cobertura de chocolate", 12.9, false, ["vegetariano"]],
      ]],
      ["Docinhos", [
        ["Brigadeiro gourmet (un.)", "Chocolate nobre e granulado belga", 5.9],
        ["Brownie com nozes", "Casquinha crocante, centro cremoso", 11.9, false, ["novo"]],
        ["Beijinho (un.)", "Coco fresco e cravo", 4.9, false, ["vegetariano"]],
      ]],
      ["Bebidas", [
        ["Café espresso", "Para acompanhar o doce", 7.9],
        ["Chocolate quente", "Cremoso, com chantilly", 16.9],
      ]],
    ],
  },
  {
    // EXEMPLO editável (preços/selos de exemplo, ajustar antes de publicar).
    id: "bar",
    label: "Bar / Petiscos",
    theme: "#b45309",
    tagline: "Petisco bom pra compartilhar",
    categories: [
      ["Petiscos", [
        ["Bolinho de carne (8 un.)", "Crocante, com molho picante da casa", 26.9, true, ["picante"], 31.9],
        ["Dadinho de tapioca", "Com geleia de pimenta", 23.9, false, ["vegetariano", "picante"]],
        ["Isca de frango empanada", "Com maionese de ervas", 29.9],
        ["Torresmo crocante", "Com limão e farofa", 27.9, false, ["novo"]],
      ]],
      ["Porções", [
        ["Batata frita com cheddar", "Porção generosa pra mesa", 28.9],
        ["Mandioca com carne seca", "Clássico que nunca falha", 34.9],
      ]],
      ["Bebidas", [
        ["Refrigerante lata", "350ml gelado", 6.9],
        ["Suco natural 500ml", "Laranja, abacaxi com hortelã ou limão", 12.9],
      ]],
    ],
  },
  {
    // EXEMPLO editável (preços/selos de exemplo, ajustar antes de publicar;
    // selo "sem glúten" de exemplo — confirmar a receita antes de publicar).
    id: "saudavel",
    label: "Saudável / Fit",
    theme: "#16a34a",
    tagline: "Comida leve, sabor de verdade",
    categories: [
      ["Bowls e pratos", [
        ["Bowl de frango grelhado", "Arroz integral, legumes e molho de iogurte", 32.9, true, ["sem-gluten"], 38.9],
        ["Salada de quinoa", "Quinoa, grão-de-bico, tomate e folhas", 28.9, false, ["vegetariano", "sem-gluten"]],
        ["Wrap de atum", "Tortilha integral, atum e salada crocante", 24.9, false, ["novo"]],
      ]],
      ["Sucos e vitaminas", [
        ["Suco verde detox", "Couve, maçã, gengibre e limão", 14.9, false, ["vegetariano", "sem-gluten"]],
        ["Vitamina de banana", "Com aveia e canela", 13.9, false, ["vegetariano"]],
      ]],
      ["Sobremesas leves", [
        ["Mousse de maracujá fit", "Sem açúcar refinado", 12.9, false, ["novo"]],
      ]],
    ],
  },
];

export function menuFromTemplate(templateId: string): MenuData | null {
  const t = MENU_TEMPLATES.find((x) => x.id === templateId);
  if (!t) return null;
  return {
    name: "",
    tagline: t.tagline,
    whatsapp: "",
    logoUrl: "",
    coverUrl: "",
    promoText: "",
    hours: "",
    deliveryInfo: "",
    pixNote: false,
    address: "",
    theme: t.theme,
    categories: t.categories.map(([catName, items]) => ({
      id: newMenuId("cat"),
      name: catName,
      items: items.map(([name, description, price, highlight, badges, compareAtPrice]) => ({
        id: newMenuId("item"),
        name,
        description,
        price,
        photoUrl: "",
        highlight: highlight === true,
        badges: (badges ?? []).filter((b) => MENU_BADGE_IDS.has(b)),
        compareAtPrice: typeof compareAtPrice === "number" && compareAtPrice > price ? compareAtPrice : 0,
        options: [],
      })),
    })),
  };
}

/* ---- HTML público do cardápio (sem JavaScript) ---- */

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, v));
  const r = clamp((n >> 16) + amt);
  const g = clamp(((n >> 8) & 0xff) + amt);
  const b = clamp((n & 0xff) + amt);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

export function buildMenuHtml(menu: MenuData): string {
  // Cardápio enxuto (pedido do dono 2026-12-22): só nome, itens,
  // pedido personalizado e WhatsApp. Sem letreiro, filtro, combo ou
  // bloco de informações — muita informação espantava o cliente.
  const wa = (menu.whatsapp ?? "").replace(/\D/g, "");
  const theme = /^#[0-9a-fA-F]{6}$/.test(menu.theme ?? "") ? menu.theme : MENU_THEMES[1].color;
  const dark = shade(theme, -45);
  const categories = menu.categories ?? [];
  const orderLink = (text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

  const nav = categories.map((c, i) => `<a href="#cat-${i}">${esc(c.name)}</a>`).join("");
  const sections = categories.map((c, i) => {
    const cards = c.items.map((item) => {
      const price = item.price > 0 ? formatBRL(item.price) : "Consultar";
      const base = `Olá, ${menu.name}! Quero pedir: 1x ${item.name}${item.price > 0 ? ` (${formatBRL(item.price)})` : ""}`;
      const options = (item.options ?? []).filter(Boolean).slice(0, 6);
      const optionChips = options.map((o) =>
        `<a class="opt" href="${orderLink(`${base}\nPersonalizado: ${o}`)}" target="_blank" rel="noopener">${esc(o)}</a>`).join("");
      const photo = item.photoUrl
        ? `<img class="photo" src="${esc(item.photoUrl)}" alt="${esc(item.name)}" loading="lazy">`
        : "";
      return `<article class="item">
  ${photo}
  <div class="info">
    <div class="row"><h3>${esc(item.name)}</h3><span class="price">${esc(price)}</span></div>
    ${item.description ? `<p>${esc(item.description)}</p>` : ""}
    ${optionChips ? `<div class="opts"><span>Personalize:</span>${optionChips}</div>` : ""}
    <a class="order" href="${orderLink(base)}" target="_blank" rel="noopener">Pedir no WhatsApp</a>
  </div>
</article>`;
    }).join("\n");
    return `<section class="cat" id="cat-${i}"><h2>${esc(c.name)}</h2><div class="grid">${cards}</div></section>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(menu.name)} — Cardápio</title>
<meta name="description" content="${esc(menu.tagline || `Cardápio digital de ${menu.name}`)}">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#faf6ef;color:#1c1917;padding-bottom:96px}
header{position:relative;overflow:hidden;color:#fff;text-align:center;padding:44px 20px 36px;background:linear-gradient(150deg,${dark},${theme})}
header .cover{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
header .veil{position:absolute;inset:0;background:rgba(0,0,0,.45)}
.hero-in{position:relative;z-index:2;max-width:720px;margin:0 auto}
header img.logo{width:84px;height:84px;object-fit:cover;border-radius:24px;border:3px solid rgba(255,255,255,.7);margin-bottom:12px;background:#fff}
header h1{font-size:clamp(30px,8vw,48px);line-height:1.05;letter-spacing:-.02em}
header .tag{margin-top:10px;font-size:16px;opacity:.95}
nav{position:sticky;top:0;z-index:20;display:flex;gap:8px;overflow-x:auto;padding:12px 16px;background:rgba(250,246,239,.94);backdrop-filter:blur(8px);border-bottom:1px solid #e7ded2;scrollbar-width:none}
nav::-webkit-scrollbar{display:none}
nav a{flex:0 0 auto;text-decoration:none;color:${dark};border:1.5px solid ${theme};padding:8px 16px;border-radius:999px;font-weight:700;font-size:14px;background:#fff}
main{max-width:900px;margin:0 auto;padding:4px 16px 20px}
section.cat{scroll-margin-top:76px;padding-top:26px}
section.cat h2{font-size:23px;margin-bottom:14px}
.grid{display:grid;gap:14px}
@media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
.item{background:#fff;border:1.5px solid #ece3d5;border-radius:20px;overflow:hidden;display:flex;flex-direction:column}
.item .photo{width:100%;height:170px;object-fit:cover;display:block}
.info{padding:15px;display:flex;flex-direction:column;gap:8px;flex:1}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.item h3{font-size:17px;line-height:1.25}
.price{font-size:18px;font-weight:900;color:${dark};white-space:nowrap}
.item p{font-size:14px;line-height:1.5;color:#6b6259}
.opts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.opts span{font-size:12px;font-weight:800;color:#78716c;text-transform:uppercase;letter-spacing:.05em}
.opt{text-decoration:none;font-size:13px;font-weight:700;color:${dark};border:1.5px dashed ${theme};padding:7px 12px;border-radius:999px;background:#fff}
.order{margin-top:auto;text-align:center;text-decoration:none;background:#22c55e;color:#fff;font-weight:800;font-size:15px;padding:13px;border-radius:14px}
.orderbox{margin-top:32px;background:#fff;border:1.5px solid #ece3d5;border-radius:22px;padding:22px}
.orderbox h2{font-size:21px}
.orderbox .hint{margin:8px 0 14px;font-size:14.5px;line-height:1.55;color:#6b6259}
.orderbox textarea{width:100%;min-height:150px;resize:vertical;border:2px solid #e7ded2;border-radius:14px;padding:13px 15px;font:inherit;font-size:15.5px;line-height:1.6;background:#fffdf8;color:#1c1917}
.orderbox textarea:focus{outline:none;border-color:#22c55e}
.orderbox button{margin-top:12px;width:100%;border:0;cursor:pointer;background:#22c55e;color:#fff;font:inherit;font-weight:900;font-size:16px;padding:16px;border-radius:14px}
footer{text-align:center;color:#8a7f72;font-size:13px;padding:30px 20px 8px;line-height:1.7}
.float{position:fixed;left:16px;right:16px;bottom:16px;z-index:30;text-align:center;text-decoration:none;background:#22c55e;color:#fff;font-weight:900;font-size:16px;padding:16px;border-radius:16px;box-shadow:0 16px 32px -12px rgba(34,197,94,.9)}
@media(min-width:640px){.float{left:auto;padding:16px 30px}}
@media print{nav,.float,.order,.opts,.orderbox{display:none!important}body{padding-bottom:0;background:#fff}header{background:#fff;color:#000}}
</style>
</head>
<body>
<header>
${menu.coverUrl ? `<img class="cover" src="${esc(menu.coverUrl)}" alt="" aria-hidden="true"><div class="veil"></div>` : ""}
<div class="hero-in">
${menu.logoUrl ? `<img class="logo" src="${esc(menu.logoUrl)}" alt="${esc(menu.name)}">` : ""}
<h1>${esc(menu.name)}</h1>
${menu.tagline ? `<p class="tag">${esc(menu.tagline)}</p>` : ""}
</div>
</header>
${categories.length > 1 ? `<nav aria-label="Categorias">${nav}</nav>` : ""}
<main>
${sections}
<section class="orderbox" id="pedido">
<h2>Monte seu pedido personalizado</h2>
<p class="hint">Escreva do seu jeito — item, quantidade, como você quer, entrega ou retirada. Ao enviar, chega prontinho no nosso WhatsApp.</p>
<form method="get" action="https://wa.me/${wa}" target="_blank">
<textarea name="text" rows="6" aria-label="Seu pedido personalizado">Olá, ${esc(menu.name)}! Meu pedido:
- 
Nome: 
Entrega ou retirada: 
Observação: </textarea>
<button type="submit">Enviar pedido no WhatsApp</button>
</form>
</section>
</main>
<footer>${esc(menu.name)}<br>Cardápio digital — confirme itens e valor no WhatsApp.</footer>
<a class="float" href="${orderLink(`Olá, ${menu.name}! Vim pelo cardápio digital e quero fazer um pedido.`)}" target="_blank" rel="noopener">Pedir pelo WhatsApp</a>
</body>
</html>`;
}

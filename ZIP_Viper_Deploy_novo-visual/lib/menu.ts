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
        items: [{ id: newMenuId("item"), name: "", description: "", price: 0, photoUrl: "", highlight: false, badges: [], compareAtPrice: 0 }],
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
  // Tolera dados antigos salvos sem os campos novos (padrões vazios).
  const wa = (menu.whatsapp ?? "").replace(/\D/g, "");
  const theme = /^#[0-9a-fA-F]{6}$/.test(menu.theme ?? "") ? menu.theme : MENU_THEMES[1].color;
  const coverUrl = menu.coverUrl ?? "";
  const promoText = (menu.promoText ?? "").trim();
  const hours = (menu.hours ?? "").trim();
  const deliveryInfo = (menu.deliveryInfo ?? "").trim();
  const address = (menu.address ?? "").trim();
  const pixNote = menu.pixNote === true;
  const categories = menu.categories ?? [];
  const orderLink = (text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  const dark = shade(theme, -45);
  const light = shade(theme, 34);
  const badgeMeta = new Map(MENU_BADGES.map((b) => [b.id as string, b]));
  const itemBadges = (item: MenuItem) => (item.badges ?? []).filter((b) => badgeMeta.has(b));
  const allItems = categories.flatMap((c) => c.items);
  const highlights = allItems.filter((i) => i.highlight);

  /* Filtro CSS-only: radios + :has(). Só mostra filtro que existe. */
  const filters: { id: string; label: string }[] = [{ id: "all", label: "🍽️ Todos" }];
  if (highlights.length > 0) filters.push({ id: "destaques", label: "★ Destaques" });
  for (const b of MENU_BADGES) {
    if (b.id === "novo") continue;
    if (allItems.some((i) => itemBadges(i).includes(b.id))) filters.push({ id: b.id, label: `${b.emoji} ${b.label}` });
  }
  const filterInputs = filters
    .map((f, i) => `<input class="fradio" type="radio" name="menu-filter" id="f-${f.id}"${i === 0 ? " checked" : ""}>`)
    .join("");
  const filterLabels = filters.map((f) => `<label for="f-${f.id}">${esc(f.label)}</label>`).join("");
  const filterNotes = filters
    .filter((f) => f.id !== "all")
    .map((f) => `<p class="fnote fnote-${f.id}">Mostrando só: ${esc(f.label.replace(/^\S+\s/, ""))} — toque em “Todos” para ver o cardápio inteiro.</p>`)
    .join("");
  const filterCss = filters
    .map((f) => {
      const active = `.page:has(#f-${f.id}:checked) .filters label[for="f-${f.id}"]{background:${theme};color:#fff;border-color:${theme};box-shadow:0 10px 22px -10px ${theme}}` +
        `.page:has(#f-${f.id}:focus-visible) .filters label[for="f-${f.id}"]{outline:3px solid ${light};outline-offset:2px}`;
      if (f.id === "all") return active;
      return active +
        `.page:has(#f-${f.id}:checked) .item:not(.has-${f.id}){display:none}` +
        `.page:has(#f-${f.id}:checked) section.cat:not(.sec-has-${f.id}){display:none}` +
        `.page:has(#f-${f.id}:checked) .combo{display:none}` +
        `.page:has(#f-${f.id}:checked) .fnote-${f.id}{display:block}`;
    })
    .join("\n");

  const nav = categories.map((c, i) => `<a href="#cat-${i}">${esc(c.name)}</a>`).join("");

  const sections = categories
    .map((c, i) => {
      const secClasses = [
        c.items.some((it) => it.highlight) ? "sec-has-destaques" : "",
        ...MENU_BADGES.filter((b) => b.id !== "novo" && c.items.some((it) => itemBadges(it).includes(b.id))).map((b) => `sec-has-${b.id}`),
      ].filter(Boolean).join(" ");
      const cards = c.items
        .map((item, j) => {
          const badges = itemBadges(item);
          const classes = [
            "item",
            item.highlight ? "is-highlight has-destaques" : "",
            ...badges.map((b) => `has-${b}`),
          ].filter(Boolean).join(" ");
          const price = item.price > 0 ? formatBRL(item.price) : "Consultar";
          const compareAt = item.compareAtPrice ?? 0;
          const onSale = item.price > 0 && compareAt > item.price;
          const off = onSale ? Math.round((1 - item.price / compareAt) * 100) : 0;
          const priceHtml = onSale
            ? `<span class="was">de ${esc(formatBRL(compareAt))}</span><span class="price">por ${esc(price)}</span><span class="off">-${off}%</span>`
            : `<span class="price">${esc(price)}</span>`;
          const msg = (qty: number) =>
            `Olá, ${menu.name}! Quero pedir: ${qty}x ${item.name}${item.price > 0 ? ` (${formatBRL(item.price * qty)})` : ""}`;
          const badgeChips = [
            item.highlight ? `<span class="chip chip-star">★ Destaque</span>` : "",
            ...badges.map((b) => {
              const meta = badgeMeta.get(b)!;
              return `<span class="chip chip-${b}">${meta.emoji} ${esc(meta.label)}</span>`;
            }),
          ].filter(Boolean).join("");
          const photo = item.photoUrl
            ? `<div class="phwrap"><img class="photo" src="${esc(item.photoUrl)}" alt="${esc(item.name)}" loading="lazy"></div>`
            : `<div class="phwrap ph-empty" aria-hidden="true"><span>${esc((item.name.trim()[0] ?? "🍽").toUpperCase())}</span></div>`;
          return `<article class="${classes}" style="--d:${(j % 6) * 70}ms">
  ${photo}
  <div class="info">
    <h3>${esc(item.name)}</h3>
    ${badgeChips ? `<div class="chips">${badgeChips}</div>` : ""}
    ${item.description ? `<p>${esc(item.description)}</p>` : ""}
    <div class="buy">
      <div class="prices">${priceHtml}</div>
      <div class="actions">
        <a class="order" href="${orderLink(msg(1))}" target="_blank" rel="noopener">Pedir</a>
        <a class="qty" href="${orderLink(msg(2))}" target="_blank" rel="noopener" aria-label="Pedir 2x ${esc(item.name)}">2x</a>
        <a class="qty" href="${orderLink(msg(3))}" target="_blank" rel="noopener" aria-label="Pedir 3x ${esc(item.name)}">3x</a>
      </div>
    </div>
  </div>
</article>`;
        })
        .join("\n");
      return `<section class="cat ${secClasses}" id="cat-${i}"><h2>${esc(c.name)}<span class="count">${c.items.length} ${c.items.length === 1 ? "item" : "itens"}</span></h2><div class="grid">${cards}</div></section>`;
    })
    .join("\n");

  /* Combo da casa: sugestão honesta a partir dos destaques. */
  let combo = "";
  if (highlights.length >= 2) {
    const picks = highlights.slice(0, 6);
    const priced = picks.filter((i) => i.price > 0);
    const sum = priced.reduce((acc, i) => acc + i.price, 0);
    const lines = picks.map((i) => `- ${i.name}${i.price > 0 ? ` (${formatBRL(i.price)})` : " (consultar preço)"}`);
    const comboMsg = `Olá, ${menu.name}! Quero o Combo da casa (sugestão do cardápio):\n${lines.join("\n")}${sum > 0 ? `\nTotal dos itens com preço: ${formatBRL(sum)}` : ""}\nPode confirmar pra mim?`;
    combo = `<aside class="combo">
  <div class="combo-tag">🔥 Combo da casa</div>
  <h2>Os queridinhos juntos</h2>
  <ul>${picks.map((i) => `<li><span>${esc(i.name)}</span><b>${i.price > 0 ? esc(formatBRL(i.price)) : "consultar"}</b></li>`).join("")}</ul>
  ${sum > 0 ? `<p class="combo-total">Somando os itens com preço: <b>${esc(formatBRL(sum))}</b></p>` : ""}
  <p class="combo-note">É uma sugestão do cardápio — confirme itens e valor no WhatsApp antes de fechar.</p>
  <a class="combo-btn" href="${orderLink(comboMsg)}" target="_blank" rel="noopener">Pedir o combo no WhatsApp</a>
</aside>`;
  }

  /* Letreiro (marquee) em duas direções, CSS puro. */
  const marqueeRow = (parts: string[], cls: string) => {
    const seq = parts.filter(Boolean);
    const safe = seq.length > 0 ? seq : [menu.name];
    const group = `<span class="mq-group">${Array(3).fill(safe.map((p) => `<span>${esc(p)}</span><i>✦</i>`).join("")).join("")}</span>`;
    return `<div class="mq ${cls}" aria-hidden="true"><div class="mq-track">${group}${group}</div></div>`;
  };
  const marquee =
    marqueeRow(promoText ? [promoText] : highlights.map((i) => `★ ${i.name}`), "mq-a") +
    marqueeRow([...categories.map((c) => c.name), ...(promoText ? highlights.map((i) => `★ ${i.name}`) : [menu.tagline || "Peça pelo WhatsApp"])], "mq-b");

  const heroChips = [
    hours ? `<span class="hchip">🕐 ${esc(hours)}</span>` : "",
    address ? `<span class="hchip">📍 ${esc(address)}</span>` : "",
    deliveryInfo ? `<span class="hchip">🛵 ${esc(deliveryInfo)}</span>` : "",
    pixNote ? `<span class="hchip">💠 Aceita Pix</span>` : "",
  ].filter(Boolean).join("");

  const nameWords = menu.name.trim().split(/\s+/).filter(Boolean)
    .map((w, i) => `<span class="word" style="--i:${i}">${esc(w)}</span>`).join(" ");

  const infoRows = [
    hours ? `<div class="irow"><span>🕐</span><div><b>Horário</b><p>${esc(hours)}</p></div></div>` : "",
    deliveryInfo ? `<div class="irow"><span>🛵</span><div><b>Entrega / retirada</b><p>${esc(deliveryInfo)}</p></div></div>` : "",
    pixNote ? `<div class="irow"><span>💠</span><div><b>Pagamento</b><p>Aceita Pix — confirme a chave no WhatsApp.</p></div></div>` : "",
    address ? `<div class="irow"><span>📍</span><div><b>Endereço</b><p>${esc(address)}</p></div></div>` : "",
  ].filter(Boolean).join("");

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
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#faf6ef;background-image:radial-gradient(rgba(60,40,10,.055) 1px,transparent 1.4px);background-size:22px 22px;color:#1c1917;padding-bottom:104px;overflow-x:hidden}
.fradio{position:absolute;opacity:0;width:1px;height:1px;pointer-events:none}
/* ---------- Hero ---------- */
header{position:relative;overflow:hidden;color:#fff;text-align:center;padding:64px 20px 52px;background:linear-gradient(150deg,${dark},${theme} 58%,${light});background-size:180% 180%;animation:heroShift 14s ease-in-out infinite alternate}
@keyframes heroShift{from{background-position:0% 0%}to{background-position:100% 100%}}
header .cover{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;animation:kenburns 22s ease-in-out infinite alternate}
@keyframes kenburns{from{transform:scale(1) translateY(0)}to{transform:scale(1.16) translateY(-2.5%)}}
header .veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.42),rgba(0,0,0,.18) 45%,rgba(0,0,0,.55))}
header .blob{position:absolute;border-radius:50%;filter:blur(46px);opacity:.55;pointer-events:none}
header .blob-a{width:340px;height:340px;background:${light};top:-130px;left:-90px;animation:drift 11s ease-in-out infinite alternate}
header .blob-b{width:280px;height:280px;background:#fff;bottom:-150px;right:-70px;opacity:.28;animation:drift 13s ease-in-out infinite alternate-reverse}
@keyframes drift{from{transform:translate(0,0) scale(1)}to{transform:translate(56px,34px) scale(1.18)}}
.hero-in{position:relative;z-index:2;max-width:760px;margin:0 auto}
header img.logo{width:98px;height:98px;object-fit:cover;border-radius:28px;border:3px solid rgba(255,255,255,.7);margin-bottom:16px;background:#fff;box-shadow:0 22px 44px -16px rgba(0,0,0,.55);animation:logoPop .9s cubic-bezier(.2,1.4,.4,1) both,floaty 5s ease-in-out 1s infinite}
@keyframes logoPop{from{transform:scale(.4) rotate(-8deg);opacity:0}to{transform:scale(1) rotate(0);opacity:1}}
@keyframes floaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
header h1{font-size:clamp(32px,8.5vw,56px);line-height:1.05;letter-spacing:-.02em;text-shadow:0 4px 26px rgba(0,0,0,.35)}
header h1 .word{display:inline-block;animation:wordUp .8s cubic-bezier(.2,1.2,.3,1) both;animation-delay:calc(var(--i)*110ms)}
@keyframes wordUp{from{transform:translateY(34px) rotate(3deg);opacity:0}to{transform:none;opacity:1}}
header .tag{margin-top:12px;font-size:17px;opacity:.95;animation:fadeUp .9s .35s both}
.hchips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:20px;animation:fadeUp .9s .5s both}
.hchip{background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.45);backdrop-filter:blur(6px);padding:8px 15px;border-radius:999px;font-size:13px;font-weight:700}
.hero-cta{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:26px;animation:fadeUp .9s .65s both}
.hero-cta a{text-decoration:none;font-weight:800;border-radius:999px;padding:14px 26px;font-size:15px;transition:transform .18s}
.hero-cta a:hover{transform:translateY(-2px) scale(1.03)}
.hero-cta .cta-main{background:#22c55e;color:#fff;box-shadow:0 16px 32px -12px rgba(34,197,94,.9)}
.hero-cta .cta-ghost{background:rgba(255,255,255,.14);color:#fff;border:1.5px solid rgba(255,255,255,.6)}
.hero-cta .arrow{display:inline-block;animation:bounce 1.6s ease-in-out infinite}
@keyframes bounce{0%,100%{transform:translateY(0)}50%{transform:translateY(4px)}}
@keyframes fadeUp{from{transform:translateY(22px);opacity:0}to{transform:none;opacity:1}}
/* ---------- Letreiro ---------- */
.mq{overflow:hidden;white-space:nowrap;padding:9px 0;font-weight:800;font-size:13.5px;letter-spacing:.04em;text-transform:uppercase}
.mq-a{background:${dark};color:#fff}
.mq-b{background:#fff;color:${dark};border-bottom:1px solid #ece3d5}
.mq-track{display:inline-flex;width:max-content;animation:mqMove 26s linear infinite}
.mq-b .mq-track{animation:mqMoveRev 32s linear infinite}
.mq-group{display:inline-flex;align-items:center}
.mq-group span{padding:0 14px}
.mq-group i{font-style:normal;opacity:.65}
@keyframes mqMove{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@keyframes mqMoveRev{from{transform:translateX(-50%)}to{transform:translateX(0)}}
/* ---------- Barra fixa: categorias + filtros ---------- */
.toolbar{position:sticky;top:0;z-index:30;background:rgba(250,246,239,.93);backdrop-filter:blur(10px);border-bottom:1px solid #e7ded2;padding:10px 0 8px}
.toolbar .rowscroll{display:flex;gap:8px;overflow-x:auto;padding:2px 16px 8px;scrollbar-width:none}
.toolbar .rowscroll::-webkit-scrollbar{display:none}
nav a{flex:0 0 auto;text-decoration:none;color:${dark};border:1.5px solid ${theme};padding:8px 16px;border-radius:999px;font-weight:700;font-size:14px;background:#fff;transition:transform .15s,background .15s,color .15s}
nav a:hover{background:${theme};color:#fff;transform:translateY(-2px)}
.filters label{flex:0 0 auto;cursor:pointer;color:#57534e;border:1.5px dashed #cbbfa9;padding:7px 14px;border-radius:999px;font-weight:700;font-size:13px;background:rgba(255,255,255,.7);transition:all .18s;user-select:none}
.filters label:hover{transform:translateY(-2px);border-style:solid}
.fnote{display:none;max-width:980px;margin:0 auto;padding:12px 20px 0;font-size:13.5px;color:#78716c;font-weight:600}
${filterCss}
/* ---------- Itens ---------- */
main{max-width:980px;margin:0 auto;padding:6px 16px 24px}
section.cat{scroll-margin-top:132px;padding-top:30px}
section.cat h2{position:relative;font-size:25px;letter-spacing:-.01em;padding-left:14px;margin-bottom:18px;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
section.cat h2::before{content:"";position:absolute;left:0;top:3px;bottom:3px;width:6px;border-radius:99px;background:linear-gradient(180deg,${light},${dark})}
section.cat h2 .count{font-size:12.5px;font-weight:700;color:#a39a8c;text-transform:uppercase;letter-spacing:.06em}
.grid{display:grid;gap:16px}
@media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
@media(min-width:960px){.grid{grid-template-columns:1fr 1fr 1fr}}
.item{background:#fff;border:1.5px solid #ece3d5;border-radius:22px;overflow:hidden;box-shadow:0 10px 28px -20px rgba(60,40,10,.5);display:flex;flex-direction:column;transition:transform .25s,box-shadow .25s;animation:fadeUp .75s both;animation-delay:var(--d,0ms)}
.item:hover{transform:translateY(-5px);box-shadow:0 24px 40px -22px rgba(60,40,10,.55)}
@supports (animation-timeline:view()){
  .item{animation:reveal linear both;animation-timeline:view();animation-range:entry 0% entry 42%}
  @keyframes reveal{from{transform:translateY(46px) scale(.96);opacity:0}to{transform:none;opacity:1}}
}
.item.is-highlight{border-color:${theme};animation:fadeUp .75s both,glowPulse 2.6s ease-in-out infinite;animation-delay:var(--d,0ms),0s}
@supports (animation-timeline:view()){.item.is-highlight{animation:reveal linear both,glowPulse 2.6s ease-in-out infinite;animation-timeline:view(),auto;animation-range:entry 0% entry 42%,normal}}
@keyframes glowPulse{0%,100%{box-shadow:0 0 0 0 ${theme}55,0 14px 30px -20px rgba(60,40,10,.55)}50%{box-shadow:0 0 0 6px ${theme}22,0 18px 38px -18px ${theme}88}}
.phwrap{position:relative;overflow:hidden;flex:0 0 auto}
.phwrap::after{content:"";position:absolute;top:0;bottom:0;width:55%;left:-70%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-18deg);transition:left .65s ease}
.item:hover .phwrap::after{left:120%}
.item .photo{width:100%;height:190px;object-fit:cover;display:block;transition:transform .6s cubic-bezier(.2,.8,.3,1)}
.item:hover .photo{transform:scale(1.09) rotate(.6deg)}
.ph-empty{height:118px;display:grid;place-items:center;background:linear-gradient(135deg,${light},${theme} 55%,${dark});background-size:200% 200%;animation:heroShift 9s ease-in-out infinite alternate}
.ph-empty span{font-size:52px;font-weight:900;color:rgba(255,255,255,.88);text-shadow:0 6px 22px rgba(0,0,0,.3)}
.item .info{padding:16px;display:flex;flex-direction:column;gap:8px;flex:1}
.item h3{font-size:17.5px;line-height:1.25}
.item p{font-size:14px;line-height:1.55;color:#6b6259}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;animation:chipPop .5s cubic-bezier(.2,1.5,.4,1) both}
@keyframes chipPop{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
.chip-star{background:${theme};color:#fff}
.chip-vegetariano{background:#dcfce7;color:#166534}
.chip-picante{background:#fee2e2;color:#991b1b}
.chip-sem-gluten{background:#fef3c7;color:#92400e}
.chip-novo{background:#e0e7ff;color:#3730a3}
.buy{margin-top:auto;padding-top:8px;display:flex;align-items:flex-end;justify-content:space-between;gap:10px;flex-wrap:wrap}
.prices{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}
.price{font-size:20px;font-weight:900;color:${dark}}
.was{font-size:13.5px;color:#a39a8c;text-decoration:line-through;font-weight:600}
.off{background:#22c55e;color:#fff;font-size:11px;font-weight:900;padding:3px 8px;border-radius:999px}
.actions{display:flex;align-items:center;gap:6px}
.order{text-decoration:none;background:#22c55e;color:#fff;font-weight:800;font-size:14px;padding:11px 20px;border-radius:999px;box-shadow:0 10px 20px -9px rgba(34,197,94,.85);transition:transform .15s}
.order:hover{transform:scale(1.06)}
.order:active,.qty:active{transform:scale(.94)}
.qty{text-decoration:none;background:#f0fdf4;color:#15803d;border:1.5px solid #bbf7d0;font-weight:800;font-size:12.5px;padding:8px 11px;border-radius:999px;transition:transform .15s,background .15s}
.qty:hover{background:#dcfce7;transform:translateY(-2px)}
/* ---------- Combo ---------- */
.combo{position:relative;margin-top:30px;border-radius:26px;padding:26px 22px;color:#fff;background:linear-gradient(140deg,${dark},${theme} 55%,${light},${dark});background-size:240% 240%;animation:heroShift 10s ease-in-out infinite alternate;box-shadow:0 26px 48px -24px ${theme};overflow:hidden}
.combo::after{content:"🍔";position:absolute;right:-14px;bottom:-30px;font-size:130px;opacity:.16;transform:rotate(-14deg)}
.combo-tag{display:inline-block;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.5);padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:900;text-transform:uppercase;letter-spacing:.06em}
.combo h2{font-size:27px;margin:12px 0 14px;letter-spacing:-.01em}
.combo ul{list-style:none;display:grid;gap:8px;position:relative;z-index:1}
.combo li{display:flex;justify-content:space-between;gap:14px;background:rgba(255,255,255,.13);border:1px solid rgba(255,255,255,.25);border-radius:14px;padding:11px 15px;font-weight:700}
.combo-total{margin-top:14px;font-size:16px}
.combo-note{margin-top:6px;font-size:13px;opacity:.88}
.combo-btn{position:relative;z-index:1;display:inline-block;margin-top:18px;text-decoration:none;background:#22c55e;color:#fff;font-weight:900;font-size:15.5px;padding:15px 26px;border-radius:999px;box-shadow:0 16px 32px -12px rgba(0,0,0,.5);transition:transform .18s}
.combo-btn:hover{transform:translateY(-2px) scale(1.03)}
/* ---------- Caixa de pedido + informações ---------- */
.orderbox{margin-top:36px;background:#fff;border:1.5px solid #ece3d5;border-radius:26px;padding:26px 22px;box-shadow:0 18px 40px -28px rgba(60,40,10,.55)}
.orderbox h2{font-size:24px;letter-spacing:-.01em}
.orderbox .hint{margin:8px 0 16px;font-size:14.5px;line-height:1.55;color:#6b6259}
.orderbox textarea{width:100%;min-height:118px;resize:vertical;border:2px solid #e7ded2;border-radius:16px;padding:14px 16px;font:inherit;font-size:15.5px;line-height:1.55;background:#fffdf8;color:#1c1917;transition:border-color .2s,box-shadow .2s}
.orderbox textarea:focus{outline:none;border-color:#22c55e;box-shadow:0 0 0 5px rgba(34,197,94,.16)}
.orderbox button{margin-top:14px;width:100%;border:0;cursor:pointer;background:#22c55e;color:#fff;font:inherit;font-weight:900;font-size:16.5px;padding:17px;border-radius:16px;box-shadow:0 16px 32px -14px rgba(34,197,94,.9);transition:transform .15s}
.orderbox button:hover{transform:translateY(-2px)}
.orderbox button:active{transform:scale(.98)}
.info-sec{margin-top:22px;background:#fff;border:1.5px solid #ece3d5;border-radius:26px;padding:10px 22px}
.irow{display:flex;gap:14px;align-items:flex-start;padding:16px 0;border-bottom:1px dashed #ece3d5}
.irow:last-child{border-bottom:0}
.irow>span{font-size:22px;line-height:1.2}
.irow b{font-size:15px}
.irow p{font-size:14.5px;color:#6b6259;line-height:1.5;margin-top:2px}
footer{text-align:center;color:#8a7f72;font-size:13px;padding:36px 20px 12px;line-height:1.7}
.float{position:fixed;left:16px;right:16px;bottom:16px;z-index:40;display:block;text-align:center;text-decoration:none;background:#22c55e;color:#fff;font-weight:900;font-size:17px;padding:17px;border-radius:18px;overflow:hidden;box-shadow:0 18px 36px -12px rgba(34,197,94,.9);animation:floatPulse 2.4s ease-in-out infinite}
.float::after{content:"";position:absolute;top:0;bottom:0;width:45%;left:-60%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.5),transparent);transform:skewX(-18deg);animation:shineSweep 3.2s ease-in-out infinite}
@keyframes floatPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.025)}}
@keyframes shineSweep{0%,55%{left:-60%}85%,100%{left:130%}}
@media(min-width:640px){.float{left:auto;right:24px;padding:17px 32px}}
@media (prefers-reduced-motion:reduce){
  html{scroll-behavior:auto}
  *,*::before,*::after{animation:none!important;transition:none!important}
  .mq-track{flex-wrap:wrap;width:auto}
}
@media print{
  body{padding-bottom:0;background:#fff}
  .toolbar,.mq,.float,.hero-cta,.orderbox,.combo-btn,.actions{display:none!important}
  header{padding:22px;background:#fff!important;color:#000;animation:none}
  header .cover,header .veil,header .blob{display:none}
  header h1{text-shadow:none}
  .hchip{border-color:#999;color:#000;background:#fff}
  .item,.combo{box-shadow:none;break-inside:avoid;animation:none}
  .combo{background:#fff;color:#000;border:2px solid #000}
  .combo li{background:#fff;border-color:#bbb}
  .ph-empty{background:#eee}
  .ph-empty span{color:#555;text-shadow:none}
  a{color:#000;text-decoration:none}
}
</style>
</head>
<body>
<div class="page">
${filterInputs}
<header>
${coverUrl ? `<img class="cover" src="${esc(coverUrl)}" alt="" aria-hidden="true"><div class="veil"></div>` : `<div class="blob blob-a"></div><div class="blob blob-b"></div>`}
<div class="hero-in">
${menu.logoUrl ? `<img class="logo" src="${esc(menu.logoUrl)}" alt="${esc(menu.name)}">` : ""}
<h1>${nameWords}</h1>
${menu.tagline ? `<p class="tag">${esc(menu.tagline)}</p>` : ""}
${heroChips ? `<div class="hchips">${heroChips}</div>` : ""}
<div class="hero-cta">
<a class="cta-main" href="${orderLink(`Olá, ${menu.name}! Vim pelo cardápio digital e quero fazer um pedido.`)}" target="_blank" rel="noopener">Pedir agora no WhatsApp</a>
<a class="cta-ghost" href="#cardapio">Ver o cardápio <span class="arrow">↓</span></a>
</div>
</div>
</header>
${marquee}
<div class="toolbar" id="cardapio">
<nav class="rowscroll" aria-label="Categorias">${nav}</nav>
${filters.length > 1 ? `<div class="filters rowscroll" role="group" aria-label="Filtrar itens">${filterLabels}</div>` : ""}
</div>
${filterNotes}
<main>
${combo}
${sections}
<section class="orderbox" id="pedido">
<h2>📝 Monte seu pedido</h2>
<p class="hint">Escreva sua lista aqui embaixo — pode editar à vontade, um item por linha. Ao enviar, ela chega prontinha no nosso WhatsApp.</p>
<form method="get" action="https://wa.me/${wa}" target="_blank">
<textarea name="text" rows="5" aria-label="Seu pedido">Olá, ${esc(menu.name)}! Meu pedido:
- </textarea>
<button type="submit">Enviar pedido no WhatsApp</button>
</form>
</section>
${infoRows ? `<section class="info-sec" aria-label="Informações">${infoRows}</section>` : ""}
</main>
<footer>${esc(menu.name)}<br>Cardápio digital — preços e itens podem mudar sem aviso. Confirme no WhatsApp.</footer>
<a class="float" href="${orderLink(`Olá, ${menu.name}! Vim pelo cardápio digital e quero fazer um pedido.`)}" target="_blank" rel="noopener">💬 Pedir pelo WhatsApp</a>
</div>
</body>
</html>`;
}

// AURORA Digital — cardápio digital com QR Code (pedido do dono 2026-12-13).
// Arquivo puro (sem servidor/navegador): tipos, modelos por nicho,
// validação, formatação de preço e o HTML público do cardápio.
// HONESTIDADE: os modelos por nicho são EXEMPLOS editáveis (preços de
// exemplo para ajustar) — nunca são apresentados como cardápio real de
// nenhum restaurante. O HTML publicado não roda JavaScript (mesma regra
// dos sites do Studio): navegação por âncoras + links wa.me.

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  /** Preço em reais (número). 0 = sem preço exibido ("consultar"). */
  price: number;
  photoUrl: string;
  highlight: boolean;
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
};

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
    theme: MENU_THEMES[1].color,
    categories: [
      {
        id: newMenuId("cat"),
        name: "Mais pedidos",
        items: [{ id: newMenuId("item"), name: "", description: "", price: 0, photoUrl: "", highlight: false }],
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
      items.push({
        id: cleanText(ri?.id, 60) || newMenuId("item"),
        name: itemName,
        description: cleanText(ri?.description, MENU_LIMITS.itemDescription),
        price: Math.round(price * 100) / 100,
        photoUrl: typeof ri?.photoUrl === "string" && isSafePhotoUrl(ri.photoUrl.trim()) ? ri.photoUrl.trim() : "",
        highlight: ri?.highlight === true,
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
      theme,
      categories,
    },
  };
}

/* ---- Modelos de exemplo por nicho (preços de EXEMPLO, ajustar) ---- */

type TemplateItem = [string, string, number, boolean?];
type TemplateCat = [string, TemplateItem[]];

export const MENU_TEMPLATES: { id: string; label: string; theme: string; tagline: string; categories: TemplateCat[] }[] = [
  {
    id: "pizzaria",
    label: "Pizzaria",
    theme: "#d92b2b",
    tagline: "Pizza artesanal saindo do forno",
    categories: [
      ["Pizzas salgadas", [
        ["Pizza Margherita", "Molho de tomate, mussarela, manjericão fresco e azeite", 44.9, true],
        ["Pizza Calabresa", "Calabresa fatiada, cebola, mussarela e orégano", 49.9],
        ["Pizza Frango com Catupiry", "Frango desfiado, catupiry cremoso e mussarela", 54.9],
        ["Pizza Portuguesa", "Presunto, ovo, cebola, ervilha, mussarela e azeitona", 52.9],
      ]],
      ["Pizzas doces", [
        ["Pizza Chocolate com Morango", "Chocolate ao leite e morangos frescos", 42.9],
        ["Pizza Banana com Canela", "Banana, açúcar, canela e mussarela", 39.9],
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
        ["X-Bacon", "Hambúrguer 120g, bacon crocante, queijo e barbecue", 27.9],
        ["X-Tudo", "Hambúrguer, ovo, bacon, presunto, queijo e salada", 32.9],
        ["Hot Dog Completo", "Salsicha, purê, milho, batata palha e molhos", 16.9],
      ]],
      ["Porções", [
        ["Batata frita média", "Crocante, com cheddar e bacon", 24.9],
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
        ["Açaí 500ml", "Com banana, morango, leite ninho e paçoca", 26.9],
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
        ["Peixe frito", "Arroz, pirão, salada e limão", 34.9],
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
        ["Pão de queijo (6 un.)", "Saindo do forno", 12.9],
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
        ["Temaki Atum", "Atum fresco e maionese apimentada", 31.9],
      ]],
      ["Quentes", [
        ["Yakisoba de frango", "Macarrão, legumes e molho especial", 34.9],
        ["Guioza (6 un.)", "Suíno, grelhado na chapa", 24.9],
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
    theme: t.theme,
    categories: t.categories.map(([catName, items]) => ({
      id: newMenuId("cat"),
      name: catName,
      items: items.map(([name, description, price, highlight]) => ({
        id: newMenuId("item"),
        name,
        description,
        price,
        photoUrl: "",
        highlight: highlight === true,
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
  const wa = menu.whatsapp;
  const orderLink = (text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  const dark = shade(menu.theme, -45);
  const light = shade(menu.theme, 28);

  const nav = menu.categories
    .map((c, i) => `<a href="#cat-${i}">${esc(c.name)}</a>`)
    .join("");

  const sections = menu.categories
    .map((c, i) => {
      const cards = c.items
        .map((item) => {
          const price = item.price > 0 ? formatBRL(item.price) : "Consultar";
          const msg = `Olá, ${menu.name}! Quero pedir: ${item.name}${item.price > 0 ? ` (${price})` : ""}`;
          return `<article class="item">
  ${item.photoUrl ? `<img class="photo" src="${esc(item.photoUrl)}" alt="${esc(item.name)}" loading="lazy">` : ""}
  <div class="info">
    <div class="row"><h3>${esc(item.name)}</h3>${item.highlight ? `<span class="badge">★ Destaque</span>` : ""}</div>
    ${item.description ? `<p>${esc(item.description)}</p>` : ""}
    <div class="row bottom"><span class="price">${esc(price)}</span><a class="order" href="${orderLink(msg)}" target="_blank" rel="noopener">Pedir</a></div>
  </div>
</article>`;
        })
        .join("\n");
      return `<section id="cat-${i}"><h2>${esc(c.name)}</h2><div class="grid">${cards}</div></section>`;
    })
    .join("\n");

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
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#faf7f2;color:#1c1917;padding-bottom:96px}
header{background:linear-gradient(150deg,${dark},${menu.theme} 60%,${light});color:#fff;text-align:center;padding:44px 20px 34px}
header img.logo{width:92px;height:92px;object-fit:cover;border-radius:24px;border:3px solid rgba(255,255,255,.65);margin-bottom:14px;background:#fff}
header h1{font-size:clamp(28px,7vw,44px);line-height:1.08;letter-spacing:-.02em}
header p{margin-top:8px;font-size:16px;opacity:.92}
header .open{display:inline-block;margin-top:16px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.45);padding:7px 16px;border-radius:999px;font-size:13px;font-weight:700}
nav{position:sticky;top:0;z-index:10;background:rgba(250,247,242,.94);backdrop-filter:blur(8px);border-bottom:1px solid #e7ded2;display:flex;gap:8px;overflow-x:auto;padding:12px 16px;scrollbar-width:none}
nav::-webkit-scrollbar{display:none}
nav a{flex:0 0 auto;text-decoration:none;color:${dark};border:1.5px solid ${menu.theme};padding:8px 16px;border-radius:999px;font-weight:700;font-size:14px;background:#fff}
nav a:active{background:${menu.theme};color:#fff}
main{max-width:860px;margin:0 auto;padding:8px 16px 24px}
section{scroll-margin-top:76px;padding-top:26px}
section h2{font-size:24px;letter-spacing:-.01em;border-left:6px solid ${menu.theme};padding-left:12px;margin-bottom:16px}
.grid{display:grid;gap:14px}
@media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
.item{background:#fff;border:1px solid #ece3d5;border-radius:20px;overflow:hidden;box-shadow:0 8px 24px -18px rgba(60,40,10,.45);display:flex;flex-direction:column}
.item .photo{width:100%;height:180px;object-fit:cover;display:block}
.item .info{padding:16px;display:flex;flex-direction:column;gap:8px;flex:1}
.row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.row.bottom{margin-top:auto;align-items:center;padding-top:6px}
.item h3{font-size:17px;line-height:1.25}
.item p{font-size:14px;line-height:1.5;color:#6b6259}
.badge{flex:0 0 auto;background:${menu.theme};color:#fff;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px}
.price{font-size:19px;font-weight:800;color:${dark}}
.order{text-decoration:none;background:#22c55e;color:#fff;font-weight:800;font-size:14px;padding:10px 20px;border-radius:999px;box-shadow:0 8px 18px -8px rgba(34,197,94,.8)}
.order:active{transform:scale(.96)}
footer{text-align:center;color:#8a7f72;font-size:13px;padding:34px 20px 10px;line-height:1.7}
.float{position:fixed;left:16px;right:16px;bottom:16px;z-index:20;display:block;text-align:center;text-decoration:none;background:#22c55e;color:#fff;font-weight:800;font-size:17px;padding:17px;border-radius:18px;box-shadow:0 16px 34px -12px rgba(34,197,94,.85)}
@media(min-width:640px){.float{left:auto;right:24px;padding:17px 30px}}
</style>
</head>
<body>
<header>
${menu.logoUrl ? `<img class="logo" src="${esc(menu.logoUrl)}" alt="${esc(menu.name)}">` : ""}
<h1>${esc(menu.name)}</h1>
${menu.tagline ? `<p>${esc(menu.tagline)}</p>` : ""}
<span class="open">Cardápio digital · peça pelo WhatsApp</span>
</header>
<nav>${nav}</nav>
<main>
${sections}
</main>
<footer>${esc(menu.name)}<br>Cardápio digital — preços e itens podem mudar sem aviso. Confirme no WhatsApp.</footer>
<a class="float" href="${orderLink(`Olá, ${menu.name}! Vim pelo cardápio digital e quero fazer um pedido.`)}" target="_blank" rel="noopener">Pedir pelo WhatsApp</a>
</body>
</html>`;
}

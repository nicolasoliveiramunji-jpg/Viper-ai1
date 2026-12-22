// AURORA APP — aplicativo/site tecnológico DA EMPRESA (pedido do dono
// 2026-12-22): cardápio + Pix da própria empresa. NÃO é Pix de plano
// da AURORA e NÃO usa conta do dono: quem cadastra a chave Pix é a
// empresa, e o dinheiro cai direto na conta dela.
//
// Pix aqui é o BR Code estático oficial (EMV): o servidor monta o
// copia-e-cola com a chave da empresa + valor do item. Não há gateway,
// não há confirmação automática — o cliente paga no app do banco e
// manda o comprovante no WhatsApp da empresa, que confere. A tela
// publicada diz isso honestamente, sem prometer confirmação.
//
// Arquivo puro (sem servidor/navegador): tipos, validação, BR Code e
// o HTML público do app. HTML publicado NÃO roda JavaScript (mesma
// regra dos sites do Studio e do cardápio): navegação por âncoras,
// pedido por link wa.me e Pix copia-e-cola em <textarea> selecionável.

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export interface AuroraAppItem {
  id: string;
  category: string;
  name: string;
  description: string;
  /** Preço em reais. 0 = sem preço ("consultar"), sem Pix com valor. */
  price: number;
  /** Opções de pedido personalizado (ex.: "Sem cebola"). */
  options: string[];
}

export interface AuroraAppData {
  /** Nome da empresa. */
  name: string;
  tagline: string;
  /** WhatsApp dos pedidos, só dígitos com 55. */
  whatsapp: string;
  address: string;
  hours: string;
  pixKeyType: PixKeyType;
  /** Chave Pix DA EMPRESA (identificador público de recebimento). */
  pixKey: string;
  /** Nome do recebedor como aparece no banco (máx. 25 no BR Code). */
  pixReceiver: string;
  /** Cidade do recebedor (máx. 15 no BR Code). */
  pixCity: string;
  items: AuroraAppItem[];
}

export interface AuroraAppRow {
  id: string;
  name: string;
  url: string;
  path: string;
  data: AuroraAppData;
  createdAt: string | null;
  updatedAt: string | null;
}

export const AURORA_APP_LIMITS = {
  name: 80,
  tagline: 140,
  address: 160,
  hours: 120,
  items: 120,
  category: 60,
  itemName: 90,
  itemDescription: 240,
  optionsPerItem: 6,
  option: 40,
  priceMax: 100000,
  appsPerUser: 50,
};

let seq = 0;
export function newAppId(prefix = "a"): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function emptyAuroraApp(): AuroraAppData {
  return {
    name: "",
    tagline: "",
    whatsapp: "",
    address: "",
    hours: "",
    pixKeyType: "telefone",
    pixKey: "",
    pixReceiver: "",
    pixCity: "",
    items: [
      { id: newAppId("item"), category: "Mais pedidos", name: "", description: "", price: 0, options: [] },
    ],
  };
}

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "1.000,00" / "49,90" / "R$ 25" / "25.50" → número. NaN se inválido. */
export function parsePriceBRL(raw: string): number {
  let s = (raw ?? "").trim().replace(/R\$\s*/i, "").replace(/\s+/g, "");
  if (!s) return NaN;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Só dígitos; 10/11 dígitos ganham o 55 do Brasil. "" se inválido. */
export function normalizeWhatsapp(raw: string): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  if (digits.length >= 12 && digits.length <= 15) return digits;
  return "";
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Remove acentos e deixa só [A-Z0-9 ] maiúsculo (regra do BR Code). */
export function pixNormalizeText(raw: string, max: number): string {
  return (raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * Valida e normaliza a chave Pix da empresa por tipo. Devolve a chave
 * no formato que vai no BR Code, ou "" se inválida.
 * - cpf: 11 dígitos | cnpj: 14 dígitos
 * - email: formato de e-mail, minúsculo
 * - telefone: +55DDDNUMERO
 * - aleatoria: UUID
 */
export function normalizePixKey(type: PixKeyType, raw: string): string {
  const value = (raw ?? "").trim();
  if (!value) return "";
  switch (type) {
    case "cpf": {
      const d = value.replace(/\D/g, "");
      return d.length === 11 ? d : "";
    }
    case "cnpj": {
      const d = value.replace(/\D/g, "");
      return d.length === 14 ? d : "";
    }
    case "email": {
      const e = value.toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 77 ? e : "";
    }
    case "telefone": {
      const d = normalizeWhatsapp(value);
      return d ? `+${d}` : "";
    }
    case "aleatoria": {
      const u = value.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(u) ? u : "";
    }
    default:
      return "";
  }
}

const PIX_KEY_TYPES: PixKeyType[] = ["cpf", "cnpj", "email", "telefone", "aleatoria"];

/**
 * Valida e limpa o app vindo do cliente. Devolve { app } ou { error }
 * em PT-BR. Item sem nome é removido; Pix inválido bloqueia publicar
 * (melhor avisar do que gerar código que o banco recusa).
 */
export function sanitizeAuroraApp(raw: any): { app: AuroraAppData } | { error: string } {
  const name = cleanText(raw?.name, AURORA_APP_LIMITS.name);
  if (!name) return { error: "Informe o nome da empresa." };
  const whatsapp = normalizeWhatsapp(typeof raw?.whatsapp === "string" ? raw.whatsapp : "");
  if (!whatsapp) return { error: "Informe um WhatsApp válido com DDD (ex.: 85 99999-9999) para receber os pedidos." };

  const pixKeyType: PixKeyType = PIX_KEY_TYPES.includes(raw?.pixKeyType) ? raw.pixKeyType : "telefone";
  const pixKey = normalizePixKey(pixKeyType, typeof raw?.pixKey === "string" ? raw.pixKey : "");
  if (!pixKey) {
    const hint: Record<PixKeyType, string> = {
      cpf: "CPF com 11 dígitos",
      cnpj: "CNPJ com 14 dígitos",
      email: "e-mail válido",
      telefone: "telefone com DDD (ex.: 85 99999-9999)",
      aleatoria: "chave aleatória no formato UUID do banco",
    };
    return { error: `Chave Pix da empresa inválida: informe ${hint[pixKeyType]}.` };
  }
  const pixReceiver = cleanText(raw?.pixReceiver, 60) || name;
  const pixCity = cleanText(raw?.pixCity, 60);
  if (!pixCity) return { error: "Informe a cidade do recebedor Pix (a cidade da conta da empresa)." };

  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  if (rawItems.length > AURORA_APP_LIMITS.items) {
    return { error: `Limite de ${AURORA_APP_LIMITS.items} itens por app.` };
  }
  const items: AuroraAppItem[] = [];
  for (const ri of rawItems) {
    const itemName = cleanText(ri?.name, AURORA_APP_LIMITS.itemName);
    if (!itemName) continue;
    const priceNum = typeof ri?.price === "number" ? ri.price : parsePriceBRL(String(ri?.price ?? ""));
    const price = Number.isFinite(priceNum) && priceNum > 0
      ? Math.round(Math.min(priceNum, AURORA_APP_LIMITS.priceMax) * 100) / 100
      : 0;
    const options: string[] = Array.isArray(ri?.options)
      ? Array.from(new Set<string>(ri.options.map((o: unknown) => cleanText(o, AURORA_APP_LIMITS.option)).filter(Boolean)))
          .slice(0, AURORA_APP_LIMITS.optionsPerItem)
      : [];
    items.push({
      id: cleanText(ri?.id, 60) || newAppId("item"),
      category: cleanText(ri?.category, AURORA_APP_LIMITS.category) || "Cardápio",
      name: itemName,
      description: cleanText(ri?.description, AURORA_APP_LIMITS.itemDescription),
      price,
      options,
    });
  }
  if (items.length === 0) return { error: "Adicione pelo menos um item com nome no cardápio." };

  return {
    app: {
      name,
      tagline: cleanText(raw?.tagline, AURORA_APP_LIMITS.tagline),
      whatsapp,
      address: cleanText(raw?.address, AURORA_APP_LIMITS.address),
      hours: cleanText(raw?.hours, AURORA_APP_LIMITS.hours),
      pixKeyType,
      pixKey,
      pixReceiver,
      pixCity,
      items,
    },
  };
}

/* ---- BR Code Pix estático (EMV) ---- */

function tlv(id: string, value: string): string {
  return `${id}${String(value.length).padStart(2, "0")}${value}`;
}

/** CRC16-CCITT (0xFFFF, polinômio 0x1021) exigido no fim do BR Code. */
export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Monta o Pix copia-e-cola da EMPRESA. amount > 0 fixa o valor;
 * amount = 0 gera código sem valor (cliente digita no banco).
 * txid: só [A-Za-z0-9], máx. 25 — identifica o pedido no extrato.
 */
export function buildPixBrCode(input: {
  pixKey: string;
  receiver: string;
  city: string;
  amount: number;
  txid: string;
}): string {
  const merchantAccount = tlv("00", "br.gov.bcb.pix") + tlv("01", input.pixKey);
  const txid = (input.txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  let payload =
    tlv("00", "01") +
    tlv("26", merchantAccount) +
    tlv("52", "0000") +
    tlv("53", "986");
  if (input.amount > 0) payload += tlv("54", input.amount.toFixed(2));
  payload +=
    tlv("58", "BR") +
    tlv("59", pixNormalizeText(input.receiver, 25) || "EMPRESA") +
    tlv("60", pixNormalizeText(input.city, 15) || "BRASIL") +
    tlv("62", tlv("05", txid)) +
    "6304";
  return payload + crc16Ccitt(payload);
}

/* ---- HTML público do app da empresa (sem JavaScript) ---- */

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildAuroraAppHtml(app: AuroraAppData): string {
  const wa = app.whatsapp.replace(/\D/g, "");
  const orderLink = (text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;
  const pixFor = (amount: number, txid: string) =>
    buildPixBrCode({ pixKey: app.pixKey, receiver: app.pixReceiver, city: app.pixCity, amount, txid });

  // Categorias na ordem em que aparecem nos itens.
  const categories: string[] = [];
  for (const item of app.items) {
    if (!categories.includes(item.category)) categories.push(item.category);
  }

  const nav = categories
    .map((c, i) => `<a href="#cat-${i}">${esc(c)}</a>`)
    .join("");

  const sections = categories.map((cat, ci) => {
    const cards = app.items
      .filter((i) => i.category === cat)
      .map((item, ii) => {
        const price = item.price > 0 ? formatBRL(item.price) : "Consultar";
        const base = `Olá, ${app.name}! Quero pedir: 1x ${item.name}${item.price > 0 ? ` (${formatBRL(item.price)})` : ""}`;
        const optionChips = item.options
          .map((o) => `<a class="opt" href="${orderLink(`${base}\nPersonalizado: ${o}`)}" target="_blank" rel="noopener">${esc(o)}</a>`)
          .join("");
        const pixBlock = item.price > 0
          ? `<details class="pix"><summary>Pagar ${esc(price)} no Pix</summary>
<p class="pixhint">Copie o código, pague no app do seu banco para <strong>${esc(app.pixReceiver)}</strong> e mande o comprovante no WhatsApp.</p>
<textarea readonly rows="3" aria-label="Pix copia e cola de ${esc(item.name)}">${esc(pixFor(item.price, `AURORA${ci}${ii}${item.name}`))}</textarea>
<a class="receipt" href="${orderLink(`Olá, ${app.name}! Paguei ${formatBRL(item.price)} no Pix (${item.name}). Segue o comprovante:`)}" target="_blank" rel="noopener">Mandar comprovante</a>
</details>`
          : "";
        return `<article class="item">
<div class="row"><h3>${esc(item.name)}</h3><span class="price">${esc(price)}</span></div>
${item.description ? `<p>${esc(item.description)}</p>` : ""}
${optionChips ? `<div class="opts"><span>Personalize:</span>${optionChips}</div>` : ""}
<a class="order" href="${orderLink(base)}" target="_blank" rel="noopener">Pedir no WhatsApp</a>
${pixBlock}
</article>`;
      })
      .join("\n");
    return `<section class="cat" id="cat-${ci}"><h2>${esc(cat)}</h2><div class="grid">${cards}</div></section>`;
  }).join("\n");

  const infoBits = [app.address, app.hours].filter(Boolean).map(esc).join(" · ");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(app.name)} — App</title>
<meta name="description" content="${esc(app.tagline || `Cardápio e pedidos de ${app.name}`)}">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#050b18;color:#eef4ff;padding-bottom:104px}
body::before{content:"";position:fixed;inset:0;pointer-events:none;background:radial-gradient(560px 320px at 15% -5%,rgba(34,211,238,.28),transparent 65%),radial-gradient(640px 380px at 95% 10%,rgba(139,92,246,.26),transparent 65%)}
header{position:relative;text-align:center;padding:52px 20px 40px}
.badge{display:inline-block;font-size:11px;font-weight:900;letter-spacing:.22em;text-transform:uppercase;color:#67e8f9;border:1px solid rgba(103,232,249,.45);border-radius:999px;padding:7px 14px;background:rgba(8,145,178,.12)}
header h1{margin-top:18px;font-size:clamp(34px,9vw,56px);line-height:1.02;letter-spacing:-.03em}
header .tag{margin:12px auto 0;max-width:560px;font-size:16.5px;line-height:1.55;color:#b9c8e8}
header .info{margin-top:14px;font-size:13.5px;color:#8fa3c8}
.hero-cta{display:inline-block;margin-top:24px;text-decoration:none;background:linear-gradient(92deg,#06b6d4,#2563eb 55%,#7c3aed);color:#fff;font-weight:900;font-size:16px;padding:16px 30px;border-radius:999px;box-shadow:0 18px 38px -14px rgba(37,99,235,.85)}
nav{position:sticky;top:0;z-index:20;display:flex;gap:8px;overflow-x:auto;padding:12px 16px;background:rgba(5,11,24,.88);backdrop-filter:blur(10px);border-bottom:1px solid rgba(103,232,249,.16);scrollbar-width:none}
nav::-webkit-scrollbar{display:none}
nav a{flex:0 0 auto;text-decoration:none;color:#a5f3fc;border:1px solid rgba(103,232,249,.4);padding:9px 16px;border-radius:999px;font-weight:700;font-size:14px;background:rgba(8,25,47,.7)}
main{position:relative;max-width:920px;margin:0 auto;padding:4px 16px 20px}
section.cat{scroll-margin-top:76px;padding-top:30px}
section.cat h2{font-size:24px;margin-bottom:14px;letter-spacing:-.01em}
.grid{display:grid;gap:14px}
@media(min-width:640px){.grid{grid-template-columns:1fr 1fr}}
.item{background:linear-gradient(165deg,rgba(15,35,66,.92),rgba(10,18,40,.94));border:1px solid rgba(103,232,249,.18);border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:9px;box-shadow:0 24px 44px -28px rgba(0,0,0,.9)}
.row{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.item h3{font-size:17.5px;line-height:1.25}
.price{font-size:18px;font-weight:900;color:#67e8f9;white-space:nowrap}
.item p{font-size:14px;line-height:1.55;color:#a9bce0}
.opts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.opts span{font-size:11.5px;font-weight:800;color:#7d92bd;text-transform:uppercase;letter-spacing:.06em}
.opt{text-decoration:none;font-size:13px;font-weight:700;color:#c4b5fd;border:1.5px dashed rgba(167,139,250,.65);padding:7px 12px;border-radius:999px}
.order{margin-top:auto;text-align:center;text-decoration:none;background:#22c55e;color:#04150a;font-weight:900;font-size:15px;padding:14px;border-radius:14px}
details.pix{border:1px solid rgba(45,212,191,.35);border-radius:14px;padding:12px 14px;background:rgba(13,84,74,.18)}
details.pix summary{cursor:pointer;font-weight:900;font-size:14.5px;color:#5eead4}
.pixhint{margin:10px 0;font-size:13.5px;line-height:1.55;color:#b9c8e8}
details.pix textarea{width:100%;resize:none;border:1px solid rgba(103,232,249,.3);border-radius:10px;padding:10px;font:12px/1.5 ui-monospace,Menlo,monospace;background:#04101f;color:#d9f6ff;word-break:break-all}
.receipt{display:block;margin-top:10px;text-align:center;text-decoration:none;border:1.5px solid #22c55e;color:#4ade80;font-weight:800;font-size:14px;padding:12px;border-radius:12px}
.orderbox{margin-top:34px;background:linear-gradient(165deg,rgba(15,35,66,.92),rgba(10,18,40,.94));border:1px solid rgba(103,232,249,.2);border-radius:24px;padding:24px}
.orderbox h2{font-size:22px}
.orderbox .hint{margin:9px 0 14px;font-size:14.5px;line-height:1.6;color:#a9bce0}
.orderbox textarea{width:100%;min-height:150px;resize:vertical;border:1.5px solid rgba(103,232,249,.3);border-radius:14px;padding:13px 15px;font:inherit;font-size:15.5px;line-height:1.6;background:#04101f;color:#eef4ff}
.orderbox button{margin-top:12px;width:100%;border:0;cursor:pointer;background:#22c55e;color:#04150a;font:inherit;font-weight:900;font-size:16px;padding:16px;border-radius:14px}
.pixbox{margin-top:18px;border:1px solid rgba(45,212,191,.35);border-radius:24px;padding:24px;background:rgba(13,84,74,.16)}
.pixbox h2{font-size:21px;color:#5eead4}
.pixbox .hint{margin:9px 0 12px;font-size:14.5px;line-height:1.6;color:#b9c8e8}
.pixbox textarea{width:100%;resize:none;border:1px solid rgba(103,232,249,.3);border-radius:10px;padding:10px;font:12px/1.5 ui-monospace,Menlo,monospace;background:#04101f;color:#d9f6ff;word-break:break-all}
footer{position:relative;text-align:center;color:#7186ad;font-size:13px;padding:34px 20px 8px;line-height:1.7}
.float{position:fixed;left:16px;right:16px;bottom:16px;z-index:30;text-align:center;text-decoration:none;background:#22c55e;color:#04150a;font-weight:900;font-size:16px;padding:17px;border-radius:16px;box-shadow:0 18px 36px -12px rgba(34,197,94,.85)}
@media(min-width:640px){.float{left:auto;padding:17px 32px}}
@media print{nav,.float,.order,.opts,.orderbox,details.pix{display:none!important}body{padding-bottom:0;background:#fff;color:#000}}
</style>
</head>
<body>
<header>
<span class="badge">${esc(app.name)}</span>
<h1>${esc(app.name)}</h1>
${app.tagline ? `<p class="tag">${esc(app.tagline)}</p>` : ""}
${infoBits ? `<p class="info">${infoBits}</p>` : ""}
<a class="hero-cta" href="#cardapio">Ver cardápio e pedir</a>
</header>
${categories.length > 1 ? `<nav aria-label="Categorias">${nav}</nav>` : ""}
<main id="cardapio">
${sections}
<section class="orderbox" id="pedido">
<h2>Monte seu pedido personalizado</h2>
<p class="hint">Escreva do seu jeito — item, quantidade, como você quer, entrega ou retirada. Ao enviar, chega prontinho no nosso WhatsApp.</p>
<form method="get" action="https://wa.me/${wa}" target="_blank">
<textarea name="text" rows="6" aria-label="Seu pedido personalizado">Olá, ${esc(app.name)}! Meu pedido:
- 
Nome: 
Entrega ou retirada: 
Observação: </textarea>
<button type="submit">Enviar pedido no WhatsApp</button>
</form>
</section>
<section class="pixbox" id="pix">
<h2>Pagar com Pix</h2>
<p class="hint">Pix direto para <strong>${esc(app.pixReceiver)}</strong>. Copie o código abaixo, pague no app do seu banco (você digita o valor) e mande o comprovante no WhatsApp para a gente confirmar. Nos itens do cardápio, o código já vem com o valor certinho.</p>
<textarea readonly rows="3" aria-label="Pix copia e cola de ${esc(app.name)}">${esc(pixFor(0, "AURORAAPP"))}</textarea>
</section>
</main>
<footer>${esc(app.name)}<br>App de pedidos — confirme itens, valor e pagamento no WhatsApp.</footer>
<a class="float" href="${orderLink(`Olá, ${app.name}! Vim pelo app e quero fazer um pedido.`)}" target="_blank" rel="noopener">Pedir pelo WhatsApp</a>
</body>
</html>`;
}

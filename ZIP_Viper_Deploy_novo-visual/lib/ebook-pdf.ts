// AURORA LAB — ebook em PDF de verdade (2026-12-17, pedido do dono:
// "é um ebook cara, um PDF que a pessoa vai subir lá na plataforma e
// divulgar"). Gerador de PDF puro em JS, sem dependência: capa premium,
// sumário com página de cada capítulo, capítulos com conteúdo completo,
// cabeçalho/rodapé com número de página e página final de próximos
// passos. Roda no navegador (download na hora) e em Node (teste).
// Também monta o pack .zip de upload (PDF + copy + divulgação + passos)
// com ZIP "store" próprio, sem biblioteca.

export type EbookChapter = { title: string; lessons?: string[]; content: string };
export type EbookProduct = {
  title: string; subtitle: string; chapters: EbookChapter[];
  salesCopy?: string; cover?: { emoji?: string; gradient?: string };
};

export type EbookPage =
  | { kind: "capa" }
  | { kind: "sumario"; starts: number[] }
  | { kind: "capitulo"; chapter: number; first: boolean; paragraphs: string[] }
  | { kind: "final" };

const THEMES: Record<string, { a: [number, number, number]; b: [number, number, number]; dark: [number, number, number] }> = {
  "cyan-purple": { a: [0.13, 0.83, 0.93], b: [0.58, 0.3, 0.95], dark: [0.02, 0.06, 0.13] },
  gold: { a: [0.98, 0.75, 0.25], b: [0.92, 0.3, 0.35], dark: [0.1, 0.05, 0.02] },
  green: { a: [0.2, 0.9, 0.6], b: [0.05, 0.6, 0.75], dark: [0.02, 0.09, 0.07] },
  pink: { a: [0.98, 0.45, 0.75], b: [0.65, 0.3, 0.95], dark: [0.1, 0.03, 0.12] },
};
const themeOf = (p: EbookProduct) => THEMES[p.cover?.gradient || "cyan-purple"] || THEMES["cyan-purple"];

/** Quebra o conteúdo em parágrafos legíveis (respeita \n\n; texto corrido vira blocos de ~3 frases). */
export function paragraphsOf(content: string): string[] {
  const raw = String(content || "").split(/\n{2,}/).map(s => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out: string[] = [];
  for (const block of raw) {
    if (block.length <= 620) { out.push(block); continue; }
    const sentences = block.match(/[^.!?]+[.!?]+["”)]?\s*/g) || [block];
    let cur = "";
    for (const s of sentences) {
      if (cur && (cur + s).length > 520) { out.push(cur.trim()); cur = s; }
      else cur += s;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.length ? out : ["Conteúdo em construção — edita este capítulo no AURORA LAB antes de vender."];
}

const LINES_PER_PAGE = 34;
const linesOf = (text: string, chars = 92) => Math.max(1, Math.ceil(text.length / chars));

/** Paginação compartilhada entre prévia do editor e PDF (mesma conta). */
export function paginateEbook(p: EbookProduct): EbookPage[] {
  const pages: EbookPage[] = [{ kind: "capa" }];
  const chapterPages: EbookPage[][] = p.chapters.map((c, ci) => {
    const paras = paragraphsOf(c.content);
    const list: EbookPage[] = [];
    let cur: string[] = [];
    let used = 7 + (c.lessons?.length ? 2 + c.lessons.length : 0); // título + caixa "neste capítulo"
    for (const para of paras) {
      const need = linesOf(para) + 1;
      if (cur.length && used + need > LINES_PER_PAGE) {
        list.push({ kind: "capitulo", chapter: ci, first: list.length === 0, paragraphs: cur });
        cur = []; used = 3;
      }
      cur.push(para); used += need;
    }
    list.push({ kind: "capitulo", chapter: ci, first: list.length === 0, paragraphs: cur });
    return list;
  });
  const starts: number[] = [];
  let next = 3; // capa=1, sumário=2
  for (const list of chapterPages) { starts.push(next); next += list.length; }
  pages.push({ kind: "sumario", starts });
  for (const list of chapterPages) pages.push(...list);
  pages.push({ kind: "final" });
  return pages;
}

/* ---------------- PDF writer (WinAnsi, Helvetica) ---------------- */

const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87,
  "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97,
  "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
function winAnsi(s: string): number[] {
  const out: number[] = [];
  for (const ch of String(s)) {
    const code = ch.codePointAt(0)!;
    if (code < 128 || (code >= 160 && code <= 255)) out.push(code);
    else if (CP1252[ch] !== undefined) out.push(CP1252[ch]);
    else if (ch === "\n" || ch === "\t") out.push(32);
    // emoji e símbolos fora do WinAnsi são omitidos no PDF (capa usa formas)
  }
  return out;
}
const escPdf = (s: string) => winAnsi(s).map(b =>
  b === 40 ? "\\(" : b === 41 ? "\\)" : b === 92 ? "\\\\" :
  b >= 32 && b < 127 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("");

const W = 595.28, H = 841.89; // A4
type RGB = [number, number, number];
const rgb = (c: RGB) => `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`;

// Largura média aproximada da Helvetica (fração do corpo) p/ quebra de linha.
function wrap(text: string, size: number, maxWidth: number, bold = false): string[] {
  const charW = size * (bold ? 0.56 : 0.5);
  const max = Math.max(8, Math.floor(maxWidth / charW));
  const words = String(text).replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (w.length > max) {
      if (cur) { lines.push(cur); cur = ""; }
      for (let i = 0; i < w.length; i += max) lines.push(w.slice(i, i + max));
      continue;
    }
    if (cur && (cur.length + 1 + w.length) > max) { lines.push(cur); cur = w; }
    else cur = cur ? cur + " " + w : w;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

class Page {
  ops: string[] = [];
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    this.ops.push(`${rgb(c)} rg ${x.toFixed(1)} ${(H - y - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`);
  }
  poly(points: [number, number][], c: RGB) {
    const [x0, y0] = points[0];
    this.ops.push(`${rgb(c)} rg ${x0.toFixed(1)} ${(H - y0).toFixed(1)} m ` +
      points.slice(1).map(([x, y]) => `${x.toFixed(1)} ${(H - y).toFixed(1)} l`).join(" ") + " h f");
  }
  circle(cx: number, cy: number, r: number, c: RGB) {
    const k = 0.5523 * r, y = H - cy;
    this.ops.push(`${rgb(c)} rg ${(cx - r).toFixed(1)} ${y.toFixed(1)} m ` +
      `${(cx - r).toFixed(1)} ${(y + k).toFixed(1)} ${(cx - k).toFixed(1)} ${(y + r).toFixed(1)} ${cx.toFixed(1)} ${(y + r).toFixed(1)} c ` +
      `${(cx + k).toFixed(1)} ${(y + r).toFixed(1)} ${(cx + r).toFixed(1)} ${(y + k).toFixed(1)} ${(cx + r).toFixed(1)} ${y.toFixed(1)} c ` +
      `${(cx + r).toFixed(1)} ${(y - k).toFixed(1)} ${(cx + k).toFixed(1)} ${(y - r).toFixed(1)} ${cx.toFixed(1)} ${(y - r).toFixed(1)} c ` +
      `${(cx - k).toFixed(1)} ${(y - r).toFixed(1)} ${(cx - r).toFixed(1)} ${(y - k).toFixed(1)} ${(cx - r).toFixed(1)} ${y.toFixed(1)} c h f`);
  }
  line(x1: number, y1: number, x2: number, y2: number, c: RGB, width = 1) {
    this.ops.push(`${rgb(c)} RG ${width} w ${x1.toFixed(1)} ${(H - y1).toFixed(1)} m ${x2.toFixed(1)} ${(H - y2).toFixed(1)} l S`);
  }
  text(s: string, x: number, y: number, size: number, c: RGB, font: "F1" | "F2" | "F3" = "F1", align: "left" | "center" | "right" = "left") {
    const charW = size * (font === "F2" ? 0.56 : 0.5);
    const w = winAnsi(s).length * charW;
    const tx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    this.ops.push(`BT /${font} ${size} Tf ${rgb(c)} rg ${tx.toFixed(1)} ${(H - y).toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  }
  paragraph(s: string, x: number, y: number, size: number, c: RGB, maxWidth: number, leading: number, font: "F1" | "F2" | "F3" = "F1"): number {
    let cy = y;
    for (const ln of wrap(s, size, maxWidth, font === "F2")) { this.text(ln, x, cy, size, c, font); cy += leading; }
    return cy;
  }
  stream() { return this.ops.join("\n"); }
}

const WHITE: RGB = [1, 1, 1];
const INK: RGB = [0.08, 0.13, 0.24];
const MUTED: RGB = [0.38, 0.45, 0.58];
const PAPER: RGB = [0.985, 0.99, 1];

function coverPage(p: EbookProduct): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, t.dark);
  pg.poly([[0, H * 0.52], [W, H * 0.3], [W, H], [0, H]], [t.dark[0] + 0.03, t.dark[1] + 0.05, t.dark[2] + 0.09]);
  pg.poly([[0, 120], [W * 0.72, 0], [W, 0], [W, 64], [W * 0.3, 190], [0, 230]], t.b);
  pg.poly([[0, 86], [W * 0.6, 0], [W * 0.86, 0], [W * 0.18, 150], [0, 168]], t.a);
  pg.circle(W - 92, 252, 118, [t.b[0] * 0.55, t.b[1] * 0.55, t.b[2] * 0.75]);
  pg.circle(W - 92, 252, 84, [t.a[0] * 0.5, t.a[1] * 0.55, t.a[2] * 0.7]);
  pg.circle(38, H - 64, 44, [t.a[0] * 0.45, t.a[1] * 0.5, t.a[2] * 0.65]);
  // selo
  pg.rect(56, 252, 118, 30, t.a);
  pg.text("EBOOK", 115, 272, 13, t.dark, "F2", "center");
  let y = 350;
  for (const ln of wrap(p.title || "Meu ebook", 40, W - 112, true).slice(0, 5)) {
    pg.text(ln, 56, y, 40, WHITE, "F2"); y += 48;
  }
  pg.rect(56, y - 28, 84, 5, t.a);
  y += 6;
  y = pg.paragraph(p.subtitle || "", 56, y, 16, [0.82, 0.88, 0.97], W - 140, 24);
  pg.text(`${p.chapters.length} capítulos  •  passo a passo prático`, 56, H - 118, 13, [0.75, 0.83, 0.95], "F2");
  pg.text("Criado com AURORA LAB", 56, H - 88, 11, [0.6, 0.68, 0.82]);
  return pg;
}

function headerFooter(pg: Page, p: EbookProduct, n: number, total: number) {
  const t = themeOf(p);
  pg.text((p.title || "Ebook").slice(0, 64), 56, 44, 8.5, MUTED, "F2");
  pg.line(56, 56, W - 56, 56, [0.85, 0.89, 0.95], 1);
  pg.rect(56, 54.4, 42, 2.6, t.a);
  pg.text(`${n} de ${total}`, W / 2, H - 34, 9.5, MUTED, "F1", "center");
}

function tocPage(p: EbookProduct, starts: number[], n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  pg.text("SUMÁRIO", 56, 118, 13, t.b, "F2");
  pg.text("O que tu vai aprender", 56, 152, 27, INK, "F2");
  pg.rect(56, 168, 64, 4, t.a);
  let y = 226;
  p.chapters.forEach((c, i) => {
    pg.circle(76, y - 7, 17, i % 2 ? t.b : t.a);
    pg.text(String(i + 1), 76, y - 2, 13, WHITE, "F2", "center");
    const titleLines = wrap(c.title, 14.5, W - 220, true).slice(0, 2);
    titleLines.forEach((ln, j) => pg.text(ln, 108, y + j * 19, 14.5, INK, "F2"));
    if (c.lessons?.length) pg.text(c.lessons.slice(0, 3).join("  •  ").slice(0, 74), 108, y + titleLines.length * 19 + 2, 10, MUTED);
    pg.text(String(starts[i] ?? ""), W - 56, y, 14, t.b, "F2", "right");
    y += 74;
  });
  const boxY = Math.min(y + 16, H - 170);
  pg.rect(56, boxY, W - 112, 92, [0.93, 0.97, 1]);
  pg.rect(56, boxY, 5, 92, t.a);
  pg.text("Como usar este ebook", 76, boxY + 32, 13, INK, "F2");
  pg.paragraph("Lê um capítulo por vez e aplica a ação dele antes de passar pro próximo. Quem só lê não muda nada; quem aplica um passo por dia chega no fim com o resultado andando.",
    76, boxY + 54, 11, MUTED, W - 160, 16);
  return pg;
}

function chapterPage(p: EbookProduct, page: Extract<EbookPage, { kind: "capitulo" }>, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  const c = p.chapters[page.chapter];
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  let y = 104;
  if (page.first) {
    pg.text(`CAPÍTULO ${page.chapter + 1}`, 56, y, 12, t.b, "F2"); y += 38;
    for (const ln of wrap(c.title, 25, W - 112, true).slice(0, 3)) { pg.text(ln, 56, y, 25, INK, "F2"); y += 32; }
    pg.rect(56, y - 18, 64, 4, t.a); y += 14;
    if (c.lessons?.length) {
      const boxH = 34 + c.lessons.length * 21;
      pg.rect(56, y, W - 112, boxH, [0.93, 0.97, 1]);
      pg.rect(56, y, 5, boxH, t.b);
      pg.text("Neste capítulo", 76, y + 24, 11.5, INK, "F2");
      c.lessons.forEach((l, i) => {
        pg.circle(84, y + 44 + i * 21 - 4, 3.2, t.a);
        pg.text(l.slice(0, 82), 96, y + 44 + i * 21, 11, [0.25, 0.32, 0.46]);
      });
      y += boxH + 30;
    }
  } else {
    pg.text(`Capítulo ${page.chapter + 1} — ${c.title}`.slice(0, 72), 56, y, 11, MUTED, "F2");
    y += 30;
  }
  for (const para of page.paragraphs) {
    y = pg.paragraph(para, 56, y, 11.5, [0.16, 0.22, 0.34], W - 112, 17.5);
    y += 12;
    if (y > H - 90) break;
  }
  return pg;
}

function finalPage(p: EbookProduct, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  pg.text("PRÓXIMOS PASSOS", 56, 118, 13, t.b, "F2");
  pg.text("Agora é contigo", 56, 152, 27, INK, "F2");
  pg.rect(56, 168, 64, 4, t.a);
  let y = 222;
  y = pg.paragraph("Tu chegou no fim — mas ebook bom é o que sai do papel. Volta no capítulo 1, escolhe a primeira ação e faz ela hoje, mesmo imperfeita. Depois repete: um passo por dia, medindo o que funcionou e ajustando o que travou.",
    56, y, 12, [0.16, 0.22, 0.34], W - 112, 19);
  y += 22;
  const steps = [
    "Hoje: aplica a primeira ação do capítulo 1.",
    "Nesta semana: um capítulo por dia, com a ação feita.",
    "No fim da semana: revisa o que funcionou e repete o ciclo.",
    "Travou? Volta no capítulo do erro que te travou e corrige um ponto só.",
  ];
  for (const s of steps) {
    pg.rect(56, y - 16, W - 112, 46, [0.93, 0.97, 1]);
    pg.circle(84, y + 7, 11, t.a);
    pg.line(78, y + 7, 82.5, y + 11.5, WHITE, 2.2);
    pg.line(82.5, y + 11.5, 91, y + 1.5, WHITE, 2.2);
    pg.paragraph(s, 108, y + 11, 11.5, INK, W - 190, 16);
    y += 60;
  }
  y += 16;
  pg.paragraph("Resultado não vem de promessa: vem de aplicação consistente. Boa jornada — e volta neste ebook sempre que precisar revisar o caminho.",
    56, y, 11.5, MUTED, W - 112, 18, "F3");
  return pg;
}

/** Gera o PDF completo do ebook (bytes prontos pra baixar/subir). */
export function buildEbookPdf(p: EbookProduct): Uint8Array {
  const pages = paginateEbook(p);
  const rendered = pages.map((page, i) => {
    const n = i + 1;
    if (page.kind === "capa") return coverPage(p);
    if (page.kind === "sumario") return tocPage(p, page.starts, n, pages.length);
    if (page.kind === "final") return finalPage(p, n, pages.length);
    return chapterPage(p, page, n, pages.length);
  });

  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  // 1 catálogo, 2 páginas, 3-5 fontes; páginas/conteúdos depois.
  const pageIds: number[] = [];
  const contentIds: number[] = [];
  rendered.forEach(pg => {
    const stream = pg.stream();
    contentIds.push(6 + pageIds.length * 2 + 1);
    pageIds.push(6 + pageIds.length * 2);
    void stream;
  });
  add(`<< /Type /Catalog /Pages 2 0 R >>`);
  add(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>`);
  rendered.forEach((pg, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentIds[i]} 0 R >>`);
    const stream = pg.stream();
    add(`<< /Length ${winAnsi(stream).length} >>\nstream\n${stream}\nendstream`);
  });
  const infoId = add(`<< /Title (${escPdf(p.title || "Ebook")}) /Author (AURORA LAB) /Creator (AURORA LAB) >>`);

  let pdf = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  const byteLen = (s: string) => winAnsi(s).length;
  objects.forEach((body, i) => {
    offsets.push(byteLen(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = byteLen(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Uint8Array(winAnsi(pdf));
}

/* ---------------- ZIP store (pack de upload) ---------------- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export type ZipFile = { name: string; data: Uint8Array };
const utf8 = (s: string) => new TextEncoder().encode(s);

/** ZIP sem compressão (store) — abre em qualquer aparelho/plataforma. */
export function buildZip(files: ZipFile[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => new Uint8Array([v & 255, (v >> 8) & 255]);
  const u32 = (v: number) => new Uint8Array([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]);
  const cat = (parts: Uint8Array[]) => {
    const total = parts.reduce((n, x) => n + x.length, 0);
    const out = new Uint8Array(total); let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  };
  for (const f of files) {
    const name = utf8(f.name);
    const crc = crc32(f.data);
    const local = cat([
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(f.data.length), u32(f.data.length), u16(name.length), u16(0), name,
    ]);
    chunks.push(local, f.data);
    central.push(cat([
      u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21),
      u32(crc), u32(f.data.length), u32(f.data.length), u16(name.length),
      u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
    ]));
    offset += local.length + f.data.length;
  }
  const centralBytes = cat(central);
  const end = cat([
    u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(centralBytes.length), u32(offset), u16(0),
  ]);
  return cat([...chunks, centralBytes, end]);
}

/* ---------------- Divulgação pronta ---------------- */

export function promoTexts(p: EbookProduct, price: string, platform: string) {
  const title = p.title || "Meu ebook";
  const priceLine = price ? ` por R$ ${price}` : "";
  return {
    tiktokRoteiro:
`ROTEIRO TIKTOK (30s, sem aparecer se não quiser)
0-3s (texto na tela): "Tu ainda tá travado nisso? Olha isso aqui 👇"
3-12s: mostra a capa do "${title}" e rola o sumário na tela.
12-22s: "São ${p.chapters.length} capítulos, passo a passo, sem enrolação. ${p.subtitle}"
22-30s: "Tá${priceLine} na ${platform}. Link na bio / comenta EU QUERO que eu mando."`,
    tiktokLegenda:
`${title} 📚 ${p.subtitle}\nPasso a passo prático, sem promessa milagrosa — pra quem aplica.\nComenta EU QUERO ou chama no PV 👇\n#ebook #aprendizado #dica #fyp`,
    whatsapp:
`Fala! Acabei de lançar meu ebook "${title}" 📚\n${p.subtitle}\nSão ${p.chapters.length} capítulos práticos${priceLine}, na ${platform}.\nQuer o link? Responde EU QUERO aqui que eu te mando.`,
    status:
`📚 NOVO EBOOK: ${title}\n${p.subtitle}\n${p.chapters.length} capítulos passo a passo${priceLine}\nChama no PV pra pegar o link 👇`,
  };
}

export function uploadSteps(p: EbookProduct, price: string, platform: string): string {
  return `COMO SUBIR "${p.title}" NA ${platform.toUpperCase()}
1. Entra na ${platform} com conta de produtor (adulto responsável, 18+, documento e banco no mesmo CPF/CNPJ).
2. Novo produto → nome: ${p.title}
3. Descrição: cola o texto de "pagina-de-vendas.txt" (ajusta do teu jeito).
4. Preço: R$ ${price || "(define o teu preço)"} — quem decide é tu.
5. Entrega/arquivo: sobe o PDF do ebook (é ele que o comprador recebe).
6. Capa: sobe a imagem "capa.png" do pack.
7. Afiliados: ativa se quiser vender com ajuda de afiliados (comissão tu escolhe).
8. Publica e testa a compra como aluno antes de divulgar.
9. Divulga com os textos de "divulgacao.txt" (TikTok, WhatsApp e status).

Sem promessa milagrosa no anúncio: vende o que o ebook realmente entrega.`;
}

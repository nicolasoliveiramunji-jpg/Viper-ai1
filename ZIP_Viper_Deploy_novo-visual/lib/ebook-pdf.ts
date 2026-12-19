// AURORA LAB — exports editoriais (2026-12-18).
// PDF puro em JS, sem dependência. Visual de livro feito por gente:
// papel quente, tinta, serifada (Times) no texto e nos títulos,
// fio fino, um acento sólido por tema e pranchas ilustradas planas
// emolduradas (rotuladas como ilustrativas). Nada de gradiente
// arco-íris, brilho ou emoji. Serve ebook, curso, checklist,
// planner, kit, página de vendas, capa, roteiro, descrição, bônus
// e upsell — tudo vira PDF bonito pra baixar/subir.

export type EbookChapter = { title: string; lessons?: string[]; content: string };
export type EbookProduct = {
  title: string; subtitle: string; chapters: EbookChapter[];
  salesCopy?: string; cover?: { emoji?: string; gradient?: string; style?: number };
  type?: string;
};

export type EbookPage =
  | { kind: "capa" }
  | { kind: "rosto" }
  | { kind: "sumario"; starts: number[] }
  | { kind: "abertura"; chapter: number }
  | { kind: "capitulo"; chapter: number; first: boolean; paragraphs: string[]; quote?: string; task?: boolean }
  | { kind: "final" };

type RGB = [number, number, number];
const THEMES: Record<string, { a: RGB; b: RGB; dark: RGB; soft: RGB }> = {
  "cyan-purple": { a: [0.05, 0.49, 0.59], b: [0.06, 0.09, 0.16], dark: [0.06, 0.09, 0.16], soft: [0.96, 0.94, 0.90] },
  gold: { a: [0.62, 0.42, 0.12], b: [0.16, 0.11, 0.05], dark: [0.16, 0.11, 0.05], soft: [0.97, 0.94, 0.87] },
  green: { a: [0.12, 0.42, 0.29], b: [0.07, 0.15, 0.11], dark: [0.07, 0.15, 0.11], soft: [0.93, 0.95, 0.92] },
  pink: { a: [0.62, 0.25, 0.38], b: [0.16, 0.08, 0.13], dark: [0.16, 0.08, 0.13], soft: [0.97, 0.93, 0.94] },
};
const themeOf = (p: EbookProduct) => THEMES[p.cover?.gradient || "cyan-purple"] || THEMES["cyan-purple"];
const mix = (c1: RGB, c2: RGB, t: number): RGB => [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t];

export const TYPE_LABEL: Record<string, string> = {
  ebook: "EBOOK", curso: "CURSO", checklist: "CHECKLIST", planner: "PLANNER",
  planilha: "KIT PRÁTICO", "pagina-vendas": "PÁGINA DE VENDAS", capa: "CAPAS",
  roteiro: "ROTEIRO", descricao: "DESCRIÇÃO", bonus: "BÔNUS", upsell: "UPSELL",
};

/** Quebra o conteúdo em parágrafos legíveis. */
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
  return out.length ? out : ["Conteúdo em construção — edita esta parte no AURORA LAB antes de vender."];
}
const firstSentence = (s: string) => {
  const m = s.match(/^[^.!?]{20,140}[.!?]/)?.[0];
  if (m) return m.trim();
  const cut = s.slice(0, 130);
  return (cut.slice(0, cut.lastIndexOf(" ")) + "…").trim();
};
/** Citação da página: primeira frase com substância, sem repetir o título. */
function quoteOf(content: string, title: string): string {
  const sentences = (content.match(/[^.!?]+[.!?]+/g) || []).map(x => x.trim()).filter(x => x.length > 40);
  const pick = sentences.find(x => !x.toLowerCase().startsWith(title.toLowerCase().slice(0, 18))) || sentences[0] || firstSentence(content);
  return pick.length > 150 ? pick.slice(0, pick.slice(0, 150).lastIndexOf(" ")) + "…" : pick;
}

const LINES_PER_PAGE = 30;
const linesOf = (text: string, chars = 88) => Math.max(1, Math.ceil(text.length / chars));

/** Paginação compartilhada entre prévia do editor e PDF. */
export function paginateEbook(p: EbookProduct): EbookPage[] {
  const pages: EbookPage[] = [{ kind: "capa" }];
  const chapterPages: EbookPage[][] = p.chapters.map((c, ci) => {
    const paras = paragraphsOf(c.content);
    const list: EbookPage[] = [{ kind: "abertura", chapter: ci }];
    let cur: string[] = [];
    let used = 4;
    let first = true;
    const flush = (task = false) => {
      list.push({ kind: "capitulo", chapter: ci, first, paragraphs: cur, quote: first ? quoteOf(c.content, c.title) : undefined, task });
      first = false; cur = []; used = 4;
    };
    paras.forEach((para, pi) => {
      const need = linesOf(para) + 1 + (pi === 0 ? 6 : 0); // pull quote na 1ª página
      if (cur.length && used + need > LINES_PER_PAGE) flush();
      cur.push(para); used += need;
    });
    flush(true); // caixa de tarefa no fim do capítulo
    return list;
  });
  const starts: number[] = [];
  let next = 4;
  for (const list of chapterPages) { starts.push(next); next += list.length; }
  pages.push({ kind: "rosto" });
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
  }
  return out;
}
const escPdf = (s: string) => winAnsi(s).map(b =>
  b === 40 ? "\\(" : b === 41 ? "\\)" : b === 92 ? "\\\\" :
  b >= 32 && b < 127 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("");

const W = 595.28, H = 841.89;
const rgb = (c: RGB) => `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`;
type PdfFont = "F1" | "F2" | "F3" | "F4" | "F5" | "F6";
const FONT_W: Record<PdfFont, number> = { F1: 0.5, F2: 0.56, F3: 0.5, F4: 0.48, F5: 0.52, F6: 0.48 };
function wrap(text: string, size: number, maxWidth: number, font: PdfFont = "F1"): string[] {
  const charW = size * FONT_W[font];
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
  rrect(x: number, y: number, w: number, h: number, r: number, c: RGB) {
    const k = 0.5523 * r, top = H - y, bot = H - y - h;
    this.ops.push(`${rgb(c)} rg ${(x + r).toFixed(1)} ${top.toFixed(1)} m ${(x + w - r).toFixed(1)} ${top.toFixed(1)} l ` +
      `${(x + w - r + k).toFixed(1)} ${top.toFixed(1)} ${(x + w).toFixed(1)} ${(top - r + k).toFixed(1)} ${(x + w).toFixed(1)} ${(top - r).toFixed(1)} c ` +
      `${(x + w).toFixed(1)} ${(bot + r).toFixed(1)} l ${(x + w).toFixed(1)} ${(bot + r - k).toFixed(1)} ${(x + w - r + k).toFixed(1)} ${bot.toFixed(1)} ${(x + w - r).toFixed(1)} ${bot.toFixed(1)} c ` +
      `${(x + r).toFixed(1)} ${bot.toFixed(1)} l ${(x + r - k).toFixed(1)} ${bot.toFixed(1)} ${x.toFixed(1)} ${(bot + r - k).toFixed(1)} ${x.toFixed(1)} ${(bot + r).toFixed(1)} c ` +
      `${x.toFixed(1)} ${(top - r).toFixed(1)} l ${x.toFixed(1)} ${(top - r + k).toFixed(1)} ${(x + r - k).toFixed(1)} ${top.toFixed(1)} ${(x + r).toFixed(1)} ${top.toFixed(1)} c h f`);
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
  ring(cx: number, cy: number, r: number, c: RGB, width = 2) {
    const k = 0.5523 * r, y = H - cy;
    this.ops.push(`${rgb(c)} RG ${width} w ${(cx - r).toFixed(1)} ${y.toFixed(1)} m ` +
      `${(cx - r).toFixed(1)} ${(y + k).toFixed(1)} ${(cx - k).toFixed(1)} ${(y + r).toFixed(1)} ${cx.toFixed(1)} ${(y + r).toFixed(1)} c ` +
      `${(cx + k).toFixed(1)} ${(y + r).toFixed(1)} ${(cx + r).toFixed(1)} ${(y + k).toFixed(1)} ${(cx + r).toFixed(1)} ${y.toFixed(1)} c ` +
      `${(cx + r).toFixed(1)} ${(y - k).toFixed(1)} ${(cx + k).toFixed(1)} ${(y - r).toFixed(1)} ${cx.toFixed(1)} ${(y - r).toFixed(1)} c ` +
      `${(cx - k).toFixed(1)} ${(y - r).toFixed(1)} ${(cx - r).toFixed(1)} ${(y - k).toFixed(1)} ${(cx - r).toFixed(1)} ${y.toFixed(1)} c h S`);
  }
  strokeRect(x: number, y: number, w: number, h: number, c: RGB, width = 1) {
    this.ops.push(`${rgb(c)} RG ${width} w ${x.toFixed(1)} ${(H - y).toFixed(1)} ${w.toFixed(1)} ${(-h).toFixed(1)} re S`);
  }
  line(x1: number, y1: number, x2: number, y2: number, c: RGB, width = 1) {
    this.ops.push(`${rgb(c)} RG ${width} w ${x1.toFixed(1)} ${(H - y1).toFixed(1)} m ${x2.toFixed(1)} ${(H - y2).toFixed(1)} l S`);
  }
  /** Gradiente vertical/diagonal em faixas (simula gradiente premium). */
  gradient(x: number, y: number, w: number, h: number, c1: RGB, c2: RGB, bands = 28) {
    for (let i = 0; i < bands; i++) this.rect(x, y + (h * i) / bands, w, h / bands + 1, mix(c1, c2, i / (bands - 1)));
  }
  dots(x: number, y: number, cols: number, rows: number, gap: number, c: RGB, r = 2.2) {
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) this.circle(x + i * gap, y + j * gap, r, c);
  }
  text(s: string, x: number, y: number, size: number, c: RGB, font: PdfFont = "F1", align: "left" | "center" | "right" = "left") {
    const charW = size * FONT_W[font];
    const w = winAnsi(s).length * charW;
    const tx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    this.ops.push(`BT /${font} ${size} Tf ${rgb(c)} rg ${tx.toFixed(1)} ${(H - y).toFixed(1)} Td (${escPdf(s)}) Tj ET`);
  }
  paragraph(s: string, x: number, y: number, size: number, c: RGB, maxWidth: number, leading: number, font: PdfFont = "F1"): number {
    let cy = y;
    for (const ln of wrap(s, size, maxWidth, font)) { this.text(ln, x, cy, size, c, font); cy += leading; }
    return cy;
  }
  /** Parágrafo justificado de livro: espaçamento entre palavras (Tw) + recuo opcional. */
  paragraphJustified(s: string, x: number, y: number, size: number, c: RGB, maxWidth: number, leading: number, font: PdfFont = "F4", indent = 0): number {
    const words = String(s).replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const charW = size * FONT_W[font];
    let cy = y, line: string[] = [], first = true;
    const flush = (last: boolean) => {
      if (!line.length) return;
      const text = line.join(" ");
      const lx = x + (first ? indent : 0), lw = maxWidth - (first ? indent : 0);
      const spaces = Math.max(0, line.length - 1);
      const extra = !last && spaces ? Math.min(3.2, Math.max(0, (lw - text.length * charW) / spaces)) : 0;
      this.ops.push(`BT /${font} ${size} Tf ${rgb(c)} rg ${extra.toFixed(2)} Tw ${lx.toFixed(1)} ${(H - cy).toFixed(1)} Td (${escPdf(text)}) Tj ET`);
      cy += leading; line = []; first = false;
    };
    for (const w of words) {
      const trial = line.length ? line.join(" ") + " " + w : w;
      const lw = maxWidth - (first ? indent : 0);
      if (line.length && trial.length * charW > lw) { flush(false); line = [w]; }
      else line.push(w);
    }
    flush(true);
    return cy;
  }
  /** Grão de papel determinístico (pontinhos quase invisíveis). */
  grain(c: RGB, n = 260) {
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let i = 0; i < n; i++) this.circle(20 + rnd() * (W - 40), 20 + rnd() * (H - 40), 0.7, c);
  }
  stream() { return this.ops.join("\n"); }
}

const WHITE: RGB = [1, 1, 1];
const INK: RGB = [0.13, 0.12, 0.10];
const MUTED: RGB = [0.42, 0.40, 0.36];
const PAPER: RGB = [0.98, 0.97, 0.94];
const LINE: RGB = [0.82, 0.79, 0.71];
const spaced = (s: string) => s.split("").join(" ");

/* -------- Prancha ilustrada plana, emoldurada (arte ilustrativa) -------- */
function illustration(pg: Page, scene: number, x: number, y: number, w: number, h: number, t: ReturnType<typeof themeOf>) {
  const s = ((scene % 6) + 6) % 6;
  const bg = t.soft, ink = t.dark, acc = t.a;
  pg.rect(x, y, w, h, bg);
  const cx = x + w / 2, cy = y + h / 2;
  if (s === 0) { // paisagem
    pg.circle(cx + w * 0.24, y + h * 0.3, h * 0.15, acc);
    pg.poly([[x, y + h], [x + w * 0.34, y + h * 0.42], [x + w * 0.62, y + h]], mix(ink, bg, 0.45));
    pg.poly([[x + w * 0.38, y + h], [x + w * 0.72, y + h * 0.52], [x + w, y + h]], ink);
    pg.poly([[x + w * 0.285, y + h * 0.525], [x + w * 0.34, y + h * 0.42], [x + w * 0.395, y + h * 0.525], [x + w * 0.36, y + h * 0.565], [x + w * 0.32, y + h * 0.565]], PAPER);
    pg.ring(cx + w * 0.24, y + h * 0.3, h * 0.21, mix(acc, bg, 0.45), 1.4);
    pg.line(x + w * 0.14, y + h * 0.44, x + w * 0.2, y + h * 0.38, mix(ink, bg, 0.3), 1.8);
    pg.line(x + w * 0.2, y + h * 0.38, x + w * 0.26, y + h * 0.44, mix(ink, bg, 0.3), 1.8);
    pg.line(x + w * 0.08, y + h * 0.24, x + w * 0.3, y + h * 0.24, mix(ink, bg, 0.4), 2);
    pg.line(x + w * 0.12, y + h * 0.34, x + w * 0.26, y + h * 0.34, mix(ink, bg, 0.55), 2);
  } else if (s === 1) { // foguete
    [[0.16, 0.2], [0.3, 0.42], [0.78, 0.18], [0.86, 0.44], [0.2, 0.68]].forEach(([fx, fy]) =>
      pg.circle(x + w * fx, y + h * fy, 2.4, mix(ink, bg, 0.35)));
    pg.rrect(cx - w * 0.09, y + h * 0.2, w * 0.18, h * 0.42, w * 0.09, PAPER);
    pg.poly([[cx, y + h * 0.07], [cx + w * 0.09, y + h * 0.24], [cx - w * 0.09, y + h * 0.24]], ink);
    pg.circle(cx, y + h * 0.38, w * 0.05, acc);
    pg.poly([[cx - w * 0.12, y + h * 0.5], [cx - w * 0.24, y + h * 0.72], [cx - w * 0.04, y + h * 0.62]], acc);
    pg.poly([[cx + w * 0.12, y + h * 0.5], [cx + w * 0.24, y + h * 0.72], [cx + w * 0.04, y + h * 0.62]], acc);
    pg.poly([[cx - w * 0.06, y + h * 0.63], [cx + w * 0.06, y + h * 0.63], [cx, y + h * 0.9]], mix(acc, PAPER, 0.35));
    pg.line(cx - w * 0.09, y + h * 0.3, cx - w * 0.09, y + h * 0.6, mix(ink, bg, 0.3), 1.2);
    pg.line(cx + w * 0.09, y + h * 0.3, cx + w * 0.09, y + h * 0.6, mix(ink, bg, 0.3), 1.2);
  } else if (s === 2) { // gráfico
    const base = y + h * 0.84;
    pg.line(x + w * 0.1, base, x + w * 0.92, base, ink, 2);
    [0.3, 0.45, 0.4, 0.62, 0.85].forEach((v, i) => {
      const bw = w * 0.1, bx = x + w * 0.15 + i * w * 0.155;
      pg.rect(bx, base - h * v * 0.6, bw, h * v * 0.6, i === 4 ? acc : mix(ink, bg, 0.25 + i * 0.1));
    });
    pg.line(x + w * 0.15, y + h * 0.6, x + w * 0.85, y + h * 0.2, ink, 2.5);
    pg.poly([[x + w * 0.85, y + h * 0.2], [x + w * 0.76, y + h * 0.2], [x + w * 0.85, y + h * 0.31]], ink);
  } else if (s === 3) { // alvo
    pg.circle(cx, cy, h * 0.36, PAPER);
    pg.ring(cx, cy, h * 0.36, ink, 2);
    pg.circle(cx, cy, h * 0.26, acc);
    pg.circle(cx, cy, h * 0.17, PAPER);
    pg.circle(cx, cy, h * 0.08, ink);
    pg.line(cx + h * 0.32, cy - h * 0.32, cx, cy, ink, 3);
    pg.poly([[cx + h * 0.32, cy - h * 0.32], [cx + h * 0.46, cy - h * 0.4], [cx + h * 0.38, cy - h * 0.18]], acc);
  } else if (s === 4) { // prancheta
    pg.rect(cx - w * 0.19, y + h * 0.14, w * 0.38, h * 0.72, PAPER);
    pg.strokeRect(cx - w * 0.19, y + h * 0.14, w * 0.38, h * 0.72, mix(ink, bg, 0.3), 1.2);
    pg.rect(cx - w * 0.08, y + h * 0.08, w * 0.16, h * 0.11, ink);
    [0, 1, 2].forEach(i => {
      const ry = y + h * (0.36 + i * 0.18);
      pg.strokeRect(cx - w * 0.14, ry - 9, 18, 18, ink, 1.6);
      if (i < 2) { pg.line(cx - w * 0.14 + 3, ry, cx - w * 0.14 + 7, ry + 5, acc, 2.6); pg.line(cx - w * 0.14 + 7, ry + 5, cx - w * 0.14 + 15, ry - 6, acc, 2.6); }
      pg.line(cx - w * 0.06, ry, cx + w * 0.12, ry, mix(ink, bg, 0.45), 3);
    });
  } else { // livro aberto
    pg.poly([[cx, y + h * 0.32], [cx - w * 0.33, y + h * 0.22], [cx - w * 0.33, y + h * 0.78], [cx, y + h * 0.88]], PAPER);
    pg.poly([[cx, y + h * 0.32], [cx + w * 0.33, y + h * 0.22], [cx + w * 0.33, y + h * 0.78], [cx, y + h * 0.88]], mix(PAPER, acc, 0.14));
    pg.line(cx, y + h * 0.32, cx, y + h * 0.88, mix(ink, bg, 0.4), 1.6);
    [0.4, 0.52, 0.64].forEach(v => {
      pg.line(cx - w * 0.26, y + h * v, cx - w * 0.06, y + h * (v + 0.045), mix(ink, bg, 0.5), 2.6);
      pg.line(cx + w * 0.06, y + h * (v + 0.045), cx + w * 0.26, y + h * v, mix(ink, bg, 0.5), 2.6);
    });
    pg.circle(cx + w * 0.3, y + h * 0.16, 6, acc);
  }
  pg.strokeRect(x, y, w, h, mix(ink, bg, 0.35), 1.2);
  pg.text("arte ilustrativa", x + w, y + h + 14, 7.5, MUTED, "F6", "right");
}

/* ---------------- Páginas ---------------- */
function coverPage(p: EbookProduct, label: string): Page {
  const t = themeOf(p); const pg = new Page();
  const style = ((p.cover?.style ?? 0) % 4 + 4) % 4;
  // 0 Tinta · 1 Papel · 2 Cor · 3 Clássica (centrada)
  const bg = style === 1 || style === 3 ? PAPER : style === 2 ? t.a : t.dark;
  const fg = style === 1 || style === 3 ? INK : PAPER;
  const muted = style === 1 || style === 3 ? MUTED : mix(fg, bg, 0.35);
  const center = style === 3;
  pg.rect(0, 0, W, H, bg);
  pg.grain(mix(bg, fg, 0.07));
  pg.text((p.title || "A").trim().charAt(0).toUpperCase(), W - 118, 300, 230, mix(bg, fg, 0.08), "F4", "center");
  pg.rect(0, 0, 9, H, mix(bg, [0, 0, 0], 0.35));
  pg.rect(9, 0, 3, H, mix(bg, PAPER, 0.22));
  pg.strokeRect(28, 28, W - 56, H - 56, mix(fg, bg, 0.62), 1);
  pg.strokeRect(35, 35, W - 70, H - 70, mix(fg, bg, 0.78), 0.7);
  const M = 56, CW = W - M * 2;
  pg.line(M, 64, W - M, 64, mix(fg, bg, 0.55), 1);
  pg.text(spaced(label), center ? W / 2 : M, 92, 10, fg, "F2", center ? "center" : "left");
  if (!center) pg.text(spaced("AURORA LAB"), W - M, 92, 9, muted, "F2", "right");
  let y = 196;
  const titleLines = wrap(p.title || "Meu produto", 44, CW, "F4").slice(0, 4);
  for (const ln of titleLines) { pg.text(ln, center ? W / 2 : M, y, 44, fg, "F4", center ? "center" : "left"); y += 52; }
  pg.rect(center ? W / 2 - 22 : M, y - 34, 44, 3.5, style === 2 ? fg : t.a);
  y += 6;
  if (p.subtitle) {
    const subLines = wrap(p.subtitle, 15.5, CW - 30, "F6").slice(0, 3);
    for (const ln of subLines) { pg.text(ln, center ? W / 2 : M, y, 15.5, muted, "F6", center ? "center" : "left"); y += 23; }
  }
  illustration(pg, 5, M, Math.max(y + 34, 470), CW, 218, t);
  pg.line(M, H - 96, W - M, H - 96, mix(fg, bg, 0.55), 1);
  pg.text(`${p.chapters.length} partes · passo a passo prático`, center ? W / 2 : M, H - 66, 11.5, fg, "F5", center ? "center" : "left");
  if (!center) pg.text("Criado com AURORA LAB", W - M, H - 66, 10, muted, "F4", "right");
  return pg;
}

function headerFooter(pg: Page, p: EbookProduct, n: number, total: number) {
  pg.strokeRect(30, 30, W - 60, H - 60, mix(LINE, PAPER, 0.35), 0.8);
  pg.text(spaced((p.title || "Produto").slice(0, 42).toUpperCase()), 56, 46, 7.5, MUTED, "F2");
  pg.line(56, 58, W - 56, 58, LINE, 1);
  pg.line(56, H - 58, W - 56, H - 58, LINE, 1);
  pg.text("AURORA LAB", 56, H - 38, 8, MUTED, "F2");
  pg.text(`${n} de ${total}`, W - 56, H - 38, 9.5, MUTED, "F4", "right");
}

function rostoPage(p: EbookProduct, label: string, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER); pg.grain(mix(PAPER, INK, 0.05), 180);
  headerFooter(pg, p, n, total);
  pg.text(spaced(label), W / 2, 150, 10, t.a, "F2", "center");
  let y = 218;
  for (const ln of wrap(p.title || "Meu produto", 34, W - 170, "F4").slice(0, 4)) { pg.text(ln, W / 2, y, 34, INK, "F4", "center"); y += 42; }
  pg.rect(W / 2 - 22, y - 24, 44, 3.5, t.a); y += 16;
  if (p.subtitle) for (const ln of wrap(p.subtitle, 14.5, W - 190, "F6").slice(0, 3)) { pg.text(ln, W / 2, y, 14.5, MUTED, "F6", "center"); y += 22; }
  y = Math.max(y + 44, 470);
  pg.line(120, y, W - 120, y, LINE, 1); y += 34;
  pg.text(spaced("COMO USAR"), W / 2, y, 9.5, t.a, "F2", "center"); y += 30;
  y = pg.paragraphJustified("Lê uma parte por vez e aplica a ação dela antes de passar pra próxima. No fim de cada parte tem uma tarefa curta: é ela que transforma leitura em resultado. Sem promessa milagrosa — o que muda é o que tu faz com o material.", 120, y, 12, [0.25, 0.23, 0.2], W - 240, 19, "F4");
  pg.line(120, H - 150, W - 120, H - 150, LINE, 1);
  pg.text(`${p.chapters.length} partes · edição prática`, W / 2, H - 118, 11, MUTED, "F6", "center");
  pg.text(spaced("AURORA LAB"), W / 2, H - 92, 9, MUTED, "F2", "center");
  return pg;
}

function tocPage(p: EbookProduct, starts: number[], n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  pg.text(spaced("SUMÁRIO"), 56, 116, 10, t.a, "F2");
  pg.text("O que tu vai aprender", 56, 156, 30, INK, "F4");
  pg.rect(56, 172, 44, 3.5, t.a);
  let y = 226;
  p.chapters.forEach((c, i) => {
    if (i % 2 === 0) pg.rect(48, y - 26, W - 96, 52, mix(t.soft, PAPER, 0.45));
    pg.text(String(i + 1).padStart(2, "0"), 56, y, 12, t.a, "F2");
    const title = wrap(c.title, 15, W - 210, "F5").slice(0, 1)[0] || c.title;
    pg.text(title, 96, y, 15, INK, "F5");
    for (let dx = 96 + title.length * 15 * FONT_W.F5 + 12; dx < W - 92; dx += 9) pg.circle(dx, y - 3, 1.1, LINE);
    pg.text(String(starts[i] ?? ""), W - 56, y, 13, MUTED, "F4", "right");
    if (c.lessons?.length) pg.text(c.lessons.slice(0, 3).join("  ·  ").slice(0, 78), 96, y + 19, 10, MUTED, "F4");
    y += 58;
    pg.line(56, y - 22, W - 56, y - 22, LINE, 0.7);
  });
  const boxY = Math.min(y + 16, H - 190);
  pg.rect(56, boxY, 3.5, 92, t.a);
  pg.text("Como usar este material", 78, boxY + 22, 14.5, INK, "F5");
  pg.paragraph("Uma parte por vez, aplicando a ação dela antes de passar pra próxima. Quem só lê não muda nada; quem aplica um passo por dia chega no fim com o resultado andando.",
    78, boxY + 46, 11, MUTED, W - 150, 16.5, "F4");
  return pg;
}

function openerPage(p: EbookProduct, ci: number, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  const c = p.chapters[ci];
  pg.rect(0, 0, W, H, t.dark);
  pg.strokeRect(28, 28, W - 56, H - 56, mix(PAPER, t.dark, 0.72), 1);
  pg.strokeRect(35, 35, W - 70, H - 70, mix(PAPER, t.dark, 0.85), 0.7);
  pg.line(56, 64, W - 56, 64, mix(PAPER, t.dark, 0.6), 1);
  pg.text(spaced(`PARTE ${ci + 1} DE ${p.chapters.length}`), 56, 92, 10, mix(PAPER, t.dark, 0.25), "F2");
  pg.text(String(ci + 1).padStart(2, "0"), 50, 252, 150, t.a, "F4");
  let y = 330;
  for (const ln of wrap(c.title, 36, W - 112, "F4").slice(0, 3)) { pg.text(ln, 56, y, 36, PAPER, "F4"); y += 44; }
  pg.rect(56, y - 28, 44, 3.5, t.a);
  illustration(pg, ci, 56, y + 2, W - 112, 196, t);
  y += 248;
  const lede = firstSentence(c.content || "");
  if (lede && !c.lessons?.length) { y = pg.paragraphJustified(lede, 56, y, 13, mix(PAPER, t.dark, 0.18), W - 112, 20, "F6"); y += 18; }
  if (c.lessons?.length) {
    pg.text(spaced("NESTA PARTE"), 56, y, 9.5, mix(PAPER, t.dark, 0.3), "F2"); y += 30;
    c.lessons.slice(0, 5).forEach((l, j) => {
      pg.text(`${j + 1}.`, 56, y, 12, t.a, "F5");
      pg.text(l.slice(0, 76), 82, y, 12.5, mix(PAPER, t.dark, 0.12), "F4");
      y += 25;
    });
  }
  pg.text(`${n} de ${total}`, W - 56, H - 38, 9.5, mix(PAPER, t.dark, 0.45), "F4", "right");
  return pg;
}

function chapterPage(p: EbookProduct, page: Extract<EbookPage, { kind: "capitulo" }>, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  const c = p.chapters[page.chapter];
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  let y = 104;
  pg.text(spaced(`PARTE ${page.chapter + 1}`), 56, y, 9.5, t.a, "F2");
  y += 30;
  if (page.first) {
    for (const ln of wrap(c.title, 27, W - 112, "F4").slice(0, 2)) { pg.text(ln, 56, y, 27, INK, "F4"); y += 34; }
    pg.rect(56, y - 22, 44, 3.5, t.a);
    y += 14;
  }
  page.paragraphs.forEach((para, pi) => {
    if (pi === 0 && page.first) { // capitular serifada, sem caixinha
      pg.text(para.charAt(0).toUpperCase(), 56, y + 22, 44, t.a, "F4");
      y = pg.paragraphJustified(para.slice(1), 98, y, 11.8, [0.2, 0.19, 0.16], W - 154, 18, "F4");
    } else {
      y = pg.paragraphJustified(para, 56, y, 11.8, [0.2, 0.19, 0.16], W - 112, 18, "F4", pi > 0 ? 18 : 0);
    }
    y += pi === 0 ? 13 : 6;
    if (pi === 0 && page.quote && y < H - 250) { // citação em itálico com fio
      const qLines = wrap(`“${page.quote}”`, 15.5, W - 170, "F6").slice(0, 3);
      const boxH = qLines.length * 22 + 8;
      pg.rect(56, y - 14, 3.5, boxH, t.a);
      pg.text("“", 62, y + 16, 30, mix(t.a, PAPER, 0.35), "F4");
      qLines.forEach((ln, j) => pg.text(ln, 80, y + 4 + j * 22, 15.5, INK, "F6"));
      y += boxH + 24;
    }
  });
  if (page.task && y < H - 160) { // tarefa: caixa de fio fino
    const boxH = 96;
    pg.rect(56, y, W - 112, boxH, mix(t.soft, PAPER, 0.4));
    pg.strokeRect(56, y, W - 112, boxH, LINE, 1.2);
    pg.rect(56, y, 3.5, boxH, t.a);
    pg.strokeRect(80, y + 26, 20, 20, t.a, 1.8);
    pg.text("Tarefa desta parte", 116, y + 36, 14.5, INK, "F5");
    pg.paragraph("Antes de virar a página: escolhe UMA ação desta parte e faz hoje, mesmo imperfeita. Marca a caixinha quando terminar.",
      116, y + 60, 11, MUTED, W - 196, 16.5, "F4");
  }
  return pg;
}

function finalPage(p: EbookProduct, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  pg.text(spaced("PRÓXIMOS PASSOS"), 56, 116, 10, t.a, "F2");
  pg.text("Agora é contigo", 56, 158, 34, INK, "F4");
  pg.rect(56, 176, 44, 3.5, t.a);
  let y = 216;
  y = pg.paragraphJustified("Tu chegou no fim — mas material bom é o que sai do papel. Volta na parte 1, escolhe a primeira ação e faz ela hoje. Depois repete: um passo por dia, medindo o que funcionou.",
    56, y, 12.5, [0.2, 0.19, 0.16], W - 112, 19.5, "F4");
  illustration(pg, 1, 56, y + 18, W - 112, 190, t);
  y += 258;
  const steps = [
    "Hoje: aplica a primeira ação da parte 1.",
    "Nesta semana: uma parte por dia, com a ação feita.",
    "No fim da semana: revisa o que funcionou e repete o ciclo.",
    "Travou? Volta na parte do erro e corrige um ponto só.",
  ];
  steps.forEach((st, i) => {
    pg.line(56, y - 20, W - 56, y - 20, LINE, 0.8);
    pg.strokeRect(56, y - 9, 18, 18, t.a, 1.6);
    pg.text(String(i + 1).padStart(2, "0"), 84, y + 6, 12, t.a, "F2");
    pg.paragraph(st, 118, y + 6, 12.5, INK, W - 190, 17, "F4");
    y += 52;
  });
  pg.line(56, y - 20, W - 56, y - 20, LINE, 0.8);
  pg.paragraph("Resultado não vem de promessa: vem de aplicação consistente. Boa jornada.",
    56, y + 16, 12.5, MUTED, W - 112, 18, "F6");
  return pg;
}

/* -------- Páginas especiais por ferramenta -------- */
function specialHeader(pg: Page, eyebrow: string, title: string, t: ReturnType<typeof themeOf>) {
  pg.rect(0, 0, W, H, PAPER);
  pg.text(spaced(eyebrow), 56, 92, 10, t.a, "F2");
  pg.text(title, 56, 130, 29, INK, "F4");
  pg.rect(56, 148, 44, 3.5, t.a);
}

function specialPages(p: EbookProduct, type: string): Page[] {
  const t = themeOf(p); const out: Page[] = [];
  const items = p.chapters.flatMap(c => (c.lessons?.length ? c.lessons : [c.title]));
  if (type === "checklist" || type === "bonus") {
    const pg = new Page();
    specialHeader(pg, type === "bonus" ? "BÔNUS PRA APLICAR" : "CHECKLIST PRA MARCAR", "Marca conforme for fazendo", t);
    let y = 204;
    items.slice(0, 13).forEach((it) => {
      pg.strokeRect(56, y - 15, 20, 20, t.a, 1.6);
      pg.paragraph(it.slice(0, 96), 94, y, 12.5, INK, W - 170, 17, "F4");
      y += 34;
      pg.line(56, y - 12, W - 56, y - 12, LINE, 0.7);
      y += 16;
    });
    out.push(pg);
  }
  if (type === "planner") {
    const pg = new Page();
    specialHeader(pg, "PLANNER SEMANAL", "Tua semana num olhar", t);
    ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"].forEach((d, i) => {
      const y = 188 + i * 82;
      pg.text(d, 56, y + 24, 12, t.a, "F2");
      pg.line(112, y + 24, W - 56, y + 24, LINE, 1);
      pg.line(112, y + 52, W - 56, y + 52, LINE, 1);
    });
    out.push(pg);
    const pg2 = new Page();
    specialHeader(pg2, "HÁBITOS DO MÊS", "Marca um X por dia", t);
    items.slice(0, 8).forEach((it, i) => {
      const y = 204 + i * 68;
      pg2.paragraph(it.slice(0, 34), 56, y + 4, 12, INK, 168, 16, "F5");
      for (let d = 0; d < 14; d++) pg2.strokeRect(238 + d * 21, y - 12, 16, 16, LINE, 1);
    });
    out.push(pg2);
  }
  if (type === "planilha") {
    const pg = new Page();
    specialHeader(pg, "KIT PRÁTICO", "Modelos pra preencher", t);
    let y = 190;
    p.chapters.slice(0, 4).forEach((c) => {
      pg.text(c.title.slice(0, 58), 56, y, 14.5, INK, "F5");
      y += 14;
      [0, 1, 2].forEach(() => {
        [56, 216, 376].forEach(x => pg.strokeRect(x, y, 150, 32, LINE, 1));
        y += 40;
      });
      y += 22;
    });
    out.push(pg);
  }
  if (type === "capa") {
    const pg = new Page();
    pg.rect(0, 0, W, H, t.dark);
    pg.text(spaced("CONCEITOS DE CAPA"), 56, 84, 10, mix(PAPER, t.dark, 0.3), "F2");
    pg.text("Escolhe o teu estilo", 56, 122, 30, PAPER, "F4");
    const names = ["Tinta", "Papel", "Cor", "Clássica"];
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const x = 56 + (sIdx % 2) * 256, y = 156 + Math.floor(sIdx / 2) * 330;
      const bg = sIdx === 1 || sIdx === 3 ? PAPER : sIdx === 2 ? t.a : mix(t.dark, PAPER, 0.08);
      const fg = sIdx === 1 || sIdx === 3 ? INK : PAPER;
      pg.rect(x, y, 228, 300, bg);
      pg.strokeRect(x, y, 228, 300, mix(fg, bg, 0.6), 1);
      pg.text(spaced(TYPE_LABEL[p.type || "ebook"] || "EBOOK"), x + 20, y + 36, 8, fg, "F2");
      illustration(pg, sIdx + 1, x + 20, y + 52, 188, 96, t);
      wrap(p.title, 19, 188, "F4").slice(0, 3).forEach((ln, j) =>
        pg.text(ln, x + 20, y + 196 + j * 24, 19, fg, "F4"));
      pg.rect(x + 20, y + 268, 30, 3, sIdx === 2 ? fg : t.a);
      pg.text(names[sIdx], x + 20, y + 290, 10.5, fg, "F5");
    }
    out.push(pg);
  }
  if (type === "roteiro") {
    const pg = new Page();
    specialHeader(pg, "ROTEIRO DE GRAVAÇÃO", "Cena a cena, sem travar", t);
    let y = 196;
    p.chapters.slice(0, 6).forEach((c, i) => {
      pg.text(String(i + 1).padStart(2, "0"), 56, y, 13, t.a, "F2");
      pg.text(c.title.slice(0, 52), 96, y, 15, INK, "F5");
      pg.paragraph((c.lessons || []).join("  ·  ").slice(0, 150) || firstSentence(c.content), 96, y + 24, 11, MUTED, W - 170, 16, "F4");
      y += 66;
      pg.line(56, y - 18, W - 56, y - 18, LINE, 0.7);
      y += 14;
    });
    out.push(pg);
  }
  if (type === "pagina-vendas" || type === "descricao" || type === "upsell") {
    const pg = new Page();
    pg.rect(0, 0, W, H, PAPER);
    pg.line(56, 64, W - 56, 64, LINE, 1);
    pg.text(spaced(TYPE_LABEL[type]), 56, 92, 10, t.a, "F2");
    let y = 152;
    for (const ln of wrap(p.title, 36, W - 112, "F4").slice(0, 3)) { pg.text(ln, 56, y, 36, INK, "F4"); y += 44; }
    pg.rect(56, y - 28, 44, 3.5, t.a);
    y = pg.paragraph(p.subtitle, 56, y + 4, 14.5, MUTED, W - 140, 21, "F6");
    illustration(pg, type === "upsell" ? 1 : 3, 56, y + 18, W - 112, 168, t);
    y += 224;
    y = pg.paragraph((p.salesCopy || "").slice(0, 1100), 56, y, 12, [0.2, 0.19, 0.16], W - 112, 18.5, "F4");
    const ctaY = Math.min(y + 22, H - 140);
    pg.rect(56, ctaY, W - 112, 54, t.dark);
    pg.text("QUERO GARANTIR O MEU", W / 2, ctaY + 34, 14, PAPER, "F2", "center");
    pg.text("Troca o botão pelo checkout da tua plataforma.", W / 2, ctaY + 82, 10.5, MUTED, "F6", "center");
    out.push(pg);
  }
  if (type === "curso") {
    const pg = new Page();
    specialHeader(pg, "GRADE DO CURSO", "Módulos e aulas", t);
    let y = 196;
    p.chapters.forEach((c, i) => {
      pg.text(`Módulo ${i + 1}`, 56, y, 11, t.a, "F2");
      pg.text(c.title.slice(0, 52), 140, y, 15, INK, "F5");
      y += 28;
      (c.lessons || []).slice(0, 5).forEach(l => {
        pg.poly([[140, y - 9], [140, y + 1], [149, y - 4]], t.a);
        pg.text(l.slice(0, 70), 162, y, 12, [0.2, 0.19, 0.16], "F4");
        y += 25;
      });
      y += 12;
      pg.line(56, y - 14, W - 56, y - 14, LINE, 0.7);
      y += 16;
    });
    out.push(pg);
  }
  return out;
}

function renderPdf(p: EbookProduct, rendered: Page[]): Uint8Array {
  const objects: string[] = [];
  const add = (body: string) => { objects.push(body); return objects.length; };
  const pageIds: number[] = []; const contentIds: number[] = [];
  rendered.forEach(() => { contentIds.push(9 + pageIds.length * 2 + 1); pageIds.push(9 + pageIds.length * 2); });
  add(`<< /Type /Catalog /Pages 2 0 R >>`);
  add(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>`);
  add(`<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>`);
  rendered.forEach((pg, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R /F5 7 0 R /F6 8 0 R >> >> /Contents ${contentIds[i]} 0 R >>`);
    const stream = pg.stream();
    add(`<< /Length ${winAnsi(stream).length} >>\nstream\n${stream}\nendstream`);
  });
  const infoId = add(`<< /Title (${escPdf(p.title || "Produto")}) /Author (AURORA LAB) /Creator (AURORA LAB) >>`);
  let pdf = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  const byteLen = (s: string) => winAnsi(s).length;
  objects.forEach((body, i) => { offsets.push(byteLen(pdf)); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xrefAt = byteLen(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return new Uint8Array(winAnsi(pdf));
}

/** PDF completo de qualquer ferramenta do LAB. */
export function buildProductPdf(p: EbookProduct, type = p.type || "ebook"): Uint8Array {
  const label = TYPE_LABEL[type] || "EBOOK";
  const pages = paginateEbook(p);
  const special = specialPages(p, type);
  const total = pages.length + special.length;
  const rendered: Page[] = [];
  pages.forEach((page, i) => {
    const n = i + 1;
    if (page.kind === "capa") rendered.push(coverPage(p, label));
    else if (page.kind === "rosto") rendered.push(rostoPage(p, label, n, total));
    else if (page.kind === "sumario") rendered.push(tocPage(p, page.starts, n, total));
    else if (page.kind === "abertura") rendered.push(openerPage(p, page.chapter, n, total));
    else if (page.kind === "final") { rendered.push(...special); rendered.push(finalPage(p, total, total)); }
    else rendered.push(chapterPage(p, page, n, total));
  });
  return renderPdf(p, rendered);
}
export function buildEbookPdf(p: EbookProduct): Uint8Array { return buildProductPdf(p, "ebook"); }
export function productPageCount(p: EbookProduct, type = p.type || "ebook"): number {
  return paginateEbook(p).length + specialPages(p, type).length;
}

/** Página de vendas HTML editorial (arquivo único, sem dependência). */
export function salesPageHtml(p: EbookProduct, price: string, platform: string): string {
  const esc = (s: string) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const accents: Record<string, string> = {
    "cyan-purple": "#0e7c96", gold: "#9e6b1e", green: "#1f6b4a", pink: "#9e3f5f",
  };
  const acc = accents[p.cover?.gradient || "cyan-purple"] || accents["cyan-purple"];
  const chapters = p.chapters.map((c, i) => `<div class="mod"><span class="num">${String(i + 1).padStart(2, "0")}</span><div><h3>${esc(c.title)}</h3><p>${(c.lessons || []).map(esc).join(" · ")}</p></div></div>`).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title><style>
*{box-sizing:border-box}body{margin:0;font-family:Georgia,'Times New Roman',serif;background:#faf7f0;color:#23201a;line-height:1.7}
.hero{max-width:820px;margin:auto;padding:72px 22px 8px;text-align:left}
.kicker{font-family:Arial,sans-serif;font-size:.7rem;font-weight:700;letter-spacing:.24em;text-transform:uppercase;color:${acc};border-top:1px solid #d8d0bc;padding-top:18px}
h1{font-size:clamp(2.4rem,6vw,4rem);font-weight:400;line-height:1.08;margin:22px 0 14px}
.rule{width:48px;height:4px;background:${acc};margin:26px 0}
.sub{color:#5c574c;font-size:1.18rem;font-style:italic;max-width:620px;margin:0}
.cover{width:min(290px,74vw);aspect-ratio:3/4.2;margin:48px 0 8px;background:#10182a;color:#f4f0e6;border-radius:3px 10px 10px 3px;padding:28px 28px 28px 36px;display:flex;flex-direction:column;box-shadow:0 34px 56px -30px rgba(20,16,8,.55);position:relative}
.cover::before{content:"";position:absolute;left:0;top:0;bottom:0;width:7px;background:linear-gradient(90deg,rgba(0,0,0,.4),rgba(255,255,255,.16) 60%,rgba(0,0,0,.15));border-radius:3px 0 0 3px}
.cover .k{font-family:Arial,sans-serif;font-size:.65rem;font-weight:700;letter-spacing:.24em;text-transform:uppercase;opacity:.7}
.cover h2{margin:auto 0 0;font-size:1.85rem;font-weight:400;line-height:1.15}
.cover .r{width:38px;height:3px;background:${acc};margin:16px 0}
.cover p{color:rgba(244,240,230,.75);font-style:italic;margin:0}
.cover::after{content:"";position:absolute;inset:10px 10px 10px 16px;border:1px solid rgba(244,240,230,.18);border-radius:2px;pointer-events:none}
.plate{height:104px;margin-top:26px;border:1px solid rgba(244,240,230,.3);border-radius:3px;position:relative;background:radial-gradient(circle at 76% 30%,${acc} 0 15px,transparent 16px),linear-gradient(155deg,transparent 52%,rgba(244,240,230,.35) 53%),linear-gradient(25deg,transparent 58%,rgba(244,240,230,.8) 59%),#f4f0e6}
.plate span{position:absolute;right:7px;bottom:5px;font-size:.62rem;font-style:italic;color:rgba(16,24,42,.62)}
.wrap{max-width:820px;margin:auto;padding:36px 22px 80px}
.copy{white-space:pre-wrap;font-size:1.05rem;border-top:1px solid #d8d0bc;padding-top:34px}
h2.sec{font-size:2rem;font-weight:400;margin:54px 0 8px}
.mod{display:flex;gap:20px;align-items:flex-start;padding:20px 0;border-bottom:1px solid #e2dac6}
.num{font-family:Arial,sans-serif;font-weight:700;font-size:.8rem;color:${acc};padding-top:6px}
.mod h3{margin:0 0 4px;font-weight:400;font-size:1.25rem}.mod p{margin:0;color:#6b6656;font-size:.95rem}
.price{margin:52px 0 18px}.price span{font-family:Arial,sans-serif;font-size:.7rem;font-weight:700;letter-spacing:.22em;text-transform:uppercase;color:#8a8271;display:block}
.price b{font-size:3.2rem;font-weight:400}
.cta{display:block;text-align:center;background:#10182a;color:#f4f0e6;text-decoration:none;font-family:Arial,sans-serif;font-weight:700;letter-spacing:.06em;font-size:1rem;padding:20px;border-radius:10px}
.cta:hover{opacity:.88}
.note{text-align:center;color:#8a8271;font-size:.9rem;font-style:italic;margin-top:16px}
</style></head><body>
<header class="hero"><p class="kicker">${esc(TYPE_LABEL[p.type || "ebook"] || "EBOOK")} · Aurora Lab</p>
<h1>${esc(p.title)}</h1><div class="rule"></div><p class="sub">${esc(p.subtitle)}</p>
<div class="cover"><span class="k">${esc(TYPE_LABEL[p.type || "ebook"] || "EBOOK")}</span><div class="plate"><span>arte ilustrativa</span></div><h2>${esc(p.title)}</h2><div class="r"></div><p>${esc(p.subtitle)}</p></div></header>
<main class="wrap"><div class="copy">${esc(p.salesCopy || "")}</div>
<h2 class="sec">O que tu vai aprender</h2>${chapters}
<div class="price"><span>Investimento</span><b>R$ ${esc(price || "")}</b></div>
<a class="cta" href="#">QUERO GARANTIR O MEU</a>
<p class="note">Troca o botão pelo checkout da ${esc(platform)}. Sem promessa milagrosa: resultado vem de aplicar.</p>
</main></body></html>`;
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
0-3s (texto na tela): "Tu ainda tá travado nisso? Olha isso aqui"
3-12s: mostra a capa do "${title}" e rola o sumário na tela.
12-22s: "São ${p.chapters.length} capítulos, passo a passo, sem enrolação. ${p.subtitle}"
22-30s: "Tá${priceLine} na ${platform}. Link na bio / comenta EU QUERO que eu mando."`,
    tiktokLegenda:
`${title} — ${p.subtitle}\nPasso a passo prático, sem promessa milagrosa — pra quem aplica.\nComenta EU QUERO ou chama no PV\n#ebook #aprendizado #dica #fyp`,
    whatsapp:
`Fala! Acabei de lançar meu ebook "${title}"\n${p.subtitle}\nSão ${p.chapters.length} capítulos práticos${priceLine}, na ${platform}.\nQuer o link? Responde EU QUERO aqui que eu te mando.`,
    status:
`NOVO EBOOK: ${title}\n${p.subtitle}\n${p.chapters.length} capítulos passo a passo${priceLine}\nChama no PV pra pegar o link`,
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

// AURORA LAB — exports premium de verdade (2026-12-17).
// PDF puro em JS, sem dependência, com arte vetorial embutida
// (ilustrações desenhadas no próprio PDF, rotuladas como ilustrativas
// quando aparecem): capas com variações, abertura de capítulo,
// pull quotes, caixas de tarefa/checklist, sumário desenhado e
// página final. Serve ebook, curso, checklist, planner, kit, página
// de vendas, capa, roteiro, descrição, bônus e upsell — tudo vira
// PDF bonito pra baixar/subir, nada de texto paia.

export type EbookChapter = { title: string; lessons?: string[]; content: string };
export type EbookProduct = {
  title: string; subtitle: string; chapters: EbookChapter[];
  salesCopy?: string; cover?: { emoji?: string; gradient?: string; style?: number };
  type?: string;
};

export type EbookPage =
  | { kind: "capa" }
  | { kind: "sumario"; starts: number[] }
  | { kind: "abertura"; chapter: number }
  | { kind: "capitulo"; chapter: number; first: boolean; paragraphs: string[]; quote?: string; task?: boolean }
  | { kind: "final" };

type RGB = [number, number, number];
const THEMES: Record<string, { a: RGB; b: RGB; dark: RGB; soft: RGB }> = {
  "cyan-purple": { a: [0.13, 0.83, 0.93], b: [0.58, 0.3, 0.95], dark: [0.02, 0.06, 0.13], soft: [0.9, 0.97, 1] },
  gold: { a: [0.98, 0.75, 0.25], b: [0.92, 0.3, 0.35], dark: [0.1, 0.05, 0.02], soft: [1, 0.96, 0.88] },
  green: { a: [0.2, 0.9, 0.6], b: [0.05, 0.6, 0.75], dark: [0.02, 0.09, 0.07], soft: [0.9, 1, 0.95] },
  pink: { a: [0.98, 0.45, 0.75], b: [0.65, 0.3, 0.95], dark: [0.1, 0.03, 0.12], soft: [1, 0.92, 0.97] },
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
const firstSentence = (s: string) => (s.match(/^[^.!?]{20,140}[.!?]/)?.[0] || s.slice(0, 130)).trim();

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
      list.push({ kind: "capitulo", chapter: ci, first, paragraphs: cur, quote: first ? firstSentence(paras[0] || "") : undefined, task });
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
  let next = 3;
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
  }
  return out;
}
const escPdf = (s: string) => winAnsi(s).map(b =>
  b === 40 ? "\\(" : b === 41 ? "\\)" : b === 92 ? "\\\\" :
  b >= 32 && b < 127 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("");

const W = 595.28, H = 841.89;
const rgb = (c: RGB) => `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`;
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

/* -------- Ilustrações vetoriais embutidas (arte ilustrativa) -------- */
function illustration(pg: Page, scene: number, x: number, y: number, w: number, h: number, t: ReturnType<typeof themeOf>) {
  const s = ((scene % 6) + 6) % 6;
  // fundo arredondado com gradiente
  pg.rrect(x, y, w, h, 22, mix(t.b, t.dark, 0.3));
  for (let i = 0; i < 22; i++) { // gradiente respeitando os cantos arredondados
    const yy = y + (h * i) / 22, bh = h / 22 + 1;
    const edge = Math.min(yy - y, y + h - yy - bh);
    const inset = edge < 22 ? 22 - Math.sqrt(Math.max(0, 22 * 22 - (22 - Math.max(0, edge)) ** 2)) : 0;
    pg.rect(x + inset, yy, w - inset * 2, bh, mix(mix(t.b, t.dark, 0.2), mix(t.a, t.dark, 0.45), i / 21));
  }
  const cx = x + w / 2, cy = y + h / 2;
  if (s === 0) { // paisagem: sol + montanhas
    pg.circle(cx + w * 0.22, y + h * 0.3, h * 0.16, [1, 0.85, 0.4]);
    pg.poly([[x, y + h], [x + w * 0.34, y + h * 0.42], [x + w * 0.62, y + h]], mix(t.dark, t.a, 0.35));
    pg.poly([[x + w * 0.38, y + h], [x + w * 0.72, y + h * 0.5], [x + w, y + h]], mix(t.dark, t.b, 0.45));
    pg.poly([[x + w * 0.28, y + h * 0.52], [x + w * 0.34, y + h * 0.42], [x + w * 0.4, y + h * 0.52], [x + w * 0.36, y + h * 0.56], [x + w * 0.32, y + h * 0.56]], WHITE);
  } else if (s === 1) { // foguete
    pg.dots(x + 26, y + 24, 4, 3, 22, [1, 1, 1], 1.8);
    pg.rrect(cx - w * 0.11, y + h * 0.2, w * 0.22, h * 0.42, w * 0.11, WHITE); pg.poly([[cx, y + h * 0.08], [cx + w * 0.11, y + h * 0.24], [cx - w * 0.11, y + h * 0.24]], WHITE);
    pg.circle(cx, y + h * 0.36, w * 0.055, t.a);
    pg.poly([[cx - w * 0.14, y + h * 0.52], [cx - w * 0.26, y + h * 0.74], [cx - w * 0.05, y + h * 0.64]], t.b);
    pg.poly([[cx + w * 0.14, y + h * 0.52], [cx + w * 0.26, y + h * 0.74], [cx + w * 0.05, y + h * 0.64]], t.b);
    pg.poly([[cx - w * 0.07, y + h * 0.64], [cx + w * 0.07, y + h * 0.64], [cx, y + h * 0.92]], [1, 0.62, 0.25]);
  } else if (s === 2) { // gráfico subindo
    const base = y + h * 0.82;
    [0.3, 0.45, 0.4, 0.62, 0.85].forEach((v, i) => {
      const bw = w * 0.11, bx = x + w * 0.14 + i * w * 0.155;
      pg.rrect(bx, base - h * v * 0.62, bw, h * v * 0.62, 6, i === 4 ? [1, 0.85, 0.4] : mix(WHITE, t.a, 0.35));
    });
    pg.line(x + w * 0.14, y + h * 0.62, x + w * 0.86, y + h * 0.2, WHITE, 4);
    pg.poly([[x + w * 0.86, y + h * 0.2], [x + w * 0.76, y + h * 0.2], [x + w * 0.86, y + h * 0.32]], WHITE);
  } else if (s === 3) { // alvo
    pg.circle(cx, cy, h * 0.36, WHITE);
    pg.circle(cx, cy, h * 0.27, t.b);
    pg.circle(cx, cy, h * 0.18, WHITE);
    pg.circle(cx, cy, h * 0.09, t.a);
    pg.line(cx + h * 0.3, cy - h * 0.3, cx, cy, [1, 0.85, 0.4], 5);
    pg.poly([[cx + h * 0.3, cy - h * 0.3], [cx + h * 0.42, cy - h * 0.38], [cx + h * 0.36, cy - h * 0.2]], [1, 0.85, 0.4]);
  } else if (s === 4) { // checklist / prancheta
    pg.rrect(cx - w * 0.2, y + h * 0.14, w * 0.4, h * 0.72, 14, WHITE);
    pg.rrect(cx - w * 0.09, y + h * 0.08, w * 0.18, h * 0.12, 8, t.b);
    [0, 1, 2].forEach(i => {
      const ry = y + h * (0.34 + i * 0.18);
      pg.rrect(cx - w * 0.15, ry - 10, 20, 20, 5, i < 2 ? t.a : [0.85, 0.9, 0.96]);
      if (i < 2) { pg.line(cx - w * 0.15 + 4, ry, cx - w * 0.15 + 8, ry + 5, WHITE, 3); pg.line(cx - w * 0.15 + 8, ry + 5, cx - w * 0.15 + 16, ry - 6, WHITE, 3); }
      pg.rrect(cx - w * 0.08, ry - 4, w * 0.2, 8, 4, [0.8, 0.86, 0.94]);
    });
  } else { // livro aberto + faíscas
    pg.poly([[cx, y + h * 0.3], [cx - w * 0.34, y + h * 0.2], [cx - w * 0.34, y + h * 0.78], [cx, y + h * 0.88]], WHITE);
    pg.poly([[cx, y + h * 0.3], [cx + w * 0.34, y + h * 0.2], [cx + w * 0.34, y + h * 0.78], [cx, y + h * 0.88]], mix(WHITE, t.a, 0.25));
    [0.36, 0.48, 0.6].forEach(v => {
      pg.line(cx - w * 0.27, y + h * v, cx - w * 0.06, y + h * (v + 0.05), [0.7, 0.78, 0.9], 4);
      pg.line(cx + w * 0.06, y + h * (v + 0.05), cx + w * 0.27, y + h * v, [0.7, 0.78, 0.9], 4);
    });
    pg.circle(cx + w * 0.3, y + h * 0.18, 7, [1, 0.85, 0.4]);
    pg.circle(cx - w * 0.36, y + h * 0.3, 5, WHITE);
  }
  pg.text("arte ilustrativa", x + w - 12, y + h - 10, 7, [1, 1, 1], "F3", "right");
}

/* ---------------- Páginas ---------------- */
function coverPage(p: EbookProduct, label: string): Page {
  const t = themeOf(p); const pg = new Page();
  const style = ((p.cover?.style ?? 0) % 4 + 4) % 4;
  pg.rect(0, 0, W, H, t.dark);
  if (style === 1) { // diagonal forte
    pg.poly([[0, 0], [W, 0], [W, H * 0.34], [0, H * 0.58]], mix(t.b, t.dark, 0.15));
    pg.poly([[0, H * 0.5], [W, H * 0.3], [W, H * 0.345], [0, H * 0.545]], t.a);
    illustration(pg, 1, 56, 84, W - 112, 250, t);
  } else if (style === 2) { // minimalista claro
    pg.rect(0, 0, W, H, t.soft);
    pg.gradient(0, 0, W, 18, t.a, t.b, 6);
    pg.dots(W - 150, 70, 5, 4, 24, mix(t.a, WHITE, 0.35), 3);
    illustration(pg, 0, 56, 120, W - 112, 270, t);
    pg.rrect(56, 430, 150, 34, 17, t.b);
    pg.text(label, 131, 452, 13, WHITE, "F2", "center");
    let y = 530;
    for (const ln of wrap(p.title || "Meu produto", 38, W - 112, true).slice(0, 4)) { pg.text(ln, 56, y, 38, INK, "F2"); y += 46; }
    pg.rrect(56, y - 26, 84, 6, 3, t.a); y += 8;
    pg.paragraph(p.subtitle || "", 56, y, 15.5, MUTED, W - 140, 23);
    pg.text(`${p.chapters.length} partes  •  passo a passo prático`, 56, H - 92, 13, INK, "F2");
    pg.text("Criado com AURORA LAB", 56, H - 64, 11, MUTED);
    return pg;
  } else if (style === 3) { // faixas bold
    pg.gradient(0, 0, W, H * 0.46, t.b, t.a, 30);
    pg.dots(56, 60, 6, 3, 26, [1, 1, 1], 2.6);
    pg.ring(W - 110, 150, 74, WHITE, 3); pg.ring(W - 110, 150, 52, WHITE, 2);
    illustration(pg, 2, 56, H * 0.5, W - 112, 210, t);
  } else { // aurora (padrão)
    pg.poly([[0, H * 0.56], [W, H * 0.34], [W, H], [0, H]], mix(t.dark, t.b, 0.22));
    pg.poly([[0, 128], [W * 0.74, 0], [W, 0], [W, 66], [W * 0.3, 198], [0, 238]], t.b);
    pg.poly([[0, 90], [W * 0.62, 0], [W * 0.88, 0], [W * 0.18, 156], [0, 174]], t.a);
    pg.circle(W - 86, 300, 128, mix(t.b, t.dark, 0.35));
    pg.circle(W - 86, 300, 92, mix(t.a, t.dark, 0.4));
    pg.dots(56, H - 210, 5, 3, 24, mix(t.a, WHITE, 0.2), 2.6);
    illustration(pg, 5, 56, 150, W - 112, 210, t);
  }
  const darkText = style === 3;
  const badgeY = style === 1 ? 386 : style === 3 ? 92 : 396;
  pg.rrect(56, badgeY, 158, 34, 17, style === 3 ? WHITE : t.a);
  pg.text(label, 135, badgeY + 22, 12.5, style === 3 ? t.b : t.dark, "F2", "center");
  let y = badgeY + 92;
  const titleColor = WHITE;
  for (const ln of wrap(p.title || "Meu produto", 40, W - 112, true).slice(0, 5)) { pg.text(ln, 56, y, 40, titleColor, "F2"); y += 48; }
  pg.rrect(56, y - 28, 84, 6, 3, darkText ? WHITE : t.a); y += 8;
  if (style !== 3) y = pg.paragraph(p.subtitle || "", 56, y, 16, [0.84, 0.9, 0.98], W - 140, 24);
  else pg.paragraph(p.subtitle || "", 56, H - 150, 15, [0.84, 0.9, 0.98], W - 140, 22);
  pg.text(`${p.chapters.length} partes  •  passo a passo prático`, 56, H - 92, 13, [0.78, 0.86, 0.96], "F2");
  pg.text("Criado com AURORA LAB", 56, H - 64, 11, [0.62, 0.7, 0.84]);
  return pg;
}

function headerFooter(pg: Page, p: EbookProduct, n: number, total: number) {
  const t = themeOf(p);
  pg.text((p.title || "Produto").slice(0, 64), 56, 44, 8.5, MUTED, "F2");
  pg.line(56, 56, W - 56, 56, [0.85, 0.89, 0.95], 1);
  pg.rrect(56, 54.4, 42, 2.6, 1.3, t.a);
  pg.rrect(W / 2 - 34, H - 52, 68, 24, 12, t.soft);
  pg.text(`${n} de ${total}`, W / 2, H - 36, 9.5, MUTED, "F2", "center");
}

function tocPage(p: EbookProduct, starts: number[], n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  pg.text("SUMÁRIO", 56, 112, 13, t.b, "F2");
  pg.text("O que tu vai aprender", 56, 148, 28, INK, "F2");
  pg.rrect(56, 164, 64, 5, 2.5, t.a);
  illustration(pg, 4, W - 236, 84, 180, 104, t);
  let y = 236;
  p.chapters.forEach((c, i) => {
    pg.rrect(56, y - 30, W - 112, 62, 16, i % 2 ? t.soft : WHITE);
    pg.circle(90, y + 1, 18, i % 2 ? t.b : t.a);
    pg.text(String(i + 1), 90, y + 6, 14, WHITE, "F2", "center");
    const titleLines = wrap(c.title, 14.5, W - 250, true).slice(0, 1);
    titleLines.forEach(ln => pg.text(ln, 122, y + 2, 14.5, INK, "F2"));
    if (c.lessons?.length) pg.text(c.lessons.slice(0, 3).join("  •  ").slice(0, 72), 122, y + 22, 10, MUTED);
    for (let dx = W - 150; dx < W - 96; dx += 10) pg.circle(dx, y + 2, 1.6, [0.75, 0.82, 0.92]);
    pg.text(String(starts[i] ?? ""), W - 72, y + 6, 15, t.b, "F2", "right");
    y += 76;
  });
  const boxY = Math.min(y + 14, H - 176);
  pg.rrect(56, boxY, W - 112, 96, 18, mix(t.dark, t.b, 0.2));
  pg.text("Como usar este material", 80, boxY + 34, 14, WHITE, "F2");
  pg.paragraph("Uma parte por vez, aplicando a ação dela antes de passar pra próxima. Quem só lê não muda nada; quem aplica um passo por dia chega no fim com o resultado andando.",
    80, boxY + 58, 11, [0.84, 0.9, 0.98], W - 168, 16);
  return pg;
}

function openerPage(p: EbookProduct, ci: number, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  const c = p.chapters[ci];
  pg.rect(0, 0, W, H, t.dark);
  pg.gradient(0, 0, W, 300, mix(t.b, t.dark, 0.2), t.dark, 24);
  pg.dots(W - 170, 64, 5, 3, 26, mix(t.a, WHITE, 0.25), 2.6);
  pg.text(String(ci + 1).padStart(2, "0"), 48, 238, 150, mix(t.b, WHITE, 0.25), "F2");
  pg.rrect(56, 268, 176, 34, 17, t.a);
  pg.text(`PARTE ${ci + 1} DE ${p.chapters.length}`, 144, 290, 12, t.dark, "F2", "center");
  let y = 356;
  for (const ln of wrap(c.title, 34, W - 112, true).slice(0, 3)) { pg.text(ln, 56, y, 34, WHITE, "F2"); y += 42; }
  pg.rrect(56, y - 24, 84, 6, 3, t.a);
  illustration(pg, ci, 56, y + 6, W - 112, 216, t);
  y += 252;
  if (c.lessons?.length) {
    pg.text("NESTA PARTE", 56, y, 11, t.a, "F2"); y += 28;
    c.lessons.slice(0, 5).forEach(l => {
      pg.circle(66, y - 4, 4, t.a);
      pg.text(l.slice(0, 80), 82, y, 12.5, [0.88, 0.92, 0.98]);
      y += 24;
    });
  }
  pg.text(`${n} de ${total}`, W / 2, H - 36, 9.5, [0.62, 0.7, 0.84], "F2", "center");
  return pg;
}

function chapterPage(p: EbookProduct, page: Extract<EbookPage, { kind: "capitulo" }>, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  const c = p.chapters[page.chapter];
  pg.rect(0, 0, W, H, PAPER);
  headerFooter(pg, p, n, total);
  let y = 100;
  pg.rrect(56, y - 20, 210, 28, 14, t.soft);
  pg.text(`PARTE ${page.chapter + 1} · ${c.title}`.slice(0, 34), 72, y - 1, 9.5, t.b, "F2");
  y += 34;
  page.paragraphs.forEach((para, pi) => {
    if (pi === 0 && page.first) { // capitular
      pg.rrect(56, y - 26, 44, 44, 12, t.a);
      pg.text(para.charAt(0).toUpperCase(), 78, y + 6, 26, WHITE, "F2", "center");
      y = pg.paragraph(para.slice(1), 114, y, 11.5, [0.16, 0.22, 0.34], W - 170, 17.5);
    } else {
      y = pg.paragraph(para, 56, y, 11.5, [0.16, 0.22, 0.34], W - 112, 17.5);
    }
    y += 12;
    if (pi === 0 && page.quote && y < H - 240) { // pull quote
      const qLines = wrap(`“${page.quote}”`, 15, W - 190, true).slice(0, 3);
      const boxH = 34 + qLines.length * 21;
      pg.rrect(56, y, W - 112, boxH, 18, t.soft);
      pg.rrect(56, y, 6, boxH, 3, t.b);
      pg.text("“", 82, y + 44, 40, t.b, "F2");
      qLines.forEach((ln, j) => pg.text(ln, 118, y + 34 + j * 21, 15, INK, "F2"));
      y += boxH + 22;
    }
  });
  if (page.task && y < H - 150) { // caixa de tarefa
    const boxH = 104;
    pg.rrect(56, y, W - 112, boxH, 18, mix(t.dark, t.b, 0.18));
    pg.circle(92, y + 38, 16, t.a);
    pg.line(84, y + 38, 90, y + 44, WHITE, 3); pg.line(90, y + 44, 101, y + 30, WHITE, 3);
    pg.text("Tarefa desta parte", 120, y + 34, 14.5, WHITE, "F2");
    pg.paragraph("Antes de virar a página: escolhe UMA ação desta parte e faz hoje, mesmo imperfeita. Marca aqui quando terminar:  ☐ feito",
      120, y + 58, 11, [0.84, 0.9, 0.98], W - 200, 16);
  }
  return pg;
}

function finalPage(p: EbookProduct, n: number, total: number): Page {
  const t = themeOf(p); const pg = new Page();
  pg.rect(0, 0, W, H, t.dark);
  pg.gradient(0, H - 320, W, 320, t.dark, mix(t.b, t.dark, 0.25), 24);
  pg.dots(56, 70, 5, 3, 26, mix(t.a, WHITE, 0.25), 2.6);
  illustration(pg, 1, W - 316, 64, 260, 180, t);
  pg.text("PRÓXIMOS PASSOS", 56, 300, 13, t.a, "F2");
  pg.text("Agora é contigo", 56, 340, 32, WHITE, "F2");
  pg.rrect(56, 358, 84, 6, 3, t.a);
  let y = 398;
  y = pg.paragraph("Tu chegou no fim — mas material bom é o que sai do papel. Volta na parte 1, escolhe a primeira ação e faz ela hoje. Depois repete: um passo por dia, medindo o que funcionou.",
    56, y, 12, [0.86, 0.91, 0.98], W - 112, 19);
  y += 26;
  const steps = [
    "Hoje: aplica a primeira ação da parte 1.",
    "Nesta semana: uma parte por dia, com a ação feita.",
    "No fim da semana: revisa o que funcionou e repete o ciclo.",
    "Travou? Volta na parte do erro e corrige um ponto só.",
  ];
  for (const s of steps) {
    pg.rrect(56, y - 18, W - 112, 50, 16, mix(t.dark, WHITE, 0.09));
    pg.rrect(72, y - 6, 26, 26, 8, t.a);
    pg.line(78, y + 7, 83, y + 12, WHITE, 2.6); pg.line(83, y + 12, 93, y + 1, WHITE, 2.6);
    pg.paragraph(s, 114, y + 12, 11.5, WHITE, W - 196, 16);
    y += 64;
  }
  pg.paragraph("Resultado não vem de promessa: vem de aplicação consistente. Boa jornada.",
    56, y + 18, 11.5, [0.72, 0.8, 0.92], W - 112, 18, "F3");
  pg.text(`${n} de ${total}`, W / 2, H - 36, 9.5, [0.62, 0.7, 0.84], "F2", "center");
  return pg;
}

/* -------- Páginas especiais por ferramenta -------- */
function specialPages(p: EbookProduct, type: string): Page[] {
  const t = themeOf(p); const out: Page[] = [];
  const items = p.chapters.flatMap(c => (c.lessons?.length ? c.lessons : [c.title]));
  if (type === "checklist" || type === "bonus") {
    const pg = new Page(); pg.rect(0, 0, W, H, PAPER);
    pg.text(type === "bonus" ? "BÔNUS PRA APLICAR" : "CHECKLIST PRA MARCAR", 56, 92, 13, t.b, "F2");
    pg.text("Marca conforme for fazendo", 56, 128, 26, INK, "F2");
    pg.rrect(56, 144, 64, 5, 2.5, t.a);
    let y = 196;
    items.slice(0, 14).forEach((it, i) => {
      pg.rrect(56, y - 24, W - 112, 44, 14, i % 2 ? t.soft : WHITE);
      pg.rrect(72, y - 14, 24, 24, 7, WHITE); pg.ring(84, y - 2, 11, MUTED, 1.6);
      pg.paragraph(it.slice(0, 96), 112, y + 4, 12, INK, W - 200, 16, "F2");
      y += 56;
    });
    out.push(pg);
  }
  if (type === "planner") {
    const pg = new Page(); pg.rect(0, 0, W, H, PAPER);
    pg.text("PLANNER SEMANAL", 56, 92, 13, t.b, "F2");
    pg.text("Tua semana num olhar", 56, 128, 26, INK, "F2");
    const days = ["SEG", "TER", "QUA", "QUI", "SEX", "SÁB", "DOM"];
    days.forEach((d, i) => {
      const y = 176 + i * 78;
      pg.rrect(56, y, W - 112, 64, 16, i % 2 ? t.soft : WHITE);
      pg.rrect(56, y, 74, 64, 16, i % 2 ? t.b : t.a);
      pg.text(d, 93, y + 38, 14, WHITE, "F2", "center");
      [0, 1].forEach(j => pg.line(150, y + 26 + j * 22, W - 84, y + 26 + j * 22, [0.82, 0.87, 0.94], 1.2));
    });
    out.push(pg);
    const pg2 = new Page(); pg2.rect(0, 0, W, H, PAPER);
    pg2.text("HÁBITOS DO MÊS", 56, 92, 13, t.b, "F2");
    pg2.text("Marca um X por dia", 56, 128, 26, INK, "F2");
    items.slice(0, 8).forEach((it, i) => {
      const y = 190 + i * 66;
      pg2.paragraph(it.slice(0, 34), 56, y + 4, 11.5, INK, 170, 15, "F2");
      for (let d = 0; d < 14; d++) pg2.rrect(238 + d * 21, y - 12, 16, 16, 5, d % 2 ? t.soft : WHITE);
    });
    out.push(pg2);
  }
  if (type === "planilha") {
    const pg = new Page(); pg.rect(0, 0, W, H, PAPER);
    pg.text("KIT PRÁTICO", 56, 92, 13, t.b, "F2");
    pg.text("Modelos pra preencher", 56, 128, 26, INK, "F2");
    let y = 176;
    p.chapters.slice(0, 5).forEach((c, i) => {
      pg.rrect(56, y, W - 112, 34, 10, i % 2 ? t.b : t.a);
      pg.text(c.title.slice(0, 58), 74, y + 22, 12.5, WHITE, "F2");
      y += 46;
      [0, 1, 2].forEach(() => {
        [56, 216, 376].forEach(x => pg.rrect(x, y, 150, 30, 8, t.soft));
        y += 38;
      });
      y += 14;
    });
    out.push(pg);
  }
  if (type === "capa") {
    const pg = new Page(); pg.rect(0, 0, W, H, t.dark);
    pg.text("CONCEITOS DE CAPA", 56, 84, 13, t.a, "F2");
    pg.text("Escolhe o teu estilo", 56, 120, 28, WHITE, "F2");
    for (let sIdx = 0; sIdx < 4; sIdx++) {
      const x = 56 + (sIdx % 2) * 256, y = 156 + Math.floor(sIdx / 2) * 330;
      const mini: EbookProduct = { ...p, cover: { ...p.cover, style: sIdx } };
      // miniatura desenhada (não é a página inteira, é o conceito)
      pg.rrect(x, y, 228, 300, 18, sIdx === 2 ? t.soft : mix(t.dark, t.b, 0.25));
      illustration(pg, sIdx + 1, x + 18, y + 18, 192, 118, t);
      pg.rrect(x + 18, y + 152, 96, 24, 12, t.a);
      pg.text(TYPE_LABEL[p.type || "ebook"] || "EBOOK", x + 66, y + 168, 9, t.dark, "F2", "center");
      wrap(p.title, 17, 192, true).slice(0, 3).forEach((ln, j) =>
        pg.text(ln, x + 18, y + 206 + j * 22, 17, sIdx === 2 ? INK : WHITE, "F2"));
      pg.text(`Estilo ${sIdx + 1}`, x + 18, y + 282, 10.5, sIdx === 2 ? MUTED : [0.78, 0.86, 0.96], "F2");
      void mini;
    }
    out.push(pg);
  }
  if (type === "roteiro") {
    const pg = new Page(); pg.rect(0, 0, W, H, PAPER);
    pg.text("ROTEIRO DE GRAVAÇÃO", 56, 92, 13, t.b, "F2");
    pg.text("Cena a cena, sem travar", 56, 128, 26, INK, "F2");
    let y = 172;
    p.chapters.slice(0, 6).forEach((c, i) => {
      pg.rrect(56, y, W - 112, 86, 16, i % 2 ? t.soft : WHITE);
      pg.circle(92, y + 32, 18, i % 2 ? t.b : t.a);
      pg.text(String(i + 1), 92, y + 37, 14, WHITE, "F2", "center");
      pg.text(c.title.slice(0, 52), 124, y + 30, 13.5, INK, "F2");
      pg.paragraph((c.lessons || []).join("  •  ").slice(0, 150) || firstSentence(c.content), 124, y + 54, 10.5, MUTED, W - 210, 15);
      y += 100;
    });
    out.push(pg);
  }
  if (type === "pagina-vendas" || type === "descricao" || type === "upsell") {
    const pg = new Page(); pg.rect(0, 0, W, H, t.dark);
    pg.gradient(0, 0, W, 330, mix(t.b, t.dark, 0.15), t.dark, 24);
    illustration(pg, type === "upsell" ? 1 : 3, W - 246, 48, 190, 128, t);
    pg.rrect(56, 84, 190, 34, 17, t.a);
    pg.text(TYPE_LABEL[type], 151, 106, 11.5, t.dark, "F2", "center");
    let y = 176;
    for (const ln of wrap(p.title, 32, W - 280, true).slice(0, 3)) { pg.text(ln, 56, y, 32, WHITE, "F2"); y += 40; }
    y = pg.paragraph(p.subtitle, 56, y + 4, 14.5, [0.84, 0.9, 0.98], W - 140, 21);
    y += 30;
    pg.rrect(56, y, W - 112, 300, 20, WHITE);
    pg.paragraph((p.salesCopy || "").slice(0, 1500), 82, y + 40, 11.5, INK, W - 164, 17.5);
    pg.rrect(56, y + 330, W - 112, 58, 18, t.a);
    pg.text("QUERO GARANTIR O MEU  →", W / 2, y + 366, 16, t.dark, "F2", "center");
    pg.text("Troca o botão pelo checkout da tua plataforma.", W / 2, y + 420, 10.5, [0.72, 0.8, 0.92], "F3", "center");
    out.push(pg);
  }
  if (type === "curso") {
    const pg = new Page(); pg.rect(0, 0, W, H, PAPER);
    pg.text("GRADE DO CURSO", 56, 92, 13, t.b, "F2");
    pg.text("Módulos e aulas", 56, 128, 26, INK, "F2");
    let y = 176;
    p.chapters.forEach((c, i) => {
      pg.rrect(56, y, W - 112, 44, 14, i % 2 ? t.b : t.a);
      pg.text(`Módulo ${i + 1} · ${c.title}`.slice(0, 56), 76, y + 28, 13, WHITE, "F2");
      y += 58;
      (c.lessons || []).slice(0, 5).forEach(l => {
        pg.circle(84, y - 4, 9, t.soft);
        pg.poly([[81, y - 8], [81, y], [88, y - 4]], t.b);
        pg.text(l.slice(0, 76), 104, y, 11.5, INK);
        y += 26;
      });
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
  rendered.forEach(() => { contentIds.push(6 + pageIds.length * 2 + 1); pageIds.push(6 + pageIds.length * 2); });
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

/** Página de vendas HTML premium (arquivo único, arte em CSS). */
export function salesPageHtml(p: EbookProduct, price: string, platform: string): string {
  const esc = (s: string) => String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const grads: Record<string, string> = {
    "cyan-purple": "linear-gradient(135deg,#22d3ee,#2563eb 55%,#9333ea)",
    gold: "linear-gradient(135deg,#fbbf24,#f97316 55%,#e11d48)",
    green: "linear-gradient(135deg,#34d399,#0d9488 55%,#0891b2)",
    pink: "linear-gradient(135deg,#f472b6,#d946ef 55%,#9333ea)",
  };
  const g = grads[p.cover?.gradient || "cyan-purple"] || grads["cyan-purple"];
  const chapters = p.chapters.map((c, i) => `<div class="mod"><span class="num">${i + 1}</span><div><h3>${esc(c.title)}</h3><p>${(c.lessons || []).map(esc).join(" • ")}</p></div></div>`).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)}</title><style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,Arial,sans-serif;background:#050f20;color:#fff}
.hero{position:relative;overflow:hidden;padding:72px 20px 56px;text-align:center;background:radial-gradient(700px 380px at 85% -10%,rgba(147,51,234,.5),transparent),radial-gradient(700px 380px at 5% 0,rgba(34,211,238,.4),transparent)}
.badge{display:inline-block;background:${g};color:#fff;font-weight:900;letter-spacing:.12em;font-size:12px;padding:9px 18px;border-radius:999px}
h1{font-size:clamp(2.2rem,6vw,4rem);line-height:1.05;max-width:840px;margin:26px auto 14px}
.sub{color:#c7d6ee;font-size:1.15rem;max-width:640px;margin:auto;line-height:1.6}
.cover{width:min(300px,72vw);aspect-ratio:3/4.2;margin:42px auto 8px;border-radius:26px;background:${g};display:flex;flex-direction:column;justify-content:space-between;padding:28px;text-align:left;box-shadow:0 44px 80px -30px rgba(124,58,237,.8);transform:rotate(-2deg)}
.cover .emo{font-size:64px}.cover h2{margin:0;font-size:1.7rem;line-height:1.15}.cover p{color:rgba(255,255,255,.88)}
.wrap{max-width:820px;margin:auto;padding:24px 20px 72px}
.card{background:#0d1b34;border:1px solid rgba(34,211,238,.25);border-radius:26px;padding:30px;white-space:pre-wrap;line-height:1.75;color:#e6eefb}
.mod{display:flex;gap:16px;align-items:flex-start;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);border-radius:20px;padding:18px;margin-top:12px}
.num{flex:0 0 42px;height:42px;border-radius:50%;background:${g};display:grid;place-items:center;font-weight:900}
.mod h3{margin:2px 0 4px}.mod p{margin:0;color:#9fb0c9;font-size:.95rem}
.price{text-align:center;margin:44px 0 8px}.price b{font-size:3rem}.price span{color:#9fb0c9;display:block}
.cta{display:block;text-align:center;background:${g};color:#fff;text-decoration:none;font-weight:900;font-size:1.15rem;padding:20px;border-radius:18px;box-shadow:0 24px 44px -18px rgba(34,211,238,.75)}
.note{text-align:center;color:#7d8dab;font-size:.9rem;margin-top:14px}
h2.sec{font-size:1.8rem;margin:48px 0 6px}
</style></head><body>
<header class="hero"><span class="badge">${esc(TYPE_LABEL[p.type || "ebook"] || "EBOOK")}</span>
<h1>${esc(p.title)}</h1><p class="sub">${esc(p.subtitle)}</p>
<div class="cover"><div class="emo">${esc(p.cover?.emoji || "📚")}</div><div><h2>${esc(p.title)}</h2><p>${esc(p.subtitle)}</p></div></div></header>
<main class="wrap"><div class="card">${esc(p.salesCopy || "")}</div>
<h2 class="sec">O que tu vai aprender</h2>${chapters}
<div class="price"><span>Investimento</span><b>R$ ${esc(price || "")}</b></div>
<a class="cta" href="#">QUERO GARANTIR O MEU →</a>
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

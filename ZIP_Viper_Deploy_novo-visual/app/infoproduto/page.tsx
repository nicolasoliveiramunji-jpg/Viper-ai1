"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";
import PageHeader from "../../components/ui/PageHeader";
import { useOwnProfile } from "../../lib/profile";
import { buildProductPdf, buildZip, paginateEbook, productPageCount, promoTexts, salesPageHtml, uploadSteps } from "../../lib/ebook-pdf";

/**
 * AURORA LAB — a AURORA de criar infoproduto.
 * Mesma casca da plataforma, visual editorial: tinta navy, papel
 * quente, serifada nos títulos, fio fino e um acento só. Sem
 * emoji-ícone, sem brilho — cara de produto feito por gente.
 * Aqui é criar ebook/curso/checklist/etc. com IA, baixar o
 * PDF/pack e subir na Kiwify/Cakto/Sunize pra divulgar.
 */

type Chapter = { title: string; lessons: string[]; content: string };
type Product = {
  id?: string; title: string; subtitle: string; chapters: Chapter[];
  salesCopy: string; cover: { emoji: string; gradient: string; style?: number };
  priceSuggestion?: number; source?: string; price?: string; type?: string;
};
type Tool = { id: string; name: string; desc: string; hint: string; badge: string };

const TOOLS: Tool[] = [
  { id: "ebook", name: "Criar ebook", desc: "PDF completo pronto pra subir na plataforma e vender", hint: "Ex.: ebook de marmita fitness pra quem trabalha fora", badge: "PDF completo" },
  { id: "curso", name: "Criar curso", desc: "Módulos e aulas estruturados pra gravar", hint: "Ex.: curso de violão pra iniciante absoluto", badge: "Módulos + aulas" },
  { id: "checklist", name: "Criar checklist", desc: "Lista prática que a pessoa marca e aplica", hint: "Ex.: checklist pra abrir uma barbearia", badge: "Pra marcar" },
  { id: "planner", name: "Criar planner", desc: "Organização diária, semanal e de metas", hint: "Ex.: planner de estudos pro ENEM", badge: "Semanal + hábitos" },
  { id: "planilha", name: "Kit prático", desc: "Planilhas e modelos prontos pra usar", hint: "Ex.: kit de controle financeiro pra autônomo", badge: "Modelos prontos" },
  { id: "pagina-vendas", name: "Página de vendas", desc: "Copy que apresenta e vende teu produto", hint: "Ex.: página pro meu ebook de receitas", badge: "HTML pronto" },
  { id: "capa", name: "Criar capa", desc: "Conceitos de capa que chamam o clique", hint: "Ex.: capa chamativa pra curso de inglês", badge: "PNG pra plataforma" },
  { id: "roteiro", name: "Roteiro de aulas", desc: "O que falar e mostrar em cada aula", hint: "Ex.: roteiro de 5 aulas de maquiagem", badge: "Cena a cena" },
  { id: "descricao", name: "Descrição Kiwify/Cakto", desc: "Texto pronto pra colar na plataforma", hint: "Ex.: descrição do meu planner fitness", badge: "Copiar e colar" },
  { id: "bonus", name: "Criar bônus", desc: "Extras que aumentam o valor da oferta", hint: "Ex.: bônus pra quem comprar meu curso", badge: "Extra da oferta" },
  { id: "upsell", name: "Upsell", desc: "Oferta complementar pra vender mais", hint: "Ex.: upsell depois do ebook principal", badge: "Oferta complementar" },
];
/** Capas sólidas editoriais (classe por cor escolhida). */
const COVER_CLASS: Record<string, string> = {
  "cyan-purple": "lab-cover-ink", gold: "lab-cover-gold",
  green: "lab-cover-green", pink: "lab-cover-plum",
};
const COVER_STYLE_NAMES = ["Tinta", "Papel", "Cor", "Clássica"];
function coverClassOf(cover?: Product["cover"]) {
  const style = ((cover?.style ?? 0) % 4 + 4) % 4;
  if (style === 1) return "lab-cover-paper";
  if (style === 2) return "lab-cover-accent";
  return COVER_CLASS[cover?.gradient || "cyan-purple"] || COVER_CLASS["cyan-purple"];
}
/** Ícones de linha (nada de emoji como ícone). */
const ICON_PATHS: Record<string, React.ReactNode> = {
  ebook: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>,
  curso: <><circle cx="12" cy="12" r="10" /><path d="m10 8 6 4-6 4z" /></>,
  checklist: <><rect x="3" y="3" width="18" height="18" rx="3" /><path d="m8.5 12.5 2.5 2.5 5-6" /></>,
  planner: <><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></>,
  planilha: <><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></>,
  "pagina-vendas": <><path d="M4 4h16v16H4z" /><path d="M4 9h16M8 13h5M8 17h8" /></>,
  capa: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-4.5-4.5L6 21" /></>,
  roteiro: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18M8 5l2.5 4M14 5l2.5 4" /></>,
  descricao: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M9 13h6M9 17h6" /></>,
  bonus: <><rect x="3" y="8" width="18" height="4" /><path d="M5 12v9h14v-9M12 8v13M12 8s-4.5 0-4.5-2.5S12 3 12 8zM12 8s4.5 0 4.5-2.5S12 3 12 8z" /></>,
  upsell: <><path d="m3 17 6-6 4 4 8-8" /><path d="M14 7h7v7" /></>,
  download: <><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5" /><path d="M4 19h16" /></>,
  pack: <><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></>,
  send: <><path d="m22 2-7 20-4-9-9-4z" /><path d="M22 2 11 13" /></>,
  megaphone: <><path d="m3 11 14-6v14L3 13z" /><path d="M7 13v6a2 2 0 0 0 4 0v-4" /></>,
  check: <path d="m4 12.5 5 5L20 6.5" />,
};
function LabIcon({ id, size = 22 }: { id: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[id] || ICON_PATHS.ebook}
    </svg>
  );
}
/** Prancha ilustrada plana emoldurada (mesma arte do PDF, rotulada). */
function LabPlate({ className = "", scene = 0 }: { className?: string; scene?: number }) {
  const hues = ["#3ec6da", "#c98a2d", "#4fae7f", "#d4708f", "#3ec6da", "#c98a2d"];
  const acc = hues[((scene % 6) + 6) % 6];
  return (
    <figure className={`lab-plate ${className}`} aria-hidden="true">
      <svg viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" className="block h-full w-full">
        <rect width="320" height="150" fill="#f4f0e6" />
        <circle cx="238" cy="42" r="21" fill={acc} />
        <circle cx="238" cy="42" r="30" fill="none" stroke={acc} strokeOpacity=".45" strokeWidth="1.5" />
        <path d="M28 38h62M40 54h44" stroke="#10182a" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
        <path d="M52 66q7-8 14 0M76 58q6-7 12 0" fill="none" stroke="#10182a" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
        <path d="M0 150 108 62l92 88Z" fill="#10182a" fillOpacity=".48" />
        <path d="M92 82l16-20 16 20-8 8-8-5-8 5Z" fill="#faf7f0" />
        <path d="M118 150 232 78l88 72Z" fill="#10182a" />
        <path d="M0 150h320" stroke="#10182a" strokeWidth="3" />
      </svg>
      <figcaption>arte ilustrativa</figcaption>
    </figure>
  );
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "produto";
function download(name: string, content: string, type = "text/plain;charset=utf-8") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function downloadBytes(name: string, data: Uint8Array, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data as BlobPart], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/** Paletas sólidas das capas (tinta, papel, acento). */
const COVER_PALETTES: Record<string, { ink: string; paper: string; accent: string }> = {
  "cyan-purple": { ink: "#10182a", paper: "#f4f0e6", accent: "#3ec6da" },
  gold: { ink: "#2a1c0e", paper: "#f7efdd", accent: "#c98a2d" },
  green: { ink: "#12261b", paper: "#eef3ec", accent: "#4fae7f" },
  pink: { ink: "#2a1420", paper: "#f7ecef", accent: "#d4708f" },
};
/** Capa PNG tipográfica pra subir na Kiwify/Cakto/Sunize (desenhada no aparelho). */
async function coverPng(p: Product): Promise<Uint8Array> {
  const cv = document.createElement("canvas"); cv.width = 900; cv.height = 1273;
  const ctx = cv.getContext("2d")!;
  const pal = COVER_PALETTES[p.cover?.gradient || "cyan-purple"] || COVER_PALETTES["cyan-purple"];
  const style = ((p.cover?.style ?? 0) % 4 + 4) % 4;
  const bg = style === 1 ? pal.paper : style === 2 ? pal.accent : pal.ink;
  const fg = style === 1 ? "#1d2129" : style === 2 ? pal.ink : pal.paper;
  const muted = style === 1 ? "#66625a" : style === 2 ? "rgba(16,24,42,.72)" : "rgba(244,240,230,.72)";
  const center = style === 3;
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 900, 1273);
  ctx.fillStyle = fg; ctx.globalAlpha = .05;
  let seed = 987654; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 900; i++) { ctx.beginPath(); ctx.arc(rnd() * 900, rnd() * 1273, 1.4, 0, 7); ctx.fill(); }
  ctx.globalAlpha = .07; ctx.font = "400 420px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText((p.title || "A").trim().charAt(0).toUpperCase(), 730, 470); ctx.globalAlpha = 1;
  const M = 84, Wd = 900 - M * 2;
  const wrapText = (text: string, font: string, maxW: number) => {
    ctx.font = font;
    const words = text.split(" "); const lines: string[] = []; let cur = "";
    for (const w of words) {
      if (cur && ctx.measureText(cur + " " + w).width > maxW) { lines.push(cur); cur = w; }
      else cur = cur ? cur + " " + w : w;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  // cabeçalho editorial: fio + rótulo espaçado
  ctx.strokeStyle = fg; ctx.globalAlpha = .5; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, 96); ctx.lineTo(900 - M, 96); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = fg; ctx.font = "700 27px Arial"; ctx.textAlign = center ? "center" : "left";
  const label = (p.type || "ebook").toUpperCase().replace("-", " ").split("").join("  ");
  ctx.fillText(label, center ? 450 : M, 148);
  ctx.textAlign = "right"; ctx.font = "400 25px Arial"; ctx.fillStyle = muted;
  if (!center) ctx.fillText("AURORA LAB", 900 - M, 148);
  ctx.textAlign = center ? "center" : "left";
  // título serifado
  let y = 300;
  ctx.fillStyle = fg;
  for (const ln of wrapText(p.title || "Meu produto", "400 82px Georgia, serif", Wd).slice(0, 4)) {
    ctx.font = "400 82px Georgia, serif"; ctx.fillText(ln, center ? 450 : M, y); y += 96;
  }
  // fio de acento + subtítulo
  ctx.fillStyle = style === 2 ? pal.ink : pal.accent;
  ctx.fillRect(center ? 450 - 45 : M, y - 52, 90, 5);
  ctx.fillStyle = muted;
  for (const ln of wrapText(p.subtitle || "", "italic 400 36px Georgia, serif", Wd - 40).slice(0, 3)) {
    ctx.font = "italic 400 36px Georgia, serif"; ctx.fillText(ln, center ? 450 : M, y + 8); y += 50;
  }
  // prancha ilustrada emoldurada (arte plana, duotone)
  const py = Math.max(y + 46, 760), ph = 300;
  ctx.save(); ctx.beginPath(); ctx.rect(M, py, Wd, ph); ctx.clip();
  ctx.fillStyle = style === 1 ? pal.ink : pal.paper; ctx.globalAlpha = style === 2 ? .92 : 1;
  ctx.fillRect(M, py, Wd, ph); ctx.globalAlpha = 1;
  const plateInk = style === 1 ? pal.paper : pal.ink;
  ctx.fillStyle = pal.accent; ctx.beginPath(); ctx.arc(M + Wd * .72, py + ph * .32, 54, 0, 7); ctx.fill();
  ctx.fillStyle = plateInk; ctx.globalAlpha = .55;
  ctx.beginPath(); ctx.moveTo(M, py + ph); ctx.lineTo(M + Wd * .36, py + ph * .42); ctx.lineTo(M + Wd * .64, py + ph); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = .85;
  ctx.beginPath(); ctx.moveTo(M + Wd * .4, py + ph); ctx.lineTo(M + Wd * .74, py + ph * .52); ctx.lineTo(M + Wd, py + ph); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1; ctx.restore();
  ctx.strokeStyle = fg; ctx.globalAlpha = .45; ctx.lineWidth = 2; ctx.strokeRect(M, py, Wd, ph); ctx.globalAlpha = 1;
  ctx.fillStyle = muted; ctx.font = "italic 400 23px Georgia, serif"; ctx.textAlign = "right";
  ctx.fillText("arte ilustrativa", 900 - M, py + ph + 36);
  // moldura dupla + lombada (cara de livro impresso)
  ctx.strokeStyle = fg; ctx.globalAlpha = .38; ctx.lineWidth = 2; ctx.strokeRect(34, 34, 900 - 68, 1273 - 68);
  ctx.globalAlpha = .18; ctx.lineWidth = 1; ctx.strokeRect(46, 46, 900 - 92, 1273 - 92); ctx.globalAlpha = 1;
  const spine = ctx.createLinearGradient(0, 0, 26, 0);
  spine.addColorStop(0, "rgba(0,0,0,.42)"); spine.addColorStop(.62, "rgba(255,255,255,.16)"); spine.addColorStop(1, "rgba(0,0,0,.10)");
  ctx.fillStyle = spine; ctx.fillRect(0, 0, 26, 1273);
  // rodapé
  ctx.strokeStyle = fg; ctx.globalAlpha = .5;
  ctx.beginPath(); ctx.moveTo(M, 1152); ctx.lineTo(900 - M, 1152); ctx.stroke(); ctx.globalAlpha = 1;
  ctx.fillStyle = fg; ctx.font = "700 28px Arial"; ctx.textAlign = center ? "center" : "left";
  ctx.fillText(`${p.chapters.length} partes · edição prática`, center ? 450 : M, 1204);
  ctx.fillStyle = muted; ctx.font = "400 25px Arial"; ctx.textAlign = "right";
  if (!center) ctx.fillText("Criado com AURORA LAB", 900 - M, 1204);
  const blob = await new Promise<Blob | null>(res => cv.toBlob(res, "image/png"));
  return new Uint8Array(await blob!.arrayBuffer());
}
function progressOf(p: Product) {
  let n = 0;
  if (p.title?.trim()) n++;
  if (p.chapters?.length && p.chapters.some(c => c.content?.trim().length > 40)) n++;
  if (p.cover?.emoji) n++;
  if (p.salesCopy?.trim().length > 80) n++;
  if (p.price) n++;
  return Math.round((n / 5) * 100);
}

type View = "inicio" | "criar" | "produtos" | "editor";

export default function AuroraLab() {
  const [view, setView] = useState<View>("inicio");
  const [tool, setTool] = useState<Tool>(TOOLS[0]);
  const [idea, setIdea] = useState("");
  const [niche, setNiche] = useState(""); const [audience, setAudience] = useState("");
  const [promise, setPromise] = useState(""); const [tone, setTone] = useState("direto e prático");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const [p, setP] = useState<Product | null>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [platform, setPlatform] = useState("Kiwify");
  const [chat, setChat] = useState<{ who: "lab" | "tu"; text: string }[]>([
    { who: "lab", text: "Fala, criador! Sou a IA do AURORA LAB. Me conta a ideia do teu infoproduto ou escolhe uma ferramenta aqui do lado que eu monto contigo." },
  ]);

  const { profile } = useOwnProfile();
  const today = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });

  useEffect(() => {
    try { setProjects(JSON.parse(localStorage.getItem("aurora-infoproducts") || "[]")); } catch {}
    authedFetch("/api/infoproduto/projects").then(async r => {
      const d = await r.json().catch(() => null);
      if (r.ok && d?.projects?.length) setProjects(d.projects.map((x: any) => ({ id: x.id, title: x.title, type: x.type, data: x.data })));
    }).catch(() => {});
  }, []);

  function saveLocal(list: any[]) {
    setProjects(list);
    try { localStorage.setItem("aurora-infoproducts", JSON.stringify(list.slice(0, 50))); } catch {}
  }
  function openTool(t: Tool) { setTool(t); setView("criar"); setMsg(""); }
  function openProject(x: any) {
    setP(x.data); setPrice(x.data?.price || "");
    setTool(TOOLS.find(t => t.id === x.type) || TOOLS[0]);
    setView("editor"); setMsg("");
  }

  async function generate(fromIdea?: string) {
    const n = (fromIdea ? fromIdea : niche).trim();
    const a = audience.trim() || "quem quer começar do zero";
    const pr = promise.trim() || (fromIdea ? fromIdea.trim() : "");
    if (!n || !pr) { setMsg("Me conta o nicho/ideia e a promessa que eu crio pra ti."); return; }
    setBusy(true); setMsg("");
    setChat(c => [...c, { who: "tu", text: `${tool.name}: ${n}` }, { who: "lab", text: "Criando pra ti… montando estrutura, conteúdo, capa e copy." }]);
    try {
      const r = await authedFetch("/api/infoproduto/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: tool.id, niche: n, audience: a, promise: pr, tone }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) { setMsg(d?.error || "Não consegui gerar agora. Tenta de novo."); setChat(c => [...c, { who: "lab", text: d?.error || "Travei aqui, tenta de novo já já." }]); return; }
      const prod: Product = { ...d.product, type: tool.id };
      setP(prod);
      if (!price && prod.priceSuggestion) setPrice(String(prod.priceSuggestion));
      setView("editor");
      setChat(c => [...c, { who: "lab", text: `Pronto: “${prod.title}”. Edita do teu jeito, salva e baixa o pack pra subir na ${platform}.` }]);
      if (d.notice) setMsg(d.notice);
    } catch { setMsg("Sem conexão com o servidor agora. Tenta de novo."); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!p) return;
    const entry = { id: p.id, title: p.title, type: tool.id, data: { ...p, price, type: tool.id } };
    saveLocal([entry, ...projects.filter(x => x.title !== p.title)]);
    try {
      const r = await authedFetch("/api/infoproduto/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.id) { setP({ ...p, id: d.id }); setMsg("Salvo na tua prateleira"); }
      else setMsg(d?.error || "Salvo neste aparelho");
    } catch { setMsg("Salvo neste aparelho"); }
  }

  const pack = () => p ? `# ${p.title}\n${p.subtitle}\nPreço definido por você: R$ ${price || p.priceSuggestion || ""}\n\n${p.chapters.map(c => `## ${c.title}\n${(c.lessons || []).map(l => `- ${l}`).join("\n")}\n\n${c.content}`).join("\n\n")}\n\n---\n## Página de vendas (copy)\n${p.salesCopy}\n\n---\n## Como subir na ${platform}\n1. Conta de produtor (adulto responsável, documento e banco no mesmo CPF/CNPJ).\n2. Novo produto → nome, descrição (cole a copy), preço que VOCÊ definiu.\n3. Entrega: suba o arquivo do conteúdo / cadastre módulos e aulas.\n4. Capa: use a capa criada aqui.\n5. Afiliados: ative se quiser (comissão você escolhe).\n6. Teste a compra como aluno antes de divulgar.\n` : "";
  const contentHtml = () => p ? `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>body{font-family:Georgia,'Times New Roman',serif;max-width:680px;margin:auto;padding:48px 22px 72px;line-height:1.75;color:#23201a;background:#faf7f0}h1{font-size:2.6rem;line-height:1.12;font-weight:400;margin:.4rem 0}h2{margin-top:2.6rem;font-weight:400;font-size:1.7rem}.kicker{font-family:Arial,sans-serif;font-size:.7rem;letter-spacing:.22em;text-transform:uppercase;color:#8a8271}.rule{width:44px;height:3px;background:#0e7c96;margin:22px 0}.sub{font-style:italic;color:#5c574c;font-size:1.1rem}ul{color:#5c574c}</style></head><body><p class="kicker">Aurora Lab</p><h1>${esc(p.title)}</h1><div class="rule"></div><p class="sub">${esc(p.subtitle)}</p>${p.chapters.map((c, i) => `<h2>${i + 1}. ${esc(c.title)}</h2><ul>${(c.lessons || []).map(l => `<li>${esc(l)}</li>`).join("")}</ul>${c.content.split(/\n{2,}/).map(par => `<p>${esc(par)}</p>`).join("")}`).join("")}</body></html>` : "";
  const salesHtml = () => p ? salesPageHtml({ ...p, type: tool.id }, price || String(p.priceSuggestion || ""), platform) : "";

  const isEbook = tool.id === "ebook";
  const pdfPages = p ? productPageCount(p, tool.id) : 0;
  const ebookPages = useMemo(() => (p ? paginateEbook(p) : []), [p]);
  const promo = useMemo(() => (p ? promoTexts(p, price, platform) : null), [p, price, platform]);
  function baixarPdf() {
    if (!p) return;
    downloadBytes(slug(p.title) + ".pdf", buildProductPdf(p, tool.id), "application/pdf");
    setMsg(`PDF baixado — ${pdfPages} páginas — é esse arquivo que tu sobe na ${platform}.`);
  }
  async function baixarPack() {
    if (!p || !promo) return;
    const enc = new TextEncoder();
    const zip = buildZip([
      { name: slug(p.title) + ".pdf", data: buildProductPdf(p, tool.id) },
      { name: "pagina-de-vendas.html", data: enc.encode(salesHtml()) },
      { name: "capa.png", data: await coverPng(p) },
      { name: "pagina-de-vendas.txt", data: enc.encode(`${p.title}\n${p.subtitle}\nPreço: R$ ${price || p.priceSuggestion || ""}\n\n${p.salesCopy}`) },
      { name: "divulgacao.txt", data: enc.encode(`ROTEIRO TIKTOK\n${promo.tiktokRoteiro}\n\nLEGENDA TIKTOK\n${promo.tiktokLegenda}\n\nWHATSAPP\n${promo.whatsapp}\n\nSTATUS\n${promo.status}`) },
      { name: "como-subir.txt", data: enc.encode(uploadSteps(p, price, platform)) },
    ]);
    downloadBytes(slug(p.title) + "-pack-" + platform.toLowerCase() + ".zip", zip, "application/zip");
    setMsg(`Pack baixado — PDF + capa + copy + divulgação + passo a passo da ${platform}.`);
  }
  const shelf = useMemo(() => projects.filter(x => x?.data?.title), [projects]);
  const ready = shelf.filter(x => progressOf({ ...x.data, price: x.data.price }) === 100).length;
  const ebooks = shelf.filter(x => x.type === "ebook").length;

  const coverCard = (x: any, i: number) => {
    const d: Product = x.data; const t = TOOLS.find(z => z.id === x.type);
    const prog = progressOf({ ...d, price: d.price });
    return (
      <button key={i} onClick={() => openProject(x)} className="lab-prod group min-w-0 max-w-full">
        <div className={`lab-book !rounded-none relative h-52 p-4 pl-6 flex flex-col overflow-hidden ${coverClassOf(d.cover)}`}>
          <div className="relative z-[3] flex items-center justify-between gap-2">
            <span className="lab-index !text-current opacity-70">{(t?.name.replace("Criar ", "") || "Produto").toUpperCase()}</span>
            <span className="opacity-80"><LabIcon id={x.type || "ebook"} size={18} /></span>
          </div>
          <LabPlate scene={i} className="relative z-[3] mt-4 h-16 shrink-0" />
          <div className="relative z-[3] mt-auto">
            <div className="lab-serif text-[19px] leading-snug line-clamp-2">{d.title}</div>
            {!!d.subtitle && <div className="text-[11px] opacity-75 leading-snug line-clamp-2 mt-1">{d.subtitle}</div>}
          </div>
        </div>
        <div className="p-4">
          <div className="lab-progress"><div style={{ width: `${prog}%` }} /></div>
          <div className="flex items-center justify-between gap-2 mt-3 text-xs">
            <span className="font-semibold" style={{ color: "var(--lab-muted)" }}>{prog}% pronto{d.price ? <span className="ml-2 badge">R$ {d.price}</span> : null}</span>
            <span className="lab-arrow" aria-hidden="true">→</span>
          </div>
        </div>
      </button>
    );
  };

  const tabs = (
    <div className="lab-tabs" role="group" aria-label="Áreas do AURORA LAB">
      {([["inicio", "Início"], ["criar", "Criar com IA"], ["produtos", `Meus produtos${shelf.length ? ` (${shelf.length})` : ""}`]] as [View, string][]).map(([v, l]) => (
        <button key={v} aria-pressed={view === v || (v === "produtos" && view === "editor")} onClick={() => setView(v)}>{l}</button>
      ))}
    </div>
  );

  return (
    <div className="lab space-y-6 min-w-0 max-w-full">
      {tabs}

      {view === "inicio" && <>
        <section className="lab-hero p-5 sm:p-7 md:p-10 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-8 md:gap-12 items-center overflow-hidden fade-up" aria-label="Central de criação">
          <div className="relative min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4" style={{ borderBottom: "1px solid var(--lab-line)" }}>
              <p className="lab-eyebrow">Aurora Lab · Criação de infoprodutos</p>
              <p className="lab-index">{today}</p>
            </div>
            {profile && <p className="text-sm font-semibold mt-5" style={{ color: "var(--lab-muted)" }}>Olá, {profile.name ?? "criador"}</p>}
            <h1 className="lab-serif mt-2 !text-[42px] sm:!text-6xl !leading-[1.04] !font-normal">Teu infoproduto<br /><em>nasce aqui.</em></h1>
            <p className="mt-4 max-w-md leading-relaxed" style={{ color: "var(--lab-muted)" }}>Ebook, curso, checklist e mais — com capa, PDF e página de vendas prontos pra subir na Kiwify, Cakto ou Sunize e divulgar.</p>
            <form className="lab-idea mt-7 max-w-xl" onSubmit={e => { e.preventDefault(); if (idea.trim()) generate(idea); }}>
              <input value={idea} onChange={e => setIdea(e.target.value)} placeholder={tool.hint.split(" pra ")[0]} aria-label="Tua ideia de infoproduto" className="flex-1 min-w-0 !py-2.5 !px-0" />
              <button type="submit" disabled={busy} className="btn shrink-0 !px-5 !py-2.5 disabled:opacity-60">{busy ? "Criando…" : "Criar"}</button>
            </form>
            <div className="flex flex-wrap gap-2 mt-4" role="group" aria-label="Tipo de produto">
              {TOOLS.slice(0, 4).map(t => (
                <button key={t.id} aria-pressed={tool.id === t.id} onClick={() => setTool(t)} className="chip !min-h-[40px] !px-4 inline-flex items-center gap-2">
                  <LabIcon id={t.id} size={16} />{t.name.replace("Criar ", "")}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-4">
              {["ebook de marmita fitness", "curso de violão iniciante", "planner de estudos"].map(sg => (
                <button key={sg} onClick={() => setIdea(sg)} className="text-[13px] underline underline-offset-4 decoration-dotted" style={{ color: "var(--lab-muted)" }}><span aria-hidden="true" className="mr-1" style={{ color: "var(--lab-accent)" }}>+</span>{sg}</button>
              ))}
            </div>
            <div className="mt-6 max-w-xl" style={{ borderTop: "1px solid var(--lab-line)" }}>
              {chat.slice(-2).map((m, i) => (
                <p key={i} className="text-sm leading-relaxed py-3" style={{ borderBottom: "1px solid var(--lab-line)", color: m.who === "tu" ? "var(--lab-ink)" : "var(--lab-muted)" }}>
                  <span className="lab-avatar" aria-hidden="true">{m.who === "tu" ? "Tu" : "A"}</span><span className="lab-index mr-2">{m.who === "tu" ? "TU" : "LAB"}</span>{m.text}
                </p>
              ))}
            </div>
            {msg && <p className="mt-3 text-sm text-amber-300" role="status">{msg}</p>}
          </div>
          <div className="relative mx-auto w-full max-w-[250px] hidden sm:block" aria-hidden="true">
            <div className="relative">
            <div className="lab-book lab-cover-gold absolute inset-x-6 top-3 bottom-0 rotate-[5deg] opacity-80" />
            <div className="lab-book lab-cover-ink relative h-[340px] p-6 pl-8 flex flex-col">
              <div className="lab-pages" />
              <div className="relative z-[3] flex items-center justify-between">
                <span className="lab-index !text-current opacity-70">E B O O K</span>
                <LabIcon id="ebook" size={20} />
              </div>
              <LabPlate className="relative z-[3] mt-7 h-[104px]" />
              <div className="relative z-[3] mt-auto">
                <div className="lab-serif text-[30px] leading-[1.12]">Teu ebook aqui</div>
                <div className="w-10 h-[3px] mt-4" style={{ background: "var(--lab-accent)" }} />
                <p className="text-[13px] opacity-75 mt-3 leading-relaxed">Capa, sumário e capítulos completos, gerados pela IA.</p>
                <p className="lab-index !text-current opacity-60 mt-5">AURORA LAB</p>
              </div>
            </div>
            </div>
            <p className="hint mt-5 text-center">PDF completo · pack pra plataforma · divulgação pronta</p>
          </div>
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2 stagger" aria-label="Resumo do LAB">
          {([[shelf.length, "Meus produtos", "Na tua prateleira"], [ready, "Prontos pra vender", "100% completos"], [ebooks, "Ebooks criados", "PDF pronto pra subir"], [TOOLS.length, "Ferramentas", "Pra criar e divulgar"]] as [number, string, string][]).map(([v, l, d], si) => (
            <div key={l} className="lab-stat">
              <div className="lab-index mb-2">{String(si + 1).padStart(2, "0")}</div>
              <div className="lab-stat-num">{v}</div>
              <div className="text-sm font-bold mt-1.5">{l}</div>
              <div className="text-xs mt-0.5" style={{ color: "var(--lab-muted)" }}>{d}</div>
            </div>
          ))}
        </section>

        <section className="fade-up-1">
          <div className="flex items-end justify-between gap-3 mb-4 pb-3" style={{ borderBottom: "1px solid var(--lab-line)" }}>
            <div>
              <p className="lab-eyebrow">Índice</p>
              <h2 className="lab-serif !text-[26px] mt-1">O que tu quer criar?</h2>
            </div>
            <p className="hint hidden sm:block max-w-[240px] text-right">A IA monta, tu edita e baixa o pack.</p>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 stagger">
            {TOOLS.map((t, ti) => (
              <button key={t.id} onClick={() => openTool(t)} className={`lab-tool p-4 sm:p-5 group min-w-0 max-w-full ${ti === 0 ? "col-span-2" : ""}`}>
                <span className="flex items-start justify-between">
                  <span className="lab-tool-ic"><LabIcon id={t.id} size={ti === 0 ? 28 : 24} /></span>
                  <span className="lab-index">{String(ti + 1).padStart(2, "0")}</span>
                </span>
                <span className={`lab-serif block leading-tight mt-4 break-words ${ti === 0 ? "text-[26px]" : "text-[19px]"}`}>{t.name}</span>
                <span className="block text-[13px] leading-snug mt-1.5 min-h-[36px] break-words" style={{ color: "var(--lab-muted)" }}>{t.desc}</span>
                {ti === 0 && <LabPlate className="mt-4 hidden h-24 sm:block" />}
                <span className="flex items-center justify-between mt-3">
                  <span className="badge">{t.badge}</span>
                  <span className="lab-arrow" aria-hidden="true">→</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="fade-up-2" aria-label="Meus produtos">
          <div className="flex flex-wrap items-end justify-between gap-2 mb-4 pb-3" style={{ borderBottom: "1px solid var(--lab-line)" }}>
            <div>
              <p className="lab-eyebrow">Prateleira</p>
              <h2 className="lab-serif !text-[26px] mt-1">Meus produtos</h2>
            </div>
            {shelf.length > 0 && <button onClick={() => setView("produtos")} className="text-sm font-semibold" style={{ color: "var(--lab-accent)" }}>Ver todos →</button>}
          </div>
          {shelf.length === 0
            ? <div className="py-10 text-center">
                <p className="lab-serif text-2xl">Tua prateleira tá vazia.</p>
                <p className="text-sm mt-2" style={{ color: "var(--lab-muted)" }}>Cria o primeiro ebook, curso ou checklist aqui em cima.</p>
                <button onClick={() => openTool(TOOLS[0])} className="btn mt-6 !px-6 !py-3.5">Criar meu primeiro ebook</button>
              </div>
            : <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">{shelf.slice(0, 8).map(coverCard)}</div>}
        </section>
      </>}

      {view === "produtos" && <section className="space-y-5 fade-up">
        <PageHeader eyebrow="AURORA LAB · Prateleira" title="Meus produtos" description="Tudo que tu criou no LAB. Toca num produto pra editar, baixar o PDF/pack e divulgar."
          actions={<button onClick={() => setView("criar")} className="btn !py-3 !px-5">Criar novo</button>} />
        {shelf.length === 0
          ? <div className="py-12 text-center">
              <p className="lab-serif text-2xl">Nenhum produto ainda.</p>
              <button onClick={() => setView("inicio")} className="btn mt-5 !px-6 !py-3.5">Criar o primeiro</button>
            </div>
          : <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">{shelf.map(coverCard)}</div>}
      </section>}

      {view === "criar" && <section className="space-y-5 fade-up">
        <PageHeader eyebrow="AURORA LAB · Criar com IA" title={tool.name} description={`${tool.desc}. Preenche rapidinho que a IA do LAB monta pra ti — igual ao Studio monta site.`} />
        <div className="flex gap-2 overflow-x-auto pb-1 max-w-full min-w-0 md:flex-wrap">
          {TOOLS.map(t => (
            <button key={t.id} onClick={() => openTool(t)} aria-pressed={tool.id === t.id}
              className="chip shrink-0 !min-h-[44px] !px-4 inline-flex items-center gap-2"><LabIcon id={t.id} size={16} />{t.name.replace("Criar ", "")}</button>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
          <div className="card card-premium p-5 md:p-7 min-w-0 max-w-full">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 mb-6">
              {[["1", "Conta a ideia"], ["2", "IA cria tudo"], ["3", "Baixa e vende"]].map(([n, l]) => (
                <span key={n} className="flex items-center gap-2 text-sm font-semibold"><span className="lab-step">{n}</span>{l}</span>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-sm font-bold">Nicho / tema<input value={niche} onChange={e => setNiche(e.target.value)} placeholder={tool.hint} className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Pra quem é<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Ex.: quem trabalha fora e quer comer bem" className="w-full max-w-full" /></label>
              <label className="text-sm font-bold md:col-span-2">Promessa (sem milagre)<input value={promise} onChange={e => setPromise(e.target.value)} placeholder="Ex.: montar a semana de marmitas em 2 horas" className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Tom<input value={tone} onChange={e => setTone(e.target.value)} className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Teu preço (R$) — tu decide<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" placeholder="Ex.: 27" className="w-full max-w-full" /></label>
            </div>
            <button onClick={() => generate()} disabled={busy} className="btn w-full mt-6 !py-4 text-base disabled:opacity-60">{busy ? "A IA do LAB tá criando…" : `${tool.name} com IA`}</button>
            {msg && <p className="mt-3 text-sm text-amber-300" role="status">{msg}</p>}
            <p className="mt-4 text-xs leading-relaxed" style={{ color: "var(--lab-muted)" }}>Pra vender na Kiwify/Cakto/Sunize precisa conta de produtor de adulto responsável (18+, documento e banco no mesmo CPF/CNPJ). Revisa o conteúdo com a tua experiência antes de vender — nada de promessa milagrosa.</p>
          </div>
          <aside className="min-w-0 max-w-full lg:sticky lg:top-6">
            <p className="lab-eyebrow">Prévia ao vivo</p>
            <div className="lab-book lab-cover-ink relative mt-4 min-h-[320px] p-6 pl-8 flex flex-col">
              <div className="lab-pages" aria-hidden="true" />
              <div className="relative z-[3] flex items-center justify-between">
                <span className="lab-index !text-current opacity-70">{tool.name.replace("Criar ", "").toUpperCase()}</span>
                <LabIcon id={tool.id} size={20} />
              </div>
              <LabPlate className="relative z-[3] mt-6 h-24" />
              <div className="relative z-[3] mt-auto">
                <div className="lab-serif text-[28px] leading-[1.14] break-words line-clamp-3">{niche.trim() || "Teu produto aqui"}</div>
                <div className="w-10 h-[3px] mt-4" style={{ background: "var(--lab-accent)" }} />
                <p className="text-sm opacity-75 leading-snug mt-3 break-words line-clamp-3">{promise.trim() || tool.desc}</p>
                {!!price && <div className="lab-serif text-2xl mt-3">R$ {price}</div>}
                <p className="lab-index !text-current opacity-60 mt-5">AURORA LAB</p>
              </div>
            </div>
            <span className="badge mt-4">{tool.badge}</span>
            <ul className="text-sm space-y-2.5 mt-4" style={{ color: "var(--lab-muted)" }}>
              {["Estrutura e conteúdo com IA", "Capa tipográfica com arte", "PDF + pack pra plataforma", "Divulgação pronta pra postar"].map(x => (
                <li key={x} className="flex items-center gap-2.5"><span style={{ color: "var(--lab-accent)" }}><LabIcon id="check" size={15} /></span>{x}</li>
              ))}
            </ul>
          </aside>
        </div>
      </section>}

        {view === "editor" && p && <section className="space-y-5">
          <PageHeader eyebrow="AURORA LAB · Editor do produto" title={p.title} description="Edita, baixa o PDF/pack e sobe na plataforma pra divulgar." actions={<button onClick={() => setView("produtos")} className="btn-ghost !py-2.5 !px-4 text-sm font-bold">← Meus produtos</button>} />
          <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5 items-start">
            <div className="space-y-4 lg:sticky lg:top-6 min-w-0 max-w-full">
              <div className={`lab-book relative p-7 pl-9 min-h-[430px] flex flex-col ${coverClassOf(p.cover)} ${((p.cover?.style ?? 0) % 4) === 3 ? "text-center items-center" : ""}`}>
                <div className="lab-pages" aria-hidden="true" />
                <div className="relative z-[3] flex items-center justify-between w-full">
                  <span className="lab-index !text-current opacity-70">{tool.name.replace("Criar ", "").toUpperCase()}</span>
                  <LabIcon id={tool.id} size={22} />
                </div>
                <LabPlate className="relative z-[3] mt-7 h-[118px] w-full" />
                <div className="relative z-[3] mt-auto w-full">
                  <div className="lab-serif text-[34px] leading-[1.12] break-words">{p.title}</div>
                  <div className={`w-10 h-[3px] mt-4 ${((p.cover?.style ?? 0) % 4) === 3 ? "mx-auto" : ""}`} style={{ background: "var(--lab-accent)" }} />
                  <p className="mt-3 opacity-75 break-words leading-relaxed">{p.subtitle}</p>
                  {price && <div className="lab-serif mt-4 text-3xl">R$ {price}</div>}
                  <p className="lab-index !text-current opacity-60 mt-6">AURORA LAB</p>
                </div>
              </div>
              <div className="lab-glass p-5 space-y-2.5 text-sm">
                <div className="flex items-center gap-4 pb-2">
                  <div className="lab-ring" style={{ "--p": progressOf({ ...p, price }) } as React.CSSProperties} aria-hidden="true"><span>{progressOf({ ...p, price })}%</span></div>
                  <div>
                    <div className="lab-serif text-lg">Pronto pra vender</div>
                    <p className="text-xs leading-snug mt-0.5" style={{ color: "var(--lab-muted)" }}>Completa os itens, baixa o pack e sobe na {platform}.</p>
                  </div>
                </div>
                {([["Título e promessa", !!p.title], ["Conteúdo criado", p.chapters.some(c => c.content?.length > 40)], ["Capa", !!p.cover?.emoji], ["Página de vendas", p.salesCopy?.length > 80], ["Preço definido", !!price]] as [string, boolean][]).map(([l, ok]) => (
                  <div key={l} className="flex items-center gap-2.5">
                    <span className="lab-check" data-ok={ok}>{ok ? <LabIcon id="check" size={12} /> : "·"}</span>
                    <span style={{ color: ok ? "var(--lab-ink)" : "var(--lab-muted)", fontWeight: ok ? 600 : 400 }}>{l}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="card card-premium p-4 sm:p-5 md:p-7 space-y-5 min-w-0 max-w-full">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="badge">{p.source === "ia" ? "Criado com a IA do LAB" : "Modelo pronto editável"}</span>
                {p.priceSuggestion ? <span className="badge">Sugestão da IA: R$ {p.priceSuggestion} — preço final é teu</span> : null}
              </div>

              {<div className="lab-panel p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3"><span className="lab-head-ic"><LabIcon id="ebook" size={24} /></span><div className="lab-serif text-[22px]">Teu {tool.name.replace("Criar ", "").toLowerCase()} em PDF</div></div>
                    <p className="text-sm mt-1.5 break-words" style={{ color: "var(--lab-muted)" }}>{pdfPages} páginas · capa com arte, folha de rosto, sumário e {p.chapters.length} partes completas. É esse PDF que tu sobe na {platform} e o comprador recebe.</p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 mt-4">
                  <button className="btn !py-4 !px-5 text-base max-w-full !whitespace-normal inline-flex items-center justify-center gap-2" onClick={baixarPdf}><LabIcon id="download" size={18} />Baixar PDF</button>
                  <button className="btn-ghost !py-4 !px-5 font-bold max-w-full !whitespace-normal inline-flex items-center justify-center gap-2" onClick={baixarPack}><LabIcon id="pack" size={18} />Pack pra subir na {platform} (.zip)</button>
                </div>
                <div className="flex gap-3 overflow-x-auto mt-5 pb-2 -mx-1 px-1 max-w-full min-w-0" aria-label="Prévia das páginas do PDF">
                  {ebookPages.map((pg, i) => (
                    <div key={i} className="shrink-0 w-[140px]">
                      <div className={`relative h-[198px] rounded-[4px] overflow-hidden border border-black/10 shadow-[0_14px_28px_-14px_rgba(0,0,0,.7)] ${pg.kind === "capa" ? coverClassOf(p.cover) : pg.kind === "abertura" ? "lab-cover-ink" : "bg-[#faf7f0] text-[#1d2129]"}`}>
                        {pg.kind === "capa" && <div className="p-3 pb-6 flex flex-col h-full">
                          <span className="lab-index !text-current opacity-70">EBOOK</span>
                          <span className="lab-thumb-plate mt-3" aria-hidden="true" />
                          <span className="lab-serif text-[14px] leading-tight mt-auto line-clamp-4">{p.title}</span>
                          <span className="w-6 h-[2px] mt-2" style={{ background: "var(--lab-accent)" }} />
                          <span className="text-[8px] opacity-75 mt-1.5 line-clamp-2">{p.subtitle}</span>
                        </div>}
                        {pg.kind === "rosto" && <div className="p-3 h-full flex flex-col items-center text-center">
                          <span className="lab-index mt-2">EBOOK</span>
                          <span className="lab-serif text-[14px] leading-tight mt-4 line-clamp-4">{p.title}</span>
                          <span className="w-6 h-[2px] mt-3" style={{ background: "var(--lab-accent)" }} />
                          <span className="lab-serif italic text-[8px] opacity-70 mt-2 line-clamp-3">{p.subtitle}</span>
                          <span className="lab-index mt-auto mb-5">AURORA LAB</span>
                        </div>}
                        {pg.kind === "sumario" && <div className="p-3">
                          <div className="lab-index">SUMÁRIO</div>
                          <div className="lab-serif text-[12px] mt-1">O que tu vai aprender</div>
                          {p.chapters.map((c, j) => <div key={j} className="flex justify-between gap-1 text-[8px] mt-2.5 pb-1 border-b border-dotted border-[#c9c0a8]"><span className="truncate">{j + 1}. {c.title}</span><span>{pg.starts[j]}</span></div>)}
                        </div>}
                        {pg.kind === "abertura" && <div className="p-3 h-full flex flex-col">
                          <div className="lab-serif text-[30px] leading-none" style={{ color: "var(--lab-accent)" }}>{String(pg.chapter + 1).padStart(2, "0")}</div>
                          <div className="lab-serif text-[13px] leading-tight mt-2 line-clamp-3">{p.chapters[pg.chapter].title}</div>
                          <div className="text-[7px] opacity-70 mt-auto mb-4 leading-relaxed">{(p.chapters[pg.chapter].lessons || []).join(" · ")}</div>
                        </div>}
                        {pg.kind === "capitulo" && <div className="p-3">
                          {pg.first && <><div className="lab-index">PARTE {pg.chapter + 1}</div>
                          <div className="lab-serif text-[12px] leading-tight mt-1 line-clamp-2">{p.chapters[pg.chapter].title}</div></>}
                          {pg.paragraphs.slice(0, 2).map((para, j) => <p key={j} className="lab-serif lab-justified text-[8px] leading-[1.6] text-[#3d3a33] mt-2 line-clamp-[9]">{j === 0 && pg.first ? <><span className="lab-dropcap">{para.charAt(0)}</span>{para.slice(1)}</> : para}</p>)}
                        </div>}
                        {pg.kind === "final" && <div className="p-3">
                          <div className="lab-index">PRÓXIMOS PASSOS</div>
                          <div className="lab-serif text-[13px] mt-1">Agora é contigo</div>
                          <p className="lab-serif text-[8px] leading-[1.6] text-[#3d3a33] mt-2">Um passo por dia, medindo o que funcionou e ajustando o que travou.</p>
                        </div>}
                        <span className="absolute bottom-1.5 inset-x-0 text-center text-[8px] opacity-50">{i + 1} de {pdfPages}</span>
                      </div>
                      <div className="text-[11px] font-semibold text-center mt-1.5" style={{ color: "var(--lab-muted)" }}>{pg.kind === "capa" ? "Capa" : pg.kind === "rosto" ? "Folha de rosto" : pg.kind === "sumario" ? "Sumário" : pg.kind === "final" ? "Final" : pg.kind === "abertura" ? `Abertura ${pg.chapter + 1}` : `Parte ${pg.chapter + 1}`}</div>
                    </div>
                  ))}
                </div>
              </div>}
              <label className="block text-sm font-bold">Título<input value={p.title} onChange={e => setP({ ...p, title: e.target.value })} className="w-full max-w-full mt-1.5" /></label>
              <label className="block text-sm font-bold">Subtítulo<input value={p.subtitle} onChange={e => setP({ ...p, subtitle: e.target.value })} className="w-full max-w-full mt-1.5" /></label>
              <div className="flex gap-2 flex-wrap items-center">
                <span className="text-sm font-bold mr-1">Cor da capa:</span>
                {Object.keys(COVER_CLASS).map(g => <button key={g} aria-pressed={p.cover?.gradient === g} onClick={() => setP({ ...p, cover: { ...p.cover, gradient: g } })} className={`lab-swatch ${COVER_CLASS[g]}`} aria-label={`Cor da capa ${g}`} />)}
                <span className="text-sm font-bold ml-2">Estilo:</span>
                {COVER_STYLE_NAMES.map((nome, st) => <button key={nome} aria-pressed={(p.cover?.style ?? 0) === st} onClick={() => setP({ ...p, cover: { ...p.cover, style: st } })} className="lab-style-btn">{nome}</button>)}
                <label className="text-sm font-bold flex items-center gap-2 ml-auto">R$<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" className="!w-24 !py-2.5" aria-label="Preço" /></label>
              </div>
              {p.chapters.map((c, i) => (
                <div key={i} className="lab-panel p-4 md:p-5 space-y-2.5 min-w-0 max-w-full">
                  <div className="flex items-center gap-3">
                    <span className="lab-step">{i + 1}</span>
                    <input value={c.title} aria-label={`Parte ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, title: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full min-w-0 font-bold" />
                  </div>
                  {!!c.lessons?.length && <div className="flex flex-wrap gap-1.5 pl-10">{c.lessons.map((l, j) => <span key={j} className="badge !normal-case !tracking-normal !text-[11px]">{l}</span>)}</div>}
                  <textarea value={c.content} rows={isEbook ? 11 : 4} aria-label={`Conteúdo ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, content: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full max-w-full" />
                </div>
              ))}
              <label className="block text-sm font-bold">Página de vendas (copy)<textarea value={p.salesCopy} rows={8} onChange={e => setP({ ...p, salesCopy: e.target.value })} className="w-full max-w-full mt-1.5" /></label>

              <div className="lab-panel p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex items-center gap-3"><span className="lab-head-ic"><LabIcon id="send" size={22} /></span><div className="lab-serif text-[20px]">Publicar pra vender</div></div>
                <div className="flex flex-wrap gap-2 mt-3">{["Kiwify", "Cakto", "Sunize"].map(x => (
                  <button key={x} aria-pressed={platform === x} onClick={() => setPlatform(x)} className="chip !min-h-[44px] !px-5">{x}</button>
                ))}</div>
                <ol className="text-sm list-decimal ml-5 space-y-1.5 mt-4 break-words" style={{ color: "var(--lab-muted)" }}>
                  <li>Conta de produtor na {platform} (adulto responsável, 18+).</li>
                  <li>Novo produto → cola título, copy e teu preço.</li>
                  <li>{isEbook ? <>Entrega: sobe o <strong>PDF do ebook</strong> baixado aqui em cima — é ele que o comprador recebe. Capa: usa a capa do pack.</> : "Entrega: sobe o arquivo baixado aqui / cadastra módulos e aulas."}</li>
                  <li>Testa a compra como aluno antes de divulgar.</li>
                </ol>
              </div>


              {promo && <div className="lab-panel p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex items-center gap-3"><span className="lab-head-ic"><LabIcon id="megaphone" size={22} /></span><div className="lab-serif text-[20px]">Divulgação pronta</div></div>
                <p className="text-sm mt-1 break-words" style={{ color: "var(--lab-muted)" }}>Copia, posta e vende. Tudo isso também vai dentro do pack.</p>
                <div className="grid sm:grid-cols-2 gap-2 mt-4">
                  {([["Roteiro TikTok", promo.tiktokRoteiro], ["Legenda TikTok", promo.tiktokLegenda], ["WhatsApp", promo.whatsapp], ["Status", promo.status]] as [string, string][]).map(([label, text]) => (
                    <button key={label} className="btn-ghost !py-3.5 font-bold text-left max-w-full !whitespace-normal" onClick={async () => setMsg(await copyText(text) ? `${label} copiado` : "Não consegui copiar — tenta de novo.")}>{label} — copiar</button>
                  ))}
                </div>
              </div>}
              <div className="lab-actions flex flex-wrap gap-2 [&>button]:max-w-full [&>button]:!whitespace-normal">
                <button className="btn !py-3.5 !px-5" onClick={save}>Salvar na prateleira</button>
                <button className="btn !py-3.5 !px-5 inline-flex items-center gap-2" onClick={baixarPdf}><LabIcon id="download" size={16} />Baixar PDF</button>
                <button className="btn-ghost !py-3.5 font-bold inline-flex items-center gap-2" onClick={baixarPack}><LabIcon id="pack" size={16} />Pack {platform} (.zip)</button>
                <button className="btn-ghost !py-3.5" onClick={async () => { downloadBytes("capa.png", await coverPng(p), "image/png"); setMsg("Capa PNG baixada"); }}>Baixar capa PNG</button>
                {!isEbook && <button className="btn-ghost !py-3.5" onClick={() => download(slug(p.title) + "-pack.md", pack())}>Pack texto</button>}
                <button className="btn-ghost !py-3.5" onClick={() => download(slug(p.title) + "-vendas.html", salesHtml(), "text/html;charset=utf-8")}>Página de vendas</button>
                <button className="btn-ghost !py-3.5" onClick={async () => setMsg(await copyText(p.salesCopy) ? "Copy copiada" : "Não consegui copiar — seleciona o texto na mão.")}>Copiar copy</button>
                <button className="btn-ghost !py-3.5" onClick={() => generate()} disabled={busy}>Gerar outra versão</button>
              </div>
              {msg && <p className="text-sm" style={{ color: "var(--lab-accent)" }} role="status">{msg}</p>}
            </div>
          </div>
        </section>}
    </div>
  );
}

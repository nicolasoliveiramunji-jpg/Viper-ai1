"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";
import AuroraMark from "../../components/AuroraMark";
import PageHeader from "../../components/ui/PageHeader";
import { useOwnProfile } from "../../lib/profile";
import { buildProductPdf, buildZip, paginateEbook, productPageCount, promoTexts, salesPageHtml, uploadSteps } from "../../lib/ebook-pdf";

/**
 * AURORA LAB — a AURORA de criar infoproduto.
 * Mesma casca e mesma cara da plataforma (sidebar, topo, Central de
 * comando, cards premium navy/ciano/roxo): só muda o trabalho — aqui
 * é criar ebook/curso/checklist/etc. com IA, baixar o PDF/pack e
 * subir na Kiwify/Cakto/Sunize pra divulgar.
 */

type Chapter = { title: string; lessons: string[]; content: string };
type Product = {
  id?: string; title: string; subtitle: string; chapters: Chapter[];
  salesCopy: string; cover: { emoji: string; gradient: string; style?: number };
  priceSuggestion?: number; source?: string; price?: string; type?: string;
};
type Tool = { id: string; emoji: string; name: string; desc: string; grad: string; hint: string; badge: string };

const TOOLS: Tool[] = [
  { id: "ebook", emoji: "📖", name: "Criar ebook", desc: "PDF completo pronto pra subir na plataforma e vender", grad: "from-cyan-400 via-blue-600 to-purple-600", hint: "Ex.: ebook de marmita fitness pra quem trabalha fora", badge: "PDF completo" },
  { id: "curso", emoji: "🎓", name: "Criar curso", desc: "Módulos e aulas estruturados pra gravar", grad: "from-purple-500 via-fuchsia-500 to-pink-500", hint: "Ex.: curso de violão pra iniciante absoluto", badge: "Módulos + aulas" },
  { id: "checklist", emoji: "✅", name: "Criar checklist", desc: "Lista prática que a pessoa marca e aplica", grad: "from-emerald-400 via-teal-500 to-cyan-600", hint: "Ex.: checklist pra abrir uma barbearia", badge: "Pra marcar" },
  { id: "planner", emoji: "🗓️", name: "Criar planner", desc: "Organização diária, semanal e de metas", grad: "from-amber-400 via-orange-500 to-rose-500", hint: "Ex.: planner de estudos pro ENEM", badge: "Semanal + hábitos" },
  { id: "planilha", emoji: "📊", name: "Kit prático", desc: "Planilhas e modelos prontos pra usar", grad: "from-sky-400 via-cyan-500 to-emerald-500", hint: "Ex.: kit de controle financeiro pra autônomo", badge: "Modelos prontos" },
  { id: "pagina-vendas", emoji: "🛒", name: "Página de vendas", desc: "Copy que apresenta e vende teu produto", grad: "from-rose-500 via-pink-500 to-purple-600", hint: "Ex.: página pro meu ebook de receitas", badge: "HTML pronto" },
  { id: "capa", emoji: "🎨", name: "Criar capa", desc: "Conceitos de capa que chamam o clique", grad: "from-violet-500 via-purple-500 to-indigo-600", hint: "Ex.: capa chamativa pra curso de inglês", badge: "PNG pra plataforma" },
  { id: "roteiro", emoji: "🎬", name: "Roteiro de aulas", desc: "O que falar e mostrar em cada aula", grad: "from-red-500 via-orange-500 to-amber-400", hint: "Ex.: roteiro de 5 aulas de maquiagem", badge: "Cena a cena" },
  { id: "descricao", emoji: "📝", name: "Descrição Kiwify/Cakto", desc: "Texto pronto pra colar na plataforma", grad: "from-blue-500 via-indigo-500 to-purple-500", hint: "Ex.: descrição do meu planner fitness", badge: "Copiar e colar" },
  { id: "bonus", emoji: "🎁", name: "Criar bônus", desc: "Extras que aumentam o valor da oferta", grad: "from-fuchsia-500 via-pink-500 to-rose-500", hint: "Ex.: bônus pra quem comprar meu curso", badge: "Extra da oferta" },
  { id: "upsell", emoji: "🚀", name: "Upsell", desc: "Oferta complementar pra vender mais", grad: "from-orange-500 via-amber-500 to-yellow-400", hint: "Ex.: upsell depois do ebook principal", badge: "Oferta complementar" },
];
const GRAD: Record<string, string> = {
  "cyan-purple": "from-cyan-400 via-blue-600 to-purple-600",
  gold: "from-amber-300 via-orange-500 to-rose-600",
  green: "from-emerald-300 via-teal-500 to-cyan-600",
  pink: "from-pink-400 via-fuchsia-500 to-purple-600",
};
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
const COVER_COLORS: Record<string, [string, string]> = {
  "cyan-purple": ["#22d3ee", "#9333ea"], gold: ["#fbbf24", "#e11d48"],
  green: ["#34d399", "#0891b2"], pink: ["#f472b6", "#9333ea"],
};
/** Capa PNG pra subir na Kiwify/Cakto/Sunize (desenhada no aparelho). */
async function coverPng(p: Product): Promise<Uint8Array> {
  const cv = document.createElement("canvas"); cv.width = 900; cv.height = 1273;
  const ctx = cv.getContext("2d")!;
  const [a, b] = COVER_COLORS[p.cover?.gradient || "cyan-purple"] || COVER_COLORS["cyan-purple"];
  const style = ((p.cover?.style ?? 0) % 4 + 4) % 4;
  const light = style === 2;
  ctx.fillStyle = light ? "#eef6ff" : "#050f20"; ctx.fillRect(0, 0, 900, 1273);
  const g = ctx.createLinearGradient(0, 0, 900, 700); g.addColorStop(0, a); g.addColorStop(1, b);
  // arte ilustrativa: paisagem/foguete/gráfico desenhados
  const art = (x: number, y: number, w: number, h: number) => {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 36); ctx.clip();
    const gg = ctx.createLinearGradient(x, y, x, y + h); gg.addColorStop(0, b); gg.addColorStop(1, a);
    ctx.fillStyle = gg; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#ffd166"; ctx.beginPath(); ctx.arc(x + w * .72, y + h * .3, h * .16, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(5,15,32,.55)";
    ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + w * .36, y + h * .42); ctx.lineTo(x + w * .64, y + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(5,15,32,.75)";
    ctx.beginPath(); ctx.moveTo(x + w * .4, y + h); ctx.lineTo(x + w * .74, y + h * .5); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "italic 20px Arial"; ctx.textAlign = "right";
    ctx.fillText("arte ilustrativa", x + w - 18, y + h - 16); ctx.restore();
  };
  if (style === 1) { ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(900,0); ctx.lineTo(900,430); ctx.lineTo(0,740); ctx.closePath(); ctx.fill(); art(84, 110, 732, 330); }
  else if (style === 3) { ctx.fillStyle = g; ctx.fillRect(0, 0, 900, 590); art(84, 660, 732, 300); }
  else art(84, light ? 150 : 190, 732, 330);
  const badgeY = style === 3 ? 120 : style === 1 ? 500 : 580;
  ctx.fillStyle = style === 3 ? "#fff" : a; ctx.beginPath(); ctx.roundRect(84, badgeY, 210, 56, 28); ctx.fill();
  ctx.fillStyle = style === 3 ? b : "#050f20"; ctx.font = "900 28px Arial"; ctx.textAlign = "center";
  ctx.fillText((p.type || "ebook").toUpperCase().replace("-", " "), 189, badgeY + 38); ctx.textAlign = "left";
  ctx.font = "84px Arial"; ctx.fillText(p.cover?.emoji || "📚", 720, badgeY + 52);
  ctx.fillStyle = light ? "#14213d" : "#fff"; ctx.font = "900 74px Arial";
  const words = (p.title || "Meu produto").split(" "); const lines: string[] = []; let cur = "";
  for (const w of words) { if (cur && (cur + " " + w).length > 17) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
  if (cur) lines.push(cur);
  const ty = badgeY + 150;
  lines.slice(0, 4).forEach((ln, i) => ctx.fillText(ln, 84, ty + i * 88));
  ctx.fillStyle = a; ctx.beginPath(); ctx.roundRect(84, ty + Math.min(lines.length,4) * 88 - 58, 130, 10, 5); ctx.fill();
  ctx.fillStyle = light ? "#52627a" : "#cbd5e1"; ctx.font = "400 36px Arial";
  const sub = (p.subtitle || "").split(" "); const sl: string[] = []; cur = "";
  for (const w of sub) { if (cur && (cur + " " + w).length > 34) { sl.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
  if (cur) sl.push(cur);
  if (style !== 3) sl.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, 84, ty + Math.min(lines.length,4) * 88 + 16 + i * 48));
  ctx.fillStyle = light ? "#14213d" : "#e2e8f0"; ctx.font = "700 29px Arial";
  ctx.fillText(`${p.chapters.length} partes  •  passo a passo prático`, 84, 1186);
  ctx.fillStyle = "#94a3b8"; ctx.font = "400 25px Arial"; ctx.fillText("Criado com AURORA LAB", 84, 1228);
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
    { who: "lab", text: "Fala, criador! Sou a IA do AURORA LAB. Me conta a ideia do teu infoproduto ou escolhe uma ferramenta aqui do lado que eu monto contigo. 🔥" },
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
    setChat(c => [...c, { who: "tu", text: `${tool.name}: ${n}` }, { who: "lab", text: "Criando pra ti… montando estrutura, conteúdo, capa e copy ✨" }]);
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
      if (r.ok && d?.id) { setP({ ...p, id: d.id }); setMsg("Salvo na tua prateleira ✅"); }
      else setMsg(d?.error || "Salvo neste aparelho ✅");
    } catch { setMsg("Salvo neste aparelho ✅"); }
  }

  const pack = () => p ? `# ${p.title}\n${p.subtitle}\nPreço definido por você: R$ ${price || p.priceSuggestion || ""}\n\n${p.chapters.map(c => `## ${c.title}\n${(c.lessons || []).map(l => `- ${l}`).join("\n")}\n\n${c.content}`).join("\n\n")}\n\n---\n## Página de vendas (copy)\n${p.salesCopy}\n\n---\n## Como subir na ${platform}\n1. Conta de produtor (adulto responsável, documento e banco no mesmo CPF/CNPJ).\n2. Novo produto → nome, descrição (cole a copy), preço que VOCÊ definiu.\n3. Entrega: suba o arquivo do conteúdo / cadastre módulos e aulas.\n4. Capa: use a capa criada aqui.\n5. Afiliados: ative se quiser (comissão você escolhe).\n6. Teste a compra como aluno antes de divulgar.\n` : "";
  const contentHtml = () => p ? `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>body{font-family:Georgia,serif;max-width:720px;margin:auto;padding:32px 20px;line-height:1.7;color:#14213d}h1{font-size:2.2rem;line-height:1.15}h2{margin-top:2.2rem;color:#0e7490}.cover{background:linear-gradient(135deg,#06b6d4,#7c3aed);color:#fff;border-radius:24px;padding:56px 32px;text-align:center}</style></head><body><div class="cover"><div style="font-size:64px">${esc(p.cover?.emoji || "📚")}</div><h1>${esc(p.title)}</h1><p>${esc(p.subtitle)}</p></div>${p.chapters.map(c => `<h2>${esc(c.title)}</h2><ul>${(c.lessons || []).map(l => `<li>${esc(l)}</li>`).join("")}</ul><p>${esc(c.content)}</p>`).join("")}</body></html>` : "";
  const salesHtml = () => p ? salesPageHtml({ ...p, type: tool.id }, price || String(p.priceSuggestion || ""), platform) : "";

  const isEbook = tool.id === "ebook";
  const pdfPages = p ? productPageCount(p, tool.id) : 0;
  const ebookPages = useMemo(() => (p ? paginateEbook(p) : []), [p]);
  const promo = useMemo(() => (p ? promoTexts(p, price, platform) : null), [p, price, platform]);
  function baixarPdf() {
    if (!p) return;
    downloadBytes(slug(p.title) + ".pdf", buildProductPdf(p, tool.id), "application/pdf");
    setMsg(`PDF baixado ✅ ${pdfPages} páginas — é esse arquivo que tu sobe na ${platform}.`);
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
    setMsg(`Pack baixado ✅ PDF + capa + copy + divulgação + passo a passo da ${platform}.`);
  }
  const shelf = useMemo(() => projects.filter(x => x?.data?.title), [projects]);
  const ready = shelf.filter(x => progressOf({ ...x.data, price: x.data.price }) === 100).length;
  const ebooks = shelf.filter(x => x.type === "ebook").length;

  const coverCard = (x: any, i: number) => {
    const d: Product = x.data; const t = TOOLS.find(z => z.id === x.type);
    const prog = progressOf({ ...d, price: d.price });
    return (
      <button key={i} onClick={() => openProject(x)} className="lab-prod hover-lift group min-w-0 max-w-full">
        <div className={`lab-on-grad lab-book !rounded-none relative h-44 p-4 pl-6 flex flex-col justify-between overflow-hidden bg-gradient-to-br ${GRAD[d.cover?.gradient] || t?.grad || GRAD["cyan-purple"]}`}>
          <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-white/20 blur-2xl" aria-hidden="true" />
          <div className="relative z-[3] flex items-start justify-between"><span className="text-4xl drop-shadow">{d.cover?.emoji || t?.emoji || "📚"}</span>
            <span className="text-[10px] font-black uppercase tracking-wider bg-black/35 rounded-full px-2 py-1">{t?.name.replace("Criar ", "") || "Produto"}</span></div>
          <div className="relative z-[3]">
            <div className="font-display font-black leading-tight line-clamp-2">{d.title}</div>
            {!!d.subtitle && <div className="text-[11px] text-white/80 leading-snug line-clamp-2 mt-1">{d.subtitle}</div>}
          </div>
        </div>
        <div className="p-4">
          <div className="h-1.5 rounded-full bg-cyan-400/15 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 transition-all" style={{ width: `${prog}%` }} /></div>
          <div className="flex items-center justify-between gap-2 mt-3 text-xs">
            <span className="font-bold text-zinc-400">{prog}% pronto{d.price ? <span className="ml-1.5 badge badge-green">R$ {d.price}</span> : null}</span>
            <span className="lab-arrow !w-8 !h-8" aria-hidden="true">→</span>
          </div>
        </div>
      </button>
    );
  };

  const tabs = (
    <div className="seg lab-seg lab-tabs flex w-full max-w-full overflow-x-auto" role="group" aria-label="Áreas do AURORA LAB">
      {([["inicio", "🏠 Início"], ["criar", "✨ Criar com IA"], ["produtos", `📚 Meus produtos${shelf.length ? ` (${shelf.length})` : ""}`]] as [View, string][]).map(([v, l]) => (
        <button key={v} aria-pressed={view === v || (v === "produtos" && view === "editor")} onClick={() => setView(v)} className="flex-1 min-w-0 !px-2 !whitespace-normal !text-[13px] leading-tight">{l}</button>
      ))}
    </div>
  );

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {tabs}

      {view === "inicio" && <>
        <section className="lab-hero p-5 sm:p-6 md:p-9 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-6 md:gap-10 items-center overflow-hidden fade-up" aria-label="Central de criação">
          <div className="lab-ribbon lab-ribbon-a" aria-hidden="true" /><div className="lab-ribbon lab-ribbon-b" aria-hidden="true" />
          <div className="relative min-w-0">
            <p className="eyebrow">AURORA LAB · Criação de infoprodutos</p>
            {profile && <p className="text-base font-bold mt-3">Olá, {profile.name ?? "criador"}</p>}
            <p className="text-sm text-zinc-400 capitalize mt-1">{today}</p>
            <h1 className="mt-2 !text-4xl sm:!text-5xl leading-[1.04]">Teu infoproduto<br /><span className="grad-text">nasce aqui.</span></h1>
            <p className="text-zinc-300 mt-3 max-w-md leading-relaxed">A AURORA de criar ebook, curso e checklist com IA: PDF bonito com imagens, capa e página de vendas prontos pra subir na Kiwify, Cakto ou Sunize e divulgar.</p>
            <form className="lab-idea mt-6 max-w-xl" onSubmit={e => { e.preventDefault(); if (idea.trim()) generate(idea); }}>
              <input value={idea} onChange={e => setIdea(e.target.value)} placeholder={tool.hint} aria-label="Tua ideia de infoproduto" className="flex-1 min-w-0 !mt-0 !py-3 !px-3.5" />
              <button type="submit" disabled={busy} className="btn btn-shine anim-glow shrink-0 !px-5 disabled:opacity-60">{busy ? "Criando…" : "✨ Criar"}</button>
            </form>
            <div className="flex flex-wrap gap-2 mt-3.5" role="group" aria-label="Tipo de produto">
              {TOOLS.slice(0, 4).map(t => (
                <button key={t.id} aria-pressed={tool.id === t.id} onClick={() => setTool(t)} className={`chip !min-h-[42px] font-black ${tool.id === t.id ? "!bg-gradient-to-r !from-cyan-400 !to-purple-500 !text-white border-transparent" : ""}`}>{t.emoji} {t.name.replace("Criar ", "")}</button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2 mt-2.5">
              {["ebook de marmita fitness", "curso de violão iniciante", "planner de estudos"].map(s => (
                <button key={s} onClick={() => setIdea(s)} className="chip !min-h-[40px] font-bold">{s}</button>
              ))}
            </div>
            <div className="mt-5 space-y-2.5 max-w-xl">
              {chat.slice(-2).map((m, i) => (
                <div key={i} className={`flex ${m.who === "tu" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[88%] rounded-3xl px-4 py-3 text-sm leading-relaxed ${m.who === "tu" ? "bg-gradient-to-r from-cyan-500 to-purple-500 text-white font-semibold rounded-br-lg" : "bg-cyan-400/[.07] border border-cyan-400/20 rounded-bl-lg"}`}>{m.text}</div>
                </div>
              ))}
            </div>
            {msg && <p className="mt-3 text-sm text-amber-300" role="status">{msg}</p>}
          </div>
          <div className="relative mx-auto w-full max-w-[270px] md:max-w-[300px] grid place-items-center" aria-hidden="true">
            <span className="lab-float-badge -left-1 top-8 float-slow">📕 PDF completo</span><span className="lab-float-badge -right-1 top-24">📦 Pack Kiwify</span><span className="lab-float-badge left-0 bottom-14">📣 Divulgação pronta</span>
            <div className="relative w-[188px] h-[290px] float-slow">
              <div className="absolute inset-0 rounded-r-2xl rounded-l-md bg-gradient-to-br from-pink-400 via-fuchsia-500 to-purple-600 rotate-[7deg] translate-x-7 translate-y-2 opacity-70 shadow-2xl" />
              <div className="absolute inset-0 rounded-r-2xl rounded-l-md bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 -rotate-[6deg] -translate-x-7 translate-y-2 opacity-70 shadow-2xl" />
              <div className="lab-book lab-book-tilt absolute inset-0 lab-on-grad bg-gradient-to-br from-cyan-400 via-blue-600 to-purple-600">
                <div className="lab-pages" />
                <div className="absolute -top-12 -right-10 w-40 h-40 rounded-full bg-white/20 blur-2xl" />
                <div className="relative z-[3] p-5 pl-7 flex flex-col h-full">
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black/30 self-start rounded-full px-2 py-1">Ebook · PDF</span>
                  <span className="text-5xl mt-4">📖</span>
                  <span className="font-display font-black text-2xl leading-tight mt-3">Teu ebook aqui</span>
                  <span className="text-xs text-white/85 mt-2 leading-relaxed">Capa, sumário e capítulos completos, gerados pela IA.</span>
                  <span className="mt-auto flex items-center gap-2 text-[11px] font-black"><AuroraMark size={16} glow /> AURORA LAB</span>
                </div>
              </div>
            </div>
            <div className="lab-floor w-[220px] -mt-1" /><p className="hint mt-2 text-center">Ebook, curso, checklist e mais — com imagens</p>
          </div>
        </section>

        <section className="grid grid-cols-2 items-stretch lg:grid-cols-4 gap-3 stagger" aria-label="Resumo do LAB">
          {([["📚", shelf.length, "Meus produtos", "Na tua prateleira"], ["🚀", ready, "Prontos pra vender", "100% completos"], ["📖", ebooks, "Ebooks criados", "PDF pronto pra subir"], ["🧪", TOOLS.length, "Ferramentas de IA", "Pra criar e divulgar"]] as [string, number, string, string][]).map(([ic, v, l, d]) => (
            <div key={l} className="lab-stat">
              <span className="relative z-[1] grid place-items-center w-11 h-11 rounded-2xl text-[22px] bg-gradient-to-br from-cyan-400/25 to-purple-500/25 border border-cyan-400/30" aria-hidden="true">{ic}</span>
              <div className="relative z-[1] font-display text-3xl font-black mt-3">{v}</div>
              <div className="relative z-[1] text-sm font-black mt-0.5">{l}</div>
              <div className="relative z-[1] text-xs text-zinc-400 mt-0.5">{d}</div>
            </div>
          ))}
        </section>

        <section className="fade-up-1">
          <div className="flex items-end justify-between gap-3 mb-4">
            <div><h2 className="section-title !text-xl">Módulos do LAB</h2><p className="hint mt-0.5">Escolhe o que tu quer criar — a IA monta, tu edita e baixa.</p></div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 stagger">
            {TOOLS.map((t, ti) => (
              <button key={t.id} onClick={() => openTool(t)} className={`lab-tool hover-lift p-4 sm:p-5 group min-w-0 max-w-full ${ti === 0 ? "col-span-2" : ""}`}>
                <span className={`lab-tool-glow bg-gradient-to-br ${t.grad}`} aria-hidden="true" />
                <span className={`relative grid place-items-center w-12 h-12 rounded-2xl text-2xl overflow-hidden bg-gradient-to-br ${t.grad} shadow-[0_14px_28px_-12px_rgba(34,211,238,.7)]`}>
                  <span className="absolute -top-4 -right-4 w-10 h-10 rounded-full bg-white/25 blur-md" aria-hidden="true" />
                  <span className="relative">{t.emoji}</span>
                </span>
                <span className="relative block font-display font-black leading-tight mt-4 break-words">{t.name}</span>
                <span className="relative block text-[13px] text-zinc-400 leading-snug mt-1.5 min-h-[36px] break-words">{t.desc}</span>
                <span className="relative flex items-center justify-between mt-3">
                  <span className="badge badge-green">{t.badge}</span>
                  <span className="lab-arrow" aria-hidden="true">→</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="card p-5 md:p-6 fade-up-2" aria-label="Meus produtos">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="section-title">Meus produtos</h2><p className="hint mt-0.5">Toca num produto pra continuar editando e baixar o pack.</p></div>
            {shelf.length > 0 && <button onClick={() => setView("produtos")} className="text-sm font-bold text-cyan-300">Ver todos →</button>}
          </div>
          <div className="divider my-4" aria-hidden="true" />
          {shelf.length === 0
            ? <div className="text-center py-8">
                <div className="text-5xl" aria-hidden="true">📚</div>
                <p className="font-bold mt-3">Tua prateleira tá vazia, criador.</p>
                <p className="text-sm text-zinc-400 mt-1">Cria o primeiro ebook, curso ou checklist aqui em cima.</p>
                <button onClick={() => openTool(TOOLS[0])} className="btn btn-shine mt-5 !px-6 !py-3.5">📖 Criar meu primeiro ebook</button>
              </div>
            : <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">{shelf.slice(0, 8).map(coverCard)}</div>}
        </section>
      </>}

      {view === "produtos" && <section className="space-y-5 fade-up">
        <PageHeader eyebrow="AURORA LAB · Prateleira" title="Meus produtos" description="Tudo que tu criou no LAB. Toca num produto pra editar, baixar o PDF/pack e divulgar."
          actions={<button onClick={() => setView("criar")} className="btn btn-shine !py-3 !px-5">✨ Criar novo</button>} />
        {shelf.length === 0
          ? <div className="card p-10 text-center">
              <div className="text-5xl" aria-hidden="true">📚</div><p className="font-bold mt-3">Nenhum produto ainda.</p>
              <button onClick={() => setView("inicio")} className="btn mt-4 !px-6 !py-3.5">✨ Criar o primeiro</button>
            </div>
          : <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">{shelf.map(coverCard)}</div>}
      </section>}

      {view === "criar" && <section className="space-y-5 fade-up">
        <PageHeader eyebrow="AURORA LAB · Criar com IA" title={tool.name} description={`${tool.desc}. Preenche rapidinho que a IA do LAB monta pra ti — igual ao Studio monta site.`} />
        <div className="flex gap-2 overflow-x-auto pb-1 max-w-full min-w-0 md:flex-wrap">
          {TOOLS.map(t => (
            <button key={t.id} onClick={() => openTool(t)} aria-pressed={tool.id === t.id}
              className={`chip shrink-0 !min-h-[44px] !px-4 font-bold ${tool.id === t.id ? "!bg-gradient-to-r !from-cyan-400 !to-purple-500 !text-white border-transparent" : ""}`}>{t.emoji} {t.name.replace("Criar ", "")}</button>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5 items-start">
          <div className="card card-premium p-5 md:p-7 min-w-0 max-w-full">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 mb-6">
              {[["1", "Conta a ideia"], ["2", "IA cria tudo"], ["3", "Baixa e vende"]].map(([n, l]) => (
                <span key={n} className="flex items-center gap-2 text-sm font-black"><span className="lab-step">{n}</span>{l}</span>
              ))}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="text-sm font-bold">Nicho / tema<input value={niche} onChange={e => setNiche(e.target.value)} placeholder={tool.hint} className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Pra quem é<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Ex.: quem trabalha fora e quer comer bem" className="w-full max-w-full" /></label>
              <label className="text-sm font-bold md:col-span-2">Promessa (sem milagre)<input value={promise} onChange={e => setPromise(e.target.value)} placeholder="Ex.: montar a semana de marmitas em 2 horas" className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Tom<input value={tone} onChange={e => setTone(e.target.value)} className="w-full max-w-full" /></label>
              <label className="text-sm font-bold">Teu preço (R$) — tu decide<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" placeholder="Ex.: 27" className="w-full max-w-full" /></label>
            </div>
            <button onClick={() => generate()} disabled={busy} className="btn btn-shine anim-glow w-full mt-6 !py-4 text-base disabled:opacity-60">{busy ? "A IA do LAB tá criando…" : `${tool.emoji} ${tool.name} com IA`}</button>
            {msg && <p className="mt-3 text-sm text-amber-300" role="status">{msg}</p>}
            <p className="mt-4 text-xs text-zinc-500">⚠️ Pra vender na Kiwify/Cakto/Sunize precisa conta de produtor de adulto responsável (18+, documento e banco no mesmo CPF/CNPJ). Revisa o conteúdo com a tua experiência antes de vender — nada de promessa milagrosa.</p>
          </div>
          <aside className="lab-glass p-5 overflow-hidden min-w-0 max-w-full lg:sticky lg:top-6">
            <p className="eyebrow">Prévia ao vivo</p>
            <div className={`lab-book lab-on-grad relative mt-4 min-h-[300px] p-5 pl-7 flex flex-col bg-gradient-to-br ${tool.grad}`}>
              <div className="lab-pages" aria-hidden="true" />
              <div className="relative z-[3] flex items-start justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider bg-black/35 rounded-full px-2 py-1">{tool.name.replace("Criar ", "")}</span>
                <span className="text-4xl drop-shadow" aria-hidden="true">{tool.emoji}</span>
              </div>
              <div className="relative z-[3] mt-auto">
                <div className="font-display font-black text-[26px] leading-tight break-words line-clamp-3">{niche.trim() || "Teu produto aqui"}</div>
                <p className="text-sm text-white/85 leading-snug mt-2 break-words line-clamp-3">{promise.trim() || tool.desc}</p>
                {!!price && <div className="font-display text-2xl font-black mt-3">R$ {price}</div>}
                <div className="flex items-center gap-2 text-[11px] font-black mt-4"><AuroraMark size={15} glow /> AURORA LAB</div>
              </div>
            </div>
            <span className="badge badge-green mt-4">{tool.badge}</span>
            <ul className="text-sm text-zinc-300 space-y-2 mt-4">
              <li>✓ Estrutura e conteúdo com IA</li>
              <li>✓ Capa com arte e cores</li>
              <li>✓ PDF + pack pra plataforma</li>
              <li>✓ Divulgação pronta pra postar</li>
            </ul>
          </aside>
        </div>
      </section>}

        {view === "editor" && p && <section className="space-y-5">
          <PageHeader eyebrow="AURORA LAB · Editor do produto" title={p.title} description="Edita, baixa o PDF/pack e sobe na plataforma pra divulgar." actions={<button onClick={() => setView("produtos")} className="btn-ghost !py-2.5 !px-4 text-sm font-bold">← Meus produtos</button>} />
          <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5 items-start">
            <div className="space-y-4 lg:sticky lg:top-6 min-w-0 max-w-full">
              <div className={`lab-on-grad lab-book relative p-7 pl-9 min-h-[430px] flex flex-col justify-between bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]}`}>
                <div className="absolute -top-14 -right-10 w-48 h-48 rounded-full bg-white/20 blur-3xl" aria-hidden="true" /><div className="lab-pages" aria-hidden="true" />
                <div className="relative z-[3] flex items-start justify-between">
                  <span className="text-6xl drop-shadow">{p.cover?.emoji || "📚"}</span>
                  <span className="text-[10px] font-black uppercase tracking-wider bg-black/30 rounded-full px-2.5 py-1.5">{tool.name.replace("Criar ", "")}</span>
                </div>
                <div className="relative z-[3]">
                  <div className="font-display text-3xl font-black leading-tight break-words">{p.title}</div>
                  <p className="mt-2 text-white/85 break-words">{p.subtitle}</p>
                  {price && <div className="mt-4 text-3xl font-black">R$ {price}</div>}
                  <div className="mt-5 h-2 rounded-full bg-black/35 overflow-hidden"><div className="h-full bg-white rounded-full transition-all" style={{ width: `${progressOf({ ...p, price })}%` }} /></div>
                  <div className="text-xs font-bold mt-1.5">{progressOf({ ...p, price })}% pronto pra vender</div>
                </div>
              </div>
              <div className="lab-glass p-4 space-y-2.5 text-sm">
                <div className="flex items-center gap-3.5 pb-1">
                  <div className="lab-ring" style={{ "--p": progressOf({ ...p, price }) } as React.CSSProperties} aria-hidden="true"><span>{progressOf({ ...p, price })}%</span></div>
                  <div><div className="font-display font-black">Pronto pra vender</div><p className="text-xs text-zinc-400 leading-snug mt-0.5">Completa os itens abaixo, baixa o pack e sobe na {platform}.</p></div>
                </div>
                {[["Título e promessa", !!p.title], ["Conteúdo criado", p.chapters.some(c => c.content?.length > 40)], ["Capa", !!p.cover?.emoji], ["Página de vendas", p.salesCopy?.length > 80], ["Preço definido", !!price]].map(([l, ok]: any) => (
                  <div key={l} className="flex items-center gap-2.5"><span className={`w-6 h-6 grid place-items-center rounded-full text-xs font-black ${ok ? "bg-emerald-400/20 text-emerald-300" : "bg-white/5 text-zinc-500"}`}>{ok ? "✓" : "·"}</span><span className={ok ? "font-semibold" : "text-zinc-500"}>{l}</span></div>
                ))}
              </div>
            </div>

            <div className="card card-premium p-4 sm:p-5 md:p-7 space-y-5 min-w-0 max-w-full">
              <div className="flex flex-wrap gap-2 items-center">
                <span className="badge badge-green">{p.source === "ia" ? "✨ Criado com a IA do LAB" : "Modelo pronto editável"}</span>
                {p.priceSuggestion ? <span className="badge badge-gray">Sugestão da IA: R$ {p.priceSuggestion} — preço final é teu</span> : null}
              </div>

              {<div className="lab-panel p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-3"><span className="lab-head-ic" aria-hidden="true">📕</span><div className="font-display text-xl font-black">Teu {tool.name.replace("Criar ", "").toLowerCase()} em PDF</div></div>
                    <p className="text-sm text-zinc-300 mt-1 break-words">{pdfPages} páginas · capa com arte, sumário e {p.chapters.length} partes completas. É esse PDF que tu sobe na {platform} e o comprador recebe.</p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 mt-4">
                  <button className="btn btn-shine !py-4 !px-5 text-base max-w-full !whitespace-normal" onClick={baixarPdf}>⬇️ Baixar PDF bonito</button>
                  <button className="btn-ghost !py-4 !px-5 font-black max-w-full !whitespace-normal" onClick={baixarPack}>📦 Pack pra subir na {platform} (.zip)</button>
                </div>
                <div className="flex gap-3 overflow-x-auto mt-5 pb-2 -mx-1 px-1 max-w-full min-w-0" aria-label="Prévia das páginas do PDF">
                  {ebookPages.map((pg, i) => (
                    <div key={i} className="shrink-0 w-[128px]">
                      <div className={`relative h-[181px] rounded-lg overflow-hidden shadow-[0_14px_28px_-12px_rgba(0,0,0,.8)] ${pg.kind === "capa" ? `bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]}` : "bg-[#fbfcff] text-[#14213d]"}`}>
                        {pg.kind === "capa" && <div className="p-3 flex flex-col h-full">
                          <span className="text-[8px] font-black bg-black/30 self-start rounded px-1.5 py-0.5">EBOOK</span>
                          <span className="text-2xl mt-2">{p.cover?.emoji || "📚"}</span>
                          <span className="font-display font-black text-[13px] leading-tight mt-1 line-clamp-4">{p.title}</span>
                          <span className="text-[8px] text-white/85 mt-1 line-clamp-3">{p.subtitle}</span>
                        </div>}
                        {pg.kind === "sumario" && <div className="p-3">
                          <div className="text-[8px] font-black text-purple-600">SUMÁRIO</div>
                          <div className="font-display font-black text-[11px] mt-0.5">O que tu vai aprender</div>
                          {p.chapters.map((c, j) => <div key={j} className="flex justify-between gap-1 text-[8px] font-semibold mt-2"><span className="truncate">{j + 1}. {c.title}</span><span className="text-purple-600">{pg.starts[j]}</span></div>)}
                        </div>}
                        {pg.kind === "abertura" && <div className="p-3 bg-[#050f20] text-white h-full">
                          <div className="font-display font-black text-[26px] text-purple-300">{String(pg.chapter + 1).padStart(2, "0")}</div>
                          <div className="font-display font-black text-[12px] leading-tight mt-1 line-clamp-3">{p.chapters[pg.chapter].title}</div>
                          <div className={`mt-2 h-[52px] rounded-lg bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]} grid place-items-center text-xl`}>{p.cover?.emoji || "📚"}</div>
                          <div className="text-[7px] text-zinc-400 mt-2">{(p.chapters[pg.chapter].lessons || []).join(" • ")}</div>
                        </div>}
                        {pg.kind === "capitulo" && <div className="p-3">
                          {pg.first && <><div className="text-[8px] font-black text-purple-600">CAPÍTULO {pg.chapter + 1}</div>
                          <div className="font-display font-black text-[11px] leading-tight mt-0.5 line-clamp-2">{p.chapters[pg.chapter].title}</div></>}
                          {pg.paragraphs.slice(0, 2).map((para, j) => <p key={j} className="text-[7.5px] leading-[1.55] text-zinc-600 mt-2 line-clamp-[9]">{para}</p>)}
                        </div>}
                        {pg.kind === "final" && <div className="p-3">
                          <div className="text-[8px] font-black text-purple-600">PRÓXIMOS PASSOS</div>
                          <div className="font-display font-black text-[11px] mt-0.5">Agora é contigo</div>
                          <p className="text-[7.5px] leading-[1.55] text-zinc-600 mt-2">Um passo por dia, medindo o que funcionou e ajustando o que travou.</p>
                        </div>}
                        <span className="absolute bottom-1.5 inset-x-0 text-center text-[8px] font-bold text-zinc-400">{i + 1} de {pdfPages}</span>
                      </div>
                      <div className="text-[11px] font-bold text-zinc-400 text-center mt-1.5">{pg.kind === "capa" ? "Capa" : pg.kind === "sumario" ? "Sumário" : pg.kind === "final" ? "Final" : pg.kind === "abertura" ? `Abertura ${pg.chapter + 1}` : `Cap. ${pg.chapter + 1}`}</div>
                    </div>
                  ))}
                </div>
              </div>}
              <label className="block text-sm font-bold">Título<input value={p.title} onChange={e => setP({ ...p, title: e.target.value })} className="w-full max-w-full mt-1.5" /></label>
              <label className="block text-sm font-bold">Subtítulo<input value={p.subtitle} onChange={e => setP({ ...p, subtitle: e.target.value })} className="w-full max-w-full mt-1.5" /></label>
              <div className="flex gap-2 flex-wrap items-center">
                <span className="text-sm font-bold mr-1">Capa:</span>
                {Object.keys(GRAD).map(g => <button key={g} aria-pressed={p.cover?.gradient === g} onClick={() => setP({ ...p, cover: { ...p.cover, gradient: g } })} className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${GRAD[g]} ${p.cover?.gradient === g ? "ring-2 ring-white ring-offset-2 ring-offset-[#0d1b34]" : ""}`} aria-label={`Cor da capa ${g}`} />)}
                <input aria-label="Emoji da capa" value={p.cover?.emoji || "📚"} onChange={e => setP({ ...p, cover: { ...p.cover, emoji: e.target.value.slice(0, 4) } })} className="!w-20 text-center !py-2.5" />
                <span className="text-sm font-bold ml-2">Estilo da capa:</span>
                {[0,1,2,3].map(st => <button key={st} aria-pressed={(p.cover?.style ?? 0) === st} onClick={() => setP({ ...p, cover: { ...p.cover, style: st } })} className={`w-11 h-11 rounded-2xl font-black text-sm bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]} ${(p.cover?.style ?? 0) === st ? "ring-2 ring-white ring-offset-2 ring-offset-[#0d1b34]" : "opacity-70"}`}>{st + 1}</button>)}
                <label className="text-sm font-bold flex items-center gap-2">R$<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" className="!w-24 !py-2.5" aria-label="Preço" /></label>
              </div>
              {p.chapters.map((c, i) => (
                <div key={i} className="lab-panel !rounded-3xl p-4 md:p-5 space-y-2.5 min-w-0 max-w-full">
                  <div className="flex items-center gap-3">
                    <span className="lab-step !w-9 !h-9">{i + 1}</span>
                    <input value={c.title} aria-label={`Parte ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, title: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full min-w-0 font-bold" />
                  </div>
                  {!!c.lessons?.length && <div className="flex flex-wrap gap-1.5 pl-11">{c.lessons.map((l, j) => <span key={j} className="text-xs font-semibold bg-cyan-400/[.07] border border-cyan-400/15 rounded-full px-2.5 py-1">{l}</span>)}</div>}
                  <textarea value={c.content} rows={isEbook ? 11 : 4} aria-label={`Conteúdo ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, content: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full max-w-full" />
                </div>
              ))}
              <label className="block text-sm font-bold">Página de vendas (copy)<textarea value={p.salesCopy} rows={8} onChange={e => setP({ ...p, salesCopy: e.target.value })} className="w-full max-w-full mt-1.5" /></label>

              <div className="lab-panel p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex items-center gap-3"><span className="lab-head-ic" aria-hidden="true">🚀</span><div className="font-display text-lg font-black">Publicar pra vender</div></div>
                <div className="flex flex-wrap gap-2 mt-3">{["Kiwify", "Cakto", "Sunize"].map(x => (
                  <button key={x} aria-pressed={platform === x} onClick={() => setPlatform(x)} className={`chip !min-h-[44px] !px-5 font-black ${platform === x ? "!bg-gradient-to-r !from-cyan-400 !to-purple-500 !text-white border-transparent" : ""}`}>{x}</button>
                ))}</div>
                <ol className="text-sm text-zinc-300 list-decimal ml-5 space-y-1.5 mt-4 break-words">
                  <li>Conta de produtor na {platform} (adulto responsável, 18+).</li>
                  <li>Novo produto → cola título, copy e teu preço.</li>
                  <li>{isEbook ? <>Entrega: sobe o <strong>PDF do ebook</strong> baixado aqui em cima — é ele que o comprador recebe. Capa: usa a capa do pack.</> : "Entrega: sobe o arquivo baixado aqui / cadastra módulos e aulas."}</li>
                  <li>Testa a compra como aluno antes de divulgar.</li>
                </ol>
              </div>


              {promo && <div className="lab-panel lab-panel-pink p-4 sm:p-5 min-w-0 max-w-full">
                <div className="flex items-center gap-3"><span className="lab-head-ic" aria-hidden="true">📣</span><div className="font-display text-lg font-black">Divulgação pronta</div></div>
                <p className="text-sm text-zinc-400 mt-1 break-words">Copia, posta e vende. Tudo isso também vai dentro do pack.</p>
                <div className="grid sm:grid-cols-2 gap-2 mt-4">
                  {([["🎬 Roteiro TikTok", promo.tiktokRoteiro], ["📝 Legenda TikTok", promo.tiktokLegenda], ["💬 WhatsApp", promo.whatsapp], ["🟢 Status", promo.status]] as [string, string][]).map(([label, text]) => (
                    <button key={label} className="btn-ghost !py-3.5 font-bold text-left max-w-full !whitespace-normal" onClick={async () => setMsg(await copyText(text) ? `${label} copiado ✅` : "Não consegui copiar — tenta de novo.")}>{label} — copiar</button>
                  ))}
                </div>
              </div>}
              <div className="flex flex-wrap gap-2 [&>button]:max-w-full [&>button]:!whitespace-normal">
                <button className="btn !py-3.5 !px-5" onClick={save}>💾 Salvar na prateleira</button>
                <button className="btn !py-3.5 !px-5" onClick={baixarPdf}>⬇️ Baixar PDF</button>
                <button className="btn-ghost !py-3.5 font-black" onClick={baixarPack}>📦 Pack {platform} (.zip)</button>
                <button className="btn-ghost !py-3.5" onClick={async () => { downloadBytes("capa.png", await coverPng(p), "image/png"); setMsg("Capa PNG baixada ✅"); }}>🎨 Baixar capa PNG</button>
                {!isEbook && <button className="btn-ghost !py-3.5" onClick={() => download(slug(p.title) + "-pack.md", pack())}>⬇️ Pack texto</button>}
                <button className="btn-ghost !py-3.5" onClick={() => download(slug(p.title) + "-vendas.html", salesHtml(), "text/html;charset=utf-8")}>⬇️ Página de vendas</button>
                <button className="btn-ghost !py-3.5" onClick={async () => setMsg(await copyText(p.salesCopy) ? "Copy copiada ✅" : "Não consegui copiar — seleciona o texto na mão.")}>📋 Copiar copy</button>
                <button className="btn-ghost !py-3.5" onClick={() => generate()} disabled={busy}>🔁 Gerar outra versão</button>
              </div>
              {msg && <p className="text-sm text-cyan-100" role="status">{msg}</p>}
            </div>
          </div>
        </section>}
    </div>
  );
}

"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";
import AuroraMark from "../../components/AuroraMark";
import { buildProductPdf, buildZip, paginateEbook, productPageCount, promoTexts, salesPageHtml, uploadSteps } from "../../lib/ebook-pdf";

/**
 * AURORA LAB — a outra IA dentro da AURORA.
 * Área própria estilo área de membros premium: sidebar/home dela,
 * prateleira "Meus produtos", estúdio criador com várias ferramentas
 * de IA (ebook, curso, checklist, planner, kit, página de vendas,
 * capa, roteiro, descrição, bônus, upsell). Sites continua intacto
 * do outro lado; aqui é só criar infoproduto pra vender fora
 * (Kiwify/Cakto/Sunize).
 */

type Chapter = { title: string; lessons: string[]; content: string };
type Product = {
  id?: string; title: string; subtitle: string; chapters: Chapter[];
  salesCopy: string; cover: { emoji: string; gradient: string; style?: number };
  priceSuggestion?: number; source?: string; price?: string; type?: string;
};
type Tool = { id: string; emoji: string; name: string; desc: string; grad: string; hint: string };

const TOOLS: Tool[] = [
  { id: "ebook", emoji: "📖", name: "Criar ebook", desc: "PDF completo pronto pra subir na plataforma e vender", grad: "from-cyan-400 via-blue-600 to-purple-600", hint: "Ex.: ebook de marmita fitness pra quem trabalha fora" },
  { id: "curso", emoji: "🎓", name: "Criar curso", desc: "Módulos e aulas estruturados pra gravar", grad: "from-purple-500 via-fuchsia-500 to-pink-500", hint: "Ex.: curso de violão pra iniciante absoluto" },
  { id: "checklist", emoji: "✅", name: "Criar checklist", desc: "Lista prática que a pessoa marca e aplica", grad: "from-emerald-400 via-teal-500 to-cyan-600", hint: "Ex.: checklist pra abrir uma barbearia" },
  { id: "planner", emoji: "🗓️", name: "Criar planner", desc: "Organização diária, semanal e de metas", grad: "from-amber-400 via-orange-500 to-rose-500", hint: "Ex.: planner de estudos pro ENEM" },
  { id: "planilha", emoji: "📊", name: "Kit prático", desc: "Planilhas e modelos prontos pra usar", grad: "from-sky-400 via-cyan-500 to-emerald-500", hint: "Ex.: kit de controle financeiro pra autônomo" },
  { id: "pagina-vendas", emoji: "🛒", name: "Página de vendas", desc: "Copy que apresenta e vende teu produto", grad: "from-rose-500 via-pink-500 to-purple-600", hint: "Ex.: página pro meu ebook de receitas" },
  { id: "capa", emoji: "🎨", name: "Criar capa", desc: "Conceitos de capa que chamam o clique", grad: "from-violet-500 via-purple-500 to-indigo-600", hint: "Ex.: capa chamativa pra curso de inglês" },
  { id: "roteiro", emoji: "🎬", name: "Roteiro de aulas", desc: "O que falar e mostrar em cada aula", grad: "from-red-500 via-orange-500 to-amber-400", hint: "Ex.: roteiro de 5 aulas de maquiagem" },
  { id: "descricao", emoji: "📝", name: "Descrição Kiwify/Cakto", desc: "Texto pronto pra colar na plataforma", grad: "from-blue-500 via-indigo-500 to-purple-500", hint: "Ex.: descrição do meu planner fitness" },
  { id: "bonus", emoji: "🎁", name: "Criar bônus", desc: "Extras que aumentam o valor da oferta", grad: "from-fuchsia-500 via-pink-500 to-rose-500", hint: "Ex.: bônus pra quem comprar meu curso" },
  { id: "upsell", emoji: "🚀", name: "Upsell", desc: "Oferta complementar pra vender mais", grad: "from-orange-500 via-amber-500 to-yellow-400", hint: "Ex.: upsell depois do ebook principal" },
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
  const navBtn = (v: View, label: string, emoji: string) => (
    <button key={v} onClick={() => setView(v)} aria-current={view === v ? "page" : undefined}
      className={`flex items-center gap-3 w-full px-3.5 py-3 rounded-2xl text-[15px] font-bold transition active:scale-[.98] ${view === v ? "bg-gradient-to-r from-cyan-400/20 to-purple-500/20 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(34,211,238,.35)]" : "text-zinc-300 hover:bg-white/5"}`}>
      <span aria-hidden="true">{emoji}</span>{label}
    </button>
  );

  const coverCard = (x: any, i: number) => {
    const d: Product = x.data; const t = TOOLS.find(z => z.id === x.type);
    const prog = progressOf({ ...d, price: d.price });
    return (
      <button key={i} onClick={() => openProject(x)} className="text-left group min-w-[170px] w-[170px] md:w-auto shrink-0">
        <div className={`relative rounded-3xl p-4 h-[230px] flex flex-col justify-between overflow-hidden bg-gradient-to-br ${GRAD[d.cover?.gradient] || t?.grad || GRAD["cyan-purple"]} shadow-[0_24px_44px_-20px_rgba(124,58,237,.65)] transition group-hover:-translate-y-1`}>
          <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-white/20 blur-2xl" />
          <div className="relative flex items-start justify-between"><span className="text-4xl">{d.cover?.emoji || t?.emoji || "📚"}</span>
            <span className="text-[10px] font-black uppercase tracking-wider bg-black/30 rounded-full px-2 py-1">{t?.name.replace("Criar ", "") || "Produto"}</span></div>
          <div className="relative">
            <div className="font-display font-black leading-tight line-clamp-3">{d.title}</div>
            <div className="mt-3 h-1.5 rounded-full bg-black/35 overflow-hidden"><div className="h-full rounded-full bg-white" style={{ width: `${prog}%` }} /></div>
            <div className="text-[11px] font-bold mt-1.5 text-white/90">{prog}% pronto{d.price ? ` · R$ ${d.price}` : ""}</div>
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="aurora-lab min-h-screen flex bg-[#050f20] text-white">
      {/* Sidebar própria do LAB (desktop) */}
      <aside className="hidden md:flex w-72 shrink-0 flex-col gap-5 p-5 border-r border-cyan-400/10 sticky top-0 h-screen overflow-y-auto bg-[#071426]">
        <div className="flex items-center gap-2.5 px-1">
          <AuroraMark size={32} glow />
          <div className="leading-none">
            <div className="font-display text-lg font-black tracking-tight">AURORA <span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">LAB</span></div>
            <div className="text-[11px] text-zinc-400 mt-1">cria teu infoproduto com IA</div>
          </div>
        </div>
        <nav className="space-y-1">
          {navBtn("inicio", "Início", "🏠")}
          {navBtn("criar", "Criar com IA", "✨")}
          {navBtn("produtos", "Meus produtos", "📚")}
        </nav>
        <div>
          <div className="text-[11px] font-black uppercase tracking-[.14em] text-zinc-500 px-3 mb-1.5">Ferramentas</div>
          <div className="space-y-0.5">
            {TOOLS.map(t => (
              <button key={t.id} onClick={() => openTool(t)}
                className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-sm font-semibold transition active:scale-[.98] ${view === "criar" && tool.id === t.id ? "bg-white/10 text-white" : "text-zinc-400 hover:text-white hover:bg-white/5"}`}>
                <span aria-hidden="true">{t.emoji}</span><span className="truncate">{t.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-auto space-y-2">
          <Link href="/" className="flex items-center justify-center gap-2 w-full px-4 py-3.5 rounded-2xl font-black bg-gradient-to-r from-cyan-400 to-purple-500 shadow-[0_12px_30px_-10px_rgba(34,211,238,.8)] active:scale-[.98] transition">🌐 Voltar pros Sites</Link>
          <p className="text-[11px] text-zinc-500 leading-relaxed px-1">Vender na Kiwify/Cakto/Sunize pede conta de produtor de adulto responsável (18+).</p>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        {/* Topo mobile */}
        <header className="md:hidden sticky top-0 z-20 bg-[#071426]/95 backdrop-blur border-b border-cyan-400/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AuroraMark size={28} glow />
            <span className="font-display font-black tracking-tight truncate">AURORA <span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">LAB</span></span>
          </div>
          <Link href="/" className="shrink-0 px-3.5 py-2.5 rounded-xl font-black text-sm bg-gradient-to-r from-cyan-400 to-purple-500 active:scale-95 transition">🌐 Sites</Link>
        </header>

        <main className="max-w-6xl mx-auto p-4 md:p-8 pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-10 space-y-8">
          {view === "inicio" && <>
            <section className="relative overflow-hidden rounded-[28px] border border-cyan-400/20 bg-gradient-to-br from-[#0a1e3d] via-[#0d1b34] to-[#1b1035] p-6 md:p-10">
              <div className="absolute -top-24 -right-16 w-80 h-80 rounded-full bg-purple-500/25 blur-3xl pointer-events-none" />
              <div className="absolute -bottom-28 -left-10 w-80 h-80 rounded-full bg-cyan-400/20 blur-3xl pointer-events-none" />
              <div className="relative">
                <span className="badge badge-green">🧪 AURORA LAB · OUTRA IA, MESMA PLATAFORMA</span>
                <h1 className="font-display text-3xl md:text-5xl font-black mt-4 leading-[1.05]">O que tu quer<br />criar <span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">hoje?</span></h1>
                <p className="text-zinc-300 mt-3 max-w-2xl">Conta a ideia que a IA do LAB monta o produto inteiro — ebook vira PDF completo, com capa e sumário. Tu edita, baixa o pack e sobe na Kiwify, Cakto ou Sunize pra divulgar.</p>
                <div className="mt-6 space-y-3 max-w-2xl">
                  {chat.slice(-4).map((m, i) => (
                    <div key={i} className={`flex ${m.who === "tu" ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[88%] rounded-3xl px-4 py-3 text-sm leading-relaxed ${m.who === "tu" ? "bg-gradient-to-r from-cyan-500 to-purple-500 font-semibold rounded-br-lg" : "bg-white/[.07] border border-white/10 rounded-bl-lg"}`}>{m.text}</div>
                    </div>
                  ))}
                </div>
                <form className="mt-5 flex gap-2 max-w-2xl" onSubmit={e => { e.preventDefault(); if (idea.trim()) generate(idea); }}>
                  <input value={idea} onChange={e => setIdea(e.target.value)} placeholder={tool.hint} aria-label="Tua ideia de infoproduto" className="flex-1 min-w-0 !py-4 !rounded-2xl" />
                  <button type="submit" disabled={busy} className="btn btn-shine shrink-0 !px-5 !py-4 disabled:opacity-60">{busy ? "Criando…" : "✨ Criar"}</button>
                </form>
                <div className="flex flex-wrap gap-2 mt-3">
                  {["ebook de marmita fitness", "curso de violão iniciante", "planner de estudos"].map(s => (
                    <button key={s} onClick={() => setIdea(s)} className="chip !min-h-[40px] font-bold">{s}</button>
                  ))}
                </div>
                {msg && <p className="mt-3 text-sm text-amber-200" role="status">{msg}</p>}
              </div>
            </section>

            <section>
              <div className="flex items-end justify-between gap-3 mb-4">
                <h2 className="font-display text-2xl font-black">Ferramentas do LAB</h2>
                <span className="text-sm text-zinc-400 hidden sm:block">escolhe e cria</span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 md:gap-4">
                {TOOLS.map(t => (
                  <button key={t.id} onClick={() => openTool(t)} className="text-left group">
                    <div className={`relative overflow-hidden rounded-3xl p-5 h-[168px] flex flex-col justify-between bg-gradient-to-br ${t.grad} shadow-[0_22px_40px_-20px_rgba(34,211,238,.55)] transition group-hover:-translate-y-1 group-active:scale-[.98]`}>
                      <div className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-white/20 blur-2xl" />
                      <span className="relative text-4xl">{t.emoji}</span>
                      <span className="relative">
                        <span className="block font-display font-black text-lg leading-tight">{t.name}</span>
                        <span className="block text-[13px] text-white/85 leading-snug mt-1">{t.desc}</span>
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="flex items-end justify-between gap-3 mb-4">
                <h2 className="font-display text-2xl font-black">Meus produtos</h2>
                {shelf.length > 0 && <button onClick={() => setView("produtos")} className="text-sm font-bold text-cyan-300">Ver todos →</button>}
              </div>
              {shelf.length === 0
                ? <div className="rounded-3xl border border-dashed border-cyan-400/30 bg-white/[.03] p-8 text-center">
                    <div className="text-5xl">📚</div>
                    <p className="font-bold mt-3">Tua prateleira tá vazia, criador.</p>
                    <p className="text-sm text-zinc-400 mt-1">Cria o primeiro ebook, curso ou checklist aqui em cima.</p>
                  </div>
                : <div className="flex gap-3 overflow-x-auto pb-2 md:grid md:grid-cols-4 xl:grid-cols-5 md:overflow-visible">{shelf.slice(0, 10).map(coverCard)}</div>}
            </section>
          </>}

          {view === "produtos" && <section>
            <h1 className="font-display text-3xl font-black">Meus produtos</h1>
            <p className="text-zinc-400 mt-1">Tua prateleira no LAB. Toca num produto pra continuar editando.</p>
            {shelf.length === 0
              ? <div className="rounded-3xl border border-dashed border-cyan-400/30 bg-white/[.03] p-10 text-center mt-6">
                  <div className="text-5xl">📚</div><p className="font-bold mt-3">Nenhum produto ainda.</p>
                  <button onClick={() => setView("inicio")} className="btn mt-4 !px-6 !py-3.5">✨ Criar o primeiro</button>
                </div>
              : <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4 mt-6">{shelf.map((x, i) => (
                  <div key={i} className="[&>button]:w-full [&>button]:min-w-0">{coverCard(x, i)}</div>))}</div>}
          </section>}

          {view === "criar" && <section className="space-y-6">
            <div className={`relative overflow-hidden rounded-[28px] p-6 md:p-10 bg-gradient-to-br ${tool.grad}`}>
              <div className="absolute -top-16 -right-10 w-64 h-64 rounded-full bg-white/20 blur-3xl" />
              <div className="relative">
                <span className="text-6xl">{tool.emoji}</span>
                <h1 className="font-display text-3xl md:text-5xl font-black mt-3">{tool.name}</h1>
                <p className="text-white/90 mt-2 max-w-xl">{tool.desc}. Preenche rapidinho que a IA do LAB monta pra ti.</p>
              </div>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0 md:flex-wrap">
              {TOOLS.map(t => (
                <button key={t.id} onClick={() => openTool(t)} aria-pressed={tool.id === t.id}
                  className={`chip shrink-0 !min-h-[44px] !px-4 font-bold ${tool.id === t.id ? "!bg-gradient-to-r !from-cyan-400 !to-purple-500 !text-white border-transparent" : ""}`}>{t.emoji} {t.name.replace("Criar ", "")}</button>
              ))}
            </div>
            <div className="card p-5 md:p-7">
              <div className="grid md:grid-cols-2 gap-4">
                <label className="text-sm font-bold">Nicho / tema<input value={niche} onChange={e => setNiche(e.target.value)} placeholder={tool.hint} className="w-full mt-1.5" /></label>
                <label className="text-sm font-bold">Pra quem é<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Ex.: quem trabalha fora e quer comer bem" className="w-full mt-1.5" /></label>
                <label className="text-sm font-bold md:col-span-2">Promessa (sem milagre)<input value={promise} onChange={e => setPromise(e.target.value)} placeholder="Ex.: montar a semana de marmitas em 2 horas" className="w-full mt-1.5" /></label>
                <label className="text-sm font-bold">Tom<input value={tone} onChange={e => setTone(e.target.value)} className="w-full mt-1.5" /></label>
                <label className="text-sm font-bold">Teu preço (R$) — tu decide<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" placeholder="Ex.: 27" className="w-full mt-1.5" /></label>
              </div>
              <button onClick={() => generate()} disabled={busy} className="btn btn-shine w-full mt-6 !py-4 text-base disabled:opacity-60">{busy ? "A IA do LAB tá criando…" : `${tool.emoji} ${tool.name} com IA`}</button>
              {msg && <p className="mt-3 text-sm text-amber-200" role="status">{msg}</p>}
              <p className="mt-4 text-xs text-zinc-500">⚠️ Pra vender na Kiwify/Cakto/Sunize precisa conta de produtor de adulto responsável (18+, documento e banco no mesmo CPF/CNPJ). Revisa o conteúdo com a tua experiência antes de vender — nada de promessa milagrosa.</p>
            </div>
          </section>}

          {view === "editor" && p && <section className="space-y-5">
            <button onClick={() => setView("produtos")} className="text-sm font-bold text-cyan-300">← Meus produtos</button>
            <div className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
              <div className="space-y-4 lg:sticky lg:top-6">
                <div className={`relative overflow-hidden rounded-[28px] p-7 min-h-[430px] flex flex-col justify-between bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]} shadow-[0_34px_64px_-26px_rgba(124,58,237,.75)]`}>
                  <div className="absolute -top-14 -right-10 w-48 h-48 rounded-full bg-white/20 blur-3xl" />
                  <div className="relative flex items-start justify-between">
                    <span className="text-6xl">{p.cover?.emoji || "📚"}</span>
                    <span className="text-[10px] font-black uppercase tracking-wider bg-black/30 rounded-full px-2.5 py-1.5">{tool.name.replace("Criar ", "")}</span>
                  </div>
                  <div className="relative">
                    <div className="font-display text-3xl font-black leading-tight">{p.title}</div>
                    <p className="mt-2 text-white/85">{p.subtitle}</p>
                    {price && <div className="mt-4 text-3xl font-black">R$ {price}</div>}
                    <div className="mt-5 h-2 rounded-full bg-black/35 overflow-hidden"><div className="h-full bg-white rounded-full transition-all" style={{ width: `${progressOf({ ...p, price })}%` }} /></div>
                    <div className="text-xs font-bold mt-1.5">{progressOf({ ...p, price })}% pronto pra vender</div>
                  </div>
                </div>
                <div className="card p-4 space-y-2 text-sm">
                  {[["Título e promessa", !!p.title], ["Conteúdo criado", p.chapters.some(c => c.content?.length > 40)], ["Capa", !!p.cover?.emoji], ["Página de vendas", p.salesCopy?.length > 80], ["Preço definido", !!price]].map(([l, ok]: any) => (
                    <div key={l} className="flex items-center gap-2.5"><span className={`w-6 h-6 grid place-items-center rounded-full text-xs font-black ${ok ? "bg-emerald-400/20 text-emerald-300" : "bg-white/5 text-zinc-500"}`}>{ok ? "✓" : "·"}</span><span className={ok ? "font-semibold" : "text-zinc-500"}>{l}</span></div>
                  ))}
                </div>
              </div>

              <div className="card p-5 md:p-7 space-y-5">
                <div className="flex flex-wrap gap-2 items-center">
                  <span className="badge badge-green">{p.source === "ia" ? "✨ Criado com a IA do LAB" : "Modelo pronto editável"}</span>
                  {p.priceSuggestion ? <span className="badge badge-gray">Sugestão da IA: R$ {p.priceSuggestion} — preço final é teu</span> : null}
                </div>

                {<div className="rounded-3xl border border-cyan-400/30 bg-gradient-to-br from-cyan-400/[.08] to-purple-500/[.08] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-display text-xl font-black">📕 Teu {tool.name.replace("Criar ", "").toLowerCase()} em PDF</div>
                      <p className="text-sm text-zinc-300 mt-1">{pdfPages} páginas · capa com arte, sumário e {p.chapters.length} partes completas. É esse PDF que tu sobe na {platform} e o comprador recebe.</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-4">
                    <button className="btn btn-shine !py-4 !px-6 text-base" onClick={baixarPdf}>⬇️ Baixar PDF bonito</button>
                    <button className="btn-ghost !py-4 !px-5 font-black" onClick={baixarPack}>📦 Pack pra subir na {platform} (.zip)</button>
                  </div>
                  <div className="flex gap-3 overflow-x-auto mt-5 pb-2 -mx-1 px-1" aria-label="Prévia das páginas do PDF">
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
                <label className="block text-sm font-bold">Título<input value={p.title} onChange={e => setP({ ...p, title: e.target.value })} className="w-full mt-1.5" /></label>
                <label className="block text-sm font-bold">Subtítulo<input value={p.subtitle} onChange={e => setP({ ...p, subtitle: e.target.value })} className="w-full mt-1.5" /></label>
                <div className="flex gap-2 flex-wrap items-center">
                  <span className="text-sm font-bold mr-1">Capa:</span>
                  {Object.keys(GRAD).map(g => <button key={g} aria-pressed={p.cover?.gradient === g} onClick={() => setP({ ...p, cover: { ...p.cover, gradient: g } })} className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${GRAD[g]} ${p.cover?.gradient === g ? "ring-2 ring-white ring-offset-2 ring-offset-[#0d1b34]" : ""}`} aria-label={`Cor da capa ${g}`} />)}
                  <input aria-label="Emoji da capa" value={p.cover?.emoji || "📚"} onChange={e => setP({ ...p, cover: { ...p.cover, emoji: e.target.value.slice(0, 4) } })} className="!w-20 text-center !py-2.5" />
                  <span className="text-sm font-bold ml-2">Estilo da capa:</span>
                  {[0,1,2,3].map(st => <button key={st} aria-pressed={(p.cover?.style ?? 0) === st} onClick={() => setP({ ...p, cover: { ...p.cover, style: st } })} className={`w-11 h-11 rounded-2xl font-black text-sm bg-gradient-to-br ${GRAD[p.cover?.gradient] || GRAD["cyan-purple"]} ${(p.cover?.style ?? 0) === st ? "ring-2 ring-white ring-offset-2 ring-offset-[#0d1b34]" : "opacity-70"}`}>{st + 1}</button>)}
                  <label className="text-sm font-bold flex items-center gap-2">R$<input value={price} onChange={e => setPrice(e.target.value.replace(/[\u0300-\u036f]/g, ""))} inputMode="decimal" className="!w-24 !py-2.5" aria-label="Preço" /></label>
                </div>
                {p.chapters.map((c, i) => (
                  <div key={i} className="rounded-3xl border border-white/10 bg-white/[.02] p-4 md:p-5 space-y-2.5">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 shrink-0 grid place-items-center rounded-full bg-gradient-to-br from-cyan-400 to-purple-500 font-black text-sm">{i + 1}</span>
                      <input value={c.title} aria-label={`Parte ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, title: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full font-bold" />
                    </div>
                    {!!c.lessons?.length && <div className="flex flex-wrap gap-1.5 pl-11">{c.lessons.map((l, j) => <span key={j} className="text-xs font-semibold bg-white/[.06] border border-white/10 rounded-full px-2.5 py-1">{l}</span>)}</div>}
                    <textarea value={c.content} rows={isEbook ? 11 : 4} aria-label={`Conteúdo ${i + 1}`} onChange={e => { const ch = [...p.chapters]; ch[i] = { ...c, content: e.target.value }; setP({ ...p, chapters: ch }); }} className="w-full" />
                  </div>
                ))}
                <label className="block text-sm font-bold">Página de vendas (copy)<textarea value={p.salesCopy} rows={8} onChange={e => setP({ ...p, salesCopy: e.target.value })} className="w-full mt-1.5" /></label>

                <div className="rounded-3xl border border-cyan-400/20 bg-cyan-400/[.04] p-5">
                  <div className="font-black">🚀 Publicar pra vender</div>
                  <div className="flex flex-wrap gap-2 mt-3">{["Kiwify", "Cakto", "Sunize"].map(x => (
                    <button key={x} aria-pressed={platform === x} onClick={() => setPlatform(x)} className={`chip !min-h-[44px] !px-5 font-black ${platform === x ? "!bg-gradient-to-r !from-cyan-400 !to-purple-500 !text-white border-transparent" : ""}`}>{x}</button>
                  ))}</div>
                  <ol className="text-sm text-zinc-300 list-decimal ml-5 space-y-1.5 mt-4">
                    <li>Conta de produtor na {platform} (adulto responsável, 18+).</li>
                    <li>Novo produto → cola título, copy e teu preço.</li>
                    <li>{isEbook ? <>Entrega: sobe o <strong>PDF do ebook</strong> baixado aqui em cima — é ele que o comprador recebe. Capa: usa a capa do pack.</> : "Entrega: sobe o arquivo baixado aqui / cadastra módulos e aulas."}</li>
                    <li>Testa a compra como aluno antes de divulgar.</li>
                  </ol>
                </div>


                {promo && <div className="rounded-3xl border border-purple-400/25 bg-purple-500/[.05] p-5">
                  <div className="font-black">📣 Divulgação pronta</div>
                  <p className="text-sm text-zinc-400 mt-1">Copia, posta e vende. Tudo isso também vai dentro do pack.</p>
                  <div className="grid sm:grid-cols-2 gap-2 mt-4">
                    {([["🎬 Roteiro TikTok", promo.tiktokRoteiro], ["📝 Legenda TikTok", promo.tiktokLegenda], ["💬 WhatsApp", promo.whatsapp], ["🟢 Status", promo.status]] as [string, string][]).map(([label, text]) => (
                      <button key={label} className="btn-ghost !py-3.5 font-bold text-left" onClick={async () => setMsg(await copyText(text) ? `${label} copiado ✅` : "Não consegui copiar — tenta de novo.")}>{label} — copiar</button>
                    ))}
                  </div>
                </div>}
                <div className="flex flex-wrap gap-2">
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
        </main>
      </div>

      {/* Nav inferior própria do LAB (mobile) */}
      <nav className="md:hidden fixed bottom-3 left-3 right-3 z-20 rounded-3xl border border-[rgba(34,211,238,.28)] bg-[#071426] flex justify-between py-1.5 px-1.5 pb-[max(.5rem,env(safe-area-inset-bottom))] text-[11px] shadow-[0_18px_40px_-12px_rgba(0,0,0,.9)]" aria-label="AURORA LAB">
        {([["inicio", "Início", "🏠"], ["criar", "Criar", "✨"], ["produtos", "Produtos", "📚"]] as [View, string, string][]).map(([v, l, e]) => (
          <button key={v} onClick={() => setView(v)} aria-current={view === v ? "page" : undefined}
            className={`flex-1 flex flex-col items-center gap-0.5 px-1 py-2 rounded-2xl transition active:scale-95 ${view === v || (v === "produtos" && view === "editor") ? "bg-gradient-to-br from-cyan-400/25 to-purple-500/25 text-cyan-100 font-bold" : "text-zinc-400"}`}>
            <span aria-hidden="true" className="text-base leading-none">{e}</span><span>{l}</span>
          </button>
        ))}
        <Link href="/" className="flex-1 flex flex-col items-center gap-0.5 px-1 py-2 rounded-2xl text-zinc-300 font-bold transition active:scale-95">
          <span aria-hidden="true" className="text-base leading-none">🌐</span><span>Sites</span>
        </Link>
      </nav>
    </div>
  );
}

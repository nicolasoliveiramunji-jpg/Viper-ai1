"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { authedFetch } from "../../lib/authed-fetch";
import { copyText } from "../../lib/clipboard";

type Chapter={title:string;lessons:string[];content:string};
type Product={id?:string;title:string;subtitle:string;chapters:Chapter[];salesCopy:string;cover:{emoji:string;gradient:string};priceSuggestion?:number;source?:string};
const TYPES=[["ebook","📖 Ebook"],["curso","🎓 Curso"],["checklist","✅ Checklist"],["planner","🗓️ Planner"],["planilha","📊 Kit prático"]];
const GRAD:Record<string,string>={"cyan-purple":"from-cyan-400 via-blue-600 to-purple-600",gold:"from-amber-300 via-orange-500 to-rose-600",green:"from-emerald-300 via-teal-500 to-cyan-600",pink:"from-pink-400 via-fuchsia-500 to-purple-600"};
const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]!));
function download(name:string,content:string,type="text/plain;charset=utf-8"){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
const slug=(s:string)=>s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,50)||"infoproduto";

export default function Infoproduto(){
  const [type,setType]=useState("ebook"); const [niche,setNiche]=useState(""); const [audience,setAudience]=useState("");
  const [promise,setPromise]=useState(""); const [tone,setTone]=useState("direto e prático");
  const [price,setPrice]=useState(""); const [busy,setBusy]=useState(false); const [msg,setMsg]=useState("");
  const [p,setP]=useState<Product|null>(null); const [projects,setProjects]=useState<any[]>([]); const [platform,setPlatform]=useState("Kiwify");
  useEffect(()=>{ try{setProjects(JSON.parse(localStorage.getItem("aurora-infoproducts")||"[]"));}catch{}
    authedFetch("/api/infoproduto/projects").then(async r=>{const d=await r.json().catch(()=>null); if(r.ok&&d?.projects?.length) setProjects(d.projects.map((x:any)=>({id:x.id,title:x.title,type:x.type,data:x.data})));}).catch(()=>{});
  },[]);
  function saveLocal(list:any[]){setProjects(list); try{localStorage.setItem("aurora-infoproducts",JSON.stringify(list.slice(0,50)));}catch{}}
  async function generate(){
    if(!niche.trim()||!audience.trim()||!promise.trim()){setMsg("Preenche nicho, público e promessa, mano.");return;}
    setBusy(true); setMsg("A IA tá criando teu infoproduto…");
    try{ const r=await authedFetch("/api/infoproduto/generate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type,niche,audience,promise,tone})});
      const d=await r.json().catch(()=>null);
      if(!r.ok){setMsg(d?.error||"Não consegui gerar agora. Tenta de novo.");return;}
      setP(d.product); if(!price&&d.product.priceSuggestion) setPrice(String(d.product.priceSuggestion));
      setMsg(d.notice||"Pronto! Edita do teu jeito e baixa o pack pra subir na plataforma.");
    }catch{setMsg("Sem conexão com o servidor agora. Tenta de novo.");} finally{setBusy(false);}
  }
  async function save(){
    if(!p) return; const entry={id:p.id,title:p.title,type,data:{...p,price}};
    saveLocal([entry,...projects.filter(x=>x.title!==p.title)]);
    try{const r=await authedFetch("/api/infoproduto/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(entry)});
      const d=await r.json().catch(()=>null);
      if(r.ok&&d?.id){setP({...p,id:d.id});setMsg("Salvo na tua conta ✅");} else setMsg((d?.error||"Salvo neste aparelho ✅"));
    }catch{setMsg("Salvo neste aparelho ✅");}
  }
  const pack=()=>p?`# ${p.title}\n${p.subtitle}\nPreço definido por você: R$ ${price||p.priceSuggestion||""}\n\n${p.chapters.map(c=>`## ${c.title}\n${c.lessons.map(l=>`- ${l}`).join("\n")}\n\n${c.content}`).join("\n\n")}\n\n---\n## Página de vendas (copy)\n${p.salesCopy}\n\n---\n## Como subir na ${platform}\n1. Crie conta de produtor (adulto responsável, documento e banco no mesmo CPF/CNPJ).\n2. Novo produto → nome, descrição (cole a copy), preço que VOCÊ definiu.\n3. Entrega: suba o arquivo do conteúdo / cadastre módulos e aulas.\n4. Capa: use a capa gerada ou faça no Canva com o título.\n5. Afiliados: ative se quiser (comissão você escolhe).\n6. Teste a compra como aluno antes de divulgar.\n`:"";
  const ebookHtml=()=>p?`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>body{font-family:Georgia,serif;max-width:720px;margin:auto;padding:32px 20px;line-height:1.7;color:#14213d}h1{font-size:2.2rem;line-height:1.15}h2{margin-top:2.2rem;color:#0e7490}.cover{background:linear-gradient(135deg,#06b6d4,#7c3aed);color:#fff;border-radius:24px;padding:56px 32px;text-align:center}</style></head><body><div class="cover"><div style="font-size:64px">${esc(p.cover?.emoji||"📚")}</div><h1>${esc(p.title)}</h1><p>${esc(p.subtitle)}</p></div>${p.chapters.map(c=>`<h2>${esc(c.title)}</h2><ul>${c.lessons.map(l=>`<li>${esc(l)}</li>`).join("")}</ul><p>${esc(c.content)}</p>`).join("")}</body></html>`:"";
  const salesHtml=()=>p?`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><style>body{font-family:Arial,sans-serif;background:#071426;color:#fff;margin:0}.w{max-width:760px;margin:auto;padding:48px 20px;text-align:center}h1{font-size:2.4rem}.card{background:#0d1b34;border:1px solid #22d3ee55;border-radius:24px;padding:28px;text-align:left;white-space:pre-wrap;line-height:1.65}.price{font-size:2rem;font-weight:900;color:#22d3ee}</style></head><body><div class="w"><div style="font-size:64px">${esc(p.cover?.emoji||"📚")}</div><h1>${esc(p.title)}</h1><p>${esc(p.subtitle)}</p><div class="card">${esc(p.salesCopy)}</div><p class="price">R$ ${esc(price||String(p.priceSuggestion||""))}</p><p>Troque este botão pelo checkout da ${platform}.</p></div></body></html>`:"";
  return <div className="space-y-6">
    <section className="card-premium relative overflow-hidden p-6 md:p-8">
      <div className="absolute -top-24 -right-16 w-72 h-72 rounded-full bg-purple-500/25 blur-3xl pointer-events-none"/>
      <div className="absolute -bottom-28 -left-10 w-72 h-72 rounded-full bg-cyan-400/20 blur-3xl pointer-events-none"/>
      <span className="badge badge-green">📚 MODO INFOPRODUTO</span>
      <h1 className="font-display text-3xl md:text-5xl font-black mt-3 leading-tight">Cria teu infoproduto com IA.<br/><span className="bg-gradient-to-r from-cyan-300 to-purple-400 bg-clip-text text-transparent">Ebook, curso, checklist e mais.</span></h1>
      <p className="text-zinc-300 mt-3 max-w-2xl">A IA monta estrutura, conteúdo, capa e página de vendas. Tu edita, baixa o pack e sobe na Kiwify, Cakto ou Sunize pra vender.</p>
      <div className="flex flex-wrap gap-2 mt-5">{TYPES.map(([id,l])=><button key={id} aria-pressed={type===id} onClick={()=>setType(id)} className="chip !min-h-[44px] !px-4 font-bold">{l}</button>)}</div>
      <div className="grid md:grid-cols-2 gap-3 mt-5 relative">
        <label className="text-sm font-bold">Nicho<input value={niche} onChange={e=>setNiche(e.target.value)} placeholder="Ex.: marmita fitness, violão iniciante" className="w-full"/></label>
        <label className="text-sm font-bold">Pra quem é<input value={audience} onChange={e=>setAudience(e.target.value)} placeholder="Ex.: quem trabalha fora e quer comer bem" className="w-full"/></label>
        <label className="text-sm font-bold md:col-span-2">Promessa (sem milagre)<input value={promise} onChange={e=>setPromise(e.target.value)} placeholder="Ex.: montar a semana de marmitas em 2 horas" className="w-full"/></label>
        <label className="text-sm font-bold">Tom<input value={tone} onChange={e=>setTone(e.target.value)} className="w-full"/></label>
        <label className="text-sm font-bold">Teu preço (R$) — tu decide<input value={price} onChange={e=>setPrice(e.target.value.replace(/[^0-9.,]/g,""))} inputMode="decimal" placeholder="Ex.: 27" className="w-full"/></label>
      </div>
      <button onClick={generate} disabled={busy} className="btn btn-shine w-full md:w-auto mt-5 !px-8 !py-4 text-base disabled:opacity-60">{busy?"Criando…":"✨ Criar infoproduto com IA"}</button>
      {msg&&<p className="mt-3 text-sm text-cyan-100" role="status">{msg}</p>}
      <p className="mt-4 text-xs text-amber-200/90">⚠️ Pra vender na Kiwify/Cakto/Sunize precisa conta de produtor de adulto responsável (18+, documento e banco no mesmo CPF/CNPJ). Sem promessa de ganho fácil — revisa o conteúdo com a tua experiência antes de vender.</p>
    </section>

    {projects.length>0&&<section className="card p-5"><h2 className="font-black text-lg">Meus infoprodutos</h2>
      <div className="flex flex-wrap gap-2 mt-3">{projects.map((x,i)=><button key={i} className="chip !min-h-[44px] font-bold" onClick={()=>{setP(x.data);setType(x.type||"ebook");if(x.data?.price)setPrice(x.data.price);}}>{x.title}</button>)}</div></section>}

    {p&&<section className="grid lg:grid-cols-[320px_1fr] gap-5 items-start">
      <div className={`rounded-3xl p-7 min-h-[420px] flex flex-col justify-between bg-gradient-to-br ${GRAD[p.cover?.gradient]||GRAD["cyan-purple"]} shadow-[0_30px_60px_-24px_rgba(124,58,237,.7)]`}>
        <div className="text-6xl">{p.cover?.emoji||"📚"}</div>
        <div><div className="text-xs font-black tracking-[.2em] uppercase opacity-80">{TYPES.find(t=>t[0]===type)?.[1]}</div>
        <div className="font-display text-3xl font-black leading-tight mt-2">{p.title}</div><p className="mt-2 text-white/85">{p.subtitle}</p>
        {price&&<div className="mt-4 text-2xl font-black">R$ {price}</div>}</div>
      </div>
      <div className="card p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap gap-2 items-center"><span className="badge badge-green">{p.source==="ia"?"Gerado com IA":"Modelo pronto editável"}</span>
        {p.priceSuggestion&&<span className="badge badge-gray">Sugestão da IA: R$ {p.priceSuggestion} — preço final é teu</span>}</div>
        <label className="block text-sm font-bold">Título<input value={p.title} onChange={e=>setP({...p,title:e.target.value})} className="w-full"/></label>
        <label className="block text-sm font-bold">Subtítulo<input value={p.subtitle} onChange={e=>setP({...p,subtitle:e.target.value})} className="w-full"/></label>
        <div className="flex gap-2 flex-wrap">{Object.keys(GRAD).map(g=><button key={g} aria-pressed={p.cover?.gradient===g} onClick={()=>setP({...p,cover:{...p.cover,gradient:g}})} className="chip font-bold">{g}</button>)}
        <input aria-label="Emoji da capa" value={p.cover?.emoji||"📚"} onChange={e=>setP({...p,cover:{...p.cover,emoji:e.target.value.slice(0,4)}})} className="!w-20 text-center"/></div>
        {p.chapters.map((c,i)=><div key={i} className="rounded-2xl border border-white/10 p-4 space-y-2">
          <input value={c.title} aria-label={`Capítulo ${i+1}`} onChange={e=>{const ch=[...p.chapters];ch[i]={...c,title:e.target.value};setP({...p,chapters:ch});}} className="w-full font-bold"/>
          <div className="text-sm text-zinc-400">{c.lessons?.join(" · ")}</div>
          <textarea value={c.content} rows={4} aria-label={`Conteúdo ${i+1}`} onChange={e=>{const ch=[...p.chapters];ch[i]={...c,content:e.target.value};setP({...p,chapters:ch});}} className="w-full"/>
        </div>)}
        <label className="block text-sm font-bold">Página de vendas (copy)<textarea value={p.salesCopy} rows={8} onChange={e=>setP({...p,salesCopy:e.target.value})} className="w-full"/></label>
        <div className="flex flex-wrap gap-2">{["Kiwify","Cakto","Sunize"].map(x=><button key={x} aria-pressed={platform===x} onClick={()=>setPlatform(x)} className="chip !min-h-[44px] font-bold">{x}</button>)}</div>
        <ol className="text-sm text-zinc-300 list-decimal ml-5 space-y-1">
          <li>Conta de produtor na {platform} (adulto responsável).</li><li>Novo produto → cola título, copy e teu preço.</li>
          <li>Entrega: sobe o arquivo baixado / cadastra módulos e aulas.</li><li>Testa como aluno antes de divulgar.</li></ol>
        <div className="flex flex-wrap gap-2">
          <button className="btn !py-3" onClick={save}>💾 Salvar projeto</button>
          <button className="btn-ghost !py-3" onClick={()=>download(slug(p.title)+"-pack.md",pack())}>⬇️ Baixar pack completo</button>
          <button className="btn-ghost !py-3" onClick={()=>download(slug(p.title)+".html",ebookHtml(),"text/html;charset=utf-8")}>⬇️ Baixar conteúdo (HTML)</button>
          <button className="btn-ghost !py-3" onClick={()=>download(slug(p.title)+"-vendas.html",salesHtml(),"text/html;charset=utf-8")}>⬇️ Página de vendas</button>
          <button className="btn-ghost !py-3" onClick={async()=>setMsg(await copyText(p.salesCopy)?"Copy copiada ✅":"Não consegui copiar — seleciona o texto na mão.")}>📋 Copiar copy</button>
          <button className="btn-ghost !py-3" onClick={generate} disabled={busy}>🔁 Gerar outra versão</button>
        </div>
      </div>
    </section>}
    <p className="text-sm text-zinc-500">Quer vender site pra empresa? <Link href="/" className="text-cyan-300 font-bold">Volta pro modo Sites →</Link></p>
  </div>;
}

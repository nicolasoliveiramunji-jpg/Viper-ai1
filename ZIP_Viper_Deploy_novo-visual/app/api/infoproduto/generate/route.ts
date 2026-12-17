import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat } from "../../../../lib/ai-chat";
import { hasActivePaidPlan } from "../../../../lib/trial-shared";
export const dynamic = "force-dynamic"; export const runtime = "nodejs"; export const maxDuration = 120;
const hits = new Map<string, number>();
function limited(uid: string) { const d = new Date().toISOString().slice(0,10); const k = uid+":"+d; const n = hits.get(k) ?? 0; if (n >= 20) return true; hits.set(k, n+1); return false; }
const TYPES: Record<string,string> = { ebook:"Ebook", curso:"Curso", checklist:"Checklist", planner:"Planner", planilha:"Planilha / kit prático" };
function template(b:any){
  const t = TYPES[b.type] || "Ebook"; const niche=b.niche, aud=b.audience, prom=b.promise;
  return { title:`${t} de ${niche}: o caminho prático`, subtitle:`Para ${aud} — ${prom}, passo a passo, sem enrolação.`,
    chapters:[1,2,3,4,5].map(i=>({title:`Capítulo ${i} — ${["O ponto de partida","A base que funciona","O passo a passo","Erros que travam","Plano de ação de 7 dias"][i-1]}`,
      lessons:["O que fazer primeiro","Como aplicar hoje","Exemplo prático"], content:`Conteúdo prático sobre ${niche} para ${aud}. Foque em uma ação simples por vez, meça o resultado e ajuste. (Edite com a sua experiência real antes de vender.)`})),
    salesCopy:`Você quer ${prom}?\n\nEste ${t.toLowerCase()} foi feito para ${aud}, com passo a passo direto, exemplos práticos e plano de ação.\n\nO que você recebe:\n• Estrutura completa em 5 capítulos\n• Ações práticas para aplicar hoje\n• Plano de 7 dias\n\nSem promessa milagrosa: resultado depende da sua aplicação.`,
    cover:{emoji:"📚", gradient:"cyan-purple"}, priceSuggestion: 27, source:"template" };
}
export async function POST(req: Request){
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({error:auth.error},{status:auth.status});
  if (!auth.user.isOwner && !hasActivePaidPlan(auth.user))
    return NextResponse.json({error:"Criar infoproduto com IA é recurso de plano ativo. Assine um plano para liberar.",code:"paywall"},{status:403});
  let b:any; try{ b=await req.json(); }catch{ return NextResponse.json({error:"Dados inválidos."},{status:400}); }
  const clean=(v:any,n:number)=>String(v??"").trim().slice(0,n);
  b={type:clean(b?.type,20),niche:clean(b?.niche,120),audience:clean(b?.audience,160),promise:clean(b?.promise,200),tone:clean(b?.tone,40)};
  if(!TYPES[b.type]||!b.niche||!b.audience||!b.promise) return NextResponse.json({error:"Preencha tipo, nicho, público e promessa."},{status:400});
  if(!auth.user.isOwner && limited(auth.user.uid)) return NextResponse.json({error:"Você já gerou 20 infoprodutos hoje. Amanhã libera de novo."},{status:429});
  try{
    const {reply} = await orionChat([{role:"user",content:`Crie um infoproduto em PT-BR e responda SOMENTE JSON válido, sem markdown, neste formato exato:
{"title":"...","subtitle":"...","chapters":[{"title":"...","lessons":["...","...","..."],"content":"texto prático de 80-140 palavras"}],"salesCopy":"copy da página de vendas com quebras \\n","cover":{"emoji":"um emoji","gradient":"cyan-purple|gold|green|pink"},"priceSuggestion":27}
Tipo: ${TYPES[b.type]}. Nicho: ${b.niche}. Público: ${b.audience}. Promessa: ${b.promise}. Tom: ${b.tone||"direto"}.
5 capítulos. Conteúdo original e prático. NUNCA prometa ganho/resultado garantido, nunca invente depoimento, número de alunos ou autoridade falsa. priceSuggestion é só sugestão em reais (número).`}]);
    const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}")+1);
    const p = JSON.parse(json);
    if(!p.title||!Array.isArray(p.chapters)||!p.chapters.length) throw new Error("shape");
    return NextResponse.json({product:{...p,source:"ia"}});
  }catch(e){
    console.error("[infoproduto] IA falhou, usando modelo honesto", e instanceof Error?e.message:"erro");
    return NextResponse.json({product:template(b), notice:"A IA estava ocupada — montei um modelo pronto editável pra você não travar. Gere de novo pra tentar com IA."});
  }
}

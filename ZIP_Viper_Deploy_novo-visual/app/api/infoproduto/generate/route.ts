import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { orionChat } from "../../../../lib/ai-chat";
import { hasActivePaidPlan } from "../../../../lib/trial-shared";
export const dynamic = "force-dynamic"; export const runtime = "nodejs"; export const maxDuration = 120;
const hits = new Map<string, number>();
function limited(uid: string) { const d = new Date().toISOString().slice(0,10); const k = uid+":"+d; const n = hits.get(k) ?? 0; if (n >= 20) return true; hits.set(k, n+1); return false; }
const TYPES: Record<string,string> = { ebook:"Ebook", curso:"Curso", checklist:"Checklist", planner:"Planner", planilha:"Planilha / kit prático", "pagina-vendas":"Página de vendas", capa:"Capa do produto", roteiro:"Roteiro de aulas", descricao:"Descrição Kiwify/Cakto", bonus:"Bônus", upsell:"Upsell / oferta complementar" };
const GUIDE: Record<string,string> = {
  ebook:"5 capítulos de ebook DE VERDADE (vai virar PDF pra vender): cada capítulo com título curto SEM o prefixo Capítulo N, 3 tópicos em lessons e content LONGO de 300-420 palavras em 4-5 parágrafos separados por \\n\\n: abertura que conecta com a dor, explicação passo a passo, exemplo prático concreto, erro comum e tarefa de aplicação no fim.",
  curso:"5 módulos, cada um com 3 aulas e o que ensinar em cada aula.",
  checklist:"5 seções de checklist, itens marcáveis em lessons e explicação curta.",
  planner:"5 seções do planner (dia/semana/metas/revisão) com campos para preencher.",
  planilha:"5 abas/seções do kit prático com colunas e como usar.",
  "pagina-vendas":"5 seções da página: headline, dor, o que recebe, como funciona, FAQ/objeções. salesCopy é a página completa.",
  capa:"5 conceitos de capa diferentes: título chamativo, subtítulo, emoji e cor de cada conceito em content.",
  roteiro:"5 aulas roteirizadas: gancho, passo a passo da tela/fala e fechamento de cada aula.",
  descricao:"Descrição pronta pra colar na Kiwify/Cakto/Sunize: 5 blocos (o que é, pra quem, o que recebe, como acessa, garantia/avisos honestos).",
  bonus:"5 ideias de bônus que aumentam o valor percebido sem prometer milagre, com como entregar cada um.",
  upsell:"5 ofertas complementares (order bump/upsell/downsell) com nome, preço sugerido e copy curta de cada uma.",
};
function template(b:any){
  const t = TYPES[b.type] || "Ebook"; const niche=b.niche, aud=b.audience, prom=b.promise;
  return { title:`${t} de ${niche}: o caminho prático`, subtitle:`Para ${aud} — ${prom}, passo a passo, sem enrolação.`,
    chapters:[1,2,3,4,5].map(i=>({title:["O ponto de partida","A base que funciona","O passo a passo","Erros que travam","Plano de ação de 7 dias"][i-1],
      lessons:["O que fazer primeiro","Como aplicar hoje","Exemplo prático"],
      content:[
        `Se tu chegou até aqui, provavelmente já tentou de tudo um pouco em ${niche} e sentiu que faltava um caminho claro. Este capítulo existe pra organizar o começo: nada de teoria solta, só o que ${aud} precisa entender e fazer primeiro para ${prom}.`,
        `O passo a passo é simples de propósito. Primeiro, define o resultado mínimo que tu quer nesta semana — pequeno o bastante pra caber na tua rotina real. Depois, separa o material e o tempo antes de começar, porque quem decide no meio do caminho desiste no meio do caminho. Por fim, executa uma ação por vez, na ordem, sem pular etapa achando que vai acelerar.`,
        `Exemplo prático: em vez de tentar mudar tudo de uma vez, escolhe um único ponto, aplica por três dias seguidos e anota o que aconteceu. Esse registro vale mais que qualquer opinião, porque mostra o que funciona na TUA realidade, não na realidade de quem gravou um vídeo bonito.`,
        `O erro mais comum aqui é complicar. Ferramenta demais, regra demais, comparação demais com quem já está anos na frente. Simplicidade aplicada todo dia vence plano perfeito guardado na gaveta. Se travou, volta um passo e diminui o tamanho da tarefa até ela caber em quinze minutos.`,
        `Tarefa de hoje: escreve num papel (ou no bloco de notas) qual é a tua primeira ação deste capítulo e faz ela ainda hoje, mesmo imperfeita. Edita este texto com a tua experiência real antes de vender — é isso que transforma modelo em produto teu.`,
      ].join("\n\n")})),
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
    const isEbook = b.type === "ebook";
    const {reply} = await orionChat([{role:"user",content:`Crie um infoproduto em PT-BR e responda SOMENTE JSON válido, sem markdown, neste formato exato:
{"title":"...","subtitle":"...","chapters":[{"title":"...","lessons":["...","...","..."],"content":"${isEbook ? "capítulo completo de 300-420 palavras em 4-5 parágrafos separados por \\n\\n" : "texto prático de 80-140 palavras"}"}],"salesCopy":"copy da página de vendas com quebras \\n","cover":{"emoji":"um emoji","gradient":"cyan-purple|gold|green|pink"},"priceSuggestion":27}
Tipo: ${TYPES[b.type]}. Nicho: ${b.niche}. Público: ${b.audience}. Promessa: ${b.promise}. Tom: ${b.tone||"direto"}.
Estrutura: ${GUIDE[b.type]||"5 capítulos."} Conteúdo original e prático. NUNCA prometa ganho/resultado garantido, nunca invente depoimento, número de alunos ou autoridade falsa. priceSuggestion é só sugestão em reais (número).`}], isEbook ? { maxTokens: 8192 } : undefined);
    const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}")+1);
    const p = JSON.parse(json);
    if(!p.title||!Array.isArray(p.chapters)||!p.chapters.length) throw new Error("shape");
    p.chapters = p.chapters.slice(0, 8).map((c:any)=>({ title: clean(c?.title,120) || "Capítulo", lessons: Array.isArray(c?.lessons) ? c.lessons.slice(0,6).map((l:any)=>clean(l,90)) : [], content: clean(c?.content, 7000) }));
    return NextResponse.json({product:{...p,source:"ia"}});
  }catch(e){
    console.error("[infoproduto] IA falhou, usando modelo honesto", e instanceof Error?e.message:"erro");
    return NextResponse.json({product:template(b), notice:"A IA estava ocupada — montei um modelo pronto editável pra você não travar. Gere de novo pra tentar com IA."});
  }
}

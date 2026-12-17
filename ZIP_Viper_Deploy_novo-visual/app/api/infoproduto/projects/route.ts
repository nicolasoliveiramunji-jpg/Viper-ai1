import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
export const dynamic = "force-dynamic"; export const runtime = "nodejs";
const missing = (m:string)=>/infoproducts|schema cache|does not exist/i.test(m);
export async function GET(req: Request){
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({error:auth.error},{status:auth.status});
  const {data,error} = await auth.user.sb.from("infoproducts").select("id,title,type,data,updated_at").eq("user_id",auth.user.uid).order("updated_at",{ascending:false}).limit(50);
  if(error) return NextResponse.json({error:missing(error.message)?"Tabela ainda não criada — projetos salvos neste aparelho.":"Não consegui carregar os projetos.",code:missing(error.message)?"migration":"db"},{status:503});
  return NextResponse.json({projects:data??[]});
}
export async function POST(req: Request){
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({error:auth.error},{status:auth.status});
  let b:any; try{b=await req.json();}catch{return NextResponse.json({error:"Dados inválidos."},{status:400});}
  const title=String(b?.title??"").trim().slice(0,200); if(!title||!b?.data) return NextResponse.json({error:"Projeto vazio."},{status:400});
  const row={user_id:auth.user.uid,title,type:String(b?.type??"ebook").slice(0,20),data:b.data,updated_at:new Date().toISOString()};
  const q = b?.id ? auth.user.sb.from("infoproducts").update(row).eq("id",b.id).eq("user_id",auth.user.uid)
                   : auth.user.sb.from("infoproducts").insert(row);
  const {data,error}=await q.select("id").single();
  if(error) return NextResponse.json({error:missing(error.message)?"Tabela ainda não criada — salvei neste aparelho.":"Não consegui salvar no banco.",code:missing(error.message)?"migration":"db"},{status:503});
  return NextResponse.json({id:data.id});
}
export async function DELETE(req: Request){
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({error:auth.error},{status:auth.status});
  const id=new URL(req.url).searchParams.get("id"); if(!id) return NextResponse.json({error:"Sem id."},{status:400});
  const {error}=await auth.user.sb.from("infoproducts").delete().eq("id",id).eq("user_id",auth.user.uid);
  if(error) return NextResponse.json({error:"Não consegui excluir."},{status:503});
  return NextResponse.json({ok:true});
}

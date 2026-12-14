// POST /api/leads/verify { leadId }
// Verificação do site de um lead salvo (item 27 do lote).
// Lê o site do lead no banco, baixa o HTML no servidor e detecta:
//   - botão/link de WhatsApp: links wa.me ou api.whatsapp.com
//   - Instagram: links instagram.com/<perfil>
// CONTRATO FIXO (outro worker chama esta rota — não mudar o formato):
//   sucesso → 200 { ok: true, leadId, whatsappButton, instagram,
//                   verifiedAt } — SEM score/scoreReasons.
//   falha ao abrir o site → 502 { ok: false, error } e NENHUMA mudança
//   na linha do lead.
// whatsappButton=false significa: o site FOI baixado e NÃO tem link de
// WhatsApp. Nunca se inventa botão nem Instagram: só o que o HTML tem.
// O SCORE FICA CONGELADO na descoberta — esta rota NUNCA reescreve
// score nem score_reasons. Só persistem os fatos verificados:
// instagram (só se o site tem um e o lead ainda não tinha) e, em
// best-effort, whatsapp_button + verified_at (as colunas podem ainda
// não existir — a migração pode não ter rodado; nesse caso só loga).
// SEGURANÇA: rota autenticada — exige Bearer token válido; o lead
// precisa pertencer à conta que chama (leads.user_id) ou o chamador
// ser o dono (profiles.role = 'owner'). Sem token, 401; lead de
// outra conta, 403.
import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";
import {
  fetchWebsiteHtml,
  parseWebsiteVerification,
  type WebsiteVerification,
} from "../../../../lib/verify-website";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  // Auth completa: login + conta APROVADA (dono sempre). Antes só
  // conferia o token — conta pendente/bloqueada verificava sites e
  // gastava rede do servidor.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const { uid, isOwner, sb } = auth.user;
  if (
    rateLimited(`leads-verify:user:${uid}`, 20, 60 * 60 * 1000) ||
    rateLimited(`leads-verify:ip:${clientIp(req)}`, 40, 60 * 60 * 1000)
  ) {
    return NextResponse.json(
      { ok: false, error: "Muitas verificações em pouco tempo. Aguarde um pouco e tente de novo." },
      { status: 429 },
    );
  }

  // Corpo com prazo: cliente lento segurando o body não trava a rota.
  let body: any = null;
  try {
    body = await Promise.race([
      req.json(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 5_000)),
    ]);
  } catch {
    return NextResponse.json({ ok: false, error: "Corpo inválido — esperado { leadId }." }, { status: 400 });
  }
  const leadId = typeof body?.leadId === "string" ? body.leadId.trim().slice(0, 64) : "";
  if (!leadId) {
    return NextResponse.json({ ok: false, error: "leadId é obrigatório." }, { status: 400 });
  }

  const { data, error } = await sb
    .from("leads")
    .select("id,user_id,name,niche,city,state,phone,whatsapp,instagram,website,rating,reviews,has_site")
    .eq("id", leadId)
    .limit(1);
  if (error) {
    console.error("[leads/verify] leitura falhou", { message: error.message });
    return NextResponse.json({ ok: false, error: "Não foi possível ler o lead agora. Tente de novo em instantes." }, { status: 502 });
  }
  const row = (data ?? [])[0] as any;
  if (!row) {
    return NextResponse.json({ ok: false, error: "Lead não encontrado." }, { status: 404 });
  }

  // (b) Dono do lead: leads são por conta (leads.user_id; no cliente o
  // escopo vem da RLS auth.uid() = user_id — lib/data.ts). Como esta
  // rota usa service_role (que ignora o RLS), o vínculo é conferido
  // aqui: só o dono do lead — ou o dono da Aurora (role owner) — pode
  // verificar. Lead sem user_id (legado) só o dono verifica.
  if (row.user_id !== uid && !isOwner) {
    return NextResponse.json({ ok: false, error: "Esse lead não pertence à sua conta." }, { status: 403 });
  }
  const websiteRaw = typeof row.website === "string" ? row.website.trim() : "";
  if (!websiteRaw) {
    return NextResponse.json({ ok: false, error: "Lead sem site cadastrado — não há o que verificar." }, { status: 400 });
  }
  // Site sem esquema ("barbearia.com") nunca verificaria — normaliza.
  const website = /^https?:\/\//i.test(websiteRaw) ? websiteRaw : `https://${websiteRaw}`;

  // Baixa o site. Se falhar, 502 e NENHUMA mudança na linha.
  let verified: WebsiteVerification;
  try {
    verified = parseWebsiteVerification(await fetchWebsiteHtml(website));
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: `Não consegui abrir o site do lead agora (${e instanceof Error ? e.message : "falha de rede"}). Nada foi alterado.` },
      { status: 502 },
    );
  }

  const verifiedAt = new Date().toISOString();

  // Instagram só é gravado se o site tem um E o lead ainda não tinha
  // (coluna existente — sempre seguro). O score NÃO é tocado: fica
  // congelado na descoberta.
  if (verified.instagram && !row.instagram) {
    const { error: instaError } = await sb.from("leads").update({ instagram: verified.instagram }).eq("id", leadId);
    if (instaError) {
      console.error("[leads/verify] gravar instagram falhou", { message: instaError.message });
      return NextResponse.json({ ok: false, error: "Verificação feita, mas não consegui gravar agora. Tente de novo." }, { status: 502 });
    }
  }

  // whatsapp_button + verified_at são colunas novas — a migração pode
  // ainda não ter rodado. Best-effort: erro (ex.: coluna inexistente)
  // vira só um aviso no log, sem falhar a verificação.
  const { error: factsError } = await sb
    .from("leads")
    .update({ whatsapp_button: verified.whatsappButton, verified_at: verifiedAt })
    .eq("id", leadId);
  if (factsError) {
    console.warn(`[leads/verify] não consegui gravar whatsapp_button/verified_at do lead ${leadId} (migração pendente?): ${factsError.message}`);
  }

  return NextResponse.json({
    ok: true,
    leadId,
    whatsappButton: verified.whatsappButton,
    instagram: verified.instagram,
    verifiedAt,
  });
}

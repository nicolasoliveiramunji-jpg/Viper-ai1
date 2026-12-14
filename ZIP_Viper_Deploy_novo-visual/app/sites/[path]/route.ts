// GET /sites/<path> — serve um site publicado como PÁGINA (não como código).
// POR QUÊ: o Supabase Storage serve .html do bucket público como
// Content-Type: text/plain + CSP "default-src 'none'; sandbox", mesmo
// quando o upload grava contentType text/html — a URL crua do storage
// nunca renderiza como página (provado com curl em 2026-12-10). Por
// isso o link público do site é a URL DO APP (/sites/<path>), e esta
// rota lê o HTML do bucket (service role) e o devolve com
// Content-Type: text/html; charset=utf-8.
// SEGURANÇA: o HTML servido aqui já passou pela validação da rota de
// publicação (sem <script>, <iframe>, handlers on*, javascript: ou
// meta refresh — ver app/api/sites/publish/route.ts). Como segunda
// camada, esta rota responde com CSP script-src 'none' (nenhum script
// executa, mesmo que um HTML malicioso escape da validação) e
// frame-ancestors 'none' (não pode ser embutido em outro site). O
// template do Studio emite <style> inline, fonte do sistema, link
// wa.me e fotos re-hospedadas no bucket público `sites` — por isso o
// img-src libera SÓ imagens do Supabase Storage (e data:), nada além.
// Limites: páginas publicadas não rodam JS (por desenho) e fontes/
// recursos externos continuam bloqueados pelo default-src 'none'. Rota pública (sem login): o
// visitante do site não tem conta na Aurora; route handlers não passam
// pelo OnboardingGate (só pages passam), então nenhum login é exigido.
// O objeto antigo barbearia-teste-viper-mxi5p142-ygu5px.html continua
// text/plain no storage — esperado; ele também renderiza por aqui.
import { getServiceSupabase } from "../../../lib/supabase-server";
import { SITES_BUCKET } from "../../../lib/sites";
import { rewriteWhatsAppLinks } from "../../../lib/stats";
import { recordSiteStat } from "../../api/stats/_server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Caminhos de objeto do bucket: slug-stamp-rand.html (ver lib/sites.ts). */
const SAFE_PATH = /^[a-z0-9][a-z0-9-]{0,120}\.html$/;

/** Estrito o bastante para o template do Studio (só <style> inline). */
const CSP =
  // form-action só wa.me: o "Monte seu pedido" do cardápio envia o
  // pedido para o WhatsApp; qualquer outro destino de form (phishing)
  // é bloqueado pelo navegador mesmo se escapar da validação.
  "default-src 'none'; style-src 'unsafe-inline'; img-src https://*.supabase.co data:; script-src 'none'; object-src 'none'; base-uri 'none'; form-action https://wa.me; frame-ancestors 'none'";

function plain(text: string, status: number): Response {
  return new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function GET(req: Request, { params }: { params: { path: string } }) {
  const path = params?.path ?? "";
  if (!SAFE_PATH.test(path)) {
    return plain("Site não encontrado.", 404);
  }
  const sb = getServiceSupabase();
  if (!sb) {
    return plain("Publicação não configurada.", 503);
  }
  const { data, error } = await sb.storage.from(SITES_BUCKET).download(path);
  if (error || !data) {
    return plain("Site não encontrado.", 404);
  }
  let html: string;
  try {
    html = await data.text();
  } catch {
    return plain("Não foi possível carregar o site agora.", 502);
  }
  // AURORA Analytics (2026-12-14): conta a visita no servidor, sem
  // dados pessoais e sem bloquear a resposta (fire-and-forget, com
  // dedupe/tetos em app/api/stats/_server.ts). E reescreve os links
  // wa.me para o redirector contador /api/stats/wa — rede de
  // segurança para sites publicados antes da contagem e cardápios do
  // AURORA Digital (publicados por outra rota): contam cliques sem
  // precisar republicar. Idempotente p/ quem já foi reescrito na
  // publicação. Só troca href; nenhum script entra na página.
  if (req.method === "GET") {
    await Promise.race([
      recordSiteStat(path, "view", req),
      new Promise((r) => setTimeout(r, 800)),
    ]);
  }
  return new Response(rewriteWhatsAppLinks(html, path), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      // Sem cache longo: cada visita precisa chegar aqui p/ ser
      // contada (antes max-age=3600 escondia visitas repetidas).
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}

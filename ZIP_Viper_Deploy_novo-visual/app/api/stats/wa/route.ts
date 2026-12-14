// GET /api/stats/wa?slug=<path>&to=<numero>&text=<texto>
// Redirector contador dos botões de WhatsApp dos sites/cardápios
// publicados: conta o clique (agregado diário, sem dados pessoais —
// ver ../_server.ts) e faz 302 para https://wa.me/<numero> com o
// mesmo texto pré-preenchido. Os links são reescritos na publicação
// (app/api/sites/publish) e, como rede de segurança, ao servir a
// página (app/sites/[path]) — assim sites antigos e cardápios do
// AURORA Digital também contam, sem republicar.
// SEGURANÇA: não é open-redirect. O destino é SEMPRE wa.me montado
// aqui a partir de `to` validado (só dígitos, 8–15) e `text` com
// teto de tamanho. Número inválido → 400, sem redirect. Slug
// inválido/desconhecido → redireciona mesmo assim, só não conta
// (nunca quebra o botão do cliente por causa da estatística).
import { isSafeSitePath, isValidWaNumber, WA_TEXT_MAX } from "../../../../lib/stats";
import { recordSiteStat } from "../_server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const to = (params.get("to") ?? "").replace(/\D/g, "");
  if (!isValidWaNumber(to)) {
    return new Response("Número de WhatsApp inválido.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const text = (params.get("text") ?? "").slice(0, WA_TEXT_MAX);
  const slug = params.get("slug") ?? params.get("path") ?? "";
  if (isSafeSitePath(slug)) {
    await Promise.race([
      recordSiteStat(slug, "whatsapp", req),
      new Promise((r) => setTimeout(r, 800)),
    ]);
  }
  const target = `https://wa.me/${to}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

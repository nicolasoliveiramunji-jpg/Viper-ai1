import { NextRequest, NextResponse } from "next/server";
import { fetchLeadPhotoImage } from "@/lib/lead-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Foto real da empresa (Hunter/Online/Leads) servida pela própria
// AURORA: a CSP não libera imagem de qualquer domínio, então a URL
// externa direta era bloqueada no navegador e o card ficava sem
// foto. Só imagem pública validada no servidor (anti-SSRF, teto de
// tamanho) — sem foto real, 404 e o card mostra o fallback do nicho.
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u") ?? "";
  if (!u || u.length > 2048) return new NextResponse(null, { status: 404 });
  const img = await fetchLeadPhotoImage(u);
  if (!img) return new NextResponse(null, { status: 404 });
  return new NextResponse(img.body, {
    headers: {
      "Content-Type": img.contentType,
      "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

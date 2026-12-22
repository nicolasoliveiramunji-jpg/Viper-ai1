import { NextResponse } from "next/server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";
import { resolvePhotoForLead } from "../../../../lib/hunter-sources";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

// Foto real sob demanda do card sem foto (prazo próprio, fora da busca).
export async function GET(req: Request) {
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ photo: null, error: auth.error }, { status: auth.status });
  if (rateLimited(`hunter-photo:user:${auth.user.uid}`, 240, 60 * 60 * 1000) ||
      rateLimited(`hunter-photo:ip:${clientIp(req)}`, 400, 60 * 60 * 1000)) {
    return NextResponse.json({ photo: null }, { status: 429 });
  }
  const p = new URL(req.url).searchParams;
  const name = (p.get("name") ?? "").trim().slice(0, 120);
  if (!name) return NextResponse.json({ photo: null }, { status: 400 });
  const photo = await resolvePhotoForLead({
    name,
    niche: (p.get("niche") ?? "").trim().slice(0, 60),
    city: (p.get("city") ?? "").trim().slice(0, 80),
    instagram: (p.get("instagram") ?? "").trim().slice(0, 60) || undefined,
    website: (p.get("website") ?? "").trim().slice(0, 300) || undefined,
    sourceUrl: (p.get("sourceUrl") ?? "").trim().slice(0, 300) || undefined,
  }).catch(() => null);
  return NextResponse.json({ photo });
}

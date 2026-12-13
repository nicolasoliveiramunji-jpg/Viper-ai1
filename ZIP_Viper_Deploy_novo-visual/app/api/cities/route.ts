// GET /api/cities?uf=CE — TODOS os municípios do estado (IBGE).
// Pedido do dono 2026-12-13: "coloca todas as cidades do estado, não
// tá aparecendo tudo" (a lista fechada tinha só ~10 por estado).
// Fonte oficial gratuita: servicodados.ibge.gov.br (CE = 184
// municípios, conferido ao vivo). Cache em memória do servidor +
// Cache-Control; se o IBGE cair, devolve a lista embutida de
// principais cidades (lib/groups.ts) com source="fallback" — a tela
// avisa, nunca inventa cidade.
import { NextResponse } from "next/server";
import { CITIES_BY_UF, UFS } from "../../../lib/groups";

export const runtime = "nodejs";

const cache = new Map<string, { cities: string[]; at: number }>();
const TTL_MS = 24 * 60 * 60 * 1000;

export async function GET(req: Request) {
  const uf = (new URL(req.url).searchParams.get("uf") ?? "").toUpperCase();
  if (!UFS.includes(uf)) {
    return NextResponse.json({ error: "Estado inválido." }, { status: 400 });
  }
  const hit = cache.get(uf);
  if (hit && Date.now() - hit.at < TTL_MS) {
    return NextResponse.json(
      { uf, cities: hit.cities, count: hit.cities.length, source: "ibge" },
      { headers: { "Cache-Control": "public, max-age=86400" } },
    );
  }
  try {
    const res = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`,
      { signal: AbortSignal.timeout(8000), next: { revalidate: 86400 } },
    );
    if (!res.ok) throw new Error(`ibge ${res.status}`);
    const data = (await res.json()) as Array<{ nome?: string }>;
    const cities = data
      .map(m => (typeof m?.nome === "string" ? m.nome.trim() : ""))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    if (!cities.length) throw new Error("ibge vazio");
    cache.set(uf, { cities, at: Date.now() });
    return NextResponse.json(
      { uf, cities, count: cities.length, source: "ibge" },
      { headers: { "Cache-Control": "public, max-age=86400" } },
    );
  } catch {
    const cities = CITIES_BY_UF[uf] ?? [];
    return NextResponse.json(
      { uf, cities, count: cities.length, source: "fallback" },
      { headers: { "Cache-Control": "public, max-age=300" } },
    );
  }
}

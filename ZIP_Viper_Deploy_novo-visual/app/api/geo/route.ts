// GET /api/geo?type=countries
// GET /api/geo?type=states&country=US
// GET /api/geo?type=cities&country=US&stateId=1408
//
// Hunter mundial (pedido do dono: "todas as cidades do mundo inteiro").
// Fonte aberta sem chave: dr5hn/countries-states-cities-database
// (ODbL-1.0), conferida ao vivo em 2026-12-13: 250 países (249 com
// nome pt-BR), 5.327 estados/divisões, cidades por país em arquivos
// separados (US 31.643 · ES 9.118 · PT 1.276 registros). Brasil NÃO
// passa por aqui: continua no IBGE (/api/cities), fonte oficial.
// Cache em memória do servidor (7 dias) + Cache-Control; arquivos
// grandes (US ~27 MB) são baixados uma vez por instância e filtrados
// no servidor — o navegador só recebe a lista do estado escolhido.
// Se a fonte cair, devolve fallback enxuto com source="fallback" e a
// tela avisa. Nunca inventa país/estado/cidade.
import { NextResponse } from "next/server";
import {
  FALLBACK_CITIES, FALLBACK_COUNTRIES, FALLBACK_STATES,
  type GeoCity, type GeoCountry, type GeoState,
} from "../../../lib/geo-fallback";
import { requireApprovedUser } from "../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const maxDuration = 60;
export const fetchCache = "force-no-store";

const BASE = "https://raw.githubusercontent.com/dr5hn/countries-states-cities-database/master";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; data: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

type RawCountry = { name?: string; iso2?: string; capital?: string; translations?: Record<string, string> };
type RawState = { id?: number; name?: string; country_code?: string; iso2?: string; type?: string; level?: string | null; parent_id?: number | null; translations?: Record<string, string> };
type RawCity = { name?: string; state_id?: number; population?: number | null; translations?: Record<string, string> };

const ptName = (raw: { name?: string; translations?: Record<string, string> }) =>
  (raw.translations?.["pt-BR"] || raw.translations?.pt || raw.name || "").trim();

async function loadJson<T>(path: string, timeoutMs: number): Promise<T> {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
  const pending = inflight.get(path);
  if (pending) return pending as Promise<T>;
  const job = (async () => {
    const res = await fetch(`${BASE}/${path}`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
      headers: { "User-Agent": "AURORA-AI-Hunter/1.0" },
    });
    if (!res.ok) throw new Error(`geo ${res.status}`);
    const data = (await res.json()) as T;
    cache.set(path, { at: Date.now(), data });
    return data;
  })();
  inflight.set(path, job);
  try { return await job; } finally { inflight.delete(path); }
}

const json = (body: unknown, source: "dr5hn" | "fallback") =>
  NextResponse.json(body, {
    // private: resposta autenticada não vai para cache compartilhado.
    headers: { "Cache-Control": source === "dr5hn" ? "private, max-age=86400" : "private, max-age=300" },
  });

export async function GET(req: Request) {
  // Auth + rate-limit (auditoria 2026-12-14, F-04): arquivos grandes
  // da base mundial são baixados/filtrados no servidor — só para
  // usuário aprovado, nunca proxy público.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (
    rateLimited(`geo:user:${auth.user.uid}`, 120, 60 * 60 * 1000) ||
    rateLimited(`geo:ip:${clientIp(req)}`, 240, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ error: "Muitas consultas em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const params = new URL(req.url).searchParams;
  const type = params.get("type") ?? "";
  const country = (params.get("country") ?? "").toUpperCase();
  const stateIdRaw = params.get("stateId");
  const stateId = stateIdRaw ? Number(stateIdRaw) : null;

  if (type === "countries") {
    try {
      const raw = await loadJson<RawCountry[]>("json/countries.json", 20000);
      const countries: GeoCountry[] = raw
        .filter(c => c.iso2 && c.name)
        .map(c => ({ code: c.iso2!, name: ptName(c), englishName: c.name!, capital: c.capital || undefined }))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      if (!countries.length) throw new Error("vazio");
      return json({ countries, count: countries.length, source: "dr5hn" }, "dr5hn");
    } catch {
      return json({ countries: FALLBACK_COUNTRIES, count: FALLBACK_COUNTRIES.length, source: "fallback" }, "fallback");
    }
  }

  if (!/^[A-Z]{2}$/.test(country)) {
    return NextResponse.json({ error: "País inválido." }, { status: 400 });
  }

  if (type === "states") {
    try {
      const raw = await loadJson<RawState[]>("json/states.json", 30000);
      const states: GeoState[] = raw
        .filter(s => s.country_code === country && typeof s.id === "number" && s.name)
        .map(s => ({
          id: s.id!, name: ptName(s), englishName: s.name, code: s.iso2 || undefined,
          type: s.type || undefined, level: s.level ?? null, parentId: s.parent_id == null ? null : Number(s.parent_id),
        }))
        .sort((a, b) =>
          String(a.level ?? "9").localeCompare(String(b.level ?? "9")) ||
          a.name.localeCompare(b.name, "pt-BR"));
      return json({ country, states, count: states.length, source: "dr5hn" }, "dr5hn");
    } catch {
      const states = FALLBACK_STATES[country] ?? [];
      return json({ country, states, count: states.length, source: "fallback" }, "fallback");
    }
  }

  if (type === "cities") {
    try {
      // Descendentes: escolher uma região (ex.: Andaluzia) inclui as
      // cidades das províncias filhas, onde os registros apontam.
      let wanted: Set<number> | null = null;
      if (stateId !== null && Number.isFinite(stateId)) {
        wanted = new Set([stateId]);
        try {
          const rawStates = await loadJson<RawState[]>("json/states.json", 30000);
          let grew = true;
          while (grew) {
            grew = false;
            for (const s of rawStates) {
              if (s.country_code === country && typeof s.id === "number" &&
                  s.parent_id != null && wanted.has(Number(s.parent_id)) && !wanted.has(s.id)) {
                wanted.add(s.id); grew = true;
              }
            }
          }
        } catch { /* sem hierarquia: filtra só o estado exato */ }
      }
      const raw = await loadJson<RawCity[]>(`contributions/cities/${country}.json`, 45000);
      const byName = new Map<string, GeoCity>();
      for (const c of raw) {
        if (wanted && (typeof c.state_id !== "number" || !wanted.has(c.state_id))) continue;
        const name = ptName(c);
        if (!name) continue;
        const key = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        const pop = typeof c.population === "number" ? c.population : null;
        const prev = byName.get(key);
        if (!prev || (pop ?? 0) > (prev.population ?? 0)) byName.set(key, { name, population: pop });
      }
      const cities = Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
      return json({ country, stateId, cities, count: cities.length, source: "dr5hn" }, "dr5hn");
    } catch {
      const cities = FALLBACK_CITIES[country] ?? [];
      return json({ country, stateId, cities, count: cities.length, source: "fallback" }, "fallback");
    }
  }

  return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
}

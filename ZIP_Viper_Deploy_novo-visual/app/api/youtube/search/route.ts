// GET /api/youtube/search?q=...
// Pesquisa de vídeos do YouTube para o player — a chave NUNCA vai para o
// cliente. Ordem: (a) YouTube Data API v3 oficial, se YOUTUBE_API_KEY
// existir no servidor (search + videos para a duração); (b) se não houver
// chave ou a oficial falhar, a API pública do Piped (sem chave). Sem
// chave configurada, o Piped é o comportamento esperado — não invente
// chave nenhuma. Devolve { results: [{ videoId, title, channel,
// duration, thumbnail }] }. Se tudo falhar, 502 com erro amigável.
import { NextResponse } from "next/server";
import type { YouTubeSearchResult } from "../../../../lib/youtube";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const MAX_RESULTS = 10;
const PIPED_SEARCH = "https://pipedapi.kavin.rocks/search";

function formatDuration(totalSeconds?: number | null): string {
  if (!totalSeconds || totalSeconds <= 0) return "";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = Math.floor(totalSeconds % 60);
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** "PT1H2M3S" -> "1:02:03"; "PT4M5S" -> "4:05". */
function parseIsoDuration(iso?: string | null): string {
  if (!iso) return "";
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (!m) return "";
  const h = Number(m[1] ?? 0);
  const min = Number(m[2] ?? 0);
  const s = Number(m[3] ?? 0);
  return formatDuration(h * 3600 + min * 60 + s);
}

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { cache: "no-store", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** (a) YouTube Data API v3 oficial — precisa de YOUTUBE_API_KEY. */
async function searchOfficial(q: string): Promise<YouTubeSearchResult[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error("sem YOUTUBE_API_KEY");
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("maxResults", String(MAX_RESULTS));
  url.searchParams.set("q", q);
  url.searchParams.set("key", key);
  const res = await fetchWithTimeout(url.toString(), 8000);
  if (!res.ok) throw new Error(`YouTube API ${res.status}`);
  const data = await res.json();
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  const results: YouTubeSearchResult[] = items
    .map((it) => ({
      videoId: it?.id?.videoId ?? "",
      title: it?.snippet?.title ?? "",
      channel: it?.snippet?.channelTitle ?? "",
      duration: "",
      thumbnail:
        it?.snippet?.thumbnails?.medium?.url ??
        it?.snippet?.thumbnails?.default?.url ??
        "",
    }))
    .filter((r) => r.videoId && r.title);
  // A busca oficial não devolve duração — completa com o endpoint
  // videos (contentDetails). Se falhar, segue sem duração.
  try {
    const ids = results.map((r) => r.videoId);
    if (ids.length > 0) {
      const vUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      vUrl.searchParams.set("part", "contentDetails");
      vUrl.searchParams.set("id", ids.join(","));
      vUrl.searchParams.set("key", key);
      const vRes = await fetchWithTimeout(vUrl.toString(), 8000);
      if (vRes.ok) {
        const vData = await vRes.json();
        const durations = new Map<string, string>();
        for (const it of vData?.items ?? []) {
          durations.set(it?.id, parseIsoDuration(it?.contentDetails?.duration));
        }
        return results.map((r) => ({
          ...r,
          duration: durations.get(r.videoId) ?? r.duration,
        }));
      }
    }
  } catch {
    /* segue sem duração */
  }
  return results;
}

/** (b) Fallback público do Piped — sem chave. */
async function searchPiped(q: string): Promise<YouTubeSearchResult[]> {
  const url = new URL(PIPED_SEARCH);
  url.searchParams.set("q", q);
  url.searchParams.set("filter", "videos");
  const res = await fetchWithTimeout(url.toString(), 8000);
  if (!res.ok) throw new Error(`Piped ${res.status}`);
  const data = await res.json();
  const items: any[] = Array.isArray(data?.items) ? data.items : [];
  return items
    .filter((it) => it?.type === "stream" || typeof it?.url === "string")
    .slice(0, MAX_RESULTS)
    .map((it) => {
      const rawUrl: string = typeof it?.url === "string" ? it.url : "";
      const m = /[?&]v=([A-Za-z0-9_-]{11})/.exec(rawUrl);
      const videoId = m?.[1] ?? "";
      return {
        videoId,
        title: typeof it?.title === "string" ? it.title : "",
        channel: typeof it?.uploaderName === "string" ? it.uploaderName : "",
        duration: formatDuration(typeof it?.duration === "number" ? it.duration : null),
        thumbnail: typeof it?.thumbnail === "string" ? it.thumbnail : "",
      };
    })
    .filter((r) => r.videoId && r.title);
}

export async function GET(req: Request) {
  // Auth + rate-limit (auditoria 2026-12-14, A2/F-04): a busca queima
  // quota diária da YouTube Data API — sem login, um script derruba a
  // música de todo mundo.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ results: [], error: auth.error }, { status: auth.status });
  if (
    rateLimited(`youtube:user:${auth.user.uid}`, 60, 60 * 60 * 1000) ||
    rateLimited(`youtube:ip:${clientIp(req)}`, 120, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ results: [], error: "Muitas pesquisas em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 120) ?? "";
  if (q.length < 2) {
    return NextResponse.json(
      { results: [], error: "Digite pelo menos 2 letras pra pesquisar." },
      { status: 400 },
    );
  }
  try {
    const results = await searchOfficial(q);
    return NextResponse.json({ results });
  } catch {
    /* cai para o fallback público */
  }
  try {
    const results = await searchPiped(q);
    return NextResponse.json({ results });
  } catch {
    return NextResponse.json(
      {
        results: [],
        error: "Não consegui pesquisar agora. Confere tua internet e tenta de novo.",
      },
      { status: 502 },
    );
  }
}

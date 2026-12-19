// GET /api/groups/search — busca REAL de convites públicos de grupos.
// Fontes tentadas (testadas ao vivo 2026-12-10 e 2026-12-13):
// Bing RSS (várias variantes; responde, mas quase nunca indexa
// convites), DuckDuckGo HTML (CAPTCHA p/ robôs — detectamos e
// reportamos, nunca burlamos). Brave/Mojeek/diretórios testados e
// fora da rota (bloqueio/sem busca pública por nicho).
// Filtro rígido: só convite real, deduplicado, extraído do link, do
// título e da descrição. Resposta traz `sources` (o que foi tentado).
import { NextResponse } from "next/server";
import { isValidGroupNiche } from "../../../../lib/group-niches";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";
import {
  CITIES_BY_UF,
  isInviteUrl,
  normalizeInviteUrl,
  type GroupPlatform,
  type WebGroupResult,
} from "../../../../lib/groups";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const TIMEOUT_MS = 8000;
const MAX_RESULTS = 20;
const PLATFORMS = ["all", "whatsapp", "telegram", "facebook"] as const;

async function fetchWithTimeout(url: string): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { cache: "no-store", signal: ctrl.signal, headers: { "User-Agent": UA } });
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

type RawItem = { title: string; link: string; description: string };

function parseRss(xml: string): RawItem[] {
  const items: RawItem[] = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const body = m[1];
    const pick = (tag: string) => {
      const hit = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(body);
      return hit ? hit[1].trim() : "";
    };
    const link = decodeEntities(pick("link"));
    if (!link) continue;
    items.push({ title: stripTags(pick("title")), link, description: stripTags(pick("description")) });
  }
  return items;
}

async function bingRss(q: string): Promise<RawItem[]> {
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("format", "rss");
  url.searchParams.set("q", q);
  const res = await fetchWithTimeout(url.toString());
  if (!res.ok) throw new Error(`Bing ${res.status}`);
  return parseRss(await res.text());
}

async function duckDuckGo(q: string): Promise<{ items: RawItem[]; blocked: boolean }> {
  const url = new URL("https://html.duckduckgo.com/html/");
  url.searchParams.set("q", q);
  const res = await fetchWithTimeout(url.toString());
  const html = await res.text();
  if (/captcha|bots use duckduckgo|anomaly/i.test(html)) return { items: [], blocked: true };
  if (!res.ok) throw new Error(`DuckDuckGo ${res.status}`);
  const items: RawItem[] = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    let link = decodeEntities(m[1]);
    try {
      const u = new URL(link, "https://duckduckgo.com");
      const uddg = u.searchParams.get("uddg");
      if (uddg) link = uddg;
    } catch { /* mantém cru */ }
    items.push({ title: stripTags(m[2]), link, description: "" });
  }
  return { items, blocked: false };
}

const INVITE_IN_TEXT =
  /(?:https?:\/\/)?(?:chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,}|t\.me\/(?:\+|joinchat\/)?[A-Za-z0-9_-]{5,}|(?:www\.)?facebook\.com\/groups\/[A-Za-z0-9_.-]+)/gi;

function invitesFromItem(item: RawItem): string[] {
  const found = new Set<string>();
  const direct = normalizeInviteUrl(item.link);
  if (isInviteUrl(direct)) found.add(direct);
  for (const text of [item.title, item.description]) {
    for (const match of text.match(INVITE_IN_TEXT) ?? []) {
      const url = normalizeInviteUrl(match.replace(/[).,;]+$/, ""));
      if (isInviteUrl(url)) found.add(url);
    }
  }
  return Array.from(found);
}

export async function GET(req: Request) {
  // Auth + rate-limit (auditoria 2026-12-14, A2/F-04): cada chamada
  // dispara várias consultas Bing/DDG — sem login é proxy de scraping.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ results: [], error: auth.error }, { status: auth.status });
  if (
    rateLimited(`groups-search:user:${auth.user.uid}`, 20, 60 * 60 * 1000) ||
    rateLimited(`groups-search:ip:${clientIp(req)}`, 40, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ results: [], error: "Muitas buscas em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const params = new URL(req.url).searchParams;
  const niche = (params.get("niche") ?? "").trim();
  // Texto livre: o que a pessoa escreveu manda na busca (ex.:
  // "emagrecimento", "adestramento"). Limpa e limita o tamanho.
  const freeText = (params.get("q") ?? "").replace(/[\u0000-\u001f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const state = (params.get("state") ?? "").trim().toUpperCase();
  const city = (params.get("city") ?? "").trim();
  const platform = (params.get("platform") ?? "all").trim().toLowerCase();

  if (!freeText && !niche) {
    return NextResponse.json({ results: [], error: "Escreva o que você procura ou escolha um tema da lista." }, { status: 400 });
  }
  if (niche && !isValidGroupNiche(niche)) {
    return NextResponse.json({ results: [], error: "Tema inválido. Escolha um tema da lista de grupos ou escreva no campo de busca." }, { status: 400 });
  }
  // Termo principal da busca: texto escrito > tema da lista.
  const term = freeText || niche;
  if (state && !/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }
  if (city && state) {
    let cityOk = (CITIES_BY_UF[state] ?? []).includes(city);
    if (!cityOk) {
      try {
        const sb = getServiceSupabase();
        if (sb) {
          const { data: rows } = await sb.from("saved_groups").select("city").limit(200);
          cityOk = (rows ?? []).some((r) => String((r as { city?: string }).city ?? "") === city);
        }
      } catch { /* vale só a lista fechada */ }
    }
    if (!cityOk) return NextResponse.json({ results: [], error: "Cidade inválida. Escolha uma cidade da lista." }, { status: 400 });
  }
  if (!(PLATFORMS as readonly string[]).includes(platform)) {
    return NextResponse.json({ results: [], error: "Plataforma inválida." }, { status: 400 });
  }

  const place = [city, state].filter(Boolean).join(" ");
  const wantPlatforms: GroupPlatform[] =
    platform === "whatsapp" ? ["WhatsApp"]
    : platform === "telegram" ? ["Telegram"]
    : platform === "facebook" ? ["Facebook"]
    : ["WhatsApp", "Telegram", "Facebook"];

  const queries: string[] = [];
  for (const p of wantPlatforms) {
    const label = p.toLowerCase();
    queries.push(`grupo ${label} ${term} ${place}`.trim());
    queries.push(`"grupo de ${label}" ${term} ${city || state}`.trim());
    queries.push(`grupo ${term} ${label} entrar`.trim());
    if (p === "WhatsApp") {
      queries.push(`"chat.whatsapp.com" ${term} ${place}`.trim());
      queries.push(`link grupo whatsapp ${term}`.trim());
    }
    if (p === "Telegram") queries.push(`"t.me" grupo ${term} ${place}`.trim());
    if (p === "Facebook") queries.push(`"facebook.com/groups" ${term} ${place}`.trim());
  }
  // Texto livre + tema da lista juntos reforçam quando os dois existem.
  if (freeText && niche && freeText.toLowerCase() !== niche.toLowerCase()) {
    queries.push(`grupo whatsapp ${freeText} ${niche} ${place}`.trim());
  }

  const sources: { name: string; status: string; found: number }[] = [];
  const seen = new Set<string>();
  const results: WebGroupResult[] = [];

  function collect(items: RawItem[], sourceName: string): number {
    let foundHere = 0;
    for (const item of items) {
      for (const url of invitesFromItem(item)) {
        const found = isInviteUrl(url);
        if (!found || !wantPlatforms.includes(found) || seen.has(url)) continue;
        seen.add(url);
        foundHere += 1;
        if (results.length < MAX_RESULTS) {
          results.push({
            platform: found,
            name: item.title && !/https?:\/\//.test(item.title) ? item.title.slice(0, 120) : `Grupo de ${term}${city ? ` · ${city}` : ""}`,
            niche: niche || term,
            city: city || "",
            state,
            inviteUrl: url,
            snippet: (item.description || `Encontrado via ${sourceName}. Confira o grupo antes de divulgar.`).slice(0, 200),
          });
        }
      }
    }
    return foundHere;
  }

  const bingSettled = await Promise.allSettled(queries.map((q) => bingRss(q)));
  let bingOk = 0;
  let bingFound = 0;
  for (const s of bingSettled) {
    if (s.status === "fulfilled") { bingOk += 1; bingFound += collect(s.value, "Bing"); }
  }
  sources.push({
    name: "Bing (RSS)",
    status: bingOk === 0 ? "não respondeu" : `${bingOk}/${queries.length} consultas respondidas`,
    found: bingFound,
  });

  let ddgFound = 0;
  let ddgStatus = "não respondeu";
  try {
    const ddg = await duckDuckGo(`grupo whatsapp ${term} ${place}`.trim());
    if (ddg.blocked) ddgStatus = "bloqueou robôs (CAPTCHA) — sem burlar";
    else { ddgStatus = "respondeu"; ddgFound = collect(ddg.items, "DuckDuckGo"); }
  } catch { /* status já diz não respondeu */ }
  sources.push({ name: "DuckDuckGo", status: ddgStatus, found: ddgFound });

  if (bingOk === 0 && ddgStatus === "não respondeu") {
    return NextResponse.json(
      { results: [], sources, error: "A busca na web não respondeu agora. Tente de novo em instantes — o seu diretório salvo continua aí embaixo." },
      { status: 502 },
    );
  }

  return NextResponse.json({
    results,
    sources,
    note: results.length === 0
      ? "Nenhum link de convite real foi encontrado nas fontes tentadas. Links de convite quase não são indexados pelos buscadores — o diretório salvo é a fonte principal. Dicas: peça o link em grupos que você já participa, procure no Facebook por grupos da cidade/nicho, e salve aqui cada grupo que encontrar."
      : undefined,
  });
}

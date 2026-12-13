// GET /api/groups/search?niche=...&state=...&city=...&platform=all|whatsapp|telegram|facebook
// Busca REAL de links públicos de grupos na web — sem chave.
// Motor: RSS do Bing (format=rss), o ÚNICO endpoint público testado em
// 2026-12-10 que responde sem CAPTCHA/firewall e devolve XML parseável:
// DuckDuckGo lite/html = CAPTCHA "bots use DuckDuckGo too"; Brave =
// CAPTCHA; Mojeek = 403 "automated queries"; Ecosia = firewall; SearXNG
// (searx.be) = anti-bot; Google = página "sorry"; Yahoo/Yandex = vazio.
// O RSS do Bing ignora o operador site: e quase nunca indexa convites —
// por isso o filtro aqui é RÍGIDO: só volta o que for de fato um link de
// convite (chat.whatsapp.com/<código>, t.me/<grupo|joinchat|+código>,
// facebook.com/groups/<id-ou-slug>). Na prática a resposta quase sempre
// é vazia, e isso é a resposta honesta: links de convite não são
// indexados pelos buscadores. NUNCA inventa grupo, nome ou link.
// Se o Bing falhar, 502 com erro amigável. Sem resultado, 200 com
// results: [] + note explicando — vazio não é erro.
import { NextResponse } from "next/server";
import { ALL_NICHES } from "../../../../lib/niches";
import { getServiceSupabase } from "../../../../lib/supabase-server";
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

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const TIMEOUT_MS = 8000;
const MAX_RESULTS = 20;
const PLATFORMS = ["all", "whatsapp", "telegram", "facebook"] as const;

async function fetchWithTimeout(url: string, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { cache: "no-store", signal: ctrl.signal, headers: { "User-Agent": UA } });
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

type RawItem = { title: string; link: string; description: string };

/** Lê os <item> do RSS do Bing. Sem parser XML — regex basta aqui. */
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

/** Uma consulta ao RSS do Bing; devolve os itens crus (ou erro). */
async function bingRss(q: string): Promise<RawItem[]> {
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("format", "rss");
  url.searchParams.set("q", q);
  const res = await fetchWithTimeout(url.toString(), TIMEOUT_MS);
  if (!res.ok) throw new Error(`Bing ${res.status}`);
  return parseRss(await res.text());
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const niche = (params.get("niche") ?? "").trim();
  const state = (params.get("state") ?? "").trim().toUpperCase();
  const city = (params.get("city") ?? "").trim();
  const platform = (params.get("platform") ?? "all").trim().toLowerCase();

  if (!niche || !ALL_NICHES.includes(niche)) {
    return NextResponse.json({ results: [], error: "Nicho inválido. Escolha um nicho da lista." }, { status: 400 });
  }
  if (!/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }
  if (city) {
    // Cidade só da lista fechada do estado (+ cidades já salvas, que
    // entram na lista do diretório). "" vale: todas as cidades.
    let cityOk = (CITIES_BY_UF[state] ?? []).includes(city);
    if (!cityOk) {
      try {
        const sb = getServiceSupabase();
        if (sb) {
          const { data: rows } = await sb.from("saved_groups").select("city").limit(200);
          cityOk = (rows ?? []).some((r) => String((r as { city?: string }).city ?? "") === city);
        }
      } catch {
        /* sem acesso às cidades salvas — vale só a lista fechada */
      }
    }
    if (!cityOk) {
      return NextResponse.json({ results: [], error: "Cidade inválida. Escolha uma cidade da lista." }, { status: 400 });
    }
  }
  if (!(PLATFORMS as readonly string[]).includes(platform)) {
    return NextResponse.json({ results: [], error: "Plataforma inválida." }, { status: 400 });
  }

  const place = [city, state].filter(Boolean).join(" ");
  const queries: { q: string; want: GroupPlatform }[] = [];
  if (platform === "all" || platform === "whatsapp") queries.push({ q: `grupo whatsapp ${niche} ${place}`, want: "WhatsApp" });
  if (platform === "all" || platform === "telegram") queries.push({ q: `grupo telegram ${niche} ${place}`, want: "Telegram" });
  if (platform === "all" || platform === "facebook") queries.push({ q: `grupo facebook ${niche} ${place}`, want: "Facebook" });

  const settled = await Promise.allSettled(queries.map((x) => bingRss(x.q)));
  const failed = settled.filter((s) => s.status === "rejected").length;
  if (failed === settled.length) {
    return NextResponse.json(
      { results: [], error: "A busca na web não respondeu agora. Tente de novo em instantes — o seu diretório salvo continua aí embaixo." },
      { status: 502 },
    );
  }

  // Só entra o que for link de convite REAL — o resto é descartado.
  const seen = new Set<string>();
  const results: WebGroupResult[] = [];
  settled.forEach((s, i) => {
    if (s.status !== "fulfilled") return;
    for (const item of s.value) {
      const url = normalizeInviteUrl(item.link);
      const found = isInviteUrl(url);
      if (!found || found !== queries[i].want) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      results.push({
        platform: found,
        name: item.title || item.link,
        niche,
        city: city || "",
        state,
        inviteUrl: url,
        snippet: item.description.slice(0, 200),
      });
      if (results.length >= MAX_RESULTS) break;
    }
  });
  // O break acima só sai do for interno; o forEach externo continuava
  // empilhando — corta de vez no limite.
  results.length = Math.min(results.length, MAX_RESULTS);

  return NextResponse.json({
    results,
    source: "bing-rss",
    note:
      results.length === 0
        ? "Nenhum link de convite real foi encontrado na web para esses filtros. Links de convite (chat.whatsapp.com, t.me, facebook.com/groups) quase não são indexados pelos buscadores — por isso o diretório salvo é a fonte principal: adicione os grupos que você encontrar e eles ficam guardados aqui."
        : undefined,
  });
}

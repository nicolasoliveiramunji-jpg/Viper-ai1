// GET /api/hunter/search?niche=...&city=...&state=...&country=...&radius_km=15
// Busca REAL de empresas no OpenStreetMap (Overpass + Nominatim),
// no mundo todo: cidade + estado/província + país vão para o Nominatim.
// Sem chave, sem cadastro, sem cartão. Nunca inventa dados: sem
// avaliação, sem Instagram e sem botão de WhatsApp quando o mapa não
// tem — o score é "sem inventar" (ver lib/score.ts). Se tudo falhar,
// 502 com erro amigável — NUNCA volta para os dados de demonstração.
// Cidade pequena/mundo todo: OSM sozinho tem buracos. A rota MESCLA
// Overpass + Nominatim/Photon (OSM), Foursquare quando FSQ_API_KEY
// existe e listagens públicas da web (Bing RSS/DuckDuckGo, incl.
// consultas Instagram/WhatsApp/telefone), enriquece contato pelo
// nome e amplia mapa/fontes se vierem <6 empresas COM telefone
// válido (não pelo total: 30 sem telefone não é resultado útil) e
// ordena abordável primeiro — dedupe, fonte rotulada por lead e
// telefone inválido descartado, nunca inventa empresa/contato.
import { NextResponse } from "next/server";
import { getServiceSupabase } from "../../../../lib/supabase-server";
import { NICHE_OSM } from "../../../../lib/osm-tags";
import {
  OSM_USER_AGENT, OVERPASS_INSTANCES, UF_NAMES,
  buildOverpassQL, elementToLead, hasValidPhone, hasValidWhatsapp, parseNominatim, type OsmElement,
} from "../../../../lib/osm-search";
import {
  foursquareApiKey, foursquarePlaceToLead, searchFoursquarePlaces,
} from "../../../../lib/foursquare";
import {
  contactabilityRank, enrichHunterPlaces, mergeHunterPlaces, nicheTerms,
  sanitizeHunterPhones, searchNominatimPlaces, searchPhotonPlaces, searchWebListings,
  type HunterPlace, type HunterSourceStatus, type PlaceSearchOpts,
} from "../../../../lib/hunter-sources";
import { leadScore, type Lead } from "../../../../lib/score";
import { hasOwnSite, onlineReason } from "../../../../lib/online-presence";
import { requireApprovedUser } from "../../../../lib/server-auth";
import { recordMissionEvent } from "../../../../lib/missions-server";
import { hasActivePaidPlan, trialExhaustedMessage, TRIAL_EXHAUSTED_CODE } from "../../../../lib/trial-shared";
import { claimTrial, refundTrial } from "../../../../lib/trial-server";
import { clientIp, rateLimited } from "../../../../lib/rate-limit";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const MAX_RESULTS = 200;
type ScoredLead = Lead & { score: number; reasons: string[]; enriched?: boolean };
const OVERPASS_TIMEOUT_MS = 15000;
const GEOCODE_TIMEOUT_MS = 8000;
const ROUTE_DEADLINE_MS = 55000;
async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, cache: "no-store", signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

type Coords = { lat: number; lon: number; displayName: string };

/** Cache cidade → coordenadas (tabela city_coords). Best-effort: a tabela
 * pode não existir ainda — qualquer erro vira "sem cache", nunca quebra.
 * `region` é a UF no Brasil, ou "estado, país" (ou só o país) fora dele —
 * vai na coluna `state`, que guarda a região usada na geocodificação. */
async function cachedCoords(city: string, region: string): Promise<Coords | null> {
  try {
    const sb = getServiceSupabase();
    if (!sb) return null;
    // Escapa curingas do ilike (% _ \): cidade com % não vira padrão.
    const cityPattern = city.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const { data, error } = await sb.from("city_coords").select("lat,lon").ilike("city", cityPattern).eq("state", region).limit(1);
    if (error || !data || data.length === 0) return null;
    const lat = Number((data[0] as any).lat), lon = Number((data[0] as any).lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, displayName: `${city}, ${region}` };
  } catch {
    return null;
  }
}

async function cacheCoords(city: string, region: string, lat: number, lon: number): Promise<void> {
  if (!city.trim()) return;
  try {
    const sb = getServiceSupabase();
    if (!sb) return;
    // Upsert em (city, state): a mesma cidade pode ser buscada de novo e
    // o insert simples falhava em duplicata. A tabela ao vivo pode não
    // ter a constraint única (city, state) — nesse caso o upsert erra e
    // o insert simples abaixo mantém o cache funcionando.
    const { error } = await sb.from("city_coords").upsert({ city, state: region, lat, lon }, { onConflict: "city,state" });
    if (error) await sb.from("city_coords").insert({ city, state: region, lat, lon });
  } catch {
    /* cache é opcional — erro de gravação nunca quebra a busca */
  }
}

/**
 * Nominatim: máx. 1 req/s (política de uso do serviço). Best-effort por
 * instância serverless — cada instância guarda seu próprio último
 * horário, então o limite é aproximado quando várias instâncias rodam
 * juntas; ainda assim evita rajadas da mesma instância.
 */
let lastNominatimAt = 0;
const NOMINATIM_MIN_GAP_MS = 1100;
async function throttleNominatim(): Promise<void> {
  const wait = NOMINATIM_MIN_GAP_MS - (Date.now() - lastNominatimAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimAt = Date.now();
}

/** Geocodificação mundial: "cidade, estado/província, país" — qualquer
 * parte pode estar vazia ("Não sei"), mas pelo menos uma tem que existir.
 * No Brasil o estado é a UF e vira o nome por extenso (UF_NAMES); fora,
 * o estado é texto livre e o país é o nome em português (o Nominatim
 * entende "Lisboa, Portugal" tanto quanto "Lisbon, Portugal"). */
async function geocode(city: string, state: string, country: string): Promise<Coords | null> {
  const isBrazil = country === "Brasil";
  const stateName = isBrazil ? (UF_NAMES[state] ?? state) : state;
  const region = isBrazil ? state : [state, country].filter(Boolean).join(", ");
  const cached = await cachedCoords(city, region);
  if (cached) return cached;
  const parts = [city, stateName, country].map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const q = parts.join(", ");
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  url.searchParams.set("q", q);
  url.searchParams.set("accept-language", "pt-BR");
  try {
    await throttleNominatim();
    const res = await fetchWithTimeout(url.toString(), GEOCODE_TIMEOUT_MS, {
      headers: { "User-Agent": OSM_USER_AGENT, Referer: "https://viperai-tau.vercel.app" },
    });
    if (!res.ok) return null;
    const parsed = parseNominatim(await res.json());
    if (!parsed) return null;
    void cacheCoords(city, region, parsed.lat, parsed.lon);
    return parsed;
  } catch {
    return null;
  }
}

/** Overpass com fallback entre instâncias e 1 retry por instância (~500 ms de espera). Devolve null se nenhuma responder. */
async function queryOverpass(query: string, startedAt: number): Promise<OsmElement[] | null> {
  for (const base of OVERPASS_INSTANCES) {
    for (let attempt = 0; attempt < 2; attempt++) {
      // Reavaliado antes de CADA tentativa: não começa uma chamada de 8 s
      // se faltar menos que isso no prazo da rota, para o fallback entre
      // instâncias sempre engajar.
      if (Date.now() - startedAt > ROUTE_DEADLINE_MS - OVERPASS_TIMEOUT_MS) return null;
      if (attempt > 0) await new Promise((r) => setTimeout(r, 500));
      try {
        const res = await fetchWithTimeout(base, OVERPASS_TIMEOUT_MS, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": OSM_USER_AGENT },
          body: `data=${encodeURIComponent(query)}`,
        });
        if (!res.ok) continue;
        const data = await res.json();
        if (!Array.isArray((data as any)?.elements)) continue;
        return (data as any).elements as OsmElement[];
      } catch {
        continue;
      }
    }
  }
  return null;
}

export async function GET(req: Request) {
  // Auth + rate-limit (auditoria 2026-12-14, A2/F-04): busca cara
  // (Overpass/Nominatim/Foursquare) só para usuário aprovado — sem
  // login vira proxy/scraper público e queima quota/IP. O cache
  // city_coords também só é escrito a partir daqui, autenticado.
  const auth = await requireApprovedUser(req);
  if ("error" in auth) return NextResponse.json({ results: [], error: auth.error }, { status: auth.status });
  if (
    rateLimited(`hunter:user:${auth.user.uid}`, 30, 60 * 60 * 1000) ||
    rateLimited(`hunter:ip:${clientIp(req)}`, 60, 60 * 60 * 1000)
  ) {
    return NextResponse.json({ results: [], error: "Muitas buscas em pouco tempo. Aguarde um pouco e tente de novo." }, { status: 429 });
  }
  const startedAt = Date.now();
  const params = new URL(req.url).searchParams;
  const niche = (params.get("niche") ?? "").trim().slice(0, 60);
  const city = (params.get("city") ?? "").trim().slice(0, 80);
  // País em português ("Brasil", "Portugal", "Estados Unidos"...);
  // vazio = "Não sei" — o Nominatim resolve cidade/estado sozinho.
  const country = (params.get("country") ?? "Brasil").trim().slice(0, 60);
  const isBrazil = country === "Brasil";
  // No Brasil o estado é a UF (2 letras, maiúscula); fora, é texto
  // livre ("Lisboa", "Califórnia"...) ou vazio ("Não sei").
  const stateRaw = (params.get("state") ?? "").trim().slice(0, 60);
  const state = isBrazil ? stateRaw.toUpperCase() : stateRaw;
  const radiusKm = Number(params.get("radius_km") ?? "15");
  // AURORA Online: mesma busca, mas expansão/enriquecimento miram
  // empresa SEM site próprio com presença online confirmada.
  const onlineMode = params.get("mode") === "online";

  // hasOwnProperty: "constructor"/"toString" não são nichos (o `in`
  // enxergava a cadeia de protótipos e quebrava/enganava o mapa).
  if (!niche || !Object.prototype.hasOwnProperty.call(NICHE_OSM, niche)) {
    return NextResponse.json({ results: [], error: "Nicho inválido. Escolha um nicho da lista." }, { status: 400 });
  }
  const radius = [5, 15, 30, 50, 100].includes(radiusKm) ? radiusKm : null;
  if (radius === null) {
    return NextResponse.json({ results: [], error: "Raio inválido. Escolha 5, 15, 30, 50 ou 100 km." }, { status: 400 });
  }
  if (isBrazil && !/^[A-Z]{2}$/.test(state)) {
    return NextResponse.json({ results: [], error: "Estado inválido." }, { status: 400 });
  }
  if (!city && !state && !country) {
    return NextResponse.json({ results: [], error: "Escolha ao menos um país, estado ou cidade para buscar." }, { status: 400 });
  }

  // Teste grátis (2026-12-14): dono/plano pago busca sem limite;
  // conta aprovada sem plano tem 1 busca grátis na vida da conta.
  // O crédito é reservado ANTES do trabalho caro (claim atômico) e
  // devolvido se o mapa/serviço falhar — erro nosso não queima o teste.
  const unlimited = auth.user.isOwner || hasActivePaidPlan(auth.user);
  let trialClaimed = false;
  if (!unlimited) {
    const claim = await claimTrial(auth.user.sb, auth.user.uid, "search");
    if (claim === "exhausted") {
      return NextResponse.json(
        { results: [], error: trialExhaustedMessage("search"), code: TRIAL_EXHAUSTED_CODE, trial: { searchRemaining: 0 } },
        { status: 403 }
      );
    }
    if (claim === "unavailable") {
      return NextResponse.json({ results: [], error: "O teste grátis está indisponível no momento. Tente de novo em instantes." }, { status: 503 });
    }
    trialClaimed = true;
  }
  const refundIfTrial = async () => {
    if (trialClaimed) await refundTrial(auth.user.sb, auth.user.uid, "search");
  };
  let trialRefunded = false;
  const refundOnce = async () => {
    if (trialClaimed && !trialRefunded) {
      trialRefunded = true;
      await refundIfTrial();
    }
  };
  const trialInfo = () =>
    unlimited ? undefined : { searchRemaining: trialRefunded ? 1 : 0, ...(trialRefunded ? { refunded: true } : {}) };
  try {

  const coords = await geocode(city, state, country);
  if (!coords) {
    await refundOnce();
    return NextResponse.json({ results: [], error: `Não consegui localizar "${[city, state, country].filter(Boolean).join(", ") || "essa região"}" no mapa. Confira a cidade e tente de novo.` }, { status: 502 });
  }
  const fallbackCity = city || coords.displayName.split(",")[0]?.trim() || state || country;

  const mapping = NICHE_OSM[niche];
  const placeOpts: PlaceSearchOpts = {
    mode: onlineMode ? "online" : "hunter",
    niche, city: fallbackCity, state, country,
    lat: coords.lat, lon: coords.lon, radiusKm: radius, mapping,
    timeoutMs: 9000,
  };
  const statuses: HunterSourceStatus[] = [];

  const osmAtRadius = async (r: number): Promise<{ leads: HunterPlace[]; failed: boolean }> => {
    if (!mapping) return { leads: [], failed: false };
    const elements = await queryOverpass(buildOverpassQL(mapping, coords.lat, coords.lon, r * 1000), startedAt);
    if (elements === null) return { leads: [], failed: true };
    const leads: HunterPlace[] = [];
    const seenIds = new Set<string>();
    for (const el of elements) {
      const lead = elementToLead(el, niche, fallbackCity, state, country);
      if (!lead || seenIds.has(lead.id)) continue;
      seenIds.add(lead.id);
      leads.push({ ...lead, source: "OpenStreetMap", sources: ["OpenStreetMap"] });
    }
    return { leads, failed: false };
  };

  const apiKey = foursquareApiKey();
  const fsqTerms = nicheTerms(niche, country);
  const fsqSearch = async (query: string): Promise<HunterPlace[]> => {
    if (!apiKey) return [];
    const places = await searchFoursquarePlaces({
      apiKey, query, lat: coords.lat, lon: coords.lon,
      radiusM: radius * 1000, limit: 50, timeoutMs: 9000,
    });
    return places
      .map((place) => foursquarePlaceToLead(place, niche, fallbackCity, state))
      .filter(Boolean)
      .map((lead) => ({ ...(lead as Lead), source: "Foursquare", sources: ["Foursquare"] }) as HunterPlace);
  };
  // limit 50 é o teto da API; segundo termo se o primeiro trouxe
  // poucas empresas COM telefone válido (<6) — total alto sem
  // telefone não serve para abordar e não pode bloquear a expansão.
  const fsqPromise = (async (): Promise<HunterPlace[]> => {
    const first = await fsqSearch(fsqTerms[0]);
    const withPhone = first.filter((l) => hasValidPhone(l, country)).length;
    if (withPhone >= 6 || !fsqTerms[1] || fsqTerms[1] === fsqTerms[0]) return first;
    try {
      return [...first, ...(await fsqSearch(fsqTerms[1]))];
    } catch {
      return first;
    }
  })();

  const [osmSettled, fsqSettled, nominatimSettled, photonSettled, webSettled] = await Promise.allSettled([
    osmAtRadius(radius),
    fsqPromise,
    // Nominatim: respeita ~1 req/s depois da geocodificação.
    new Promise((r) => setTimeout(r, 1100)).then(() => searchNominatimPlaces(placeOpts)),
    searchPhotonPlaces(placeOpts),
    searchWebListings(placeOpts),
  ]);

  const osm = osmSettled.status === "fulfilled" ? osmSettled.value : { leads: [], failed: true };
  const fsqLeads = fsqSettled.status === "fulfilled" ? fsqSettled.value : [];
  const nominatimLeads = nominatimSettled.status === "fulfilled" ? nominatimSettled.value : [];
  const photonLeads = photonSettled.status === "fulfilled" ? photonSettled.value : [];
  const web = webSettled.status === "fulfilled" ? webSettled.value : { leads: [], statuses: [] as HunterSourceStatus[] };

  statuses.push({
    name: "OpenStreetMap",
    status: osm.failed && nominatimSettled.status === "rejected" && photonSettled.status === "rejected"
      ? "não respondeu"
      : "respondeu",
    found: osm.leads.length + nominatimLeads.length + photonLeads.length,
  });
  statuses.push({
    name: "Foursquare",
    status: !apiKey ? "sem chave configurada (FSQ_API_KEY)" : fsqSettled.status === "rejected" ? "não respondeu" : "respondeu",
    found: fsqLeads.length,
  });
  statuses.push(...web.statuses);

  let merged = mergeHunterPlaces([fsqLeads, osm.leads, nominatimLeads, photonLeads, web.leads], country);
  let usedRadius = radius;
  // O que importa é empresa ABORDÁVEL: telefone válido. O gatilho
  // antigo era o total (<=5) — cidade com 30 empresas sem telefone
  // e 1 com telefone não ampliava nada e o filtro padrão mostrava
  // quase nada (ou, desmarcado, uma lista de empresas sem contato).
  const withPhoneCount = () => merged.filter((l) => hasValidWhatsapp(l, country)).length;
  // Online: o que conta é presença confirmada sem site próprio (com
  // telefone primeiro). 26 empresas sem evidência nenhuma NÃO é
  // resultado do Online — amplia igual cidade pequena sem telefone.
  const onlineReadyCount = () => merged.filter((l) => onlineReason(l) !== null && hasValidWhatsapp(l, country)).length;
  const expansionNeeded = () => onlineMode
    // Com dezenas de candidatas sem evidência, ampliar o mapa não
    // cria presença online e só come o prazo do enriquecimento.
    ? onlineReadyCount() < 6 && merged.length < 40
    : withPhoneCount() < 6;

  // Poucas com telefone (<6): amplia o MAPA (30 → 50 → 100 km) e o
  // Photon no raio maior, MESCLANDO com o que já veio — nunca
  // substituindo — e o aviso abaixo diz que entrou cidade vizinha.
  // Para assim que juntar 6 com telefone: raio do usuário manda
  // quando já há contato suficiente na região escolhida.
  if (expansionNeeded() && mapping) {
    for (const r of [30, 50, 100].filter((x) => x > radius)) {
      if (!expansionNeeded()) break;
      if (Date.now() - startedAt > ROUTE_DEADLINE_MS - OVERPASS_TIMEOUT_MS - 5000) break;
      const expanded = await osmAtRadius(r);
      if (expanded.failed) break;
      usedRadius = r;
      if (expanded.leads.length) {
        const before = merged.length;
        merged = mergeHunterPlaces([merged, expanded.leads], country);
        statuses[0].found += merged.length - before;
      }
      if (expansionNeeded() && Date.now() - startedAt < ROUTE_DEADLINE_MS - 22000) {
        try {
          const photonWide = await searchPhotonPlaces({ ...placeOpts, radiusKm: r });
          if (photonWide.length) {
            const before = merged.length;
            merged = mergeHunterPlaces([merged, photonWide], country);
            statuses[0].found += merged.length - before;
          }
        } catch { /* Photon largo falhar não apaga o que já veio */ }
      }
    }
  }

  // Enriquecimento telefone-primeiro: até 40 empresas (sem telefone
  // válido primeiro), várias consultas por empresa, parando de
  // iniciar empresas novas perto do prazo da rota. Antes eram 24
  // e a passada inteira era PULADA em silêncio se as fontes
  // passassem de 35 s — justamente a busca lenta de cidade pequena.
  // Só preenche contato de resultado casado pelo nome (+cidade).
  if (merged.length > 0) {
    const enrichDeadline = startedAt + ROUTE_DEADLINE_MS - 8000;
    if (Date.now() < enrichDeadline - 5000) {
      try {
        const enriched = await enrichHunterPlaces(merged, placeOpts, onlineMode ? 70 : 40, enrichDeadline);
        merged = enriched.leads;
        statuses.push(enriched.status);
      } catch {
        statuses.push({ name: "Web (enriquecimento)", status: "não respondeu", found: 0 });
      }
    } else {
      statuses.push({ name: "Web (enriquecimento)", status: "sem tempo no prazo da busca", found: 0 });
    }
  }
  sanitizeHunterPhones(merged, country);

  const anySourceAnswered = statuses.some((x) => x.status === "respondeu" || x.status.includes("consultas respondidas"));
  if (merged.length === 0 && !anySourceAnswered) {
    await refundOnce();
    return NextResponse.json({ results: [], sources: statuses, error: "As fontes de empresas não responderam agora. Tente de novo em instantes." }, { status: 502 });
  }

  // Regra do Nicolas (2026-12-22): Hunter/Online SÓ empresa com
  // telefone e WhatsApp válido. Fixo/0800/sem número nem sai do
  // servidor — a tela não tem como mostrar empresa sem WhatsApp.
  const results: ScoredLead[] = merged
    .filter((lead) => hasValidWhatsapp(lead, country))
    .map((lead) => {
      const sc = leadScore(lead);
      return { ...lead, score: sc.score, reasons: sc.reasons };
    })
    // Abordável primeiro (só telefone válido): WhatsApp+Instagram >
    // WhatsApp > telefone+Instagram > telefone > Instagram > sem
    // contato; dentro do grupo, maior score. O corte MAX_RESULTS
    // vem depois: empresa sem contato nunca expulsa uma com telefone.
    .sort((a, b) => (onlineMode
        ? Number(onlineReason(b) !== null) - Number(onlineReason(a) !== null)
          || Number(hasOwnSite(a)) - Number(hasOwnSite(b))
        : 0)
      || contactabilityRank(b, country) - contactabilityRank(a, country) || b.score - a.score || a.name.localeCompare(b.name, "pt-BR"))
    .slice(0, MAX_RESULTS);

  if (results.length === 0) await refundOnce();
  void recordMissionEvent(auth.user.uid, "prospectar", results.length);
  const sourceNames = Array.from(new Set(results.flatMap((r) => r.sources ?? [r.source ?? "OpenStreetMap"])));
  const onlineConfirmed = results.filter((r) => onlineReason(r) !== null).length;
  const noOwnSite = results.filter((r) => !hasOwnSite(r)).length;
  const note = onlineMode && results.length > 0 && onlineConfirmed < 6
    ? `Só ${onlineConfirmed} ${onlineConfirmed === 1 ? "empresa com" : "empresas com"} presença online confirmada (Instagram/Facebook/listagem) sem site próprio nessa região. As demais sem site aparecem marcadas como presença não confirmada — confira antes de abordar.${usedRadius > radius ? ` Ampliei o mapa para ${usedRadius} km, pode incluir cidades vizinhas.` : ""}`
    : results.length === 0
    ? `Nenhuma empresa de ${niche} foi encontrada nas fontes públicas num raio de ${usedRadius} km de ${fallbackCity}. Isso não prova que não existe empresa na cidade — confira o nicho/cidade ou tente um raio maior.`
    : usedRadius > radius
      ? `Achei poucas empresas com WhatsApp na região escolhida e ampliei o mapa para ${usedRadius} km — pode incluir cidades vizinhas. Confira a cidade de cada resultado antes de abordar.`
      : sourceNames.some((x) => x.startsWith("Web"))
        ? "Resultados mesclados de mapa e listagens públicas da web. Confira telefone/site no link da fonte antes de abordar."
        : undefined;
  return NextResponse.json({
    results,
    source: sourceNames.length ? sourceNames.join(" + ") : "mixed",
    sources: statuses,
    searchRadiusKm: usedRadius,
    center: { lat: coords.lat, lon: coords.lon },
    expanded: usedRadius > radius,
    // Contagem honesta para a tela: quantas têm telefone válido.
    phoneCount: results.filter((r) => hasValidPhone(r, country)).length,
    onlineCount: onlineConfirmed,
    noOwnSiteCount: noOwnSite,
    totalFound: results.length,
    ...(note ? { note } : {}),
    ...(trialInfo() ? { trial: trialInfo() } : {}),
  });
  } catch (e) {
    // Exceção inesperada depois do claim: devolve o crédito do teste.
    console.error("[hunter] erro inesperado", e);
    await refundOnce();
    return NextResponse.json({ results: [], error: "Não consegui buscar empresas agora. Tente de novo em instantes." }, { status: 502 });
  }
}

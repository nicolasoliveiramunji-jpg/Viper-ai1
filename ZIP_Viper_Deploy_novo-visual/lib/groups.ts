// Grupos para divulgação — diretório salvo + busca na web (só links reais).
//
// HONESTIDADE OBRIGATÓRIA: links de convite de grupo (chat.whatsapp.com,
// t.me, facebook.com/groups) NÃO são indexados pelos buscadores — todo
// endpoint público de busca testado em 2026-12-10 ou bloqueia robôs com
// CAPTCHA/firewall (DuckDuckGo lite/html, Brave, Mojeek 403, Ecosia,
// SearXNG, Google "sorry", Yahoo vazio, Yandex vazio) ou devolve zero
// links de convite (Bing HTML tem os links ofuscados e o RSS ignora o
// operador site: e devolve páginas de empresas, não convites). Por isso
// a busca na web aqui usa o RSS do Bing — o único que responde e é
// parseável sem chave — filtrado com rigor para SÓ devolver URLs que
// são de fato convites. Na prática ela quase sempre volta vazia, e isso
// é a resposta honesta: o DIRETÓRIO SALVO é a fonte real da página, e
// cresce a cada grupo que o dono adiciona manualmente.
// NUNCA inventar grupo, nome ou link: sem link real, sem resultado.
import { load, save } from "./store";
import { getSupabase } from "./supabase";
import { isValidGroupNiche } from "./group-niches";

export type GroupPlatform = "WhatsApp" | "Telegram" | "Facebook";
export type HotCold = "quente" | "frio" | "";
export type GroupSource = "supabase" | "local";

/** Grupo salvo no diretório — espelha a tabela `saved_groups`. */
export type SavedGroup = {
  id: string;
  platform: GroupPlatform;
  name: string;
  niche: string;
  city: string;
  state: string;
  neighborhood: string;
  inviteUrl: string;
  hotCold: HotCold;
  notes: string;
  createdAt?: string;
  source: GroupSource;
};

/** Resultado da busca na web — só existe se o link for um convite real. */
export type WebGroupResult = {
  platform: GroupPlatform;
  name: string;
  niche: string;
  city: string;
  state: string;
  inviteUrl: string;
  snippet: string;
};

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export const HOT_COLD_LABELS: Record<HotCold, string> = {
  quente: "Quente",
  frio: "Frio",
  "": "Sem classificação",
};

/**
 * Cidades em lista fechada por estado (capital + principais cidades).
 * O diretório cresce com o tempo: cidades já salvas entram na lista
 * automaticamente (ver citiesForState). Nem todo município brasileiro
 * está aqui — se a cidade não aparece, o dono ainda pode divulgar
 * usando a cidade mais próxima da lista e anotar a cidade exata em
 * "Observações" ao salvar. Nunca inventar cidade: a lista é só atalho.
 */
export const CITIES_BY_UF: Record<string, string[]> = {
  AC: ["Rio Branco", "Cruzeiro do Sul", "Sena Madureira", "Tarauacá"],
  AL: ["Maceió", "Arapiraca", "Rio Largo", "Palmeira dos Índios", "União dos Palmares", "Penedo"],
  AP: ["Macapá", "Santana", "Laranjal do Jari", "Oiapoque"],
  AM: ["Manaus", "Parintins", "Itacoatiara", "Manacapuru", "Coari", "Tefé"],
  BA: ["Salvador", "Feira de Santana", "Vitória da Conquista", "Camaçari", "Itabuna", "Juazeiro", "Lauro de Freitas", "Ilhéus", "Jequié", "Teixeira de Freitas"],
  CE: ["Fortaleza", "Caucaia", "Juazeiro do Norte", "Maracanaú", "Sobral", "Crato", "Itapipoca", "Maranguape", "Iguatu", "Quixadá"],
  DF: ["Brasília", "Ceilândia", "Taguatinga", "Samambaia", "Planaltina", "Águas Claras"],
  ES: ["Vitória", "Vila Velha", "Serra", "Cariacica", "Linhares", "Colatina", "Guarapari", "Cachoeiro de Itapemirim"],
  GO: ["Goiânia", "Aparecida de Goiânia", "Anápolis", "Rio Verde", "Luziânia", "Águas Lindas de Goiás", "Valparaíso de Goiás", "Trindade", "Formosa", "Itumbiara"],
  MA: ["São Luís", "Imperatriz", "São José de Ribamar", "Timon", "Caxias", "Codó", "Paço do Lumiar", "Açailândia"],
  MT: ["Cuiabá", "Várzea Grande", "Rondonópolis", "Sinop", "Tangará da Serra", "Cáceres", "Sorriso", "Lucas do Rio Verde"],
  MS: ["Campo Grande", "Dourados", "Três Lagoas", "Corumbá", "Ponta Porã", "Aquidauana", "Naviraí", "Nova Andradina"],
  MG: ["Belo Horizonte", "Uberlândia", "Contagem", "Juiz de Fora", "Montes Claros", "Uberaba", "Governador Valadares", "Ipatinga", "Sete Lagoas", "Divinópolis", "Betim", "Santa Luzia"],
  PA: ["Belém", "Ananindeua", "Santarém", "Marabá", "Parauapebas", "Castanhal", "Abaetetuba", "Cametá", "Bragança", "Barcarena"],
  PB: ["João Pessoa", "Campina Grande", "Santa Rita", "Patos", "Bayeux", "Sousa", "Cajazeiras", "Cabedelo"],
  PR: ["Curitiba", "Londrina", "Maringá", "Ponta Grossa", "Cascavel", "São José dos Pinhais", "Foz do Iguaçu", "Colombo", "Guarapuava", "Paranaguá"],
  PE: ["Recife", "Jaboatão dos Guararapes", "Olinda", "Caruaru", "Petrolina", "Paulista", "Cabo de Santo Agostinho", "Camaragibe", "Garanhuns", "Vitória de Santo Antão"],
  PI: ["Teresina", "Parnaíba", "Picos", "Piripiri", "Floriano", "Campo Maior"],
  RJ: ["Rio de Janeiro", "São Gonçalo", "Duque de Caxias", "Nova Iguaçu", "Niterói", "Belford Roxo", "São João de Meriti", "Campos dos Goytacazes", "Petrópolis", "Volta Redonda", "Magé", "Itaboraí"],
  RN: ["Natal", "Mossoró", "Parnamirim", "São Gonçalo do Amarante", "Macaíba", "Ceará-Mirim", "Caicó", "Assu"],
  RS: ["Porto Alegre", "Caxias do Sul", "Pelotas", "Canoas", "Santa Maria", "Gravataí", "Viamão", "Novo Hamburgo", "São Leopoldo", "Rio Grande", "Alvorada", "Passo Fundo"],
  RO: ["Porto Velho", "Ji-Paraná", "Ariquemes", "Vilhena", "Cacoal", "Rolim de Moura"],
  RR: ["Boa Vista", "Rorainópolis", "Caracaraí", "Alto Alegre"],
  SC: ["Florianópolis", "Joinville", "Blumenau", "São José", "Criciúma", "Chapecó", "Itajaí", "Jaraguá do Sul", "Lages", "Palhoça"],
  SP: ["São Paulo", "Guarulhos", "Campinas", "São Bernardo do Campo", "Santo André", "Osasco", "São José dos Campos", "Ribeirão Preto", "Sorocaba", "Santos", "Mauá", "São José do Rio Preto", "Diadema", "Jundiaí", "Carapicuíba", "Piracicaba", "Bauru", "Itaquaquecetuba", "São Vicente", "Franca", "Guarujá", "Taubaté", "Praia Grande", "Limeira", "Suzano", "Taboão da Serra", "Sumaré", "Barueri", "Potirendaba", "Catanduva", "Mirassol"],
  SE: ["Aracaju", "Nossa Senhora do Socorro", "Lagarto", "Itabaiana", "São Cristóvão", "Estância"],
  TO: ["Palmas", "Araguaína", "Gurupi", "Porto Nacional", "Paraíso do Tocantins"],
};

/** "Local / bairro" — zonas genéricas + bairros já salvos no diretório. */
export const LOCAL_OPTIONS = ["Centro", "Zona Norte", "Zona Sul", "Zona Leste", "Zona Oeste", "Zona Rural", "Não informado"];

/** Plataforma pelo domínio do link — só os 3 domínios de convite contam. */
export function platformFromUrl(raw: string): GroupPlatform | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  if (host === "chat.whatsapp.com") return "WhatsApp";
  if (host === "t.me") return "Telegram";
  if (host === "facebook.com") return "Facebook";
  return null;
}

/** Normaliza o link colado (aceita sem https://) para validar e comparar. */
export function normalizeInviteUrl(raw: string): string {
  let url = (raw ?? "").trim();
  url = url.replace(/^http:\/\//i, "https://");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  url = url.replace(/\/+$/, "");
  return url;
}

/**
 * É um link de convite REAL de grupo? Devolve a plataforma ou null.
 * - WhatsApp: chat.whatsapp.com/<código>
 * - Telegram: t.me/<grupo> ou t.me/joinchat/<código> ou t.me/+<código>
 * - Facebook: facebook.com/groups/<id-ou-slug>
 * Qualquer outro domínio (site de diretório, encurtador, wa.me pessoal)
 * é recusado — o link do grupo tem que ser o convite direto.
 */
export function isInviteUrl(raw: string): GroupPlatform | null {
  const url = normalizeInviteUrl(raw);
  if (!/^https:\/\//i.test(url)) return null;
  const platform = platformFromUrl(url);
  if (!platform) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const path = u.pathname.replace(/\/+$/, "");
  if (platform === "WhatsApp") return /^\/[A-Za-z0-9_-]{10,}$/.test(path) ? platform : null;
  if (platform === "Telegram") {
    return /^\/(\+|joinchat\/)[A-Za-z0-9_-]+$/.test(path) || /^\/[A-Za-z0-9_]{5,}$/.test(path) ? platform : null;
  }
  if (platform === "Facebook") return /^\/groups\/[^/]+/.test(path) ? platform : null;
  return null;
}

/**
 * Quente/frio SÓ com sinal real ou com a classificação do dono.
 * A busca na web não recebe tamanho nem atividade da fonte, então todo
 * resultado da web nasce "Sem classificação" — nunca inventar quente.
 */
export function hotColdLabel(h: HotCold): string {
  return HOT_COLD_LABELS[h] ?? "Sem classificação";
}

/** Estado pela cidade (lista fechada) — a tabela `saved_groups` não tem
 *  coluna de estado (contrato fixo), então o estado é derivado da cidade
 *  na leitura. Cidades fora da lista fechada ficam sem estado. */
export function stateForCity(city: string): string {
  for (const [uf, cities] of Object.entries(CITIES_BY_UF)) {
    if (cities.includes(city)) return uf;
  }
  return "";
}

/** Cidades da lista fechada do estado + cidades já salvas nele. */
export function citiesForState(state: string, saved: SavedGroup[]): string[] {
  const extra = saved.filter((g) => g.state === state).map((g) => g.city);
  const all = [...(CITIES_BY_UF[state] ?? []), ...extra];
  return Array.from(new Set(all)).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Bairros/locais já salvos (na cidade, ou em todas se nenhuma) + zonas. */
export function neighborhoodsFor(city: string, saved: SavedGroup[]): string[] {
  const fromSaved = saved
    .filter((g) => (!city || g.city === city) && g.neighborhood && g.neighborhood !== "Não informado")
    .map((g) => g.neighborhood);
  return Array.from(new Set([...fromSaved, ...LOCAL_OPTIONS])).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/* ---- Diretório local (fallback quando a tabela não existe) ---- */
export const LOCAL_GROUPS_KEY = "viper_saved_groups";
export function loadLocalGroups(): SavedGroup[] {
  return load<SavedGroup[]>(LOCAL_GROUPS_KEY, []);
}
export function saveLocalGroups(groups: SavedGroup[]): void {
  save(LOCAL_GROUPS_KEY, groups);
}
export const newLocalId = () => "g-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---- Acesso ao diretório: rota /api/groups/save, com fallback local ---- */
async function sessionToken(): Promise<string | null> {
  try {
    const sb = getSupabase();
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

type Row = {
  id: string;
  platform: string;
  name: string;
  niche: string;
  city: string;
  neighborhood: string;
  invite_url: string;
  hot_cold: string;
  notes: string;
  created_at?: string;
};
const fromRow = (r: Row, source: GroupSource): SavedGroup => ({
  id: r.id,
  platform: (r.platform === "Telegram" || r.platform === "Facebook" ? r.platform : "WhatsApp") as GroupPlatform,
  name: r.name ?? "",
  niche: r.niche ?? "",
  city: r.city ?? "",
  state: stateForCity(r.city ?? ""),
  neighborhood: r.neighborhood ?? "",
  inviteUrl: r.invite_url ?? "",
  hotCold: (r.hot_cold === "quente" || r.hot_cold === "frio" ? r.hot_cold : "") as HotCold,
  notes: r.notes ?? "",
  createdAt: r.created_at,
  source,
});

export async function fetchSavedGroups(): Promise<{ groups: SavedGroup[]; source: GroupSource; tableMissing: boolean }> {
  const token = await sessionToken();
  if (token) {
    let res: Response;
    try {
      res = await fetch("/api/groups/save", { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      throw new Error("Não consegui carregar o diretório. Verifique sua conexão e tente de novo.");
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data?.groups)) {
      return { groups: (data.groups as Row[]).map((r) => fromRow(r, "supabase")), source: "supabase", tableMissing: false };
    }
    if (data?.tableMissing) {
      return { groups: loadLocalGroups(), source: "local", tableMissing: true };
    }
    // Qualquer outra falha (401 sessão expirada, 500, …) NÃO cai para o
    // local: o erro do servidor sobe para a página mostrar.
    throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não consegui carregar o diretório.");
  }
  return { groups: loadLocalGroups(), source: "local", tableMissing: false };
}

export type SaveGroupInput = {
  platform: GroupPlatform;
  name: string;
  niche: string;
  city: string;
  state: string;
  neighborhood: string;
  inviteUrl: string;
  hotCold: HotCold;
  notes: string;
};

export async function saveGroup(input: SaveGroupInput): Promise<{ status: "created" | "exists" | "local"; group: SavedGroup }> {
  // Validação local idêntica à do servidor, ANTES de qualquer insert
  // local — um 401/400/500 do servidor nunca pode virar "salvo local".
  const norm = normalizeInviteUrl(input.inviteUrl);
  const detected = isInviteUrl(norm);
  if (!detected || detected !== input.platform) {
    throw new Error("O link tem que ser o convite direto do grupo (chat.whatsapp.com/…, t.me/… ou facebook.com/groups/…) e bater com a plataforma.");
  }
  if (!isValidGroupNiche(input.niche)) {
    throw new Error("Tema inválido. Escolha um tema da lista de grupos.");
  }
  const token = await sessionToken();
  if (token) {
    let res: Response;
    try {
      res = await fetch("/api/groups/save", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          platform: input.platform,
          name: input.name,
          niche: input.niche,
          city: input.city,
          state: input.state,
          neighborhood: input.neighborhood,
          invite_url: norm,
          hot_cold: input.hotCold,
          notes: input.notes,
        }),
      });
    } catch {
      throw new Error("Não consegui salvar o grupo. Verifique sua conexão e tente de novo.");
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.group) {
      return { status: data.status === "exists" ? "exists" : "created", group: fromRow(data.group as Row, "supabase") };
    }
    if (!data?.tableMissing) {
      throw new Error(typeof data?.error === "string" && data.error ? data.error : "Não foi possível salvar o grupo.");
    }
    // Só aqui o fallback local é legítimo: a tabela ainda não existe.
  }
  const all = loadLocalGroups();
  const dup = all.find((g) => normalizeInviteUrl(g.inviteUrl) === norm);
  if (dup) return { status: "exists", group: dup };
  const group: SavedGroup = { ...input, inviteUrl: norm, id: newLocalId(), createdAt: new Date().toISOString(), source: "local" };
  saveLocalGroups([group, ...all]);
  return { status: "local", group };
}

export async function updateSavedGroup(id: string, source: GroupSource, patch: { hotCold?: HotCold; notes?: string }): Promise<boolean> {
  if (source === "supabase") {
    const token = await sessionToken();
    if (!token) return false;
    try {
      const res = await fetch("/api/groups/save", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, hot_cold: patch.hotCold, notes: patch.notes }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
  const all = loadLocalGroups();
  const next = all.map((g) => (g.id === id ? { ...g, hotCold: patch.hotCold ?? g.hotCold, notes: patch.notes ?? g.notes } : g));
  saveLocalGroups(next);
  return true;
}

export async function deleteSavedGroup(id: string, source: GroupSource): Promise<boolean> {
  if (source === "supabase") {
    const token = await sessionToken();
    if (!token) return false;
    try {
      const res = await fetch(`/api/groups/save?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.ok;
    } catch {
      return false;
    }
  }
  saveLocalGroups(loadLocalGroups().filter((g) => g.id !== id));
  return true;
}

/* ---- Busca na web (rota /api/groups/search) ---- */
export type GroupSearchSource = { name: string; status: string; found: number };

export async function searchGroupsWeb(filters: {
  query?: string;
  niche: string;
  state: string;
  city: string;
  platform: string;
}): Promise<{ results: WebGroupResult[]; note?: string; error?: string; sources?: GroupSearchSource[] }> {
  const params = new URLSearchParams({
    q: (filters.query ?? "").trim(),
    niche: filters.niche,
    state: filters.state,
    city: filters.city,
    platform: filters.platform,
  });
  const token = await sessionToken();
  const res = await fetch(`/api/groups/search?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const sources = Array.isArray(data?.sources) ? (data.sources as GroupSearchSource[]) : undefined;
  if (!res.ok) {
    return { results: [], sources, error: typeof data?.error === "string" && data.error ? data.error : "Não consegui buscar grupos na web agora." };
  }
  return {
    results: Array.isArray(data?.results) ? (data.results as WebGroupResult[]) : [],
    note: typeof data?.note === "string" ? data.note : undefined,
    sources,
  };
}

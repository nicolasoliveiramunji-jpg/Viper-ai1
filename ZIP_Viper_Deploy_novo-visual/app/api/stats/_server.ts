// AURORA Analytics — contagem no servidor (visitas + cliques WhatsApp).
// PRIVACIDADE: nenhum dado pessoal é gravado. Sem IP, sem user-agent,
// sem cookie, sem identificador de visitante. O que vai para o banco é
// só o agregado diário (página × dia × contadores) via RPC
// increment_site_stat — ver ~/workspace/aurora-stats-migration.sql.
// IP/UA são usados SÓ em memória, hasheados com sal aleatório do
// processo, para deduplicar refresh em rajada e barrar bots óbvios;
// o hash nunca é persistido nem logado e morre com a instância.
// DEGRADAÇÃO: sem a tabela/RPC (migration não rodada) ou sem service
// role, a contagem vira no-op silencioso — site e redirect funcionam
// igual. Nunca lança: quem chama usa fire-and-forget.
import { createHash, randomBytes } from "crypto";
import { getServiceSupabase } from "../../../lib/supabase-server";
import { isSafeSitePath, type SiteStatKind } from "../../../lib/stats";

type Sb = NonNullable<ReturnType<typeof getServiceSupabase>>;

/** Janela de dedupe: mesmo visitante (hash em memória) + página + tipo. */
const DEDUPE_WINDOW_MS: Record<SiteStatKind, number> = { view: 60_000, whatsapp: 30_000 };
/** Tetos anti-abuso por página e globais (por minuto, em memória). */
const CAP_PER_PATH_PER_MIN: Record<SiteStatKind, number> = { view: 300, whatsapp: 120 };
const CAP_GLOBAL_PER_MIN = 5_000;
const OWNER_CACHE_TTL_MS = 10 * 60_000;
const MAX_MAP_ENTRIES = 10_000;

const PROCESS_SALT = randomBytes(16).toString("hex");
const dedupeSeen = new Map<string, number>();
const minuteHits = new Map<string, { minute: number; count: number }>();
const ownerCache = new Map<string, { userId: string | null; at: number }>();
let statsUnavailableUntil = 0;

function prune(map: Map<string, unknown>) {
  if (map.size <= MAX_MAP_ENTRIES) return;
  const drop = map.size - MAX_MAP_ENTRIES;
  let i = 0;
  map.forEach((_v, k) => { if (i < drop) { i++; map.delete(k); } });
}

function visitorHash(req: Request): string {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim()
    || req.headers.get("x-real-ip")?.trim() || "";
  const ua = req.headers.get("user-agent") ?? "";
  return createHash("sha256").update(`${PROCESS_SALT}|${ip}|${ua}`).digest("hex").slice(0, 24);
}

/** Bots/previews óbvios não contam como visita. "whatsapp" fica FORA
 *  de propósito: o navegador interno do WhatsApp é cliente de verdade
 *  abrindo o site (a prévia de link pode contar 1 visita ocasional —
 *  preferível a apagar visitas reais). */
const BOT_UA = /bot|crawler|spider|preview|facebookexternalhit|headless|lighthouse|pingdom|uptimerobot|curl|wget|python-requests/i;
export const isObviousBot = (req: Request): boolean => BOT_UA.test(req.headers.get("user-agent") ?? "");

/** true se pode contar (dedupe + tetos); registra a tentativa em memória. */
function allowCount(path: string, kind: SiteStatKind, req: Request): boolean {
  const now = Date.now();
  const dedupeKey = `${kind}:${path}:${visitorHash(req)}`;
  const last = dedupeSeen.get(dedupeKey);
  if (last && now - last < DEDUPE_WINDOW_MS[kind]) return false;
  const minute = Math.floor(now / 60_000);
  for (const [key, cap] of [[`${kind}:${path}`, CAP_PER_PATH_PER_MIN[kind]], ["global", CAP_GLOBAL_PER_MIN]] as [string, number][]) {
    const slot = minuteHits.get(key);
    if (slot && slot.minute === minute && slot.count >= cap) return false;
  }
  dedupeSeen.set(dedupeKey, now);
  for (const key of [`${kind}:${path}`, "global"]) {
    const slot = minuteHits.get(key);
    if (slot && slot.minute === minute) slot.count += 1;
    else minuteHits.set(key, { minute, count: 1 });
  }
  prune(dedupeSeen as Map<string, unknown>);
  prune(minuteHits as Map<string, unknown>);
  return true;
}

export function isStatsTableMissing(error: any): boolean {
  const msg = String(error?.message ?? "").toLowerCase();
  return error?.code === "42P01" || error?.code === "PGRST202" || error?.code === "PGRST205"
    || msg.includes("site_stats_daily") && (msg.includes("does not exist") || msg.includes("could not find"))
    || msg.includes("increment_site_stat") && (msg.includes("does not exist") || msg.includes("could not find"));
}

/** Dono da página publicada (sites.url ou menus.path), com cache em memória. */
async function resolveOwner(sb: Sb, path: string): Promise<string | null> {
  const cached = ownerCache.get(path);
  if (cached && Date.now() - cached.at < OWNER_CACHE_TTL_MS) return cached.userId;
  let userId: string | null = null;
  try {
    const { data: menu } = await sb.from("menus").select("user_id").eq("path", path).limit(1).maybeSingle();
    if ((menu as any)?.user_id) userId = String((menu as any).user_id);
  } catch { /* tabela menus pode não existir: segue para sites */ }
  if (!userId) {
    try {
      const { data: site } = await sb.from("sites").select("user_id")
        .like("url", `%/sites/${path}`).limit(1).maybeSingle();
      if ((site as any)?.user_id) userId = String((site as any).user_id);
    } catch { /* idem */ }
  }
  ownerCache.set(path, { userId, at: Date.now() });
  prune(ownerCache as Map<string, unknown>);
  return userId;
}

/**
 * Conta 1 visita/clique. Fire-and-forget: nunca lança, nunca bloqueia
 * quem chama além do trabalho em memória; a gravação roda solta.
 * Página sem dono conhecido (publicada sem registro) não é contada —
 * o dashboard é por usuário e não haveria a quem atribuir.
 */
export async function recordSiteStat(path: string, kind: SiteStatKind, req: Request): Promise<void> {
  try {
    if (!isSafeSitePath(path) || isObviousBot(req)) return;
    if (Date.now() < statsUnavailableUntil) return;
    if (!allowCount(path, kind, req)) return;
    const sb = getServiceSupabase();
    if (!sb) return;
    // Aguarda a gravação (quem chama limita a espera a ~800ms):
    // fire-and-forget solto era morto pelo serverless ao responder.
    await (async () => {
      const userId = await resolveOwner(sb, path);
      if (!userId) return;
      const { error } = await sb.rpc("increment_site_stat", {
        p_user_id: userId, p_path: path, p_kind: kind,
      });
      if (error) {
        if (isStatsTableMissing(error)) {
          // Migration ainda não rodada: pausa a contagem por 10 min
          // em vez de martelar o banco a cada visita. Silencioso.
          statsUnavailableUntil = Date.now() + 10 * 60_000;
        } else {
          console.error("[stats] increment falhou", { message: error.message });
        }
      }
    })().catch(() => { /* contagem nunca derruba site/redirect */ });
  } catch { /* idem */ }
}

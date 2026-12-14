// Verificação do site de um lead (item 27 do lote) — funções puras e testáveis.
// Ficam aqui (e não na rota) porque arquivos de rota do Next.js só podem
// exportar GET/POST/etc. — qualquer outro export quebra o build.
import dns from "node:dns";

export type WebsiteVerification = { whatsappButton: boolean; instagram: string | null };

const FETCH_TIMEOUT_MS = 10000;
const MAX_HTML_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

/** Caminhos do Instagram que NÃO são perfis (post, reel, stories...). */
const INSTAGRAM_RESERVED = new Set([
  "p", "reel", "reels", "stories", "explore", "direct", "accounts",
  "about", "legal", "tv", "igtv", "s", "share", "discover", "web",
  "developer", "press", "jobs", "help", "terms", "privacy",
  "login", "signup", "signin", "settings", "oauth", "embed", "challenge",
  "nametag", "directory", "features", "lite", "notifications", "emails",
]);

/**
 * Extrai os valores de href="…" e src="…" do HTML — só links de verdade
 * contam (texto solto como "sawa.me/" ou "wa.me/" sem número não conta).
 */
function extractLinkTargets(html: string): string[] {
  const out: string[] = [];
  const re = /(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

/**
 * HTML do site → o que foi ENCONTRADO de verdade. Função pura (testável):
 * - whatsappButton: true só se houver LINK wa.me/<dígitos> ou
 *   api.whatsapp.com/send?phone=<dígitos> (ou outro caminho com conteúdo
 *   em api.whatsapp.com/) num href/src.
 * - instagram: "@perfil" do primeiro link instagram.com/<perfil>
 *   válido, ou null se não houver nenhum.
 */
export function parseWebsiteVerification(html: string): WebsiteVerification {
  const targets = extractLinkTargets(html);
  const whatsappButton = targets.some((t) =>
    /wa\.me\/\d/i.test(t) ||
    /api\.whatsapp\.com\/send\?phone=\d/i.test(t) ||
    /api\.whatsapp\.com\/[A-Za-z0-9]/i.test(t),
  );
  let instagram: string | null = null;
  const re = /instagram\.com\/([A-Za-z0-9._]+)/gi;
  for (const t of targets) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(t)) !== null) {
      const handle = m[1].replace(/\.+$/, "");
      if (!handle || INSTAGRAM_RESERVED.has(handle.toLowerCase())) continue;
      instagram = `@${handle}`;
      break;
    }
    if (instagram) break;
  }
  return { whatsappButton, instagram };
}

/** true se o IP for privado, loopback, link-local ou reservado (nunca buscar). */
function isPrivateOrReservedIp(ip: string, family: number): boolean {
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) — valida a parte IPv4.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return isPrivateOrReservedIp(mapped[1], 4);
  if (family === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 10) return true; // 10/8
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12
    if (a === 192 && b === 168) return true; // 192.168/16
    if (a === 127) return true; // 127/8 loopback
    if (a === 169 && b === 254) return true; // 169.254/16 link-local
    if (a === 0 || a >= 224) return true; // 0/8, 224/4 multicast, 240/4 reservado
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true; // loopback / não especificado
  if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // fc00::/7 unique-local
  if (/^fe[89ab]/i.test(lower)) return true; // fe80::/10 link-local
  return false;
}

/** Baixa o HTML de um site (servidor). Lança erro em qualquer falha —
 * quem chama transforma em 502 e NÃO mexe no banco.
 * Proteções SSRF: só http/https; o hostname é resolvido e qualquer IP
 * privado/loopback/link-local/reservado é recusado; no máximo 3
 * redirecionamentos seguidos manualmente; o corpo é lido por streaming
 * e abortado acima de 2 MB (nunca baixa tudo para depois cortar); só
 * aceita text/html (ou content-type ausente). */
export async function fetchWebsiteHtml(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      throw new Error("URL do site inválida");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("URL do site inválida (só http/https)");
    }
    // Porta não-padrão bloqueada (auditoria 2026-12-14, M3): site de
    // empresa roda em 80/443; :2379/:8080 etc. é superfície interna.
    if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
      throw new Error("URL do site com porta não-padrão — verificação recusada");
    }
    if (parsed.username || parsed.password) {
      throw new Error("URL do site com credenciais embutidas — verificação recusada");
    }
    let addresses: dns.LookupAddress[];
    try {
      addresses = await dns.promises.lookup(parsed.hostname, { all: true });
    } catch {
      throw new Error("não consegui resolver o endereço do site");
    }
    if (addresses.length === 0) throw new Error("não consegui resolver o endereço do site");
    for (const a of addresses) {
      if (isPrivateOrReservedIp(a.address, a.family)) {
        throw new Error("URL do site aponta para um endereço interno — verificação recusada");
      }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(current, {
        cache: "no-store",
        signal: ctrl.signal,
        redirect: "manual",
        headers: {
          "User-Agent": "AuroraAI/1.0 (verificacao de site; contato: nicolasoliveiramunji@gmail.com)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new Error(`site respondeu HTTP ${res.status}`);
      if (hop === MAX_REDIRECTS) throw new Error("site redirecionou demais (máx. 3)");
      current = new URL(location, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`site respondeu HTTP ${res.status}`);
    const contentType = res.headers.get("content-type");
    if (contentType && !contentType.toLowerCase().includes("text/html")) {
      throw new Error("site não devolveu uma página HTML");
    }
    if (!res.body) throw new Error("site devolveu uma resposta vazia");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_HTML_BYTES) {
          try { await reader.cancel(); } catch { /* ignora */ }
          throw new Error("página do site maior que 2 MB");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks).toString("utf-8");
  }
  throw new Error("site redirecionou demais (máx. 3)");
}

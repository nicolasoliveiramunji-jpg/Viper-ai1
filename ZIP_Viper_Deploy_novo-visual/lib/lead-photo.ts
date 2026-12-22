// Foto REAL da empresa para os cards do Hunter/Online/Leads.
//
// Fontes públicas e lícitas, sem inventar e sem foto genérica como
// se fosse da empresa:
// 1. Open Graph (og:image) do site/página pública conhecida da
//    empresa (site próprio, Linktree, Facebook, diretório da fonte);
// 2. og:image do perfil público do Instagram (foto de perfil/logo);
// 3. Wikimedia Commons quando o OSM traz a tag (ver osm-search).
// Sem foto real = undefined e o card mostra o placeholder AURORA.
//
// Segurança: só http(s) público (bloqueia localhost/IP privado/
// metadados), redirect validado a cada salto, leitura limitada,
// timeout curto, imagem validada por content-type e cache em
// memória. Nunca busca em Google/Maps nem raspa página de busca.

export type LeadPhoto = { url: string; kind: "photo" | "profile"; via: string };

const CACHE = new Map<string, { photo: LeadPhoto | null; exp: number }>();
const CACHE_MAX = 500;

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (h === "metadata.google.internal") return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (h.includes(":")) return true; // IPv6 literal: fora
  return false;
}

function safeUrl(raw: string | undefined | null): URL | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.username || u.password) return null;
    if (isPrivateHost(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

const CRAWLER_UA = "facebookexternalhit/1.1 (+https://aurora-ai-app.vercel.app)";
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

async function fetchLimited(url: URL, timeoutMs: number, maxBytes: number, ua = CRAWLER_UA): Promise<{ res: Response; text: string } | null> {
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(current.toString(), {
        redirect: "manual",
        cache: "no-store",
        signal: ctrl.signal,
        headers: {
          // UA de crawler social: é para ele que os sites servem o
          // og:image pensado para compartilhamento público.
          "User-Agent": ua,
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc: string | null = res.headers.get("location");
        const next: URL | null = loc && current ? safeUrl(new URL(loc, current).toString()) : null;
        if (!next) return null;
        current = next;
        continue;
      }
      if (!res.ok || !res.body) return null;
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/html|application\/xhtml/i.test(type)) return null;
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (total < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) { chunks.push(value); total += value.length; }
        // og:image fica no <head>: achou, para de ler.
        const soFar = new TextDecoder().decode(chunks[chunks.length - 1]);
        if (soFar.includes("</head>")) break;
      }
      try { await reader.cancel(); } catch { /* ok */ }
      const buf = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, total - off)), off); off += c.length; }
      return { res, text: new TextDecoder("utf-8", { fatal: false }).decode(buf) };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** og:image / twitter:image / JSON-LD / image_src do HTML público,
 * em ordem de preferência (capa antes de ícone/logo). */
export function extractOgImages(html: string, base: URL): string[] {
  const out: string[] = [];
  const push = (rawRaw: string) => {
    const raw = decodeEntities(rawRaw).trim();
    if (!raw || raw.startsWith("data:")) return;
    try {
      const u = new URL(raw, base);
      if (!safeUrl(u.toString()) || isGenericImage(u)) return;
      const v = u.toString();
      if (!out.includes(v)) out.push(v);
    } catch { /* próxima */ }
  };
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::(?:url|secure_url))?|twitter:image(?::src)?)["'][^>]*>/gi,
    /<link[^>]+rel=["']image_src["'][^>]*>/gi,
  ];
  for (const re of patterns) {
    for (const tag of html.match(re) ?? []) {
      const m = /(?:content|href)=["']([^"']+)["']/i.exec(tag);
      if (m) push(m[1]);
    }
  }
  // JSON-LD de negócio local costuma trazer "image"/"logo" da empresa.
  for (const block of html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) ?? []) {
    for (const m of Array.from(block.matchAll(/"(?:image|logo)"\s*:\s*(?:"([^"]+)"|\[\s*"([^"]+)"|\{[^}]*"url"\s*:\s*"([^"]+)")/gi))) {
      push(m[1] ?? m[2] ?? m[3] ?? "");
    }
  }
  // Último recurso: apple-touch-icon grande é o logo da empresa.
  for (const tag of html.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/gi) ?? []) {
    const m = /href=["']([^"']+)["']/i.exec(tag);
    if (m) push(m[1]);
  }
  return out;
}

export function extractOgImage(html: string, base: URL): string | null {
  return extractOgImages(html, base)[0] ?? null;
}

/** Username/id público de uma página do Facebook a partir da URL
 * conhecida (perfil, /pages/Nome/id, /people/Nome/id, profile.php?id=).
 * Grupo/evento/post não é página da empresa: fora. */
export function facebookPageKey(raw: string | undefined | null): string | null {
  const u = safeUrl(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  if (!/(^|\.)(facebook\.com|fb\.com)$/.test(host)) return null;
  const parts = u.pathname.split("/").map((x) => decodeURIComponent(x)).filter(Boolean);
  const reserved = new Set(["groups", "events", "watch", "marketplace", "gaming", "login", "recover", "help", "settings", "photo", "photos", "videos", "posts", "reel", "reels", "story.php", "share", "sharer", "dialog", "plugins", "tr", "ads", "business"]);
  if (!parts.length) return null;
  if (parts[0] === "profile.php") {
    const id = u.searchParams.get("id") ?? "";
    return /^\d{5,20}$/.test(id) ? id : null;
  }
  if ((parts[0] === "pages" || parts[0] === "people") && parts.length >= 3 && /^\d{5,20}$/.test(parts[parts.length - 1])) {
    return parts[parts.length - 1];
  }
  const first = parts[0];
  if (reserved.has(first.toLowerCase())) return null;
  if (/^\d{5,20}$/.test(first)) return first;
  return /^[A-Za-z0-9.]{3,80}$/.test(first) ? first : null;
}

/** Imagem padrão da plataforma não é foto da empresa. */
function isGenericImage(u: URL): boolean {
  const s = u.toString().toLowerCase();
  return /linktree-default|default[-_]?(avatar|profile|og|image|photo)|placeholder|no[-_]?image|sem[-_]?foto|static\/images\/.*(logo|icon)|facebook\.com\/images\/|google\.com\/images\/|maps\.google|gstatic\.com\/.*(logo|icon)|static\.cdninstagram\.com\/rsrc|static\.xx\.fbcdn\.net\/rsrc|silhouette|profile_pic.*default|84628273_176159830277856|143086968_2856368904622192|t1\.30497-1/.test(s);
}

/** Confirma que a URL é imagem de verdade (content-type), sem baixar
 * tudo e validando CADA redirect contra SSRF (host público). */
async function validateImage(url: string, timeoutMs: number): Promise<boolean> {
  let current: URL | null = safeUrl(url);
  if (!current || isGenericImage(current)) return false;
  for (let hop = 0; hop <= 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let res: Response = await fetch(current.toString(), {
        method: "HEAD", redirect: "manual", cache: "no-store", signal: ctrl.signal,
        headers: { "User-Agent": BROWSER_UA },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc: string | null = res.headers.get("location");
        const next: URL | null = loc && current ? safeUrl(new URL(loc, current).toString()) : null;
        if (!next || isGenericImage(next)) return false;
        current = next;
        continue;
      }
      if (!res.ok || !/^image\/(jpeg|png|webp|gif|avif)/i.test(res.headers.get("content-type") ?? "")) {
        // Alguns CDNs recusam HEAD: GET parcial e cancela após cabeçalhos.
        res = await fetch(current.toString(), {
          redirect: "manual", cache: "no-store", signal: ctrl.signal,
          headers: { Range: "bytes=0-1023", "User-Agent": BROWSER_UA },
        });
        if (res.status >= 300 && res.status < 400) {
          const loc: string | null = res.headers.get("location");
          const next: URL | null = loc && current ? safeUrl(new URL(loc, current).toString()) : null;
          try { await res.body?.cancel(); } catch { /* ok */ }
          if (!next || isGenericImage(next)) return false;
          current = next;
          continue;
        }
        try { await res.body?.cancel(); } catch { /* ok */ }
      }
      if (!res.ok && res.status !== 206) return false;
      // Redirect do Graph cai na silhueta padrão quando a página não
      // tem foto: URL final genérica não é foto da empresa.
      if (isGenericImage(current)) return false;
      if (!/^image\/(jpeg|png|webp|gif|avif)/i.test(res.headers.get("content-type") ?? "")) return false;
      const len = Number(res.headers.get("content-length") ?? 0);
      if (len > 0 && len < 1024) return false; // pixel/ícone minúsculo
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
  return false;
}

async function ogPhoto(pageUrl: string, kind: LeadPhoto["kind"], via: string, timeoutMs: number): Promise<LeadPhoto | null> {
  const page = safeUrl(pageUrl);
  if (!page) return null;
  const key = page.toString();
  const hit = CACHE.get(key);
  if (hit && hit.exp > Date.now()) return hit.photo;
  let photo: LeadPhoto | null = null;
  const started = Date.now();
  const left = () => Math.max(0, timeoutMs - (Date.now() - started));
  // Facebook: foto de perfil pública direta pelo username/id da página.
  // É a MESMA foto que a página mostra publicamente, sem login; a URL
  // do Graph redireciona pra CDN atual (não expira como link assinado).
  const fbKey = facebookPageKey(key);
  if (fbKey && left() > 700) {
    const graph = `https://graph.facebook.com/${encodeURIComponent(fbKey)}/picture?type=large`;
    if (await validateImage(graph, Math.min(left(), 3500))) {
      photo = { url: graph, kind: "profile", via: "Foto do Facebook da empresa" };
    }
  }
  // og:image da página: UA de crawler primeiro (é pra ele que servem
  // o og), UA de navegador como reserva quando o crawler é barrado
  // ou recebe página sem og (Facebook/Instagram variam por UA/IP).
  for (const ua of [CRAWLER_UA, BROWSER_UA]) {
    if (photo || left() < 700) break;
    const got = await fetchLimited(page, left(), 400_000, ua);
    if (!got) continue;
    const base = safeUrl(got.res.url || key) ?? page;
    // Se o redirect caiu numa tela de login, o og é da plataforma.
    if (/\/(login|accounts\/login|checkpoint)/i.test(base.pathname)) continue;
    for (const img of extractOgImages(got.text, base).slice(0, 4)) {
      if (left() < 500) break;
      if (await validateImage(img, Math.min(left(), 3000))) {
        photo = { url: img, kind, via };
        break;
      }
    }
  }
  if (CACHE.size >= CACHE_MAX) CACHE.clear();
  // Negativo curto (15 min): página que falhou por prazo/rede não fica
  // 1h sem foto numa busca seguinte.
  CACHE.set(key, { photo, exp: Date.now() + (photo ? 6 * 3600_000 : 15 * 60_000) });
  return photo;
}

/**
 * Procura foto real nas páginas públicas já conhecidas da empresa.
 * Ordem: site/página da empresa (foto de capa) → Instagram público
 * (foto de perfil/logo) → página da fonte (diretório da empresa).
 */
export async function findLeadPhoto(
  lead: { website?: string; instagram?: string; sourceUrl?: string },
  timeoutMs = 4500,
  extraPages: { url: string; kind: LeadPhoto["kind"]; via: string }[] = [],
): Promise<LeadPhoto | null> {
  const candidates: { url: string; kind: LeadPhoto["kind"]; via: string }[] = [];
  const site = safeUrl(lead.website);
  if (site) {
    const host = site.hostname.toLowerCase();
    const social = host.includes("instagram.com") || host.includes("facebook.com") || host.includes("fb.com");
    candidates.push({ url: site.toString(), kind: social ? "profile" : "photo", via: social ? "Foto do perfil público" : "Foto do site da empresa" });
  }
  const handle = (lead.instagram ?? "").trim()
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "").split(/[/?#\s]/)[0];
  if (/^[A-Za-z0-9._]{2,30}$/.test(handle)) {
    candidates.push({ url: `https://www.instagram.com/${handle}/`, kind: "profile", via: "Foto do Instagram da empresa" });
  }
  const src = safeUrl(lead.sourceUrl);
  if (src) {
    const host = src.hostname.toLowerCase();
    const blocked = /openstreetmap\.org|google\.|bing\.com|duckduckgo\.com|foursquare\.com/.test(host);
    if (!blocked && !candidates.some((c) => c.url === src.toString())) {
      candidates.push({ url: src.toString(), kind: "photo", via: "Foto da página da empresa" });
    }
  }
  for (const extra of extraPages) {
    const u = safeUrl(extra.url);
    if (u && !candidates.some((c) => c.url === u.toString())) {
      candidates.push({ url: u.toString(), kind: extra.kind, via: extra.via });
    }
  }
  const started = Date.now();
  for (const c of candidates.slice(0, 6)) {
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining < 700) break;
    const photo = await ogPhoto(c.url, c.kind, c.via, remaining);
    if (photo) return photo;
  }
  return null;
}

/** Wikimedia Commons (tag OSM) → thumbnail público direto. */
export function commonsPhotoUrl(raw: string | undefined | null): string | undefined {
  const v = (raw ?? "").trim();
  if (!v) return undefined;
  const file = /^File:(.+)$/i.exec(v)?.[1] ?? (/^Category:/i.test(v) ? "" : "");
  if (!file) return undefined;
  if (/\.(svg|pdf|tif|tiff)$/i.test(file)) return undefined;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}?width=800`;
}

/** Baixa a foto real já encontrada para servir pela própria AURORA.
 * A CSP do app não libera img-src de qualquer domínio (segurança),
 * então foto externa direta era bloqueada e o card ficava sem foto.
 * Mesmas travas anti-SSRF: host público, redirect validado salto a
 * salto, só imagem, teto de tamanho e timeout curto. */
export async function fetchLeadPhotoImage(raw: string): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  let current: URL | null = safeUrl(raw);
  if (!current || isGenericImage(current)) return null;
  for (let hop = 0; hop <= 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      const res: Response = await fetch(current.toString(), {
        redirect: "manual", cache: "no-store", signal: ctrl.signal,
        headers: { "User-Agent": BROWSER_UA, Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc: string | null = res.headers.get("location");
        const next: URL | null = loc && current ? safeUrl(new URL(loc, current).toString()) : null;
        try { await res.body?.cancel(); } catch { /* ok */ }
        if (!next || isGenericImage(next)) return null;
        current = next;
        continue;
      }
      if (isGenericImage(current)) return null;
      let contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!res.ok || !res.body) return null;
      if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(contentType) &&
          !/^(application\/octet-stream|binary\/octet-stream|)$/.test(contentType)) return null;
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > 6_000_000) { try { await res.body.cancel(); } catch { /* ok */ } return null; }
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.length;
        if (total > 6_000_000) { try { await reader.cancel(); } catch { /* ok */ } return null; }
        chunks.push(value);
      }
      if (total < 1024) return null;
      if (!contentType.startsWith("image/")) {
        // CDN que serve foto como octet-stream: decide pelos bytes.
        const b = chunks[0];
        if (b[0] === 0xff && b[1] === 0xd8) contentType = "image/jpeg";
        else if (b[0] === 0x89 && b[1] === 0x50) contentType = "image/png";
        else if (b[0] === 0x47 && b[1] === 0x49) contentType = "image/gif";
        else if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) contentType = "image/webp";
        else return null;
      }
      const buf = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { buf.set(c, off); off += c.length; }
      return { body: buf.buffer as ArrayBuffer, contentType };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

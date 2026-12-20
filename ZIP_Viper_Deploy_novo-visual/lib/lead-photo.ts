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

async function fetchLimited(url: URL, timeoutMs: number, maxBytes: number): Promise<{ res: Response; text: string } | null> {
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
          "User-Agent": "facebookexternalhit/1.1 (+https://aurora-ai-app.vercel.app)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        const next = loc ? safeUrl(new URL(loc, current).toString()) : null;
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

/** og:image / twitter:image / image_src do HTML público. */
export function extractOgImage(html: string, base: URL): string | null {
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::url)?|twitter:image(?::src)?)["'][^>]*>/gi,
    /<link[^>]+rel=["']image_src["'][^>]*>/gi,
  ];
  for (const re of patterns) {
    for (const tag of html.match(re) ?? []) {
      const m = /(?:content|href)=["']([^"']+)["']/i.exec(tag);
      if (!m) continue;
      const raw = decodeEntities(m[1]).trim();
      if (!raw || raw.startsWith("data:")) continue;
      try {
        const u = new URL(raw, base);
        if (!safeUrl(u.toString())) continue;
        if (isGenericImage(u)) continue;
        return u.toString();
      } catch { /* próxima */ }
    }
  }
  return null;
}

/** Imagem padrão da plataforma não é foto da empresa. */
function isGenericImage(u: URL): boolean {
  const s = u.toString().toLowerCase();
  return /linktree-default|default[-_]?(avatar|profile|og|image|photo)|placeholder|no[-_]?image|sem[-_]?foto|static\/images\/.*(logo|icon)|facebook\.com\/images\/|google\.com\/images\/|maps\.google|gstatic\.com\/.*(logo|icon)/.test(s);
}

/** Confirma que a URL é imagem de verdade (content-type), sem baixar tudo. */
async function validateImage(url: string, timeoutMs: number): Promise<boolean> {
  const u = safeUrl(url);
  if (!u || isGenericImage(u)) return false;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let res = await fetch(u.toString(), { method: "HEAD", redirect: "follow", cache: "no-store", signal: ctrl.signal });
    if (!res.ok || !/^image\/(jpeg|png|webp|gif|avif)/i.test(res.headers.get("content-type") ?? "")) {
      // Alguns CDNs recusam HEAD: GET e cancela após os cabeçalhos.
      res = await fetch(u.toString(), {
        redirect: "follow", cache: "no-store", signal: ctrl.signal,
        headers: { Range: "bytes=0-1023" },
      });
      try { await res.body?.cancel(); } catch { /* ok */ }
    }
    if (!res.ok) return false;
    if (!/^image\/(jpeg|png|webp|gif|avif)/i.test(res.headers.get("content-type") ?? "")) return false;
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > 0 && len < 2048) return false; // pixel/ícone minúsculo
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function ogPhoto(pageUrl: string, kind: LeadPhoto["kind"], via: string, timeoutMs: number): Promise<LeadPhoto | null> {
  const page = safeUrl(pageUrl);
  if (!page) return null;
  const key = page.toString();
  const hit = CACHE.get(key);
  if (hit && hit.exp > Date.now()) return hit.photo;
  let photo: LeadPhoto | null = null;
  const got = await fetchLimited(page, timeoutMs, 300_000);
  if (got) {
    const img = extractOgImage(got.text, new URL(got.res.url || key));
    if (img && await validateImage(img, Math.min(timeoutMs, 3500))) {
      photo = { url: img, kind, via };
    }
  }
  if (CACHE.size >= CACHE_MAX) CACHE.clear();
  CACHE.set(key, { photo, exp: Date.now() + (photo ? 6 * 3600_000 : 3600_000) });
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
): Promise<LeadPhoto | null> {
  const candidates: { url: string; kind: LeadPhoto["kind"]; via: string }[] = [];
  const site = safeUrl(lead.website);
  if (site) {
    const host = site.hostname.toLowerCase();
    const social = host.includes("instagram.com") || host.includes("facebook.com") || host.includes("fb.com");
    candidates.push({ url: site.toString(), kind: social ? "profile" : "photo", via: social ? "Foto do perfil público" : "Foto do site da empresa" });
  }
  const handle = (lead.instagram ?? "").replace(/^@/, "").trim();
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
  for (const c of candidates) {
    const photo = await ogPhoto(c.url, c.kind, c.via, timeoutMs);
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

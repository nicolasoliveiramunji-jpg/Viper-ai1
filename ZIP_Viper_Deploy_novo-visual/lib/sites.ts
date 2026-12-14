// Publicação REAL de sites (Studio → Supabase Storage, bucket público `sites`).
// O bucket `sites` EXISTE — criado pelas migrações do lote (2026-12-10).
// A rota /api/sites/publish devolve erro amigável quando a publicação não
// está configurada (nunca um crash) e exige login (Bearer token) — sem
// token válido a publicação é recusada com 401.
// NUNCA afirmar que um site foi publicado só porque o HTML foi baixado:
// publicado = upload concluído + URL pública real devolvida pela rota.
// Este arquivo é puro (sem imports de servidor nem de navegador):
// pode ser importado pela rota de API e pelo componente do Studio.

export const SITES_BUCKET = "sites";

/** Erro amigável quando o bucket/tabela de publicação ainda não existe. */
export const SITES_NOT_CONFIGURED_MSG =
  'Publicação online ainda não configurada: o armazenamento público de sites (bucket "sites") ainda não existe no Supabase. Peça ao dono para configurá-lo — enquanto isso, baixe o arquivo HTML.';

export interface PublishSiteInput {
  leadId?: string | null;
  html: string;
  name: string;
}

/** Trechos proibidos no HTML gerado/publicado (phishing, miner, spam, redirecionamento). */
export const FORBIDDEN_HTML: [RegExp, string][] = [
  [/<\s*script/i, "scripts (<script>)"],
  [/<\s*iframe/i, "quadros embutidos (<iframe>)"],
  [/[\s/]on\w+\s*=/i, "manipuladores de evento (onclick, onload, …)"],
  [/javascript\s*:/i, "links javascript:"],
  // Variantes que o navegador ainda executa: tab/newline dentro do
  // esquema, vbscript:, data:text/html, formaction/xlink:href.
  [/j[\t\n\r ]*a[\t\n\r ]*v[\t\n\r ]*a[\t\n\r ]*s[\t\n\r ]*c[\t\n\r ]*r[\t\n\r ]*i[\t\n\r ]*p[\t\n\r ]*t[\t\n\r ]*:/i, "links javascript:"],
  [/vbscript\s*:/i, "links vbscript:"],
  [/data\s*:\s*text\/html/i, "páginas embutidas (data:text/html)"],
  [/\bformaction\s*=/i, "formaction"],
  [/xlink:href\s*=/i, "xlink:href"],
  [/<meta[^>]*http-equiv\s*=\s*["']?\s*refresh/i, "redirecionamento automático (meta refresh)"],
  [/<meta[^>]*content\s*=\s*["'][^"']*\burl\s*=/i, "redirecionamento automático (meta refresh)"],
  // Phishing no domínio confiável (auditoria 2026-12-14, M2): sem
  // <base> (reescreve links relativos), sem <object>/<embed>/<math>
  // (conteúdo embutido) e sem animação SMIL (<animate>/<set> pode
  // trocar href/atributos sem script). <svg> de ícone continua
  // liberado — os templates usam —, mas sem <a> dentro dele.
  [/<\s*base[\s>]/i, "tag <base>"],
  [/<\s*object[\s>]/i, "conteúdo embutido (<object>)"],
  [/<\s*embed[\s>]/i, "conteúdo embutido (<embed>)"],
  [/<\s*math[\s>]/i, "conteúdo embutido (<math>)"],
  [/<\s*(?:animate|set)[\s>]/i, "animação SMIL (<animate>/<set>)"],
  [/<\s*foreignObject[\s>]/i, "conteúdo embutido (<foreignObject>)"],
];

/**
 * Único <form> permitido no HTML publicado: o "Monte seu pedido" do
 * cardápio digital (lib/menu.ts) — GET para https://wa.me/<número>,
 * que só abre o WhatsApp com o texto do pedido. Qualquer outro form
 * (action externa, POST, sem action) é phishing em potencial: pede
 * senha/Pix no domínio aurora-ai-app.vercel.app. O CSP da rota
 * publicada espelha isto com form-action https://wa.me.
 */
const ALLOWED_FORM_RE =
  /<\s*form\b[^>]*\bmethod\s*=\s*["']?get["']?[^>]*\baction\s*=\s*["']https:\/\/wa\.me\/[0-9]{8,15}["'][^>]*>/gi;
const ANY_FORM_RE = /<\s*form[\s>]/i;

/**
 * Devolve o rótulo do primeiro trecho proibido encontrado no HTML, ou
 * null quando o HTML está limpo. Fonte única da verdade — usada pela
 * rota de publicação e pela geração com IA (mesmas regras nos dois lados).
 */
/** Decodifica entidades HTML (numéricas e as nomeadas perigosas):
 *  &#106;avascript:, java&Tab;script:, &lt;script&gt; etc. precisam
 *  ser vistos pelo filtro do mesmo jeito que o navegador os lê. */
function decodeHtmlEntities(s: string): string {
  const named: Record<string, string> = {
    colon: ":", tab: "\t", newline: "\n", sol: "/", bsol: "\\",
    lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", equals: "=",
    lpar: "(", rpar: ")", semi: ";",
  };
  let out = s;
  for (let pass = 0; pass < 2; pass++) {
    out = out
      .replace(/&#x([0-9a-fA-F]+);?/g, (_, h) => {
        const n = parseInt(h, 16);
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
      })
      .replace(/&#(\d+);?/g, (_, d) => {
        const n = parseInt(d, 10);
        return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
      })
      .replace(/&([a-zA-Z]+);/g, (m, name) => named[String(name).toLowerCase()] ?? m);
  }
  return out;
}

export function forbiddenHtmlReason(html: string): string | null {
  const decoded = decodeHtmlEntities(html);
  for (const [re, label] of FORBIDDEN_HTML) {
    if (re.test(html) || re.test(decoded)) return label;
  }
  // Form: remove os permitidos (pedido do cardápio → wa.me) e recusa
  // se sobrar qualquer outro <form>.
  if (ANY_FORM_RE.test(decoded.replace(ALLOWED_FORM_RE, ""))) {
    return "formulários (<form>) — só o pedido do cardápio para o WhatsApp é permitido";
  }
  // <a> dentro de <svg> vira link clicável disfarçado de ícone.
  const svgBlocks = decoded.match(/<\s*svg[\s\S]*?<\/\s*svg\s*>/gi) ?? [];
  if (svgBlocks.some((block) => /<\s*a[\s>]/i.test(block))) {
    return "links dentro de <svg>";
  }
  return null;
}

export interface PublishSiteResult {
  url: string;
  path: string;
  id?: string | null;
  /** false quando o upload deu certo mas a tabela `sites` ainda não existe. */
  recorded: boolean;
}

/** Slug seguro para o nome do arquivo publicado (truncado a ~80 caracteres). */
export function slugifySiteName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || "site";
}

/** true só para UUID (formato de id de lead do Supabase). Ids locais ("l-...") não vinculam. */
export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Chama POST /api/sites/publish. Resolve com a URL pública REAL do site
 * (URL DO APP, /sites/<path> — servida pelo app com Content-Type:
 * text/html; a URL crua do storage nunca renderiza como página) ou
 * lança Error com a mensagem amigável da rota (ex.: publicação não
 * configurada). Nunca resolve com URL inventada.
 * Envia o token da sessão (Authorization: Bearer) — a rota é autenticada
 * e recusa a publicação sem login (401) ou sem plano ativo (403).
 */
export async function publishSite(input: PublishSiteInput): Promise<PublishSiteResult> {
  let token: string | null = null;
  try {
    const { getSupabase } = await import("./supabase");
    const sb = getSupabase();
    if (sb) {
      const { data } = await sb.auth.getSession();
      token = data.session?.access_token ?? null;
    }
  } catch {
    /* sem sessão legível: a rota devolve 401 com mensagem amigável */
  }
  let res: Response;
  try {
    res = await fetch("/api/sites/publish", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error("Não consegui falar com o servidor agora. Verifique a conexão e tente de novo — ou baixe o arquivo HTML.");
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* corpo vazio */
  }
  if (!res.ok) {
    throw new Error(
      typeof data?.error === "string" && data.error
        ? data.error
        : "Não foi possível publicar o site agora. Tente de novo — ou baixe o arquivo HTML."
    );
  }
  if (!data?.url) {
    throw new Error("O servidor não devolveu o endereço do site publicado. Tente de novo — ou baixe o arquivo HTML.");
  }
  return {
    url: String(data.url),
    path: String(data.path ?? ""),
    id: data.id ?? null,
    recorded: data.recorded === true,
  };
}

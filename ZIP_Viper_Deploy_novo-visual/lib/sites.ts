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

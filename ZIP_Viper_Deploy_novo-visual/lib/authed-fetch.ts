// Cliente — fetch com o token da sessão Supabase (Authorization: Bearer).
// As rotas caras (Hunter, Grupos, YouTube, cidades/geo) exigem usuário
// aprovado no servidor (auditoria 2026-12-14, A2/F-04): o front manda o
// token da sessão atual. Sem sessão legível, a chamada sai sem token e o
// servidor responde 401 com mensagem amigável — nunca inventa sessão.
import { getSupabase } from "./supabase";

export async function authHeaders(
  extra?: Record<string, string>,
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  try {
    const sb = getSupabase();
    if (sb) {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    /* sem sessão legível: segue sem token, o servidor decide */
  }
  return headers;
}

export async function authedFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = await authHeaders(
    (init?.headers as Record<string, string> | undefined) ?? undefined,
  );
  return fetch(input, { ...init, headers });
}

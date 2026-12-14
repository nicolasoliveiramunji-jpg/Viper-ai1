import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase ÚNICO da AURORA AI (singleton — um só por carregamento).
 *
 * CORRIGIDO (2026-12-09) — a sessão NÃO persistia ("toda vez que eu saio
 * e entro na ia essa poha ta pedindo login dnv"): antes, `getSupabase()`
 * criava um `createClient()` NOVO a cada chamada — dezenas de clientes
 * GoTrue por carregamento de página (portão, menu, topo, Home, CRM...),
 * cada um com sua própria recuperação de sessão e seu próprio temporizador
 * de renovação do token, todos brigando pela MESMA chave no localStorage.
 * Com o token de acesso vencido (1 h, padrão do Supabase), todos
 * tentavam renovar com o mesmo refresh token ao mesmo tempo; a rotação
 * invalida o token antigo e as tentativas perdedoras podem apagar a
 * sessão guardada — na próxima abertura não havia sessão nenhuma e o app
 * pedia login de novo. Com UM cliente só, há uma única recuperação, uma
 * única renovação e um único aviso de login: a sessão sobrevive a fechar
 * e reabrir o app.
 *
 * Opções explícitas (não dependem do padrão da biblioteca):
 * - persistSession: a sessão fica no localStorage e sobrevive a fechar o app;
 * - autoRefreshToken: o token é renovado sozinho antes de vencer;
 * - detectSessionInUrl: o retorno do login com Google é lido da URL;
 * - flowType "pkce": o login com Google troca um código pela sessão, em
 *   vez de depender do token na âncora (#) da URL — mais robusto no
 *   celular/PWA, onde a âncora pode se perder na volta do Google.
 * A chave de armazenamento continua a padrão do Supabase, para as
 * sessões já guardadas continuarem valendo depois desta atualização.
 * Nada de senha ou token é guardado fora do mecanismo do Supabase.
 */
let client: SupabaseClient | null | undefined;
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("SEU-PROJETO")) {
    client = null;
    return null;
  }
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
    },
  });
  return client;
}

/**
 * Sessão guardada de conta APAGADA no Supabase (limpeza 2026-12-14):
 * getSession() lê só o localStorage e devolve o usuário fantasma;
 * getUser() valida no servidor. Sem esta checagem, o portão tentava
 * criar `profiles` para um auth.users inexistente (FK quebrava) e
 * caía em loop na tela de erro.
 * Retorna "invalid" só com prova do servidor (401/403/usuário
 * inexistente); erro de rede/timeout retorna "unknown" e NUNCA
 * destrói uma sessão boa (dono em rede ruim continua logado).
 */
export async function validateSessionUser(): Promise<"valid" | "invalid" | "unknown" | "none"> {
  const sb = getSupabase();
  if (!sb) return "none";
  try {
    const { data: sessionData } = await sb.auth.getSession();
    if (!sessionData.session) return "none";
    const { data, error } = await sb.auth.getUser();
    if (data?.user) return "valid";
    const status = (error as { status?: number } | null)?.status;
    const msg = (error?.message ?? "").toLowerCase();
    if (
      status === 401 || status === 403 ||
      msg.includes("user not found") || msg.includes("invalid jwt") ||
      msg.includes("session_not_found") || msg.includes("session not found") ||
      msg.includes("refresh token not found") || msg.includes("invalid refresh token")
    ) return "invalid";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Sair DE VERDADE: encerra no Supabase (escopo local — funciona até
 * para conta já apagada) e apaga qualquer resíduo de sessão do
 * armazenamento do navegador. Antes, o botão "SAIR DA CONTA" da
 * tela de erro só trocava de rota: a sessão continuava viva, o
 * portão re-decidia e voltava para a mesma tela (loop).
 */
export async function hardSignOut(): Promise<void> {
  const sb = getSupabase();
  try {
    await Promise.race([
      sb?.auth.signOut({ scope: "local" }) ?? Promise.resolve(),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
  } catch { /* limpa local mesmo assim */ }
  try {
    for (const store of [window.localStorage, window.sessionStorage]) {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && (k.startsWith("sb-") || k.includes("supabase.auth"))) keys.push(k);
      }
      keys.forEach((k) => store.removeItem(k));
    }
    window.sessionStorage.removeItem("viper-splash-seen");
  } catch { /* sem storage: segue */ }
}

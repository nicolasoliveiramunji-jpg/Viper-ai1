import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente Supabase ÚNICO da Viper AI (singleton — um só por carregamento).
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
export const isSupabaseConfigured = () => !!getSupabase();

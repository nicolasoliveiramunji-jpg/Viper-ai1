"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { withTimeout } from "./timeout";
/**
 * Carrega dados assíncronos com estados de carregamento e erro.
 *
 * CORRIGIDO (2026-12-09): antes, `fn()` era aguardada SEM PRAZO — se a
 * rede travasse (celular com 5G instável, Supabase lento, sessão
 * expirada), `loading` ficava `true` para sempre e a tela mostrava só
 * esqueletos cinzas, sem erro e sem saída. Agora há um timeout duro
 * (padrão 8 s): ao estourar, o erro é mostrado e o loading é limpo.
 *
 * `fallbackOnError`: quando informado, o erro NÃO esvazia a tela — o
 * conteúdo é exibido com os dados de reserva (ex.: zeros) e a página
 * mostra um aviso discreto com "Tentar de novo". A Home usa isso para
 * nunca ficar em esqueleto nem em tela de erro cheia.
 */
export function useLoad<T>(
  fn: () => Promise<T>,
  initial: T,
  opts?: { timeoutMs?: number; fallbackOnError?: T }
) {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  // Sequência: reloads sobrepostos — só o ÚLTIMO pode gravar estado
  // (resposta antiga chegando depois não sobrescreve a nova).
  const seq = useRef(0);
  const run = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true); setError(null);
    try {
      const r = await withTimeout(fn(), timeoutMs);
      if (alive.current && seq.current === my) setData(r);
    } catch (e) {
      if (!alive.current || seq.current !== my) return;
      if (opts?.fallbackOnError !== undefined) setData(opts.fallbackOnError);
      setError(e instanceof Error ? e.message : "Não foi possível carregar.");
    } finally {
      if (alive.current && seq.current === my) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { alive.current = true; void run(); return () => { alive.current = false; }; }, [run]);
  return { data, setData, loading, error, reload: run };
}

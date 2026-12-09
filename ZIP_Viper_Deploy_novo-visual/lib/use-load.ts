"use client";
import { useCallback, useEffect, useRef, useState } from "react";
/** Carrega dados assíncronos com estados de carregamento e erro. */
export function useLoad<T>(fn: () => Promise<T>, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const run = useCallback(async () => {
    setLoading(true); setError(null);
    try { const r = await fn(); if (alive.current) setData(r); }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "Não foi possível carregar."); }
    finally { if (alive.current) setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { alive.current = true; void run(); return () => { alive.current = false; }; }, [run]);
  return { data, setData, loading, error, reload: run };
}

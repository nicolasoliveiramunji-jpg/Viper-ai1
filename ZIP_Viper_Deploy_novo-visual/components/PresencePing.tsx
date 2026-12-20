"use client";
// Registro leve de acesso: avisa o servidor que a pessoa está usando a
// plataforma (POST /api/presence grava profiles.last_seen_at). É o que
// alimenta "acessaram hoje / ativos na última hora" no Painel do Dono.
// Espaçado de propósito: ao abrir e a cada 5 min com a aba visível,
// com trava no aparelho pra não repetir em navegação rápida.
// Best-effort total: qualquer falha é ignorada em silêncio.
import { useEffect } from "react";
import { authedFetch } from "../lib/authed-fetch";
import { getSupabase } from "../lib/supabase";

const KEY = "aurora-presence-ping-at";
const MIN_GAP_MS = 4 * 60 * 1000;
const INTERVAL_MS = 5 * 60 * 1000;

async function ping() {
  try {
    if (document.visibilityState !== "visible") return;
    const last = Number(window.localStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < MIN_GAP_MS) return;
    const sb = getSupabase();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    if (!data.session) return;
    window.localStorage.setItem(KEY, String(Date.now()));
    await authedFetch("/api/presence", { method: "POST" });
  } catch {
    /* presença nunca quebra a experiência */
  }
}

export default function PresencePing() {
  useEffect(() => {
    void ping();
    const timer = window.setInterval(() => void ping(), INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void ping(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return null;
}

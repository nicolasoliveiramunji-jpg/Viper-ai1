-- AURORA X1 — modos de tempo (livre / 24h / 7 dias).
-- Rodar no Supabase SQL Editor ANTES do deploy (o código tolera a
-- ausência: cria no modo livre e avisa, nunca finge prazo salvo).
alter table public.duels
  add column if not exists duration_minutes int
  check (duration_minutes is null or duration_minutes in (1440, 10080));

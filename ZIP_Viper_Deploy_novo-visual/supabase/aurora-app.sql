-- AURORA APP — banco seguro do app da empresa (cardápio + Pix dela).
-- Rode no Supabase: SQL Editor > New query > colar tudo > Run.
-- Pode rodar mais de uma vez (idempotente). Não apaga nada.
--
-- Como o banco fica seguro:
--  1. Tabela `aurora_apps` guarda cada app publicado (empresa,
--     cardápio e chave Pix DA EMPRESA) amarrado ao dono (user_id).
--  2. RLS ligado e NENHUM acesso para anon/authenticated: navegador
--     não lê, não grava e não lista app de ninguém direto no banco.
--  3. Só o servidor (service_role, chave secreta na Vercel) acessa,
--     sempre filtrando user_id = usuário da sessão (/api/app).
--  4. A chave Pix é identificador público de recebimento (aparece no
--     app publicado pro cliente pagar) — não é senha nem token. Mesmo
--     assim ela só sai do banco pela API do próprio dono.

create table if not exists public.aurora_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  url text not null,
  path text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists aurora_apps_user_updated_idx
  on public.aurora_apps (user_id, updated_at desc);
create unique index if not exists aurora_apps_path_unique
  on public.aurora_apps (path);

alter table public.aurora_apps enable row level security;

-- Sem políticas permissivas de propósito: com RLS ligado e nenhuma
-- policy, anon/authenticated não enxergam linha nenhuma. Revoga
-- também os privilégios de tabela pra fechar qualquer caminho.
revoke all on public.aurora_apps from anon, authenticated;
grant all on public.aurora_apps to service_role;

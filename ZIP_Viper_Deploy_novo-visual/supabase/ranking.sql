-- AURORA Ranking + Missões Diárias (2026-12-14)
-- Rodar no Supabase: SQL Editor > New query > colar TUDO > Run.
-- Idempotente, não apaga dado nenhum. Sem XP/nível: só missões feitas.
create table if not exists public.mission_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id text not null,
  day date not null,
  created_at timestamptz not null default now()
);
create index if not exists mission_events_user_day_idx on public.mission_events (user_id, day);
create table if not exists public.mission_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  mission_id text not null,
  count int not null default 0,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, day, mission_id)
);
create index if not exists mission_progress_user_idx on public.mission_progress (user_id);
alter table public.mission_events enable row level security;
alter table public.mission_progress enable row level security;
-- Sem policy p/ anon/authenticated: só o servidor (service_role) lê/escreve.
revoke all on public.mission_events from anon, authenticated;
revoke all on public.mission_progress from anon, authenticated;
grant all on public.mission_events to service_role;
grant all on public.mission_progress to service_role;
alter table public.mission_events add column if not exists value int not null default 1;
create table if not exists public.duels (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references auth.users(id) on delete cascade,
  challenged_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','active','declined','cancelled','finished')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  finished_at timestamptz,
  winner_id uuid references auth.users(id) on delete set null
);
create index if not exists duels_challenger_idx on public.duels (challenger_id, status);
create index if not exists duels_challenged_idx on public.duels (challenged_id, status);
alter table public.duels enable row level security;
revoke all on public.duels from anon, authenticated;
grant all on public.duels to service_role;

-- AURORA X1 anti-cheat: venda durante o X1 entra em verificação
-- antes de declarar vencedor. Rodar ANTES do deploy.
alter table public.duels drop constraint if exists duels_status_check;
alter table public.duels add constraint duels_status_check
  check (status in ('pending','active','verifying','declined','cancelled','finished'));

create table if not exists public.duel_claims (
  id uuid primary key default gen_random_uuid(),
  duel_id uuid not null references public.duels(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  opponent_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','contested','approved','rejected')),
  flags text[] not null default '{}',
  proof_note text,
  linked_lead_id uuid references public.leads(id) on delete set null,
  linked_site_id uuid references public.sites(id) on delete set null,
  contest_reason text,
  contested_by uuid references auth.users(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  review_note text,
  contest_deadline_at timestamptz not null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists duel_claims_duel_idx on public.duel_claims (duel_id, created_at desc);
create index if not exists duel_claims_review_idx on public.duel_claims (status, created_at);
-- Um claim vivo por duelo (rejeitado libera o duelo pra próxima venda).
create unique index if not exists duel_claims_one_live_idx
  on public.duel_claims (duel_id) where status in ('pending','contested','approved');
alter table public.duel_claims enable row level security;
revoke all on public.duel_claims from anon, authenticated;
grant all on public.duel_claims to service_role;

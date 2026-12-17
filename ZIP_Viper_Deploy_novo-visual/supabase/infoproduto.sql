-- AURORA Infoproduto (2026-12-17): projetos de ebook/curso/checklist.
-- Rodar no Supabase SQL Editor ANTES do deploy. Sem ela, a página
-- salva neste aparelho (localStorage) e avisa — nada quebra.
create table if not exists public.infoproducts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  type text not null default 'ebook',
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists infoproducts_user_idx on public.infoproducts(user_id, updated_at desc);
alter table public.infoproducts enable row level security;
drop policy if exists "infoproducts dono" on public.infoproducts;
create policy "infoproducts dono" on public.infoproducts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

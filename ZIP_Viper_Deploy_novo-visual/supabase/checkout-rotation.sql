-- Rotação persistente do checkout direto (Sunize → Kiwify → Cakto).
-- Rodar uma vez no Supabase SQL Editor. Sem isto, o servidor usa um
-- contador em memória por instância (ainda alterna, sem garantia
-- global entre instâncias).
create table if not exists public.checkout_rotation (
  id text primary key,
  counter bigint not null default 0
);
alter table public.checkout_rotation enable row level security;
-- Sem policies: só a service_role (servidor) acessa.

create or replace function public.next_checkout_rotation()
returns bigint
language sql
security definer
set search_path = public
as $$
  insert into public.checkout_rotation (id, counter)
  values ('direct', 1)
  on conflict (id) do update
    set counter = public.checkout_rotation.counter + 1
  returning counter - 1;
$$;
revoke all on function public.next_checkout_rotation() from public, anon, authenticated;

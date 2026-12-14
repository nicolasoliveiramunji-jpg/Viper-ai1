-- AURORA AI — fix loop de login (2026-12-14). Idempotente, não apaga dado.
-- 1) Perfil nasce sozinho no cadastro (trigger em auth.users):
--    conta nova sempre aparece pendente no Painel do Dono, mesmo se
--    o cliente falhar ao criar a linha.
create or replace function public.handle_new_user() returns trigger as $$
begin
  insert into public.profiles (id, name, role, status, plan)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    'user', 'pending', null
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) Backfill: usuário Auth existente sem perfil ganha linha pendente.
--    Quem já tem perfil (ex.: dono Nicolas) não é tocado.
insert into public.profiles (id, name, role, status, plan)
select u.id,
       coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
       'user', 'pending', null
from auth.users u
on conflict (id) do nothing;

-- 3) Policies explícitas do próprio perfil (insert com WITH CHECK —
--    a policy antiga FOR ALL sem WITH CHECK explícito é substituída).
alter table public.profiles enable row level security;
drop policy if exists "proprio perfil" on public.profiles;
drop policy if exists "proprio perfil leitura" on public.profiles;
drop policy if exists "proprio perfil criacao" on public.profiles;
drop policy if exists "proprio perfil edicao" on public.profiles;
create policy "proprio perfil leitura" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "proprio perfil criacao" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "proprio perfil edicao" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

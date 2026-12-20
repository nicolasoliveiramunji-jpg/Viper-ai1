-- AURORA AI — PRESENÇA / ÚLTIMO ACESSO (2026-12-19)
-- Rodar no Supabase: SQL Editor > New query > colar TUDO > Run.
-- IDEMPOTENTE: pode rodar de novo sem erro e sem apagar dado nenhum.
--
-- O que faz: cria profiles.last_seen_at, atualizado pelo servidor
-- (POST /api/presence, service_role) quando a pessoa está com o app
-- aberto e logado. É o que alimenta "acessaram hoje / ativos na
-- última hora / último acesso de cada pessoa" no Painel do Dono.
-- Sem rodar esta migration, o painel funciona igual usando último
-- login + última ação registrada — só não enxerga quem só abriu o app.

alter table public.profiles
  add column if not exists last_seen_at timestamptz;

create index if not exists profiles_last_seen_idx
  on public.profiles (last_seen_at desc nulls last);

-- Trava: usuário comum (JWT authenticated) NÃO altera o próprio
-- last_seen_at pela API pública — quem grava é só o servidor
-- (service_role) a partir do token validado. Trigger separado, não
-- mexe no protect_profile_role existente.
create or replace function public.protect_last_seen() returns trigger as $$
declare
  jwt_role text := coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '');
begin
  if jwt_role = 'authenticated' then
    if TG_OP = 'INSERT' then
      NEW.last_seen_at := NULL;
    else
      NEW.last_seen_at := OLD.last_seen_at;
    end if;
  end if;
  return NEW;
end;
$$ language plpgsql security definer;

drop trigger if exists protect_last_seen on public.profiles;
create trigger protect_last_seen before insert or update on public.profiles
  for each row execute function public.protect_last_seen();

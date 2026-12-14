-- AURORA AI — TESTE GRÁTIS (2026-12-14): 1 busca + 1 site com IA
-- Rodar no Supabase: SQL Editor > New query > colar TUDO > Run.
-- IDEMPOTENTE: pode rodar de novo sem erro e sem apagar dado nenhum.
-- Contadores por conta em profiles; só o servidor (service_role)
-- marca usado/devolve. O trigger protect_profile_role passa a
-- travar as colunas do teste para usuário autenticado: ninguém
-- reseta o próprio teste pela API pública nem nasce com crédito gasto.

alter table public.profiles
  add column if not exists trial_search_used boolean not null default false;
alter table public.profiles
  add column if not exists trial_site_used boolean not null default false;

create or replace function public.protect_profile_role() returns trigger as $$
declare
  jwt_role text := coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '');
begin
  if jwt_role = 'authenticated' then
    if TG_OP = 'INSERT' then
      NEW.role := 'user';
      NEW.status := 'pending';
      NEW.plan := NULL;
      NEW.plan_started_at := NULL;
      NEW.plan_expires_at := NULL;
      NEW.trial_search_used := false;
      NEW.trial_site_used := false;
    else
      NEW.role := OLD.role;
      NEW.status := OLD.status;
      NEW.plan := OLD.plan;
      NEW.plan_started_at := OLD.plan_started_at;
      NEW.plan_expires_at := OLD.plan_expires_at;
      NEW.trial_search_used := OLD.trial_search_used;
      NEW.trial_site_used := OLD.trial_site_used;
    end if;
  end if;
  return NEW;
end;
$$ language plpgsql security definer;

drop trigger if exists protect_profile_role on public.profiles;
create trigger protect_profile_role before insert or update on public.profiles
  for each row execute function public.protect_profile_role();

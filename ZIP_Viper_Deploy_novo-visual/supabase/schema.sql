-- Viper AI — rode no Supabase: SQL Editor > New query > colar > Run
-- Tabelas: profiles, leads, sales, goals, sites, searches, plan_offers
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text, role text default 'user', plan text,
  daily_goal numeric default 0, weekly_goal numeric default 0, monthly_goal numeric default 0,
  currency text default 'BRL', created_at timestamptz default now()
);
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null, niche text, city text, state text, phone text, whatsapp text,
  instagram text, website text, rating numeric, reviews int default 0, has_site boolean default false,
  score int default 0, stage text default 'Novo lead', created_at timestamptz default now()
);
create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  client_name text not null, amount_cents int not null, payment_method text,
  sale_date date default current_date, lead_id uuid references leads(id),
  created_at timestamptz default now()
);
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null, value_cents int not null, period text check (period in ('Dia','Semana','Mês')),
  deadline date, created_at timestamptz default now()
);
-- Tabela `sites`: UM contrato só, igual ao da rota POST /api/sites/publish
-- e ao da leitura em lib/data.ts (listSitesByLead): id, user_id, lead_id,
-- url, created_at. As colunas title/slug/published NÃO existem mais —
-- nada no código as lia (verificado por grep antes da remoção).
create table if not exists sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  url text not null,
  created_at timestamptz not null default now()
);
create table if not exists searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  niche text, city text, state text, results_count int default 0,
  created_at timestamptz default now()
);
create table if not exists plan_offers (
  id uuid primary key default gen_random_uuid(),
  plan text unique not null check (plan in ('mensal','trimestral','anual','vitalicio')),
  price_cents int, -- null = preço a definir pelo dono, nunca inventado
  active boolean default true
);
insert into plan_offers (plan, price_cents) values
  ('mensal', null), ('trimestral', null), ('anual', null), ('vitalicio', null)
  on conflict (plan) do nothing;
-- Preços definidos pelo dono em 2026-12-08 (nunca inventados):
-- Mensal R$ 97, Trimestral R$ 147, Anual R$ 997, Vitalício R$ 297 (único).
update plan_offers set price_cents = 9700 where plan = 'mensal';
update plan_offers set price_cents = 14700 where plan = 'trimestral';
update plan_offers set price_cents = 99700 where plan = 'anual';
update plan_offers set price_cents = 29700 where plan = 'vitalicio';
-- Evolução profissional (2026-12-08): status de aprovação do usuário,
-- datas do plano (calculadas no servidor) e histórico de auditoria.
-- status: 'pending' (aguardando aprovação do dono — padrão de todo
-- cadastro novo), 'active' (aprovado), 'blocked' (recusado/bloqueado).
-- plan_started_at / plan_expires_at: o vencimento é calculado no
-- servidor (Mensal +1 mês, Trimestral +3, Anual +12, Vitalício nunca
-- vence). O status do plano é sempre derivado dessas datas na leitura.
alter table profiles add column if not exists status text default 'pending' check (status in ('pending','active','blocked'));
alter table profiles add column if not exists plan_started_at timestamptz;
alter table profiles add column if not exists plan_expires_at timestamptz;
-- Conta nova nasce SEM plano: o default de profiles.plan é NULL, nunca
-- 'mensal' (auditoria 2026-12-10, item 6). O plano só é gravado pelo
-- servidor após pagamento confirmado (webhook / /api/plan/activate).
-- O CREATE TABLE acima já não tem default; este ALTER cobre bancos
-- criados com o SQL antigo, que ainda carregam default 'mensal'.
-- NÃO muda o valor gravado de ninguém: os donos continuam 'mensal'.
alter table profiles alter column plan set default null;
-- Coluna do site do lead (já existe no banco ao vivo; faltava no SQL
-- do repositório — auditoria 2026-12-10, menores).
alter table leads add column if not exists website text;
-- Contas que já eram donas continuam ativas (não ficam pendentes).
update profiles set status = 'active' where role = 'owner';
-- Histórico de auditoria das ações do Painel do Dono (aprovação, recusa,
-- bloqueio, desbloqueio, alteração de plano, conferência de expiração).
-- Só o service_role escreve/lê (rotas /api/admin/*); RLS ligado sem
-- política permissiva para usuários comuns.
create table if not exists admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);
alter table admin_audit_log enable row level security;
create index if not exists admin_audit_log_created_idx on admin_audit_log (created_at desc);
create index if not exists admin_audit_log_target_idx on admin_audit_log (target_user_id);
-- Pagamentos (Mercado Pago, Cakto e Sunize — fonte de verdade do webhook).
-- Só um status "approved" (pagamento único, Mercado Pago) / "paid"
-- (Cakto e Sunize, normalizado no webhook) ou "authorized" (assinatura,
-- Mercado Pago), conferido no gateway, conta como pago.
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  plan text not null check (plan in ('mensal','trimestral','anual','vitalicio','unknown')),
  kind text not null check (kind in ('subscription','one_time')),
  status text not null,
  mp_payment_id text,
  mp_preapproval_id text,
  mp_preference_id text,
  external_reference text,
  amount_cents int,
  payment_method text,
  payer_email text,
  raw jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  gateway text default 'mercadopago',
  cakto_order_id text,
  cakto_product_id text,
  sunize_transaction_id text,
  sunize_subscription_id text,
  sunize_product_id text
);
-- Colunas da Cakto para bancos criados antes desta versão:
alter table payments add column if not exists gateway text default 'mercadopago';
alter table payments add column if not exists cakto_order_id text;
alter table payments add column if not exists cakto_product_id text;
-- Colunas da Sunize para bancos criados antes desta versão:
alter table payments add column if not exists sunize_transaction_id text;
alter table payments add column if not exists sunize_subscription_id text;
alter table payments add column if not exists sunize_product_id text;
create index if not exists payments_external_reference_idx on payments (external_reference);
create index if not exists payments_mp_preapproval_idx on payments (mp_preapproval_id);
create index if not exists payments_cakto_order_idx on payments (cakto_order_id);
create index if not exists payments_sunize_transaction_idx on payments (sunize_transaction_id);
create index if not exists payments_sunize_subscription_idx on payments (sunize_subscription_id);
-- Seguranca basica: cada usuario so ve os proprios dados
alter table profiles enable row level security;
alter table payments enable row level security;
alter table leads enable row level security;
alter table sales enable row level security;
alter table goals enable row level security;
alter table sites enable row level security;
alter table searches enable row level security;
create policy "proprio perfil" on profiles for all using (auth.uid() = id);
create policy "proprios leads" on leads for all using (auth.uid() = user_id);
create policy "proprias vendas" on sales for all using (auth.uid() = user_id);
create policy "proprias metas" on goals for all using (auth.uid() = user_id);
create policy "proprios sites" on sites for all using (auth.uid() = user_id);
-- CORRIGIDO (auditoria 2026-12-14, C1): payments é SELECT-only p/
-- usuário. A policy antiga era FOR ALL — qualquer logado inseria um
-- pagamento falso (status='paid', plan='vitalicio') e ativava plano
-- grátis. Escrita só service_role (webhooks verificados). Banco ao
-- vivo: rodar ~/workspace/aurora-final-reform-migration.sql.
create policy "ler proprios pagamentos" on payments for select to authenticated using (auth.uid() = user_id);
create policy "proprias buscas" on searches for all using (auth.uid() = user_id);
-- Endurecimento (2026-12-08, ampliado 2026-12-10): a política "proprio perfil" deixa o usuário
-- ler/alterar a PRÓPRIA linha — inclusive a coluna `role`. Sem esta
-- trava, qualquer usuário logado poderia se promover a dono com uma
-- chamada direta à API (chave anon). O trigger abaixo impede isso:
-- quando a requisição vem com JWT de usuário comum (role
-- 'authenticated'), role e status NÃO podem ser alterados (na inserção
-- viram 'user'/'pending'; na atualização mantêm o valor anterior).
-- BLOQUEADOR corrigido (auditoria 2026-12-10, item 1): o mesmo vale
-- para `plan`, `plan_started_at` e `plan_expires_at` — antes, qualquer
-- usuário logado podia se dar Vitalício de graça com um update direto
-- (`sb.from("profiles").update({ plan: "vitalicio" })`). Na inserção,
-- conta nova nasce com plan NULL (sem plano); na atualização, os três
-- campos mantêm o valor anterior. Chamadas com service_role e o SQL
-- Editor direto (sem JWT) passam livres — é assim que o dono define
-- role='owner', aprova contas e o servidor grava planos após pagamento
-- confirmado (lib/admin-server.ts: activatePlanForPayer /
-- renewPlanForPayer, sempre com service_role).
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
    else
      NEW.role := OLD.role;
      NEW.status := OLD.status;
      NEW.plan := OLD.plan;
      NEW.plan_started_at := OLD.plan_started_at;
      NEW.plan_expires_at := OLD.plan_expires_at;
    end if;
  end if;
  return NEW;
end;
$$ language plpgsql security definer;
drop trigger if exists protect_profile_role on profiles;
create trigger protect_profile_role before insert or update on profiles
  for each row execute function public.protect_profile_role();
-- Lista de usuários do Painel do Dono (RPC SECURITY DEFINER).
-- Existia SÓ no banco ao vivo desde 2026-12-09 (auditoria 2026-12-10,
-- menores): se o banco fosse recriado a partir deste SQL, a lista do
-- dono quebrava. Assinatura idêntica à chamada em
-- lib/admin-server.ts (sb.rpc("admin_list_profiles"), sem argumentos):
-- devolve as mesmas colunas que a rota /api/admin/users espera
-- (id, name, role, status, plan, plan_started_at, plan_expires_at,
-- created_at). Roda como postgres (dono da função), sem depender do
-- caminho PostgREST/RLS da tabela. EXECUTE só para service_role:
-- a função é chamada SEMPRE com a chave de serviço (getServiceSupabase
-- em lib/admin-server.ts); usuário comum não pode invocá-la pela API
-- anon e listar os perfis de todo mundo.
create or replace function public.admin_list_profiles()
returns table (
  id uuid,
  name text,
  role text,
  status text,
  plan text,
  plan_started_at timestamptz,
  plan_expires_at timestamptz,
  created_at timestamptz
)
language plpgsql security definer stable as $$
begin
  return query
    select p.id, p.name, p.role, p.status, p.plan,
           p.plan_started_at, p.plan_expires_at, p.created_at
    from public.profiles p
    order by p.created_at desc nulls last, p.name asc nulls last;
end;
$$;
revoke all on function public.admin_list_profiles() from public;
grant execute on function public.admin_list_profiles() to service_role;

-- VIPER Shop (2026-12-11): vídeos de divulgação TikTok Shop.
-- Mesma migration de ~/workspace/viper-ai-shop-migration.sql.
create table if not exists public.shop_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_name text not null,
  price text not null,
  affiliate_link text not null,
  style text not null default 'venom',
  voice text not null default 'feminina',
  video_url text not null,
  video_path text,
  caption text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '14 days')
);
create index if not exists shop_videos_user_created_idx
  on public.shop_videos (user_id, created_at desc);
create index if not exists shop_videos_expires_idx
  on public.shop_videos (expires_at);
alter table public.shop_videos enable row level security;
drop policy if exists "proprios videos shop" on public.shop_videos;
create policy "proprios videos shop" on public.shop_videos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
insert into storage.buckets (id, name, public)
values ('shop-videos', 'shop-videos', true)
on conflict (id) do update set public = true;
drop policy if exists "shop videos leitura publica" on storage.objects;
create policy "shop videos leitura publica" on storage.objects
  for select using (bucket_id = 'shop-videos');

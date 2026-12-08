-- Viper AI — rode no Supabase: SQL Editor > New query > colar > Run
-- Tabelas: profiles, leads, sales, goals, sites, searches, plan_offers
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text, role text default 'user', plan text default 'mensal',
  daily_goal numeric default 0, weekly_goal numeric default 0, monthly_goal numeric default 0,
  currency text default 'BRL', created_at timestamptz default now()
);
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null, niche text, city text, state text, phone text, whatsapp text,
  instagram text, rating numeric, reviews int default 0, has_site boolean default false,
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
create table if not exists sites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  lead_id uuid references leads(id), title text, slug text, published boolean default false,
  created_at timestamptz default now()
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
-- Seguranca basica: cada usuario so ve os proprios dados
alter table profiles enable row level security;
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
create policy "proprias buscas" on searches for all using (auth.uid() = user_id);

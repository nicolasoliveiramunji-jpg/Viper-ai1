-- Mensagger (VIPER OUTREACH dentro da AURORA) — rode no Supabase SQL Editor.
-- Só contatos com opt-in recebem; opt-out bloqueia na hora.
create table if not exists public.mensagger_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  name text not null, phone text not null, niche text, city text,
  opt_in boolean not null default false, opt_in_at timestamptz,
  opt_out_at timestamptz, last_inbound_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id, phone)
);
create table if not exists public.mensagger_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null, segment text, message text not null,
  template_name text, interval_minutes int not null default 15 check (interval_minutes>=1),
  status text not null default 'ativa' check (status in ('ativa','pausada','cancelada','concluida')),
  created_at timestamptz not null default now()
);
create table if not exists public.mensagger_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_id uuid not null references public.mensagger_campaigns(id) on delete cascade,
  contact_id uuid not null references public.mensagger_contacts(id) on delete cascade,
  status text not null default 'aguardando_autorizacao'
    check (status in ('aguardando_autorizacao','aguardando_envio','enviada','respondida','falhou','cancelada')),
  scheduled_at timestamptz not null default now(), sent_at timestamptz,
  wa_message_id text, error text, attempts int not null default 0,
  created_at timestamptz not null default now(),
  unique(campaign_id, contact_id)
);
create table if not exists public.mensagger_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  contact_id uuid references public.mensagger_contacts(id) on delete set null,
  direction text not null check (direction in ('in','out')),
  body text, wa_message_id text, created_at timestamptz not null default now()
);
alter table public.mensagger_contacts enable row level security;
alter table public.mensagger_campaigns enable row level security;
alter table public.mensagger_queue enable row level security;
alter table public.mensagger_messages enable row level security;
do $$ begin
  create policy "mensagger_contacts_proprio" on public.mensagger_contacts for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "mensagger_campaigns_proprio" on public.mensagger_campaigns for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "mensagger_queue_proprio" on public.mensagger_queue for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
exception when duplicate_object then null; end $$;
do $$ begin
  create policy "mensagger_messages_proprio" on public.mensagger_messages for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
exception when duplicate_object then null; end $$;

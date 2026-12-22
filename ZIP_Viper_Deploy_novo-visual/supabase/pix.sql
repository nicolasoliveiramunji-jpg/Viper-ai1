-- AURORA APP — Pix seguro: endurecimento da tabela `payments`.
-- Rode no Supabase: SQL Editor > New query > colar tudo > Run.
-- Pode rodar mais de uma vez (idempotente). Não apaga pagamento nenhum.
--
-- Como o banco fica seguro:
--  1. RLS ligado em `payments`: usuário logado só LÊ as próprias linhas
--     (auth.uid() = user_id). Linha de outro usuário é invisível.
--  2. Nenhuma escrita pelo navegador: INSERT/UPDATE/DELETE revogados de
--     anon/authenticated. Só o servidor (service_role, chave secreta na
--     Vercel) grava pagamento — ninguém inventa um "Pix pago" pela tela.
--  3. Índice único por pagamento do Mercado Pago: o mesmo Pix não vira
--     duas linhas aprovadas (webhook + tela disputando não duplicam).

alter table public.payments enable row level security;

-- Remove políticas antigas permissivas conhecidas e recria só leitura própria.
drop policy if exists "ler proprios pagamentos" on public.payments;
drop policy if exists "proprios pagamentos" on public.payments;
drop policy if exists "payments_select_own" on public.payments;
create policy "ler proprios pagamentos" on public.payments
  for select to authenticated
  using (auth.uid() = user_id);

revoke insert, update, delete on public.payments from anon, authenticated;
grant select on public.payments to authenticated;

create index if not exists payments_mp_payment_idx
  on public.payments (mp_payment_id);
create index if not exists payments_user_created_idx
  on public.payments (user_id, created_at desc);

-- Único por (gateway, mp_payment_id). Se já existirem duplicados antigos,
-- avisa e segue sem travar o resto (o servidor continua idempotente pela
-- transição atômica pending -> approved).
do $$
begin
  create unique index if not exists payments_gateway_mp_payment_unique
    on public.payments (gateway, mp_payment_id)
    where mp_payment_id is not null;
exception when unique_violation then
  raise notice 'payments ja tem mp_payment_id duplicado: indice unico nao criado, nada foi apagado';
end $$;

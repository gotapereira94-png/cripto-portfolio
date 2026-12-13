-- =====================================================================
-- Portfólio Cripto — banco de dados (Supabase / PostgreSQL)
-- Rode este arquivo inteiro uma única vez no SQL Editor do Supabase.
--
-- Princípios:
--  * Cada usuário só enxerga e altera os próprios dados (RLS em todas as tabelas).
--  * Valores guardados em NUMERIC (precisão exata). O app lê como texto (::text)
--    para não perder casas decimais no JSON.
--  * O banco guarda as operações "brutas"; preço médio, lucros e taxas são
--    recalculados pelo motor financeiro do app a partir do histórico completo.
-- =====================================================================

create table public.assets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  symbol        text not null check (symbol ~ '^[A-Z0-9]{1,15}$'),
  name          text not null check (length(trim(name)) > 0),
  coingecko_id  text,                         -- id na CoinGecko para cotação automática (ex.: bitcoin)
  color         text,
  last_price    numeric(38,10) check (last_price >= 0),   -- última cotação obtida da API (R$)
  last_price_at timestamptz,
  manual_price  numeric(38,10) check (manual_price >= 0), -- cotação manual (usada se a API falhar)
  manual_price_at timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, symbol)
);

create table public.operations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  asset_id    uuid not null references public.assets(id) on delete restrict,
  type        text not null check (type in ('compra', 'venda', 'deposito', 'saque', 'transferencia')),
  occurred_at timestamptz not null,
  quantity    numeric(38,18) not null check (quantity >= 0),
  unit_price  numeric(38,10) check (unit_price >= 0),   -- cotação em R$ por unidade
  total       numeric(38,10) check (total >= 0),        -- valor total em R$ (compra/venda)
  cost_basis  numeric(38,10) check (cost_basis >= 0),   -- custo informado de um depósito
  exchange    text,                                     -- corretora
  from_wallet text,
  to_wallet   text,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index operations_user_date on public.operations (user_id, occurred_at);
create index operations_asset on public.operations (asset_id);

create table public.operation_fees (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  operation_id uuid not null references public.operations(id) on delete cascade,
  kind         text not null check (kind in ('compra', 'venda', 'saque', 'rede', 'outra')),
  currency     text not null check (currency in ('BRL', 'ATIVO')),
  amount       numeric(38,18) not null check (amount >= 0)
);
create index operation_fees_op on public.operation_fees (operation_id);

create table public.settings (
  user_id      uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  exit_fee_pct numeric(8,4) not null default 0 check (exit_fee_pct >= 0 and exit_fee_pct < 100),
  updated_at   timestamptz not null default now()
);

-- ---------- Segurança: cada um só vê o que é seu ----------
alter table public.assets          enable row level security;
alter table public.operations      enable row level security;
alter table public.operation_fees  enable row level security;
alter table public.settings        enable row level security;

create policy own_assets   on public.assets         for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_ops      on public.operations     for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_fees     on public.operation_fees for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_settings on public.settings       for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.assets, public.operations, public.operation_fees, public.settings to authenticated;
revoke all on public.assets, public.operations, public.operation_fees, public.settings from anon;

-- A operação precisa usar um ativo do próprio usuário
create or replace function public._check_operation_asset() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.assets a where a.id = new.asset_id and a.user_id = new.user_id) then
    raise exception 'Ativo inválido';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger operations_asset_check before insert or update on public.operations
  for each row execute function public._check_operation_asset();

-- ---------- Salvar operação + taxas numa única transação ----------
-- p_op: campos da operação (id vazio = nova). p_fees: [{kind, currency, amount}]
create or replace function public.save_operation(p_op jsonb, p_fees jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := nullif(p_op->>'id', '')::uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if v_id is null then
    insert into public.operations (asset_id, type, occurred_at, quantity, unit_price, total, cost_basis, exchange, from_wallet, to_wallet, note)
    values ((p_op->>'asset_id')::uuid, p_op->>'type', (p_op->>'occurred_at')::timestamptz,
            (p_op->>'quantity')::numeric, nullif(p_op->>'unit_price', '')::numeric, nullif(p_op->>'total', '')::numeric,
            nullif(p_op->>'cost_basis', '')::numeric, nullif(trim(p_op->>'exchange'), ''), nullif(trim(p_op->>'from_wallet'), ''),
            nullif(trim(p_op->>'to_wallet'), ''), nullif(trim(p_op->>'note'), ''))
    returning id into v_id;
  else
    update public.operations set
      asset_id = (p_op->>'asset_id')::uuid, type = p_op->>'type', occurred_at = (p_op->>'occurred_at')::timestamptz,
      quantity = (p_op->>'quantity')::numeric, unit_price = nullif(p_op->>'unit_price', '')::numeric,
      total = nullif(p_op->>'total', '')::numeric, cost_basis = nullif(p_op->>'cost_basis', '')::numeric,
      exchange = nullif(trim(p_op->>'exchange'), ''), from_wallet = nullif(trim(p_op->>'from_wallet'), ''),
      to_wallet = nullif(trim(p_op->>'to_wallet'), ''), note = nullif(trim(p_op->>'note'), '')
    where id = v_id;
    if not found then raise exception 'Operação não encontrada'; end if;
    delete from public.operation_fees where operation_id = v_id;
  end if;

  insert into public.operation_fees (operation_id, kind, currency, amount)
  select v_id, f->>'kind', f->>'currency', (f->>'amount')::numeric
  from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f
  where coalesce((f->>'amount')::numeric, 0) > 0;

  return v_id;
end $$;
grant execute on function public.save_operation(jsonb, jsonb) to authenticated;
revoke execute on function public.save_operation(jsonb, jsonb) from anon, public;

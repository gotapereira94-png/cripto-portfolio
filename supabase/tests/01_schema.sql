-- Testes do banco: isolamento entre usuários e gravação atômica de operação + taxas.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values ('11111111-1111-1111-1111-111111111111', 'eu@teste'), ('22222222-2222-2222-2222-222222222222', 'outro@teste');

set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
insert into assets (symbol, name, coingecko_id) values ('BTC', 'Bitcoin', 'bitcoin');
select set_config('t.btc', (select id::text from assets where symbol = 'BTC'), false);
select set_config('t.op', save_operation(
  jsonb_build_object('asset_id', current_setting('t.btc'), 'type', 'compra', 'occurred_at', '2026-01-01T10:00:00Z',
    'quantity', '0.004000000000000001', 'unit_price', '500000', 'total', '2000', 'exchange', ' Binance '),
  '[{"kind":"compra","currency":"BRL","amount":"10"},{"kind":"rede","currency":"ATIVO","amount":"0"}]'::jsonb)::text, false);
do $$ begin
  if (select quantity::text from operations) <> '0.004000000000000001' then raise exception 'precisão perdida'; end if;
  if (select count(*) from operation_fees) <> 1 then raise exception 'taxa zero não deveria ser gravada'; end if;
  if (select exchange from operations) <> 'Binance' then raise exception 'trim'; end if;
end $$;
-- edição substitui as taxas
select save_operation(jsonb_build_object('id', current_setting('t.op'), 'asset_id', current_setting('t.btc'), 'type', 'compra',
  'occurred_at', '2026-01-01T10:00:00Z', 'quantity', '0.004', 'total', '2000'),
  '[{"kind":"compra","currency":"ATIVO","amount":"0.00001"}]'::jsonb);
do $$ begin
  if (select count(*) from operation_fees where currency = 'ATIVO') <> 1 or (select count(*) from operation_fees) <> 1 then raise exception 'taxas não substituídas'; end if;
end $$;

-- outro usuário não vê nada e não consegue usar o ativo alheio
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  if (select count(*) from assets) + (select count(*) from operations) + (select count(*) from operation_fees) <> 0 then raise exception 'vazou dado de outro usuário'; end if;
  begin
    perform save_operation(jsonb_build_object('asset_id', current_setting('t.btc'), 'type', 'compra', 'occurred_at', '2026-01-02', 'quantity', '1', 'total', '1'), '[]');
    raise exception 'deveria bloquear ativo de outro usuário';
  exception when others then if sqlerrm not like '%Ativo inválido%' and sqlerrm not like '%row-level%' then raise; end if; end;
  begin
    update operations set total = 1; -- não afeta nada
    if (select count(*) from operations) <> 0 then raise exception 'x'; end if;
  end;
end $$;
-- anônimo não lê
reset role; set role anon;
do $$ begin
  begin perform 1 from assets; raise exception 'anon leu assets'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- excluir operação apaga as taxas
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
delete from operations;
do $$ begin if (select count(*) from operation_fees) <> 0 then raise exception 'taxas órfãs'; end if; end $$;
reset role;
\echo 'BANCO OK'

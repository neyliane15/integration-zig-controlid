-- 86_relogios_sem_comunicacao.sql — alerta de relógio de ponto parado (RHiD): ingestão do status e lista do painel.
begin;
set local app.agora = '2026-12-26 15:30:00-03';
select teste.como_dono();
insert into public.empresas (id, nome, fuso, virada_dia) values
  ('e8600000-0000-4000-8000-00000000000a', 'Relógio A', 'America/Sao_Paulo', '05:00'),
  ('e8600000-0000-4000-8000-00000000000b', 'Relógio B', 'America/Sao_Paulo', '05:00');
insert into auth.users (id, email, raw_user_meta_data) values
  ('e8600000-0000-4000-8000-000000000a02', 'rl.ger.a@teste.local', '{"nome":"Gerente A"}'),
  ('e8600000-0000-4000-8000-000000000a03', 'rl.lei.a@teste.local', '{"nome":"Leitura A"}'),
  ('e8600000-0000-4000-8000-000000000b01', 'rl.adm.b@teste.local', '{"nome":"Adm B"}');
update public.perfis set papel = 'gerente', empresa_id = 'e8600000-0000-4000-8000-00000000000a' where id = 'e8600000-0000-4000-8000-000000000a02';
update public.perfis set papel = 'leitura', empresa_id = 'e8600000-0000-4000-8000-00000000000a' where id = 'e8600000-0000-4000-8000-000000000a03';
update public.perfis set papel = 'administrador', empresa_id = 'e8600000-0000-4000-8000-00000000000b' where id = 'e8600000-0000-4000-8000-000000000b01';
insert into public.integracoes (id, empresa_id, tipo, nome) values
  ('e8600000-0000-4000-8000-000000000101', 'e8600000-0000-4000-8000-00000000000a', 'rhid', 'RHiD A'),
  ('e8600000-0000-4000-8000-000000000102', 'e8600000-0000-4000-8000-00000000000a', 'zig', 'Zig A');

select teste.como('rl.ger.a@teste.local');
select teste.ok('sem leitura do RHiD: nenhum alerta', public.relogios_sem_comunicacao() = '[]');

select teste.como_servico();
select teste.ok('serviço grava 3 relógios (item inválido fica de fora)',
  public.ingestao_rhid_equipamentos('e8600000-0000-4000-8000-000000000101', $$[
    {"id": 2, "nome": "REP MACAW", "status": "OK", "ultima_comunicacao": "2026-12-26T18:24:30.000Z"},
    {"id": 3, "nome": "REP TOKITO NOVO", "status": "ERRO", "ultima_comunicacao": "2026-12-14T13:15:04.000Z"},
    {"id": 1, "nome": "REP TOKITO", "status": "ERRO", "ultima_comunicacao": "2026-02-13T12:34:14.000Z"},
    {"id": "x", "nome": "inválido"}]$$) = 3);
select teste.erro('só integração RHiD', $$select public.ingestao_rhid_equipamentos('e8600000-0000-4000-8000-000000000102', '[]')$$, 'RHiD');
select teste.erro('lista inválida', $$select public.ingestao_rhid_equipamentos('e8600000-0000-4000-8000-000000000101', '{}')$$, 'inválida');

select teste.como('rl.ger.a@teste.local');
select teste.ok('alerta só do relógio parado há mais de 6 h e em uso nos últimos 60 dias',
  (select jsonb_agg(x ->> 'nome') from jsonb_array_elements(public.relogios_sem_comunicacao()) x) = '["REP TOKITO NOVO"]');
select teste.ok('com 12 dias de limite (288 h) não há alerta', public.relogios_sem_comunicacao(null, 300) = '[]');
select teste.ok('traz quando foi a última comunicação',
  (public.relogios_sem_comunicacao() -> 0 ->> 'ultima_comunicacao')::timestamptz = '2026-12-14 10:15:04-03');
select teste.como('rl.lei.a@teste.local');
select teste.ok('leitura também vê o alerta', jsonb_array_length(public.relogios_sem_comunicacao()) = 1);
select teste.como('rl.adm.b@teste.local');
select teste.ok('outra empresa não vê', public.relogios_sem_comunicacao() = '[]');
select teste.erro('outra empresa não pede a empresa A', $$select public.relogios_sem_comunicacao('e8600000-0000-4000-8000-00000000000a')$$, null, '42501');

-- leitura do RHiD antiga (integração parada): o alerta é da integração, não do relógio
select teste.como_dono();
set local app.agora = '2026-12-28 15:30:00-03';
select teste.como('rl.ger.a@teste.local');
select teste.ok('sem leitura do RHiD há mais de 1 dia: sem alerta de relógio', public.relogios_sem_comunicacao() = '[]');
-- gerente salvando a integração não apaga o status
select teste.como_dono();
set local app.agora = '2026-12-26 15:30:00-03';
select teste.como_dono();
update public.perfis set papel = 'administrador' where id = 'e8600000-0000-4000-8000-000000000a02';
select teste.como('rl.ger.a@teste.local');
update public.integracoes set nome = 'RHiD A2', cursor = '{}' where id = 'e8600000-0000-4000-8000-000000000101';
select teste.ok('salvar a integração pelo site não apaga o status dos relógios', jsonb_array_length(public.relogios_sem_comunicacao()) = 1);
rollback;

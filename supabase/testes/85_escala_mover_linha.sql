-- 85_escala_mover_linha.sql — mover a linha de uma pessoa na planilha da escala (mesmo setor e outro setor).
begin;
set local app.agora = '2026-11-13 12:00:00-03';
select teste.como_dono();
insert into public.empresas (id, nome, fuso, virada_dia) values
  ('e8400000-0000-4000-8000-00000000000a', 'Mover A', 'America/Sao_Paulo', '05:00'),
  ('e8400000-0000-4000-8000-00000000000b', 'Mover B', 'America/Sao_Paulo', '05:00');
insert into auth.users (id, email, raw_user_meta_data) values
  ('e8400000-0000-4000-8000-000000000a02', 'mv.ger.a@teste.local', '{"nome":"Gerente A"}'),
  ('e8400000-0000-4000-8000-000000000a03', 'mv.lei.a@teste.local', '{"nome":"Leitura A"}');
update public.perfis set papel = 'gerente', empresa_id = 'e8400000-0000-4000-8000-00000000000a' where id = 'e8400000-0000-4000-8000-000000000a02';
update public.perfis set papel = 'leitura', empresa_id = 'e8400000-0000-4000-8000-00000000000a' where id = 'e8400000-0000-4000-8000-000000000a03';
insert into public.escala_config (empresa_id, ancora) values ('e8400000-0000-4000-8000-00000000000a', '2026-11-02');
insert into public.escala_setores (id, empresa_id, nome, ordem) values
  ('e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-00000000000a', 'Salão', 1),
  ('e8400000-0000-4000-8000-000000000102', 'e8400000-0000-4000-8000-00000000000a', 'Bar', 2),
  ('e8400000-0000-4000-8000-000000000103', 'e8400000-0000-4000-8000-00000000000b', 'Outro', 1);
insert into public.funcionarios (id, empresa_id, nome, data_admissao)
select ('e8400000-0000-4000-8000-0000000003' || lpad(i::text, 2, '0'))::uuid, 'e8400000-0000-4000-8000-00000000000a', 'P' || i, '2026-01-01'
  from generate_series(1, 6) i;
-- Salão: P1..P4 no caminho 1 (folgas seg/ter, qua/qui, sex/sáb, dom/seg); Bar: P5, P6 no caminho 1
insert into public.escala_membros (empresa_id, setor_id, funcionario_id, folgas_base, caminho, posicao, ordem)
values ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000301', '{0,1}', 1, 1, 1),
       ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000302', '{2,3}', 1, 2, 2),
       ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000303', '{4,5}', 1, 3, 3),
       ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000304', '{6,0}', 1, 4, 4),
       ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000102', 'e8400000-0000-4000-8000-000000000305', '{0,1}', 1, 1, 1),
       ('e8400000-0000-4000-8000-00000000000a', 'e8400000-0000-4000-8000-000000000102', 'e8400000-0000-4000-8000-000000000306', '{2,3}', 1, 2, 2);
-- um ajuste à mão de P4 (fica com ela ao mudar de setor)
insert into public.escala_ajustes (membro_id, data, status, criado_por_nome)
select id, '2026-11-20', 'folga', 'Teste' from public.escala_membros where funcionario_id = 'e8400000-0000-4000-8000-000000000304';

create temp table antes on commit drop as
  select funcionario_id, data, status from public.escala_calcular('e8400000-0000-4000-8000-00000000000a', '2026-11-01', '2026-11-30');
grant all on antes to authenticated;
create or replace function pg_temp.linhas(p_setor uuid) returns text language sql as $$
  select string_agg(f.nome, ',' order by m.ordem, f.nome) from public.escala_membros m join public.funcionarios f on f.id = m.funcionario_id
   where m.setor_id = p_setor $$;

select teste.como('mv.ger.a@teste.local');
-- mesmo setor: P4 vai para antes de P2
select public.escala_mover_linha('e8400000-0000-4000-8000-000000000304', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000302');
select teste.ok('mesmo setor: a linha vai para antes da escolhida', pg_temp.linhas('e8400000-0000-4000-8000-000000000101') = 'P1,P4,P2,P3');
select teste.como_dono();
select teste.ok('mesmo setor: as folgas não mudam',
  not exists (select 1 from public.escala_calcular('e8400000-0000-4000-8000-00000000000a', '2026-11-01', '2026-11-30') c
                join antes a using (funcionario_id, data) where a.status <> c.status));
-- fim da lista
select teste.como('mv.ger.a@teste.local');
select public.escala_mover_linha('e8400000-0000-4000-8000-000000000301', 'e8400000-0000-4000-8000-000000000101', null);
select teste.ok('sem "antes de": vai para o fim do setor', pg_temp.linhas('e8400000-0000-4000-8000-000000000101') = 'P4,P2,P3,P1');
select public.escala_mover_linha('e8400000-0000-4000-8000-000000000301', 'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000301');
select teste.ok('antes de si mesma: nada muda', pg_temp.linhas('e8400000-0000-4000-8000-000000000101') = 'P4,P2,P3,P1');

-- outro setor: P4 vai para o Bar antes de P6
select public.escala_mover_linha('e8400000-0000-4000-8000-000000000304', 'e8400000-0000-4000-8000-000000000102', 'e8400000-0000-4000-8000-000000000306');
select teste.ok('outro setor: entra no Bar antes de P6', pg_temp.linhas('e8400000-0000-4000-8000-000000000102') = 'P5,P4,P6');
select teste.ok('outro setor: sai do Salão', pg_temp.linhas('e8400000-0000-4000-8000-000000000101') = 'P2,P3,P1');
select teste.ok('outro setor: entra no fim do caminho do Bar (posição 3)',
  (select caminho = 1 and posicao = 3 from public.escala_membros where funcionario_id = 'e8400000-0000-4000-8000-000000000304'));
select teste.como_dono();
select teste.ok('outro setor: o ajuste à mão dela continua',
  (select status = 'folga' from public.escala_calcular('e8400000-0000-4000-8000-00000000000a', '2026-11-20', '2026-11-20',
                                                       'e8400000-0000-4000-8000-000000000304')));
select teste.ok('outro setor: a escala do mês mostra a pessoa no Bar',
  (select bool_or(s ->> 'nome' = 'Bar' and s -> 'membros' @> '[{"nome":"P4"}]')
     from jsonb_array_elements(public.escala_mes('2026-11', 'e8400000-0000-4000-8000-00000000000a') -> 'setores') s));

-- erros
select teste.como('mv.ger.a@teste.local');
select teste.erro('linha de destino de outro setor', $$select public.escala_mover_linha('e8400000-0000-4000-8000-000000000301',
  'e8400000-0000-4000-8000-000000000101', 'e8400000-0000-4000-8000-000000000305')$$, 'não encontrada');
select teste.erro('setor de outra empresa', $$select public.escala_mover_linha('e8400000-0000-4000-8000-000000000301',
  'e8400000-0000-4000-8000-000000000103', null)$$, null, '42501');
select teste.como('mv.lei.a@teste.local');
select teste.erro('leitura não move', $$select public.escala_mover_linha('e8400000-0000-4000-8000-000000000301',
  'e8400000-0000-4000-8000-000000000101', null)$$, null, '42501');
rollback;

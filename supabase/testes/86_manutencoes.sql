-- 86_manutencoes.sql — manutenção: cadastro com validações, notas fiscais (valor + arquivo no Storage) somadas contra o
-- orçamento, lista ordenada, exclusão devolvendo os arquivos, permissões (leitura só lê) e isolamento entre empresas.
begin;
set local app.agora = '2026-12-17 12:00:00-03';
select teste.como_dono();
insert into public.empresas (id, nome, fuso, virada_dia) values
  ('e8600000-0000-4000-8000-00000000000a', 'Manutenção A', 'America/Sao_Paulo', '05:00'),
  ('e8600000-0000-4000-8000-00000000000b', 'Manutenção B', 'America/Sao_Paulo', '05:00');
insert into auth.users (id, email, raw_user_meta_data) values
  ('e8600000-0000-4000-8000-000000000a02', 'mn.ger.a@teste.local', '{"nome":"Gerente A"}'),
  ('e8600000-0000-4000-8000-000000000a03', 'mn.lei.a@teste.local', '{"nome":"Leitura A"}'),
  ('e8600000-0000-4000-8000-000000000b01', 'mn.adm.b@teste.local', '{"nome":"Adm B"}');
update public.perfis set papel = 'gerente', empresa_id = 'e8600000-0000-4000-8000-00000000000a' where id = 'e8600000-0000-4000-8000-000000000a02';
update public.perfis set papel = 'leitura', empresa_id = 'e8600000-0000-4000-8000-00000000000a' where id = 'e8600000-0000-4000-8000-000000000a03';
update public.perfis set papel = 'administrador', empresa_id = 'e8600000-0000-4000-8000-00000000000b' where id = 'e8600000-0000-4000-8000-000000000b01';

create temp table mx (nome text, id uuid);
grant select, insert on mx to authenticated;

select teste.como('mn.ger.a@teste.local');
select teste.erro('sem título', $$select public.manutencao_salvar('  ', 'Cozinha', 1000, 'alta', 'planejada', null, null)$$,
  'Informe qual é a manutenção', '22023');
select teste.erro('sem localização', $$select public.manutencao_salvar('Coifa', ' ', 1000, 'alta', 'planejada', null, null)$$,
  'Informe a localização', '22023');
select teste.erro('prioridade inválida', $$select public.manutencao_salvar('Coifa', 'Cozinha', 1000, 'x', 'planejada', null, null)$$,
  'Prioridade inválida', '22023');
select teste.erro('fim antes do início', $$select public.manutencao_salvar('Coifa', 'Cozinha', 1000, 'alta', 'planejada', '2026-12-10', '2026-12-01')$$,
  'A finalização não pode ser antes do início', '22023');
insert into mx select 'coifa', public.manutencao_salvar(' Limpeza da coifa ', ' Cozinha ', 150000, 'urgente', 'em_andamento',
  '2026-12-10', '2026-12-20', 'Troca de filtros');
insert into mx select 'deck', public.manutencao_salvar('Pintura do deck', 'Areia', 300000, 'baixa', 'planejada', null, null);
select teste.ok('salvar: título e localização sem espaços, quem criou guardado',
  (select (titulo, localizacao, criado_por_nome, prioridade) = ('Limpeza da coifa', 'Cozinha', 'Gerente A', 'urgente')
     from public.manutencoes where id = (select id from mx where nome = 'coifa')));

-- notas: valor sem arquivo e com arquivo no Storage
select teste.erro('nota sem valor', $$select public.manutencao_adicionar_nota((select id from mx where nome = 'coifa'), null)$$,
  'Informe o valor da nota', '22023');
insert into mx select 'n1', public.manutencao_adicionar_nota((select id from mx where nome = 'coifa'), 80000, 'Filtros', '2026-12-11');
create temp view mcam as select 'e8600000-0000-4000-8000-00000000000a/manutencoes/' || (select id from mx where nome = 'coifa') || '/' as p;
grant select on mcam to authenticated;
select teste.erro('arquivo fora da pasta da manutenção', $$select public.manutencao_adicionar_nota((select id from mx where nome = 'coifa'), 1, null, null,
  'e8600000-0000-4000-8000-00000000000a/outra/a.jpg')$$, 'Arquivo inválido', '22023');
select teste.erro('arquivo que não está no Storage', $$select public.manutencao_adicionar_nota((select id from mx where nome = 'coifa'), 1, null, null,
  (select p from mcam) || 'nao.pdf')$$, 'Arquivo não encontrado no armazenamento', 'P0002');
select teste.passa('gerente envia a nota ao bucket da própria empresa',
  $$insert into storage.objects (bucket_id, name) select 'funcionarios-documentos', p || 'nota.jpg' from mcam$$);
insert into mx select 'n2', public.manutencao_adicionar_nota((select id from mx where nome = 'coifa'), 95000, 'Mão de obra', '2026-12-12',
  (select p from mcam) || 'nota.jpg', 'Nota 123.jpg');
select teste.ok('lista: gasto = soma das notas (R$ 1.750 > orçamento R$ 1.500); em andamento/urgente primeiro',
  (select (x -> 0 ->> 'titulo', (x -> 0 ->> 'gasto_centavos')::bigint, jsonb_array_length(x -> 0 -> 'notas'), x -> 1 ->> 'titulo')
     from (select public.manutencoes_listar() as x) t) = ('Limpeza da coifa'::text, 175000::bigint, 2, 'Pintura do deck'::text));
-- materiais: preço médio = média das cotações; previsto = materiais + outros custos
select teste.erro('material sem quantidade', $$select public.manutencao_salvar_material((select id from mx where nome = 'coifa'), 'Filtro', 0, 'un')$$,
  'Quantidade inválida', '22023');
insert into mx select 'mat', public.manutencao_salvar_material((select id from mx where nome = 'coifa'), ' Filtro de inox ', 10, 'un',
  '[{"loja": "Leroy Merlin", "preco_centavos": 3000}, {"loja": "Telhanorte", "preco_centavos": 3500}, {"loja": "", "preco_centavos": 9}]');
select teste.ok('material: média das cotações válidas (32,50), total 325,00 e previsto = 1.500 + 325',
  (select (x -> 0 -> 'materiais' -> 0 ->> 'preco_medio_centavos', x -> 0 -> 'materiais' -> 0 ->> 'total_centavos',
           jsonb_array_length(x -> 0 -> 'materiais' -> 0 -> 'cotacoes'), x -> 0 ->> 'previsto_centavos')
     from (select public.manutencoes_listar() as x) t) = ('3250'::text, '32500'::text, 2, '182500'::text));
select public.manutencao_salvar_material((select id from mx where nome = 'coifa'), 'Filtro de inox', 2, 'un', '[]', 4000, (select id from mx where nome = 'mat'));
select teste.ok('sem cotação vale o preço informado', (select preco_medio_centavos = 4000 and quantidade = 2
  from public.manutencao_materiais where id = (select id from mx where nome = 'mat')));
select public.manutencao_remover_material((select id from mx where nome = 'mat'));
select teste.ok('material removido', not exists (select 1 from public.manutencao_materiais where id = (select id from mx where nome = 'mat')));
select teste.ok('remover nota devolve o caminho do arquivo',
  public.manutencao_remover_nota((select id from mx where nome = 'n2')) = (select p from mcam) || 'nota.jpg');

-- alterar
select public.manutencao_salvar('Limpeza da coifa', 'Cozinha', 150000, 'urgente', 'concluida', '2026-12-10', '2026-12-15', null,
  (select id from mx where nome = 'coifa'));
select teste.ok('alterar: situação e fim', (select (status, data_fim) = ('concluida', '2026-12-15'::date)
  from public.manutencoes where id = (select id from mx where nome = 'coifa')));

-- leitura só lê
select teste.como('mn.lei.a@teste.local');
select teste.ok('leitura vê a lista', jsonb_array_length(public.manutencoes_listar()) = 2);
select teste.erro('leitura não cria', $$select public.manutencao_salvar('X', 'Y', 0, 'baixa', 'planejada', null, null)$$, 'Sem permissão', '42501');

-- outra empresa
select teste.como('mn.adm.b@teste.local');
select teste.ok('outra empresa não vê', jsonb_array_length(public.manutencoes_listar()) = 0
  and teste.contar('select 1 from public.manutencoes') = 0);
select teste.erro('outra empresa não altera', $$select public.manutencao_salvar('X', 'Y', 0, 'baixa', 'planejada', null, null, null,
  (select id from mx where nome = 'deck'))$$, 'Sem permissão', '42501');
select teste.erro('outra empresa não lança nota', $$select public.manutencao_adicionar_nota((select id from mx where nome = 'deck'), 1)$$,
  'Sem permissão', '42501');

-- excluir
select teste.como('mn.ger.a@teste.local');
create temp table mexc on commit drop as select public.manutencao_excluir((select id from mx where nome = 'coifa')) as c;
select teste.ok('excluir: devolve os arquivos (nenhum) e apaga as notas',
  (select cardinality(c) from mexc) = 0
  and not exists (select 1 from public.manutencao_notas where manutencao_id = (select id from mx where nome = 'coifa')));
rollback;

-- 81_cadastro_automatico.sql — quem entra no relógio (RHiD) sem ficha vira funcionário: ponto, escala e comissão.
-- Primeira importação: Ana (tem ficha, liga pelo CPF), Velho (ex-funcionário, não bate ponto: fica de fora),
-- Bia (sem ficha, mas bate ponto: é cadastrada). Depois chega Caio (novo no relógio: é cadastrado).
begin;
set local app.agora = '2026-10-06 12:00:00-03';
select teste.como_dono();
alter table public.empresas alter column ponto_alarme_prazo_dias set default 31;
insert into public.empresas (id, nome, fuso, virada_dia) values
  ('e8100000-0000-4000-8000-00000000000a', 'Teste Cadastro Auto', 'America/Sao_Paulo', '05:00');
insert into public.funcionarios (id, empresa_id, nome, cargo, cpf, pontos_comissao) values
  ('e8100000-0000-4000-8000-000000000301', 'e8100000-0000-4000-8000-00000000000a', 'Ana Souza', 'Garçom', '52998224725', 10);
insert into public.escala_setores (id, empresa_id, nome, ordem) values
  ('e8100000-0000-4000-8000-000000000401', 'e8100000-0000-4000-8000-00000000000a', 'Salão', 0);
insert into public.escala_membros (empresa_id, setor_id, funcionario_id, folgas_base) values
  ('e8100000-0000-4000-8000-00000000000a', 'e8100000-0000-4000-8000-000000000401', 'e8100000-0000-4000-8000-000000000301', '{1,2}');
insert into public.comissao_fechamentos (id, empresa_id, titulo, percentual_retencao, data_inicio, data_fim, status) values
  ('e8100000-0000-4000-8000-000000000501', 'e8100000-0000-4000-8000-00000000000a', 'Out 1', 0, '2026-10-01', '2026-10-15', 'rascunho'),
  ('e8100000-0000-4000-8000-000000000502', 'e8100000-0000-4000-8000-00000000000a', 'Set 2', 0, '2026-09-16', '2026-09-30', 'rascunho');
insert into public.comissao_itens (empresa_id, fechamento_id, funcionario_id, funcionario_nome, cargo, pontos)
select 'e8100000-0000-4000-8000-00000000000a', f, 'e8100000-0000-4000-8000-000000000301', 'Ana Souza', 'Garçom', 10
  from unnest(array['e8100000-0000-4000-8000-000000000501', 'e8100000-0000-4000-8000-000000000502']::uuid[]) f;
insert into public.integracoes (id, empresa_id, tipo, nome)
values ('e8100000-0000-4000-8000-000000000101', 'e8100000-0000-4000-8000-00000000000a', 'rhid', 'RHiD');

select teste.como_servico();
-- primeira importação (feita "há 20 dias")
select public.ingestao_rhid_pessoas('e8100000-0000-4000-8000-000000000101', $$[
  {"id": 1, "cpf": 52998224725, "name": "ANA SOUZA"},
  {"id": 2, "cpf": 11144477735, "name": "VELHO EX FUNCIONARIO"},
  {"id": 3, "cpf": 15350946056, "name": "BIA COSTA", "registration": "77"}
]$$);
select teste.ok('primeira importação: ninguém é cadastrado (Bia e Velho ainda não bateram ponto)',
  teste.contar($$select 1 from public.funcionarios where empresa_id = 'e8100000-0000-4000-8000-00000000000a'$$) = 1);
update public.controlid_usuarios set criado_em = '2026-09-16 10:00:00-03'
 where integracao_id = 'e8100000-0000-4000-8000-000000000101';

select public.ingestao_rhid_batidas('e8100000-0000-4000-8000-000000000101', '55', $$[
  {"id_externo": "1", "nsr": 1, "instante": "2026-10-04T17:00:00-03:00", "cpf": "15350946056"},
  {"id_externo": "2", "nsr": 2, "instante": "2026-09-01T17:00:00-03:00", "cpf": "11144477735"}
]$$);

-- nova sincronização: Caio é novo no relógio; Bia bateu ponto; Velho só bateu há mais de 7 dias
create temp table r1 on commit drop as
select public.ingestao_rhid_pessoas('e8100000-0000-4000-8000-000000000101', $$[
  {"id": 1, "cpf": 52998224725, "name": "ANA SOUZA"},
  {"id": 2, "cpf": 11144477735, "name": "VELHO EX FUNCIONARIO"},
  {"id": 3, "cpf": 15350946056, "name": "BIA COSTA", "registration": "77"},
  {"id": 4, "cpf": 4567891230, "name": "CAIO NOVO"}
]$$) as r;
select teste.ok('sincronização conta 2 cadastrados automaticamente e 1 sem vínculo (Velho)',
  (select (r ->> 'cadastrados_automaticamente')::int = 2 and (r ->> 'sem_vinculo')::int = 1 from r1));
select teste.ok('Bia e Caio viraram funcionários (CPF, matrícula e nome do relógio), ativos e na comissão',
  (select count(*) = 2 and bool_and(f.ativo and f.participa_comissao)
          and bool_or(f.nome = 'BIA COSTA' and f.cpf = '15350946056' and f.matricula = '77')
          and bool_or(f.nome = 'CAIO NOVO' and f.cpf = '04567891230')
     from public.funcionarios f
    where f.empresa_id = 'e8100000-0000-4000-8000-00000000000a' and f.nome in ('BIA COSTA', 'CAIO NOVO')));
select teste.ok('Velho (primeira importação, sem ponto recente) não foi cadastrado',
  not exists (select 1 from public.funcionarios where nome = 'VELHO EX FUNCIONARIO'));
select teste.ok('vínculo automático com o relógio',
  (select count(*) = 2 from public.controlid_usuarios c join public.funcionarios f on f.id = c.funcionario_id
    where c.integracao_id = 'e8100000-0000-4000-8000-000000000101' and c.vinculo = 'automatico'
      and f.nome in ('BIA COSTA', 'CAIO NOVO')));
select teste.ok('ponto: a batida da Bia passou a ser dela',
  (select count(*) = 1 from public.ponto_batidas b join public.funcionarios f on f.id = b.funcionario_id
    where f.nome = 'BIA COSTA'));
select teste.ok('escala: os dois no setor "Novos" (criado depois do Salão), sem folga fixa',
  (select count(*) = 2 and bool_and(m.folgas_base = '{}' and s.ordem = 1)
     from public.escala_membros m join public.escala_setores s on s.id = m.setor_id
     join public.funcionarios f on f.id = m.funcionario_id
    where s.empresa_id = 'e8100000-0000-4000-8000-00000000000a' and s.nome = 'Novos'));
select teste.ok('comissão: entram no rascunho que pega hoje, não no da quinzena passada',
  (select count(*) = 2 from public.comissao_itens it join public.funcionarios f on f.id = it.funcionario_id
    where it.fechamento_id = 'e8100000-0000-4000-8000-000000000501' and f.nome in ('BIA COSTA', 'CAIO NOVO'))
  and not exists (select 1 from public.comissao_itens it join public.funcionarios f on f.id = it.funcionario_id
                   where it.fechamento_id = 'e8100000-0000-4000-8000-000000000502' and f.nome in ('BIA COSTA', 'CAIO NOVO')));

-- de novo: não duplica; gerente apagou o Caio → não volta; desvinculou à mão → não volta
create temp table r2 on commit drop as
select public.ingestao_rhid_pessoas('e8100000-0000-4000-8000-000000000101', $$[
  {"id": 1, "cpf": 52998224725, "name": "ANA SOUZA"},
  {"id": 2, "cpf": 11144477735, "name": "VELHO EX FUNCIONARIO"},
  {"id": 3, "cpf": 15350946056, "name": "BIA COSTA", "registration": "77"},
  {"id": 4, "cpf": 4567891230, "name": "CAIO NOVO"}
]$$) as r;
select teste.ok('repetir a sincronização não cadastra de novo',
  (select (r ->> 'cadastrados_automaticamente')::int = 0 from r2)
  and teste.contar($$select 1 from public.funcionarios where empresa_id = 'e8100000-0000-4000-8000-00000000000a'$$) = 3);
select teste.como_dono();
delete from public.funcionarios where nome = 'CAIO NOVO';
select teste.como_servico();
create temp table r3 on commit drop as
select public.ingestao_rhid_pessoas('e8100000-0000-4000-8000-000000000101', $$[
  {"id": 1, "cpf": 52998224725, "name": "ANA SOUZA"},
  {"id": 2, "cpf": 11144477735, "name": "VELHO EX FUNCIONARIO"},
  {"id": 3, "cpf": 15350946056, "name": "BIA COSTA", "registration": "77"},
  {"id": 4, "cpf": 4567891230, "name": "CAIO NOVO"}
]$$) as r;
select teste.ok('cadastro apagado pelo gerente não volta sozinho',
  (select (r ->> 'cadastrados_automaticamente')::int = 0 from r3)
  and not exists (select 1 from public.funcionarios where nome = 'CAIO NOVO'));
rollback;

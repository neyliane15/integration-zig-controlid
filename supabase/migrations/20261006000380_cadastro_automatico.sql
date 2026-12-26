-- =====================================================================================================
-- 20261006000380_cadastro_automatico.sql — quem entra no relógio (RHiD / Control iD) vira funcionário sozinho.
-- Depois do vínculo automático (matrícula/CPF/PIS), a pessoa do relógio que continua sem funcionário é cadastrada
-- quando é nova (chegou depois da primeira importação da integração) ou bateu ponto nos últimos 7 dias. Quem veio
-- na primeira importação e não bate ponto (ex-funcionários, testes) fica de fora; quem o gerente desvinculou à mão
-- (vínculo 'manual') ou cujo cadastro foi apagado (vínculo 'automatico' sem funcionário) também.
-- O novo funcionário entra:
--   · no ponto: as batidas dele passam a ser dele (gatilhos de CPF/PIS e de vínculo já existentes) e são apuradas;
--   · na escala: setor "Novos" (criado se faltar), sem folga fixa, para o gerente pôr no setor certo;
--   · na comissão: participa (padrão) e entra nos fechamentos em rascunho que pegam o dia de hoje.
-- Idempotente.
-- =====================================================================================================

create or replace function public.funcionarios_cadastrar_do_relogio(p_integracao uuid) returns int
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v       public.integracoes;
  r       record;
  v_func  uuid;
  v_setor uuid;
  v_hoje  date;
  v_n     int := 0;
  v_ini   timestamptz;
  fc      record;
begin
  select * into v from public.integracoes where id = p_integracao;
  if not found then return 0; end if;
  select min(c.criado_em) into v_ini from public.controlid_usuarios c where c.integracao_id = v.id;
  v_hoje := public.escala_hoje(v.empresa_id);

  for r in
    select c.*
      from public.controlid_usuarios c
     where c.integracao_id = v.id and c.funcionario_id is null and c.vinculo is null
       and not c.removido_no_equipamento
       and nullif(btrim(coalesce(c.nome, '')), '') is not null
       and (c.criado_em > v_ini + interval '1 day'
            or exists (select 1 from public.ponto_batidas b
                        where b.empresa_id = v.empresa_id and b.funcionario_id is null
                          and b.pessoa_externa in (c.user_id_externo, c.cpf, c.pis)
                          and b.data_trabalho >= v_hoje - 7))
       -- documento ou matrícula já usados por outro funcionário: não duplica (o gerente vincula na mão)
       and not exists (select 1 from public.funcionarios f
                        where f.empresa_id = v.empresa_id
                          and (f.cpf = c.cpf or f.pis = c.pis or f.matricula = c.registration))
     order by c.criado_em, c.user_id_externo
  loop
    insert into public.funcionarios (empresa_id, nome, cpf, pis, matricula, pontos_comissao)
    values (v.empresa_id, btrim(r.nome), r.cpf, r.pis, r.registration, 0)
    returning id into v_func;
    update public.controlid_usuarios set funcionario_id = v_func, vinculo = 'automatico' where id = r.id;
    v_n := v_n + 1;

    -- escala (só para quem já usa a escala)
    if exists (select 1 from public.escala_setores s where s.empresa_id = v.empresa_id) then
      select s.id into v_setor from public.escala_setores s
       where s.empresa_id = v.empresa_id and lower(btrim(s.nome)) = 'novos';
      if v_setor is null then
        insert into public.escala_setores (empresa_id, nome, ordem)
        values (v.empresa_id, 'Novos', coalesce((select max(s.ordem) + 1 from public.escala_setores s
                                                  where s.empresa_id = v.empresa_id), 0))
        returning id into v_setor;
      end if;
      insert into public.escala_membros (empresa_id, setor_id, funcionario_id, ordem)
      values (v.empresa_id, v_setor, v_func,
              coalesce((select max(m.ordem) + 1 from public.escala_membros m where m.setor_id = v_setor), 0))
      on conflict (funcionario_id) do nothing;
      perform public.escala_reapurar(v.empresa_id, array[v_func]);
    end if;

    -- comissão: fechamentos em rascunho que pegam hoje
    for fc in
      select f.id from public.comissao_fechamentos f
       where f.empresa_id = v.empresa_id and f.status = 'rascunho' and v_hoje between f.data_inicio and f.data_fim
    loop
      insert into public.comissao_itens (empresa_id, fechamento_id, funcionario_id, funcionario_nome, cargo, pontos)
      select v.empresa_id, fc.id, f.id, f.nome, f.cargo, 0
        from public.funcionarios f
       where f.id = v_func and f.participa_comissao
         and not exists (select 1 from public.comissao_itens it where it.fechamento_id = fc.id and it.funcionario_id = f.id);
      if found then perform public.comissao_calcular(fc.id); end if;
    end loop;
  end loop;
  return v_n;
end $$;
comment on function public.funcionarios_cadastrar_do_relogio(uuid) is
  '[interno] Cadastra como funcionário quem está no relógio sem vínculo (novo ou bateu ponto em 7 dias): ponto, escala e comissão.';

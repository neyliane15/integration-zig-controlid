-- =====================================================================================================
-- 20261006000400_escala_mover_linha.sql — mover a linha de uma pessoa para qualquer lugar da planilha da escala.
--   · no mesmo setor: só a ordem das linhas muda (as folgas não mudam);
--   · para outro setor: a pessoa entra no rodízio do setor novo (no fim do caminho de mesmo número, ou do primeiro
--     caminho do setor), e o rodízio dos dois setores é recalculado. Os ajustes dela (dias marcados à mão) ficam.
-- Idempotente.
-- =====================================================================================================

create or replace function public.escala_mover_linha(p_funcionario uuid, p_setor uuid, p_antes uuid default null)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m      public.escala_membros;
  s      public.escala_setores;
  v_cam  smallint;
  v_pos  smallint;
  v_ids  uuid[];
  v_func uuid[];
begin
  m := public.escala_membro_para_operar(p_funcionario);
  s := public.escala_setor_para_operar(p_setor);
  if s.empresa_id <> m.empresa_id then
    raise exception 'Setor de outra empresa' using errcode = '22023';
  end if;
  if p_antes = p_funcionario then return; end if;
  if p_antes is not null and not exists (select 1 from public.escala_membros x where x.setor_id = p_setor and x.funcionario_id = p_antes) then
    raise exception 'Linha de destino não encontrada no setor' using errcode = 'P0002';
  end if;

  if m.setor_id <> p_setor then
    v_cam := m.caminho;
    if v_cam is not null then
      if not exists (select 1 from public.escala_membros x where x.setor_id = p_setor and x.caminho = v_cam) then
        v_cam := coalesce((select min(x.caminho) from public.escala_membros x where x.setor_id = p_setor and x.caminho is not null), v_cam);
      end if;
      select coalesce(max(x.posicao), 0) + 1 into v_pos from public.escala_membros x where x.setor_id = p_setor and x.caminho = v_cam;
      if v_pos > 99 then raise exception 'Caminho cheio no setor de destino' using errcode = '22023'; end if;
    end if;
    v_func := public.escala_funcionarios_dos_setores(array[m.setor_id, p_setor]) || p_funcionario;
    update public.escala_membros set setor_id = p_setor, caminho = v_cam, posicao = v_pos, cobertura = false where id = m.id;
  end if;

  -- nova ordem do setor: as linhas como aparecem (ordem, nome), com a pessoa antes de p_antes (ou no fim)
  select array_agg(x.id order by x.o) into v_ids from (
    select q.id, row_number() over (order by q.ordem, f.nome collate "C", q.id) * 2 as o
      from public.escala_membros q join public.funcionarios f on f.id = q.funcionario_id
     where q.setor_id = p_setor and q.id <> m.id
    union all
    select m.id, coalesce((select r.o - 1 from (
             select q.funcionario_id, row_number() over (order by q.ordem, f.nome collate "C", q.id) * 2 as o
               from public.escala_membros q join public.funcionarios f on f.id = q.funcionario_id
              where q.setor_id = p_setor and q.id <> m.id) r where r.funcionario_id = p_antes), 1000000)
  ) x;
  update public.escala_membros q set ordem = u.i
    from unnest(v_ids) with ordinality as u(id, i)
   where q.id = u.id and q.ordem is distinct from u.i::int;

  if v_func is not null then
    perform public.escala_reapurar(m.empresa_id, v_func, (select c.ancora from public.escala_config c where c.empresa_id = m.empresa_id));
  end if;
end $$;
comment on function public.escala_mover_linha(uuid, uuid, uuid) is
  '[api] Move a linha da pessoa na escala: antes de outra pessoa (ou no fim) do setor; trocar de setor reapura o rodízio.';

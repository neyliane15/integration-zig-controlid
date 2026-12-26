-- =====================================================================================================
-- 20261006000410_relogios_sem_comunicacao.sql — alerta de relógio de ponto parado (RHiD).
-- A cada leitura do RHiD o N8N grava, no cursor da integração, o status e a última comunicação de cada relógio REP
-- (cursor.relogios). O painel avisa quando um relógio que estava em uso passa de N horas sem falar com o RHiD
-- (as marcações ficam guardadas no relógio e entram sozinhas quando ele volta). Idempotente.
-- =====================================================================================================

create or replace function public.ingestao_rhid_equipamentos(p_integracao uuid, p_equipamentos jsonb)
returns int language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare v_lista jsonb;
begin
  if p_equipamentos is null or jsonb_typeof(p_equipamentos) <> 'array' then
    raise exception 'Lista de equipamentos inválida' using errcode = '22023';
  end if;
  if not exists (select 1 from public.integracoes i where i.id = p_integracao and i.tipo = 'rhid') then
    raise exception 'Integração RHiD não encontrada' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', (e ->> 'id')::bigint,
           'nome', left(coalesce(nullif(btrim(e ->> 'nome'), ''), 'Relógio ' || (e ->> 'id')), 120),
           'status', left(nullif(btrim(e ->> 'status'), ''), 30),
           'ultima_comunicacao', case when (e ->> 'ultima_comunicacao') ~ '^\d{4}-\d{2}-\d{2}T'
                                      then ((e ->> 'ultima_comunicacao')::timestamptz) end)
           order by (e ->> 'id')::bigint), '[]'::jsonb)
    into v_lista
    from jsonb_array_elements(p_equipamentos) e
   where jsonb_typeof(e) = 'object' and (e ->> 'id') ~ '^\d{1,12}$';
  -- só o serviço grava o cursor (integracoes_antes_gravar)
  update public.integracoes i
     set cursor = coalesce(i.cursor, '{}'::jsonb) || jsonb_build_object('relogios', v_lista, 'relogios_em', public.agora())
   where i.id = p_integracao;
  return jsonb_array_length(v_lista);
end $$;
comment on function public.ingestao_rhid_equipamentos(uuid, jsonb) is
  '[servico] Grava o status e a última comunicação dos relógios REP do RHiD (alerta de relógio parado).';

create or replace function public.relogios_sem_comunicacao(p_empresa uuid default null, p_horas int default 6)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_empresa uuid; v_horas int := greatest(1, least(coalesce(p_horas, 6), 720));
begin
  v_empresa := public.ponto_resolver_empresa(p_empresa, 'ler');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'integracao_id', i.id, 'id', (r ->> 'id')::bigint, 'nome', r ->> 'nome', 'status', r ->> 'status',
             'ultima_comunicacao', (r ->> 'ultima_comunicacao')::timestamptz)
             order by (r ->> 'ultima_comunicacao')::timestamptz, r ->> 'nome')
      from public.integracoes i
      cross join lateral jsonb_array_elements(case when jsonb_typeof(i.cursor -> 'relogios') = 'array'
                                                   then i.cursor -> 'relogios' else '[]'::jsonb end) r
     where i.empresa_id = v_empresa and i.tipo = 'rhid' and i.ativa
       -- leitura recente do RHiD (senão o aviso é da integração, não do relógio)
       and (i.cursor ->> 'relogios_em')::timestamptz > public.agora() - interval '1 day'
       and r ->> 'ultima_comunicacao' is not null
       and (r ->> 'ultima_comunicacao')::timestamptz < public.agora() - make_interval(hours => v_horas)
       -- relógio desativado há muito tempo (troca de aparelho) não é alerta
       and (r ->> 'ultima_comunicacao')::timestamptz > public.agora() - interval '60 days'
  ), '[]'::jsonb);
end $$;
comment on function public.relogios_sem_comunicacao(uuid, int) is
  '[api] Relógios do RHiD em uso que estão há mais de N horas (padrão 6) sem se comunicar.';

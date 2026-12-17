-- =====================================================================================================
-- 20261006000370_manutencao_materiais.sql — materiais da manutenção: nome, quantidade, unidade e cotações de lojas de
-- material de construção (loja + preço unitário). O preço médio do material é a média das cotações (ou um preço
-- informado à mão quando não há cotação). Previsto da manutenção = soma dos materiais (quantidade × preço médio)
-- + orcamento_centavos (mão de obra e outros custos). Idempotente.
-- =====================================================================================================

create table if not exists public.manutencao_materiais (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas (id) on delete cascade,
  manutencao_id         uuid not null references public.manutencoes (id) on delete cascade,
  nome                  text not null check (btrim(nome) <> '' and length(nome) <= 120),
  quantidade            numeric(12,3) not null default 1 check (quantidade > 0 and quantidade <= 1000000),
  unidade               text not null default 'un' check (length(unidade) between 1 and 12),
  -- [{loja, preco_centavos, link?}] — preço unitário encontrado em cada loja
  cotacoes              jsonb not null default '[]' check (jsonb_typeof(cotacoes) = 'array'),
  preco_medio_centavos  bigint not null default 0 check (preco_medio_centavos between 0 and 100000000000),
  criado_em             timestamptz not null default now(),
  atualizado_em         timestamptz not null default now()
);
create index if not exists manutencao_materiais_empresa_idx on public.manutencao_materiais (empresa_id);
create index if not exists manutencao_materiais_manutencao_idx on public.manutencao_materiais (manutencao_id);
comment on table public.manutencao_materiais is
  '[api:leitura] Materiais da manutenção com cotações por loja; preço médio = média das cotações.';
alter table public.manutencao_materiais enable row level security;
drop policy if exists manutencao_materiais_ler on public.manutencao_materiais;
create policy manutencao_materiais_ler on public.manutencao_materiais for select to authenticated
  using ((select public.eh_master()) or empresa_id = (select public.empresa_leitura()));
drop trigger if exists tocar_atualizado_em on public.manutencao_materiais;
create trigger tocar_atualizado_em before update on public.manutencao_materiais
  for each row execute function public.tocar_atualizado_em();

-- p_cotacoes: [{loja, preco_centavos, link?}] (até 10; preço > 0); sem cotação vale p_preco_centavos
create or replace function public.manutencao_salvar_material(p_manutencao uuid, p_nome text, p_quantidade numeric,
                                                             p_unidade text, p_cotacoes jsonb default '[]',
                                                             p_preco_centavos bigint default null, p_material uuid default null)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m public.manutencoes; v_cot jsonb; v_medio bigint; v_id uuid;
begin
  m := public.manutencao_para_operar(p_manutencao);
  if nullif(btrim(coalesce(p_nome, '')), '') is null then raise exception 'Informe o material' using errcode = '22023'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Quantidade inválida' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p_cotacoes), 'array') <> 'array' then raise exception 'Cotações inválidas' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('loja', left(btrim(x ->> 'loja'), 60),
                                               'preco_centavos', (x ->> 'preco_centavos')::bigint,
                                               'link', nullif(left(btrim(coalesce(x ->> 'link', '')), 500), ''))
                            order by o), '[]')
    into v_cot
    from jsonb_array_elements(coalesce(p_cotacoes, '[]')) with ordinality t(x, o)
   where nullif(btrim(coalesce(x ->> 'loja', '')), '') is not null and (x ->> 'preco_centavos')::bigint > 0;
  if jsonb_array_length(v_cot) > 10 then raise exception 'No máximo 10 cotações por material' using errcode = '22023'; end if;
  v_medio := case when jsonb_array_length(v_cot) > 0
                  then (select round(avg((c ->> 'preco_centavos')::bigint))::bigint from jsonb_array_elements(v_cot) c)
                  else greatest(coalesce(p_preco_centavos, 0), 0) end;
  if p_material is null then
    insert into public.manutencao_materiais (empresa_id, manutencao_id, nome, quantidade, unidade, cotacoes, preco_medio_centavos)
    values (m.empresa_id, m.id, btrim(p_nome), p_quantidade, coalesce(nullif(btrim(p_unidade), ''), 'un'), v_cot, v_medio)
    returning id into v_id;
  else
    update public.manutencao_materiais
       set nome = btrim(p_nome), quantidade = p_quantidade, unidade = coalesce(nullif(btrim(p_unidade), ''), 'un'),
           cotacoes = v_cot, preco_medio_centavos = v_medio
     where id = p_material and manutencao_id = m.id
    returning id into v_id;
    if v_id is null then raise exception 'Material não encontrado' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;
comment on function public.manutencao_salvar_material(uuid, text, numeric, text, jsonb, bigint, uuid) is
  '[api] Cria/altera material da manutenção; preço médio = média das cotações (G A M).';

create or replace function public.manutencao_remover_material(p_material uuid)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare x public.manutencao_materiais;
begin
  select * into x from public.manutencao_materiais where id = p_material;
  if not found then raise exception 'Material não encontrado' using errcode = 'P0002'; end if;
  perform public.manutencao_para_operar(x.manutencao_id);
  delete from public.manutencao_materiais where id = x.id;
end $$;
comment on function public.manutencao_remover_material(uuid) is '[api] Remove um material da manutenção (G A M).';

-- v2: materiais, previsto (materiais + outros custos) e a região de pesquisa de preço (cidade/UF da empresa)
create or replace function public.manutencoes_listar(p_empresa uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_empresa uuid;
begin
  v_empresa := public.ponto_resolver_empresa(p_empresa, 'ler');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'titulo', m.titulo, 'descricao', m.descricao, 'localizacao', m.localizacao,
             'orcamento_centavos', m.orcamento_centavos, 'prioridade', m.prioridade, 'status', m.status,
             'data_inicio', m.data_inicio, 'data_fim', m.data_fim, 'criado_por_nome', m.criado_por_nome,
             'criado_em', m.criado_em, 'atualizado_em', m.atualizado_em,
             'materiais_centavos', mat.total,
             'previsto_centavos', mat.total + m.orcamento_centavos,
             'gasto_centavos', coalesce((select sum(n.valor_centavos) from public.manutencao_notas n where n.manutencao_id = m.id), 0),
             'materiais', mat.lista,
             'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'valor_centavos', n.valor_centavos,
                                                                    'descricao', n.descricao, 'data', n.data, 'caminho', n.caminho,
                                                                    'nome_arquivo', n.nome_arquivo, 'criado_em', n.criado_em)
                                                 order by n.criado_em, n.id)
                                  from public.manutencao_notas n where n.manutencao_id = m.id), '[]'::jsonb))
           order by case m.status when 'em_andamento' then 0 when 'planejada' then 1 when 'concluida' then 2 else 3 end,
                    case m.prioridade when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end,
                    m.data_inicio nulls last, m.criado_em, m.id)
      from public.manutencoes m
      cross join lateral (
        select coalesce(sum(round(x.quantidade * x.preco_medio_centavos)), 0)::bigint as total,
               coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'quantidade', x.quantidade, 'unidade', x.unidade,
                                                     'cotacoes', x.cotacoes, 'preco_medio_centavos', x.preco_medio_centavos,
                                                     'total_centavos', round(x.quantidade * x.preco_medio_centavos)::bigint)
                                  order by x.criado_em, x.id), '[]'::jsonb) as lista
          from public.manutencao_materiais x where x.manutencao_id = m.id) mat
     where m.empresa_id = v_empresa), '[]'::jsonb);
end $$;
comment on function public.manutencoes_listar(uuid) is
  '[api] Manutenções da empresa com materiais (cotações e preço médio), previsto, notas e gasto (L G A M).';

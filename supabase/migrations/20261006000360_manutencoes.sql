-- =====================================================================================================
-- 20261006000360_manutencoes.sql — Manutenção da casa: o quê, onde (localização), preço médio do material (orçamento),
-- prioridade, datas de início e fim, situação; notas fiscais (valor + foto/PDF opcional no Storage, bucket privado
-- funcionarios-documentos, pasta <empresa>/manutencoes/<id>/) somadas para comparar com o orçamento.
-- Leitura: L G A M (por RPC); escrita: G A M. Idempotente.
-- =====================================================================================================

create table if not exists public.manutencoes (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas (id) on delete cascade,
  titulo              text not null check (btrim(titulo) <> '' and length(titulo) <= 120),
  descricao           text check (descricao is null or length(descricao) <= 2000),
  localizacao         text not null check (btrim(localizacao) <> '' and length(localizacao) <= 80),
  orcamento_centavos  bigint not null default 0 check (orcamento_centavos between 0 and 100000000000),
  prioridade          text not null default 'media' check (prioridade in ('baixa', 'media', 'alta', 'urgente')),
  status              text not null default 'planejada' check (status in ('planejada', 'em_andamento', 'concluida', 'cancelada')),
  data_inicio         date,
  data_fim            date,
  criado_por          uuid references public.perfis (id) on delete set null,
  criado_por_nome     text,
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  constraint manutencoes_datas check (data_fim is null or data_inicio is null or data_fim >= data_inicio)
);
create index if not exists manutencoes_empresa_idx on public.manutencoes (empresa_id, status, prioridade);
create index if not exists manutencoes_criado_por_idx on public.manutencoes (criado_por);
comment on table public.manutencoes is
  '[api:leitura] Manutenções da casa: o quê, localização, orçamento (preço médio do material), prioridade, datas e situação.';

create table if not exists public.manutencao_notas (
  id              uuid primary key default gen_random_uuid(),
  empresa_id      uuid not null references public.empresas (id) on delete cascade,
  manutencao_id   uuid not null references public.manutencoes (id) on delete cascade,
  valor_centavos  bigint not null check (valor_centavos between 0 and 100000000000),
  descricao       text check (descricao is null or length(descricao) <= 200),
  data            date,
  bucket          text not null default 'funcionarios-documentos',
  caminho         text unique,
  nome_arquivo    text,
  criado_por      uuid references public.perfis (id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index if not exists manutencao_notas_empresa_idx on public.manutencao_notas (empresa_id);
create index if not exists manutencao_notas_manutencao_idx on public.manutencao_notas (manutencao_id);
create index if not exists manutencao_notas_criado_por_idx on public.manutencao_notas (criado_por);
comment on table public.manutencao_notas is
  '[api:leitura] Notas fiscais da manutenção (valor e foto/PDF opcional no Storage), somadas contra o orçamento.';

alter table public.manutencoes enable row level security;
alter table public.manutencao_notas enable row level security;
drop policy if exists manutencoes_ler on public.manutencoes;
create policy manutencoes_ler on public.manutencoes for select to authenticated
  using ((select public.eh_master()) or empresa_id = (select public.empresa_leitura()));
drop policy if exists manutencao_notas_ler on public.manutencao_notas;
create policy manutencao_notas_ler on public.manutencao_notas for select to authenticated
  using ((select public.eh_master()) or empresa_id = (select public.empresa_leitura()));
drop trigger if exists tocar_atualizado_em on public.manutencoes;
create trigger tocar_atualizado_em before update on public.manutencoes
  for each row execute function public.tocar_atualizado_em();

-- ================================================================ RPCs
create or replace function public.manutencao_para_operar(p_manutencao uuid)
returns public.manutencoes language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare m public.manutencoes;
begin
  select * into m from public.manutencoes where id = p_manutencao;
  if not found then raise exception 'Manutenção não encontrada' using errcode = 'P0002'; end if;
  if public.pode_operar(m.empresa_id) is not true then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return m;
end $$;
comment on function public.manutencao_para_operar(uuid) is '[interno] Manutenção existente e operável (G A M).';

create or replace function public.manutencao_salvar(p_titulo text, p_localizacao text, p_orcamento_centavos bigint,
                                                    p_prioridade text, p_status text, p_data_inicio date, p_data_fim date,
                                                    p_descricao text default null, p_manutencao uuid default null,
                                                    p_empresa uuid default null)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_empresa uuid; m public.manutencoes; v_id uuid;
begin
  if p_manutencao is not null then
    m := public.manutencao_para_operar(p_manutencao);
    v_empresa := m.empresa_id;
  else
    v_empresa := public.ponto_resolver_empresa(p_empresa, 'operar');
  end if;
  if nullif(btrim(coalesce(p_titulo, '')), '') is null then raise exception 'Informe qual é a manutenção' using errcode = '22023'; end if;
  if nullif(btrim(coalesce(p_localizacao, '')), '') is null then raise exception 'Informe a localização' using errcode = '22023'; end if;
  if coalesce(p_orcamento_centavos, 0) < 0 then raise exception 'Preço médio inválido' using errcode = '22023'; end if;
  if coalesce(p_prioridade, 'media') not in ('baixa', 'media', 'alta', 'urgente') then
    raise exception 'Prioridade inválida' using errcode = '22023';
  end if;
  if coalesce(p_status, 'planejada') not in ('planejada', 'em_andamento', 'concluida', 'cancelada') then
    raise exception 'Situação inválida' using errcode = '22023';
  end if;
  if p_data_inicio is not null and p_data_fim is not null and p_data_fim < p_data_inicio then
    raise exception 'A finalização não pode ser antes do início' using errcode = '22023';
  end if;
  if p_manutencao is null then
    insert into public.manutencoes (empresa_id, titulo, descricao, localizacao, orcamento_centavos, prioridade, status,
                                    data_inicio, data_fim, criado_por, criado_por_nome)
    values (v_empresa, btrim(p_titulo), nullif(btrim(coalesce(p_descricao, '')), ''), btrim(p_localizacao),
            coalesce(p_orcamento_centavos, 0), coalesce(p_prioridade, 'media'), coalesce(p_status, 'planejada'),
            p_data_inicio, p_data_fim, public.meu_perfil_id(),
            (select p.nome from public.perfis p where p.id = public.meu_perfil_id()))
    returning id into v_id;
  else
    update public.manutencoes
       set titulo = btrim(p_titulo), descricao = nullif(btrim(coalesce(p_descricao, '')), ''), localizacao = btrim(p_localizacao),
           orcamento_centavos = coalesce(p_orcamento_centavos, 0), prioridade = coalesce(p_prioridade, 'media'),
           status = coalesce(p_status, 'planejada'), data_inicio = p_data_inicio, data_fim = p_data_fim
     where id = m.id;
    v_id := m.id;
  end if;
  return v_id;
end $$;
comment on function public.manutencao_salvar(text, text, bigint, text, text, date, date, text, uuid, uuid) is
  '[api] Cria ou altera uma manutenção (G A M).';

create or replace function public.manutencao_excluir(p_manutencao uuid)
returns text[] language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m public.manutencoes; v_caminhos text[];
begin
  m := public.manutencao_para_operar(p_manutencao);
  select coalesce(array_agg(n.caminho order by n.criado_em, n.id) filter (where n.caminho is not null), array[]::text[])
    into v_caminhos from public.manutencao_notas n where n.manutencao_id = m.id;
  delete from public.manutencoes where id = m.id;   -- notas em cascata
  return v_caminhos;
end $$;
comment on function public.manutencao_excluir(uuid) is
  '[api] Exclui a manutenção e as notas (G A M); devolve os caminhos dos arquivos para remover do Storage.';

create or replace function public.manutencao_adicionar_nota(p_manutencao uuid, p_valor_centavos bigint,
                                                            p_descricao text default null, p_data date default null,
                                                            p_caminho text default null, p_nome_arquivo text default null)
returns uuid language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare m public.manutencoes; v text := nullif(btrim(coalesce(p_caminho, '')), ''); v_existe boolean := true; v_id uuid;
begin
  m := public.manutencao_para_operar(p_manutencao);
  if p_valor_centavos is null or p_valor_centavos < 0 then raise exception 'Informe o valor da nota' using errcode = '22023'; end if;
  if v is not null then
    if position(m.empresa_id::text || '/manutencoes/' || m.id::text || '/' in v) <> 1
       or v !~* ('^' || m.empresa_id::text || '/manutencoes/' || m.id::text || '/[^/]+\.(jpg|jpeg|png|webp|pdf)$') then
      raise exception 'Arquivo inválido' using errcode = '22023';
    end if;
    if exists (select 1 from public.manutencao_notas n where n.caminho = v) then
      raise exception 'Arquivo já registrado' using errcode = '23505';
    end if;
    if to_regclass('storage.objects') is not null then
      execute 'select exists (select 1 from storage.objects where bucket_id = $1 and name = $2)'
        into v_existe using 'funcionarios-documentos', v;
    end if;
    if not v_existe then raise exception 'Arquivo não encontrado no armazenamento' using errcode = 'P0002'; end if;
  end if;
  if (select count(*) from public.manutencao_notas n where n.manutencao_id = m.id) >= 50 then
    raise exception 'Limite de 50 notas por manutenção' using errcode = '22023';
  end if;
  insert into public.manutencao_notas (empresa_id, manutencao_id, valor_centavos, descricao, data, caminho, nome_arquivo, criado_por)
  values (m.empresa_id, m.id, p_valor_centavos, nullif(btrim(coalesce(p_descricao, '')), ''), p_data, v,
          case when v is not null then nullif(btrim(coalesce(p_nome_arquivo, '')), '') end, public.meu_perfil_id())
  returning id into v_id;
  return v_id;
end $$;
comment on function public.manutencao_adicionar_nota(uuid, bigint, text, date, text, text) is
  '[api] Registra uma nota fiscal da manutenção: valor e, opcional, o arquivo já enviado ao Storage (G A M).';

create or replace function public.manutencao_remover_nota(p_nota uuid)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare n public.manutencao_notas;
begin
  select * into n from public.manutencao_notas where id = p_nota;
  if not found then raise exception 'Nota não encontrada' using errcode = 'P0002'; end if;
  if public.pode_operar(n.empresa_id) is not true then raise exception 'Sem permissão' using errcode = '42501'; end if;
  delete from public.manutencao_notas where id = n.id;
  return n.caminho;
end $$;
comment on function public.manutencao_remover_nota(uuid) is '[api] Remove a nota e devolve o caminho do arquivo no Storage (G A M).';

-- Lista com o gasto (soma das notas) e a situação frente ao orçamento; L G A M.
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
             'gasto_centavos', coalesce((select sum(n.valor_centavos) from public.manutencao_notas n where n.manutencao_id = m.id), 0),
             'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'valor_centavos', n.valor_centavos,
                                                                    'descricao', n.descricao, 'data', n.data, 'caminho', n.caminho,
                                                                    'nome_arquivo', n.nome_arquivo, 'criado_em', n.criado_em)
                                                 order by n.criado_em, n.id)
                                  from public.manutencao_notas n where n.manutencao_id = m.id), '[]'::jsonb))
           order by case m.status when 'em_andamento' then 0 when 'planejada' then 1 when 'concluida' then 2 else 3 end,
                    case m.prioridade when 'urgente' then 0 when 'alta' then 1 when 'media' then 2 else 3 end,
                    m.data_inicio nulls last, m.criado_em, m.id)
      from public.manutencoes m where m.empresa_id = v_empresa), '[]'::jsonb);
end $$;
comment on function public.manutencoes_listar(uuid) is '[api] Manutenções da empresa com notas e gasto (L G A M).';

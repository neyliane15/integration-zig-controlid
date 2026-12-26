-- =====================================================================================================
-- 20261006000390_google_avaliacoes.sql — avaliações da loja no Google (Places API, chave da empresa).
-- A integração tipo 'google' (…0120: parâmetros {busca, place_id}, segredo {chave}) é lida pelo workflow próprio
-- "MDG · Google · Avaliações" (n8n/google), que busca o lugar a cada intervalo e grava aqui:
--   · google_avaliacoes: cada avaliação (a API devolve até 5 por leitura; guardamos todas as que já vieram);
--   · integracoes.cursor: {nome, nota, total, url, lido_em} do lugar (nota média e total de avaliações).
-- Leitura no painel: avaliacoes_google_resumo (nota, total e as últimas). Idempotente.
-- =====================================================================================================

create table if not exists public.google_avaliacoes (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas (id) on delete cascade,
  integracao_id  uuid not null references public.integracoes (id) on delete cascade,
  id_externo     text not null,
  autor          text,
  autor_foto     text,
  nota           smallint check (nota between 1 and 5),
  texto          text,
  publicada_em   timestamptz,
  link           text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (integracao_id, id_externo)
);
create index if not exists google_avaliacoes_empresa_idx on public.google_avaliacoes (empresa_id, publicada_em desc);
comment on table public.google_avaliacoes is '[api:leitura] Avaliações da loja no Google (lidas pelo N8N).';
alter table public.google_avaliacoes enable row level security;
drop policy if exists google_avaliacoes_ler on public.google_avaliacoes;
create policy google_avaliacoes_ler on public.google_avaliacoes for select to authenticated
  using ((select public.eh_master()) or empresa_id = (select public.empresa_leitura()));

-- p_lugar: o lugar como veio da Places API (New) — {id, displayName{text}, rating, userRatingCount, googleMapsUri,
-- reviews[{name, rating, text{text}, originalText{text}, publishTime, authorAttribution{displayName, photoUri, uri}}]}
create or replace function public.ingestao_google_avaliacoes(p_integracao uuid, p_lugar jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  v       public.integracoes := public.integracao_validar(p_integracao, array['google']);
  x       jsonb;
  v_id    text;
  v_n     int := 0;
  v_novas int := 0;
  v_ins   boolean;
begin
  if p_lugar is null or jsonb_typeof(p_lugar) <> 'object' or nullif(p_lugar ->> 'id', '') is null then
    raise exception 'Lugar inválido' using errcode = '22023';
  end if;
  for x in select value from jsonb_array_elements(case when jsonb_typeof(p_lugar -> 'reviews') = 'array'
                                                       then p_lugar -> 'reviews' else '[]'::jsonb end) loop
    v_id := coalesce(nullif(x ->> 'name', ''),
                     md5(coalesce(x #>> '{authorAttribution,displayName}', '') || '|' || coalesce(x ->> 'publishTime', '')));
    insert into public.google_avaliacoes as g (empresa_id, integracao_id, id_externo, autor, autor_foto, nota, texto,
                                               publicada_em, link)
    values (v.empresa_id, v.id, v_id,
            left(x #>> '{authorAttribution,displayName}', 200),
            left(x #>> '{authorAttribution,photoUri}', 500),
            case when (x ->> 'rating') ~ '^[1-5](\.0+)?$' then (x ->> 'rating')::numeric::smallint end,
            left(coalesce(x #>> '{originalText,text}', x #>> '{text,text}'), 4000),
            case when (x ->> 'publishTime') ~ '^\d{4}-\d{2}-\d{2}T' then (x ->> 'publishTime')::timestamptz end,
            left(coalesce(x ->> 'googleMapsUri', x #>> '{authorAttribution,uri}'), 500))
    on conflict (integracao_id, id_externo) do update
      set autor = excluded.autor, autor_foto = excluded.autor_foto, nota = excluded.nota, texto = excluded.texto,
          publicada_em = excluded.publicada_em, link = excluded.link, atualizado_em = now()
    returning (xmax = 0) into v_ins;
    v_n := v_n + 1;
    if v_ins then v_novas := v_novas + 1; end if;
  end loop;
  update public.integracoes
     set cursor = jsonb_build_object(
           'nome', p_lugar #>> '{displayName,text}',
           'nota', case when (p_lugar ->> 'rating') ~ '^[0-9]+(\.[0-9]+)?$' then (p_lugar ->> 'rating')::numeric end,
           'total', case when (p_lugar ->> 'userRatingCount') ~ '^[0-9]+$' then (p_lugar ->> 'userRatingCount')::int end,
           'url', p_lugar ->> 'googleMapsUri',
           'lido_em', public.agora()),
         parametros = parametros || jsonb_build_object('place_id', p_lugar ->> 'id')
   where id = v.id;
  return jsonb_build_object('lidos', v_n, 'gravados', v_n, 'novas', v_novas, 'ignorados', 0);
end $$;
comment on function public.ingestao_google_avaliacoes(uuid, jsonb) is
  '[servico] Lugar da Places API → nota/total no cursor + avaliações (upsert pelo id da avaliação).';

create or replace function public.avaliacoes_google_resumo(p_empresa uuid default null, p_limite int default 5)
returns jsonb language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_empresa uuid; i public.integracoes;
begin
  v_empresa := public.ponto_resolver_empresa(p_empresa, 'ler');
  select * into i from public.integracoes
   where empresa_id = v_empresa and tipo = 'google' and ativa order by criado_em limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'integracao_id', i.id,
    'nome', i.cursor ->> 'nome', 'nota', (i.cursor ->> 'nota')::numeric, 'total', (i.cursor ->> 'total')::int,
    'url', i.cursor ->> 'url', 'lido_em', i.cursor ->> 'lido_em', 'ultimo_erro', i.ultimo_erro,
    'ultimas', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'autor', g.autor, 'autor_foto', g.autor_foto, 'nota', g.nota,
                                          'texto', g.texto, 'publicada_em', g.publicada_em, 'link', g.link)
                       order by g.publicada_em desc nulls last)
        from (select * from public.google_avaliacoes g2 where g2.integracao_id = i.id
               order by g2.publicada_em desc nulls last limit greatest(1, least(coalesce(p_limite, 5), 50))) g), '[]'::jsonb));
end $$;
comment on function public.avaliacoes_google_resumo(uuid, int) is
  '[api] Avaliações do Google da loja: nota média, total e as últimas (null sem integração Google ativa).';

-- 83_google.sql — integração Google (avaliações): tipo, segredo, fora do agendador geral, ingestão e resumo do painel.
begin;
set local app.agora = '2026-10-06 12:00:00-03';
select teste.como_dono();
insert into public.empresas (id, nome, fuso, virada_dia) values
  ('e8300000-0000-4000-8000-00000000000a', 'Teste Google A', 'America/Sao_Paulo', '05:00'),
  ('e8300000-0000-4000-8000-00000000000b', 'Teste Google B', 'America/Sao_Paulo', '05:00');
insert into auth.users (id, email, raw_user_meta_data) values
  ('e8300000-0000-4000-8000-000000000a01', 'google.adm.a@teste.local', '{"nome":"Adm A"}'),
  ('e8300000-0000-4000-8000-000000000a02', 'google.ger.a@teste.local', '{"nome":"Gerente A"}'),
  ('e8300000-0000-4000-8000-000000000b01', 'google.adm.b@teste.local', '{"nome":"Adm B"}');
update public.perfis set papel = 'administrador', empresa_id = 'e8300000-0000-4000-8000-00000000000a' where id = 'e8300000-0000-4000-8000-000000000a01';
update public.perfis set papel = 'gerente', empresa_id = 'e8300000-0000-4000-8000-00000000000a' where id = 'e8300000-0000-4000-8000-000000000a02';
update public.perfis set papel = 'administrador', empresa_id = 'e8300000-0000-4000-8000-00000000000b' where id = 'e8300000-0000-4000-8000-000000000b01';

select teste.como('google.adm.a@teste.local');
select teste.ok('sem integração Google: resumo vazio', public.avaliacoes_google_resumo() is null);
insert into public.integracoes (id, empresa_id, tipo, nome, parametros, intervalo_minutos)
values ('e8300000-0000-4000-8000-000000000101', 'e8300000-0000-4000-8000-00000000000a', 'google', 'Avaliações do Google',
        '{"busca": "Teste Google Niterói"}', 360);
select teste.ok('admin cria a integração Google com os parâmetros padrão mesclados',
  (select parametros = '{"busca": "Teste Google Niterói", "place_id": ""}' from public.integracoes
    where id = 'e8300000-0000-4000-8000-000000000101'));
select teste.ok('segredo do Google: só a chave', public.integracao_chaves_segredo('google') = array['chave']);
select teste.passa('admin grava a chave', $$select public.integracao_definir_segredos('e8300000-0000-4000-8000-000000000101', '{"chave": "AIza-teste"}')$$);
select teste.ok('sincronizar agora não se aplica ao Google (workflow próprio)', not public.sync_escopo_compativel('tudo', 'google'));

select teste.como_servico();
select teste.ok('agendador geral não vê o Google; o workflow do Google vê',
  not exists (select 1 from public.ingestao_integracoes_ativas() x where x.integracao_id = 'e8300000-0000-4000-8000-000000000101')
  and exists (select 1 from public.ingestao_integracoes_ativas('google', true) x where x.integracao_id = 'e8300000-0000-4000-8000-000000000101'));
select teste.ok('config para o N8N traz a chave e a busca',
  (select c -> 'segredos' ->> 'chave' = 'AIza-teste' and c -> 'parametros' ->> 'busca' = 'Teste Google Niterói'
     from (select public.ingestao_integracao_config('e8300000-0000-4000-8000-000000000101') c) x));
select teste.passa('execução google_avaliacoes aceita',
  $$select public.ingestao_sync_finalizar(public.ingestao_sync_iniciar('google_avaliacoes', 'agendado', 'MDG · Google · Avaliações',
      null, 'e8300000-0000-4000-8000-000000000101'), 'sucesso')$$);
create temp table r1 on commit drop as
select public.ingestao_google_avaliacoes('e8300000-0000-4000-8000-000000000101', $${
  "id": "ChIJteste", "displayName": {"text": "Teste Google"}, "rating": 4.6, "userRatingCount": 812,
  "googleMapsUri": "https://maps.google.com/?cid=1",
  "reviews": [
    {"name": "places/ChIJteste/reviews/r1", "rating": 5, "text": {"text": "Ótimo atendimento"}, "originalText": {"text": "Ótimo atendimento!"},
     "publishTime": "2026-10-05T22:10:00Z", "authorAttribution": {"displayName": "Maria", "photoUri": "https://foto/1"}},
    {"name": "places/ChIJteste/reviews/r2", "rating": 2, "text": {"text": "Demorou"},
     "publishTime": "2026-10-01T20:00:00Z", "authorAttribution": {"displayName": "João"}}
  ]}$$) as r;
select teste.ok('ingestão: 2 avaliações novas', (select (r ->> 'novas')::int = 2 and (r ->> 'lidos')::int = 2 from r1));
select teste.ok('place_id guardado e nota/total no cursor',
  (select parametros ->> 'place_id' = 'ChIJteste' and (cursor ->> 'nota')::numeric = 4.6 and (cursor ->> 'total')::int = 812
     from public.integracoes where id = 'e8300000-0000-4000-8000-000000000101'));
create temp table r2 on commit drop as
select public.ingestao_google_avaliacoes('e8300000-0000-4000-8000-000000000101', $${
  "id": "ChIJteste", "displayName": {"text": "Teste Google"}, "rating": 4.6, "userRatingCount": 813,
  "reviews": [{"name": "places/ChIJteste/reviews/r1", "rating": 4, "text": {"text": "Bom"}, "publishTime": "2026-10-05T22:10:00Z",
               "authorAttribution": {"displayName": "Maria"}},
              {"name": "places/ChIJteste/reviews/r3", "rating": 5, "text": {"text": "Voltarei"}, "publishTime": "2026-10-06T13:00:00Z",
               "authorAttribution": {"displayName": "Ana"}}]}$$) as r;
select teste.ok('releitura: atualiza a r1 e guarda a r3 (a r2 continua)',
  (select (r ->> 'novas')::int = 1 from r2)
  and teste.contar($$select 1 from public.google_avaliacoes where integracao_id = 'e8300000-0000-4000-8000-000000000101'$$) = 3
  and (select nota = 4 and texto = 'Bom' from public.google_avaliacoes where id_externo = 'places/ChIJteste/reviews/r1'));
select teste.erro('lugar sem id recusado',
  $$select public.ingestao_google_avaliacoes('e8300000-0000-4000-8000-000000000101', '{"rating": 5}')$$, 'Lugar inválido', '22023');

select teste.como('google.ger.a@teste.local');
select teste.ok('gerente vê o resumo: nota, total e as últimas (mais nova primeiro)',
  (select (r ->> 'nota')::numeric = 4.6 and (r ->> 'total')::int = 813
          and jsonb_array_length(r -> 'ultimas') = 3 and r -> 'ultimas' -> 0 ->> 'autor' = 'Ana'
     from (select public.avaliacoes_google_resumo() r) x));
select teste.ok('gerente lê a tabela da própria empresa',
  teste.contar('select 1 from public.google_avaliacoes') = 3);
select teste.como('google.adm.b@teste.local');
select teste.ok('outra empresa não vê', teste.contar('select 1 from public.google_avaliacoes') = 0
  and public.avaliacoes_google_resumo() is null);
select teste.erro('outra empresa não lê o resumo da A',
  $$select public.avaliacoes_google_resumo('e8300000-0000-4000-8000-00000000000a')$$);
rollback;

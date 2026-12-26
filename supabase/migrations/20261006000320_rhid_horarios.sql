-- =====================================================================================================
-- 20261006000320_rhid_horarios.sql — horário previsto de cada dia vindo do RHiD (adendo RHiD §R.9)
-- O RHiD já sabe o horário contratual de cada pessoa, as folgas da escala e os feriados. O N8N ("MDG · RHiD · Importar")
-- lê a apuração do RHiD (GET /apuracao_ponto, uma pessoa por chamada) dos funcionários ligados e grava aqui, por dia:
--   previsto_minutos (0 em folga/feriado), horarios (entradas/saídas previstas), folga, feriado e o saldo do RHiD.
-- A apuração do ponto (ponto_calcular_dia, …0200) usa este previsto no lugar da jornada/escala, então o saldo do dia é
-- trabalhado − previsto, como no RHiD (folga/feriado trabalhado = tudo positivo).
-- Idempotente.
-- =====================================================================================================

create table if not exists public.ponto_previsto_externo (
  funcionario_id         uuid not null references public.funcionarios (id) on delete cascade,
  data                   date not null,
  empresa_id             uuid not null references public.empresas (id) on delete cascade,
  integracao_id          uuid references public.integracoes (id) on delete cascade,
  previsto_minutos       int not null check (previsto_minutos between 0 and 1440),
  horarios               time[] not null default '{}',
  folga                  boolean not null default false,
  feriado                text,
  saldo_externo_minutos  int,
  atualizado_em          timestamptz not null default now(),
  primary key (funcionario_id, data)
);
-- "Saldo Total" do RHiD: saldo acumulado do banco no fim do dia (saldoBancoFinalDia). É ele que vale no banco de horas
-- de quem está no RHiD (banco_horas_calcular_saldo, abaixo); saldo_externo_minutos é só o crédito/débito do dia.
alter table public.ponto_previsto_externo add column if not exists saldo_total_externo_minutos int;
-- tolerância diária do horário do RHiD (lim_min_diario_horas_extras / _faltas; CLT = 10): diferença até ela zera o saldo
alter table public.ponto_previsto_externo add column if not exists tolerancia_extra_minutos int not null default 0
  check (tolerancia_extra_minutos between 0 and 120);
alter table public.ponto_previsto_externo add column if not exists tolerancia_falta_minutos int not null default 0
  check (tolerancia_falta_minutos between 0 and 120);
create index if not exists ponto_previsto_externo_empresa_idx on public.ponto_previsto_externo (empresa_id, data);
create index if not exists ponto_previsto_externo_integracao_idx on public.ponto_previsto_externo (integracao_id);
comment on table public.ponto_previsto_externo is
  '[api:leitura] Previsto do dia vindo do RHiD (horário contratual, folga, feriado); prevalece sobre jornada e escala.';

alter table public.ponto_previsto_externo enable row level security;
drop policy if exists ponto_previsto_externo_ler on public.ponto_previsto_externo;
create policy ponto_previsto_externo_ler on public.ponto_previsto_externo for select to authenticated
  using ((select public.eh_master()) or empresa_id = (select public.empresa_leitura()));

-- tipo de execução novo (a lista também está na …0120, para a reaplicação das migrações)
alter table public.sync_execucoes drop constraint if exists sync_execucoes_tipo_check;
alter table public.sync_execucoes add constraint sync_execucoes_tipo_check
  check (tipo in ('zig_lojas', 'zig_faturamento', 'zig_vendas', 'zig_compradores',
                  'zig_importar', 'controlid_usuarios', 'controlid_batidas', 'controlid_exportar_usuarios',
                  'apurar_ponto', 'tarefas_gerar', 'exportar_fechamento', 'tagme_importar',
                  'rhid_pessoas', 'rhid_batidas', 'rhid_horarios', 'google_avaliacoes'));

-- Usado por ponto_calcular_dia (…0200). Sem linha → nulls (vale a jornada/escala).
-- (a assinatura ganhou as tolerâncias: recria; ponto_calcular_dia só a chama em tempo de execução)
do $$
begin
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.ponto_previsto_externo_dia(uuid, date)')
               and coalesce(array_length(p.proargnames, 1), 0) <> 6) then
    drop function public.ponto_previsto_externo_dia(uuid, date);
  end if;
end $$;
create or replace function public.ponto_previsto_externo_dia(p_funcionario uuid, p_data date,
  out previsto_minutos int, out horarios time[], out tolerancia_extra_minutos int, out tolerancia_falta_minutos int)
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select x.previsto_minutos, x.horarios, x.tolerancia_extra_minutos, x.tolerancia_falta_minutos
    from public.ponto_previsto_externo x
   where x.funcionario_id = p_funcionario and x.data = p_data
$$;
comment on function public.ponto_previsto_externo_dia(uuid, date) is
  '[interno] Previsto do dia vindo do RHiD (minutos, horários, tolerâncias) — null se não houver.';

-- CPFs do RHiD ligados a funcionário (o N8N só pede a apuração desses).
create or replace function public.ingestao_rhid_vinculados(p_integracao uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  ig public.integracoes := public.integracao_validar(p_integracao, array['rhid']);
begin
  return coalesce((
    select jsonb_agg(c.user_id_externo order by c.user_id_externo)
      from public.controlid_usuarios c
      join public.funcionarios f on f.id = c.funcionario_id
     where c.integracao_id = ig.id and c.funcionario_id is not null and f.ativo), '[]'::jsonb);
end $$;
comment on function public.ingestao_rhid_vinculados(uuid) is
  '[servico] CPFs (user_id_externo) do RHiD ligados a funcionário ativo.';

-- p_dias: [{cpf, data, previsto_minutos, horarios: ["08:00", …], folga, feriado, saldo_minutos, saldo_total_minutos,
--           tolerancia_extra_minutos,
--           tolerancia_falta_minutos}] ou {cpf, data, sem_horario: true} (pessoa sem horário no RHiD: apaga o previsto do dia
--           e volta a valer a jornada/escala). Grava só o que mudou e reapura os dias alterados. Atualiza cursor.horarios_em.
create or replace function public.ingestao_rhid_horarios(p_integracao uuid, p_dias jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions, pg_temp as $$
declare
  ig        public.integracoes := public.integracao_validar(p_integracao, array['rhid']);
  x         jsonb;
  v_cpf     text;
  v_func    uuid;
  v_data    date;
  v_prev    int;
  v_hor     time[];
  v_folga   boolean;
  v_feriado text;
  v_saldo   int;
  v_total   int;
  v_reapura boolean;
  v_tol_e   int;
  v_tol_f   int;
  v_sem_hor boolean;
  v_apag    int := 0;
  v_mudou   boolean;
  v_grav    int := 0;
  v_iguais  int := 0;
  v_sem     int := 0;
  v_inval   int := 0;
  r         record;
begin
  p_dias := public.ingestao_lista(p_dias);
  if jsonb_array_length(p_dias) > 20000 then
    raise exception 'Lista maior que 20000 dias' using errcode = '22023';
  end if;
  create temp table if not exists pg_temp.rhid_horarios_alterados (funcionario_id uuid, data date) on commit drop;
  delete from pg_temp.rhid_horarios_alterados where true;  -- Supabase (pg_safeupdate) recusa DELETE sem WHERE

  for x in select value from jsonb_array_elements(p_dias) loop
    begin
      if jsonb_typeof(x) <> 'object' then raise exception 'item'; end if;
      v_cpf := public.rhid_documento(x -> 'cpf');
      v_data := (x ->> 'data')::date;
      v_prev := (x ->> 'previsto_minutos')::int;
      v_folga := coalesce((x ->> 'folga')::boolean, false);
      v_feriado := nullif(btrim(coalesce(x ->> 'feriado', '')), '');
      v_saldo := (x ->> 'saldo_minutos')::int;
      v_total := (x ->> 'saldo_total_minutos')::int;
      v_sem_hor := coalesce((x ->> 'sem_horario')::boolean, false);
      v_tol_e := least(greatest(coalesce((x ->> 'tolerancia_extra_minutos')::int, 0), 0), 120);
      v_tol_f := least(greatest(coalesce((x ->> 'tolerancia_falta_minutos')::int, 0), 0), 120);
      if v_sem_hor then v_prev := 0; end if;
      v_hor := coalesce((select array_agg(h::time order by o)
                           from jsonb_array_elements_text(case when jsonb_typeof(x -> 'horarios') = 'array'
                                                               then x -> 'horarios' else '[]'::jsonb end)
                                with ordinality t(h, o)), '{}');
      if v_cpf is null or v_data is null or v_prev is null or v_prev < 0 or v_prev > 1440 then raise exception 'item'; end if;
      if v_folga or v_feriado is not null then v_prev := 0; end if;
    exception when others then
      v_inval := v_inval + 1;
      continue;
    end;

    select c.funcionario_id into v_func
      from public.controlid_usuarios c
     where c.integracao_id = ig.id and c.user_id_externo = v_cpf and c.funcionario_id is not null;
    if v_func is null then
      v_sem := v_sem + 1;
      continue;
    end if;

    if v_sem_hor then
      delete from public.ponto_previsto_externo p where p.funcionario_id = v_func and p.data = v_data;
      if found then
        insert into pg_temp.rhid_horarios_alterados values (v_func, v_data);
        v_apag := v_apag + 1;
      else
        v_iguais := v_iguais + 1;
      end if;
      continue;
    end if;

    -- só o que muda a apuração do dia reapura; o saldo do RHiD (do dia e acumulado) é só gravado
    select (p.previsto_minutos, p.horarios, p.folga, p.feriado, p.tolerancia_extra_minutos, p.tolerancia_falta_minutos)
           is distinct from (v_prev, v_hor, v_folga, v_feriado, v_tol_e, v_tol_f),
           (p.saldo_externo_minutos, p.saldo_total_externo_minutos) is distinct from (v_saldo, v_total)
      into v_reapura, v_mudou
      from public.ponto_previsto_externo p
     where p.funcionario_id = v_func and p.data = v_data;
    v_reapura := coalesce(v_reapura, true);
    v_mudou := v_reapura or coalesce(v_mudou, true);
    if v_mudou is false then
      v_iguais := v_iguais + 1;
      continue;
    end if;

    insert into public.ponto_previsto_externo as p (
      funcionario_id, data, empresa_id, integracao_id, previsto_minutos, horarios, folga, feriado, saldo_externo_minutos,
      saldo_total_externo_minutos, tolerancia_extra_minutos, tolerancia_falta_minutos)
    values (v_func, v_data, ig.empresa_id, ig.id, v_prev, v_hor, v_folga, v_feriado, v_saldo, v_total, v_tol_e, v_tol_f)
    on conflict (funcionario_id, data) do update set
      integracao_id = excluded.integracao_id, previsto_minutos = excluded.previsto_minutos, horarios = excluded.horarios,
      folga = excluded.folga, feriado = excluded.feriado, saldo_externo_minutos = excluded.saldo_externo_minutos,
      saldo_total_externo_minutos = excluded.saldo_total_externo_minutos,
      tolerancia_extra_minutos = excluded.tolerancia_extra_minutos,
      tolerancia_falta_minutos = excluded.tolerancia_falta_minutos, atualizado_em = now();
    if v_reapura then insert into pg_temp.rhid_horarios_alterados values (v_func, v_data); end if;
    v_grav := v_grav + 1;
  end loop;

  for r in select a.funcionario_id, min(a.data) as ini, max(a.data) as fim
             from pg_temp.rhid_horarios_alterados a group by a.funcionario_id loop
    perform public.ponto_apurar(r.funcionario_id, r.ini, r.fim);
  end loop;

  update public.integracoes i set cursor = i.cursor || jsonb_build_object('horarios_em', now()) where i.id = ig.id;

  return jsonb_build_object('lidos', jsonb_array_length(p_dias), 'gravados', v_grav, 'apagados', v_apag, 'iguais', v_iguais,
                            'sem_funcionario', v_sem, 'invalidos', v_inval,
                            'ignorados', v_sem + v_inval,
                            'funcionarios_reapurados', (select count(distinct a.funcionario_id) from pg_temp.rhid_horarios_alterados a));
end $$;
comment on function public.ingestao_rhid_horarios(uuid, jsonb) is
  '[servico] Previsto por dia da apuração do RHiD (horário, folga, feriado) → ponto_previsto_externo + reapuração.';

-- ============================================================ banco de horas com o "Saldo Total" do RHiD
-- Quem tem saldo acumulado do RHiD: saldo = Saldo Total do RHiD no último dia importado (até a data) + dias apurados
-- aqui depois dele + lançamentos manuais feitos no sistema. Um "saldo inicial" lançado depois do último dia do RHiD
-- volta à regra própria (§7.5). Sem RHiD: regra própria (saldo inicial + dias encerrados + lançamentos).
create or replace function public.banco_horas_calcular_saldo(p_funcionario uuid, p_ate date)
returns bigint language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_base bigint := 0; v_inicio date := '-infinity'; b record; x record;
begin
  select l.data, l.minutos into b
    from public.banco_horas_lancamentos l
   where l.funcionario_id = p_funcionario and l.tipo = 'saldo_inicial' and l.data <= p_ate
   order by l.data desc
   limit 1;
  if found then v_base := b.minutos; v_inicio := b.data; end if;

  select e.data, e.saldo_total_externo_minutos as total into x
    from public.ponto_previsto_externo e
   where e.funcionario_id = p_funcionario and e.saldo_total_externo_minutos is not null
     and e.data <= p_ate and e.data >= v_inicio
   order by e.data desc
   limit 1;
  if found then
    return x.total
      + coalesce((select sum(d.saldo_minutos) from public.ponto_dias d
                   where d.funcionario_id = p_funcionario and d.encerrado and d.data > x.data and d.data <= p_ate), 0)
      + coalesce((select sum(l.minutos) from public.banco_horas_lancamentos l
                   where l.funcionario_id = p_funcionario and l.tipo <> 'saldo_inicial' and l.data between v_inicio and p_ate), 0);
  end if;

  return v_base
    + coalesce((select sum(d.saldo_minutos) from public.ponto_dias d
                 where d.funcionario_id = p_funcionario and d.encerrado and d.data between v_inicio and p_ate), 0)
    + coalesce((select sum(l.minutos) from public.banco_horas_lancamentos l
                 where l.funcionario_id = p_funcionario and l.tipo <> 'saldo_inicial' and l.data between v_inicio and p_ate), 0);
end $$;
comment on function public.banco_horas_calcular_saldo(uuid, date) is
  '[interno] Saldo do banco de horas até a data: Saldo Total do RHiD quando houver, senão a regra própria (§7.5).';

create or replace function public.banco_horas_resumo(p_ate date default null, p_empresa uuid default null)
returns table (funcionario_id uuid, funcionario_nome text, cargo text, saldo_minutos bigint, saldo_mes_minutos bigint,
               ultimo_dia_apurado date)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_empresa uuid; v_ate date; v_mes date;
begin
  v_empresa := public.ponto_resolver_empresa(p_empresa, 'ler');
  v_ate := coalesce(p_ate, public.dia_de_trabalho(public.agora(), v_empresa) - 1);
  v_mes := date_trunc('month', v_ate)::date;
  return query
  select f.id, f.nome, f.cargo,
         s.total,
         case when rh.tem
              -- com o RHiD: variação do saldo dentro do mês
              then s.total - public.banco_horas_calcular_saldo(f.id, v_mes - 1)
              else (select coalesce(sum(d.saldo_minutos), 0) from public.ponto_dias d
                     where d.funcionario_id = f.id and d.encerrado and d.data between greatest(v_mes, r.inicio) and v_ate)
                   + (select coalesce(sum(l.minutos), 0) from public.banco_horas_lancamentos l
                       where l.funcionario_id = f.id and l.tipo <> 'saldo_inicial' and l.data between greatest(v_mes, r.inicio) and v_ate)
         end::bigint,
         (select max(d.data) from public.ponto_dias d where d.funcionario_id = f.id and d.encerrado)
    from public.funcionarios f
    cross join lateral (
      select coalesce((select max(l.data) from public.banco_horas_lancamentos l
                        where l.funcionario_id = f.id and l.tipo = 'saldo_inicial' and l.data <= v_ate),
                      '-infinity'::date) as inicio) r
    cross join lateral (select public.banco_horas_calcular_saldo(f.id, v_ate) as total) s
    cross join lateral (select exists (select 1 from public.ponto_previsto_externo e
                                        where e.funcionario_id = f.id and e.saldo_total_externo_minutos is not null
                                          and e.data <= v_ate and e.data >= r.inicio) as tem) rh
   where f.empresa_id = v_empresa and f.ativo
   order by f.nome, f.id;
end $$;
comment on function public.banco_horas_resumo(date, uuid) is
  '[api] Saldo do banco de horas por funcionário ativo (Saldo Total do RHiD quando houver).';

create or replace function public.banco_horas_extrato(p_funcionario uuid, p_inicio date, p_fim date)
returns table (data date, tipo text, descricao text, minutos int, saldo_acumulado bigint, referencia_id uuid)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare
  v_empresa uuid;
  v_saldo   bigint;
  v_novo    bigint;
  r         record;
  v_rotulos constant jsonb := '{"completo":"Completo","incompleto":"Incompleto","ausente":"Ausente","folga":"Folga",
     "sem_escala":"Sem escala","abonado":"Abonado","suspenso":"Suspenso","em_andamento":"Em andamento",
     "falta_justificada":"Falta justificada","falta_injustificada":"Falta injustificada"}'::jsonb;
begin
  select f.empresa_id into v_empresa from public.funcionarios f where f.id = p_funcionario;
  if v_empresa is null then raise exception 'Funcionário não encontrado' using errcode = 'P0002'; end if;
  if public.pode_ler(v_empresa) is not true then raise exception 'Sem permissão' using errcode = '42501'; end if;
  perform public.ponto_validar_periodo(p_inicio, p_fim, 366);

  v_saldo := public.banco_horas_calcular_saldo(p_funcionario, p_inicio - 1);
  data := p_inicio - 1; tipo := 'saldo_anterior'; descricao := 'Saldo anterior';
  minutos := v_saldo::int; saldo_acumulado := v_saldo; referencia_id := null;
  return next;

  for r in
    select x.* from (
      select d.data, 1 as ordem, 'dia'::text as tipo,
             (v_rotulos ->> d.situacao)
               || case when d.abono_tipo is not null then ' (' || d.abono_tipo || ')' else '' end
               || ' — trabalhado ' || public.ponto_fmt_minutos(d.trabalhado_minutos)
               || case when d.previsto_minutos > 0 then ' de ' || public.ponto_fmt_minutos(d.previsto_minutos) else '' end
               || case when e.saldo_total_externo_minutos is not null then ' · saldo do RHiD' else '' end
               as descricao,
             d.saldo_minutos as minutos, null::uuid as referencia_id, null::timestamptz as criado_em,
             e.saldo_total_externo_minutos is not null as rhid
        from public.ponto_dias d
        left join public.ponto_previsto_externo e on e.funcionario_id = d.funcionario_id and e.data = d.data
       where d.funcionario_id = p_funcionario and d.encerrado and d.data between p_inicio and p_fim
         and (d.saldo_minutos <> 0 or d.situacao <> 'folga' or e.saldo_total_externo_minutos is not null)
      union all
      select l.data, case when l.tipo = 'saldo_inicial' then 0 else 2 end, l.tipo, l.motivo, l.minutos, l.id, l.criado_em,
             false
        from public.banco_horas_lancamentos l
       where l.funcionario_id = p_funcionario and l.data between p_inicio and p_fim
    ) x
    order by x.data, x.ordem, x.criado_em, x.referencia_id
  loop
    if r.tipo = 'saldo_inicial' then
      v_saldo := r.minutos; minutos := r.minutos;
    elsif r.rhid then
      -- dia com o Saldo Total do RHiD: o acumulado segue o RHiD (os lançamentos do mesmo dia entram logo depois)
      v_novo := public.banco_horas_calcular_saldo(p_funcionario, r.data)
                - coalesce((select sum(l.minutos) from public.banco_horas_lancamentos l
                             where l.funcionario_id = p_funcionario and l.tipo <> 'saldo_inicial' and l.data = r.data), 0);
      minutos := (v_novo - v_saldo)::int; v_saldo := v_novo;
    else
      v_saldo := v_saldo + r.minutos; minutos := r.minutos;
    end if;
    data := r.data; tipo := r.tipo; descricao := r.descricao;
    saldo_acumulado := v_saldo; referencia_id := r.referencia_id;
    return next;
  end loop;
end $$;
comment on function public.banco_horas_extrato(uuid, date, date) is
  '[api] Extrato do banco de horas (máx. 366 dias); dias com o Saldo Total do RHiD seguem o acumulado do RHiD.';

/**
 * /desempenho — gráficos dos principais números de cada área no período escolhido: vendas (faturamento por dia,
 * garçons), ponto (atrasos, faltas, horas), banco de horas (saldo), escala (folgas), comissão (últimos fechamentos) e
 * manutenção (gasto × preço médio por localização). G A M.
 */
import { useMemo, useState, type ReactNode } from 'react'
import { AlarmClock, CalendarOff, Coins, Hourglass, Receipt, TrendingUp, Wrench } from 'lucide-react'
import { CabecalhoPagina, Carregando, Cartao, ErroCarga, FiltroPeriodo, Indicador } from '@/componentes/ui'
import { GraficoColunas, GraficoRanking } from '@/componentes/graficos'
import { useContextoEmpresa } from '@/consultas/funcionarios'
import { useFaturamentoPorDia, useVendasPorGarcom } from '@/consultas/vendas'
import { useConsultaEscalaPeriodo, useConsultaPonto } from '@/consultas/consultas'
import { useBancoHorasResumo } from '@/consultas/bancoHoras'
import { useFechamentos } from '@/consultas/comissoes'
import { resumoPorLocalizacao, useManutencoes } from '@/consultas/manutencoes'
import { formatarCentavos, formatarData, formatarMinutos } from '@/lib/formato'

const TOPO = 8

const primeiroDoMes = (d: string) => `${d.slice(0, 7)}-01`

/** a escala do período vai até 93 dias: períodos maiores usam os últimos 93 */
function limitar93(inicio: string, fim: string): string {
  const f = new Date(`${fim}T12:00:00`)
  f.setDate(f.getDate() - 92)
  const min = f.toISOString().slice(0, 10)
  return inicio < min ? min : inicio
}

/** R$ compacto para o eixo: R$ 2 mil, R$ 1,5 mi */
function reaisCurto(centavos: number): string {
  const r = centavos / 100
  if (r >= 1_000_000) return `R$ ${(r / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`
  if (r >= 1000) return `R$ ${(r / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
  return `R$ ${Math.round(r)}`
}

function Secao({ titulo, icone, children }: { titulo: string; icone: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4">
      <h2 className="flex items-center gap-2.5 font-display text-2xl text-creme">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ouro/12 text-ouro" aria-hidden>
          {icone}
        </span>
        {titulo}
      </h2>
      {children}
    </section>
  )
}

function Bloco({ q, children }: { q: { isLoading: boolean; error: unknown; refetch(): unknown }; children: ReactNode }) {
  if (q.isLoading) return <Carregando texto="Carregando…" />
  if (q.error) return <ErroCarga erro={q.error} aoTentar={() => void q.refetch()} />
  return <>{children}</>
}

export function PaginaDesempenho() {
  const { hoje, empresa } = useContextoEmpresa()
  const [inicio, setInicio] = useState(() => primeiroDoMes(hoje))
  const [fim, setFim] = useState(hoje)

  const vendas = useFaturamentoPorDia(inicio, fim, null)
  const garcons = useVendasPorGarcom(inicio, fim, null)
  const ponto = useConsultaPonto(inicio, fim)
  const inicioEscala = limitar93(inicio, fim)
  const escala = useConsultaEscalaPeriodo(inicioEscala, fim)
  const banco = useBancoHorasResumo(null)
  const fechamentos = useFechamentos()
  const manutencoes = useManutencoes()

  const v = useMemo(() => {
    const dias = vendas.data ?? []
    const total = dias.reduce((s, d) => s + d.valor, 0)
    const comVenda = dias.filter((d) => d.valor > 0)
    return {
      total,
      media: comVenda.length ? Math.round(total / comVenda.length) : 0,
      melhor: [...comVenda].sort((a, b) => b.valor - a.valor)[0] ?? null,
      pontos: dias.map((d) => ({ chave: d.data, rotulo: d.data.slice(8, 10), titulo: formatarData(d.data), valor: d.valor })),
    }
  }, [vendas.data])

  const p = useMemo(() => {
    const l = ponto.data ?? []
    return {
      atrasos: [...l].filter((x) => x.minutos_atraso > 0).sort((a, b) => b.minutos_atraso - a.minutos_atraso).slice(0, TOPO),
      faltas: [...l].filter((x) => x.faltas > 0).sort((a, b) => b.faltas - a.faltas).slice(0, TOPO),
      horas: [...l].filter((x) => x.trabalhado_minutos > 0).sort((a, b) => b.trabalhado_minutos - a.trabalhado_minutos).slice(0, TOPO),
      totalAtraso: l.reduce((s, x) => s + x.minutos_atraso, 0),
      totalFaltas: l.reduce((s, x) => s + x.faltas, 0),
    }
  }, [ponto.data])

  const bh = useMemo(() => {
    const l = banco.data ?? []
    return {
      linhas: [...l].filter((x) => x.saldo_minutos !== 0).sort((a, b) => Math.abs(b.saldo_minutos) - Math.abs(a.saldo_minutos)).slice(0, 10).sort((a, b) => b.saldo_minutos - a.saldo_minutos),
      positivo: l.reduce((s, x) => s + Math.max(0, x.saldo_minutos), 0),
      negativo: l.reduce((s, x) => s + Math.min(0, x.saldo_minutos), 0),
    }
  }, [banco.data])

  const folgas = useMemo(
    () => [...(escala.data ?? [])].filter((x) => x.folgas + x.banco_horas > 0).sort((a, b) => b.folgas + b.banco_horas - (a.folgas + a.banco_horas)).slice(0, TOPO),
    [escala.data],
  )

  const com = useMemo(
    () =>
      [...(fechamentos.data ?? [])]
        .slice(0, 8)
        .reverse()
        .map((f) => ({ chave: f.id, rotulo: formatarData(f.data_inicio).slice(0, 5), titulo: f.titulo, valor: f.base_distribuivel_centavos })),
    [fechamentos.data],
  )

  const mn = useMemo(() => {
    const l = manutencoes.data ?? []
    const ativas = l.filter((m) => m.status !== 'cancelada')
    return {
      porLocal: resumoPorLocalizacao(l),
      abertas: l.filter((m) => m.status === 'planejada' || m.status === 'em_andamento').length,
      concluidas: l.filter((m) => m.status === 'concluida').length,
      previsto: ativas.reduce((s, m) => s + m.orcamento_centavos, 0),
      gasto: ativas.reduce((s, m) => s + m.gasto_centavos, 0),
    }
  }, [manutencoes.data])

  const periodo = inicio === fim ? formatarData(inicio) : `${formatarData(inicio)} a ${formatarData(fim)}`

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <CabecalhoPagina
        sobrancelha="Gráficos"
        titulo={
          <>
            Desempenho <span className="titulo-italico">da casa</span>
          </>
        }
        subtitulo={`${empresa?.nome ?? 'Loja'} · ${periodo}. Banco de horas e comissão mostram a situação atual.`}
      />
      <FiltroPeriodo
        hoje={hoje}
        inicio={inicio}
        fim={fim}
        aoMudar={(de, ate) => {
          setInicio(de)
          setFim(ate)
        }}
      />

      <Secao titulo="Vendas" icone={<TrendingUp className="size-4" />}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Indicador rotulo="Faturamento" valor={formatarCentavos(v.total)} tom="sucesso" />
          <Indicador rotulo="Média por dia com venda" valor={formatarCentavos(v.media)} />
          <Indicador rotulo="Melhor dia" valor={v.melhor ? formatarData(v.melhor.data) : '—'} detalhe={v.melhor ? formatarCentavos(v.melhor.valor) : undefined} />
        </div>
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Cartao titulo="Faturamento por dia">
            <Bloco q={vendas}>
              {v.pontos.some((x) => x.valor > 0) ? (
                <GraficoColunas pontos={v.pontos} formatar={formatarCentavos} formatarEixo={reaisCurto} rotuloA11y="Faturamento por dia no período" />
              ) : (
                <p className="text-sm text-lavanda">Sem vendas da Zig no período.</p>
              )}
            </Bloco>
          </Cartao>
          <Cartao titulo={<span className="flex items-center gap-2"><Receipt aria-hidden className="size-4 text-lavanda" />Garçons que mais venderam</span>}>
            <Bloco q={garcons}>
              <GraficoRanking
                rotuloA11y="Vendas por garçom"
                formatar={formatarCentavos}
                vazio="Sem vendas por garçom no período."
                linhas={(garcons.data ?? []).slice(0, TOPO).map((g, i) => ({
                  chave: `${g.funcionario_id ?? g.employee_name ?? i}`,
                  nome: g.funcionario_nome ?? g.employee_name ?? 'Sem nome',
                  valor: g.valor_vendas,
                  detalhe: `${g.transacoes} vendas`,
                }))}
              />
            </Bloco>
          </Cartao>
        </div>
      </Secao>

      <Secao titulo="Ponto" icone={<AlarmClock className="size-4" />}>
        <div className="grid grid-cols-2 gap-3">
          <Indicador rotulo="Atrasos no período" valor={formatarMinutos(p.totalAtraso)} tom={p.totalAtraso ? 'alerta' : undefined} />
          <Indicador rotulo="Faltas no período" valor={p.totalFaltas} tom={p.totalFaltas ? 'perigo' : undefined} />
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <Cartao titulo="Quem mais atrasou">
            <Bloco q={ponto}>
              <GraficoRanking rotuloA11y="Minutos de atraso por funcionário" formatar={(m) => formatarMinutos(m)} vazio="Ninguém atrasou no período." linhas={p.atrasos.map((x) => ({ chave: x.funcionario_id, nome: x.funcionario_nome, valor: x.minutos_atraso, detalhe: `${x.atrasos} atraso(s)` }))} />
            </Bloco>
          </Cartao>
          <Cartao titulo="Quem mais faltou">
            <Bloco q={ponto}>
              <GraficoRanking rotuloA11y="Faltas por funcionário" formatar={(n) => String(n)} vazio="Ninguém faltou no período." linhas={p.faltas.map((x) => ({ chave: x.funcionario_id, nome: x.funcionario_nome, valor: x.faltas }))} />
            </Bloco>
          </Cartao>
          <Cartao titulo="Horas trabalhadas">
            <Bloco q={ponto}>
              <GraficoRanking rotuloA11y="Horas trabalhadas por funcionário" formatar={(m) => formatarMinutos(m)} vazio="Ninguém bateu ponto no período." linhas={p.horas.map((x) => ({ chave: x.funcionario_id, nome: x.funcionario_nome, valor: x.trabalhado_minutos, detalhe: `${x.dias_com_batida} dias` }))} />
            </Bloco>
          </Cartao>
        </div>
      </Secao>

      <div className="grid gap-8 lg:grid-cols-2">
        <Secao titulo="Banco de horas" icone={<Hourglass className="size-4" />}>
          <div className="grid grid-cols-2 gap-3">
            <Indicador rotulo="A favor da equipe" valor={formatarMinutos(bh.positivo, { sinal: true })} tom="sucesso" />
            <Indicador rotulo="Horas devidas" valor={formatarMinutos(bh.negativo)} tom={bh.negativo ? 'perigo' : undefined} />
          </div>
          <Cartao titulo="Maiores saldos (positivos e negativos)">
            <Bloco q={banco}>
              <GraficoRanking rotuloA11y="Saldo do banco de horas por funcionário" formatar={(m) => formatarMinutos(m, { sinal: true })} vazio="Todos com saldo zerado." linhas={bh.linhas.map((x) => ({ chave: x.funcionario_id, nome: x.funcionario_nome, valor: x.saldo_minutos }))} />
            </Bloco>
          </Cartao>
        </Secao>

        <Secao titulo="Escala" icone={<CalendarOff className="size-4" />}>
          <Cartao titulo="Quem mais folgou" sobrancelha={inicioEscala !== inicio ? `de ${formatarData(inicioEscala)} (máx. 93 dias)` : undefined}>
            <Bloco q={escala}>
              <GraficoRanking rotuloA11y="Folgas por funcionário" formatar={(n) => String(n)} vazio="Ninguém de folga na escala no período." linhas={folgas.map((x) => ({ chave: x.funcionario_id, nome: x.funcionario_nome, valor: x.folgas + x.banco_horas, detalhe: x.setor }))} />
            </Bloco>
          </Cartao>
        </Secao>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Secao titulo="Comissão" icone={<Coins className="size-4" />}>
          <Cartao titulo="Base distribuída nos últimos fechamentos">
            <Bloco q={fechamentos}>
              {com.length ? (
                <GraficoColunas pontos={com} formatar={formatarCentavos} formatarEixo={reaisCurto} rotuloA11y="Base distribuída por fechamento de comissão" />
              ) : (
                <p className="text-sm text-lavanda">Nenhum fechamento de comissão ainda.</p>
              )}
            </Bloco>
          </Cartao>
        </Secao>

        <Secao titulo="Manutenção" icone={<Wrench className="size-4" />}>
          <div className="grid grid-cols-3 gap-3">
            <Indicador rotulo="Em aberto" valor={mn.abertas} />
            <Indicador rotulo="Concluídas" valor={mn.concluidas} tom="sucesso" />
            <Indicador rotulo="Gasto / previsto" valor={mn.previsto ? `${Math.round((mn.gasto / mn.previsto) * 100)}%` : '—'} tom={mn.gasto > mn.previsto && mn.previsto > 0 ? 'perigo' : undefined} />
          </div>
          <Cartao titulo="Gasto por localização">
            <Bloco q={manutencoes}>
              <GraficoRanking
                rotuloA11y="Gasto em notas por localização, com o preço médio previsto"
                formatar={formatarCentavos}
                rotuloReferencia="Preço médio previsto"
                vazio="Nenhuma manutenção cadastrada."
                linhas={mn.porLocal.map((x) => ({ chave: x.localizacao, nome: x.localizacao, valor: x.gasto, referencia: x.orcamento, detalhe: `${x.qtd} manutenção(ões)` }))}
              />
            </Bloco>
          </Cartao>
        </Secao>
      </div>
    </div>
  )
}

/**
 * /manutencao — manutenções da casa: qual é, onde (localização), preço médio do material (orçamento), prioridade, datas
 * de início e finalização e situação. Notas fiscais (valor + foto/PDF) somadas para mostrar se o gasto está dentro do
 * orçamento. Resumo do preço médio por localização. L G A M veem; G A M editam.
 */
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { FileText, Paperclip, Pencil, Plus, Receipt, Trash2, Wrench, X } from 'lucide-react'
import type { Manutencao, NotaManutencao, PrioridadeManutencao, StatusManutencao } from '@/tipos/banco'
import {
  AreaTexto,
  Botao,
  CabecalhoPagina,
  Campo,
  Carregando,
  Cartao,
  Entrada,
  EntradaData,
  EntradaMoeda,
  ErroCarga,
  FOCO,
  Indicador,
  Modal,
  Selecao,
  Selo,
  Vazio,
  type Tom,
} from '@/componentes/ui'
import { useAvisos } from '@/componentes/avisos'
import { prepararArquivos, SeletorArquivos, type ArquivoFila } from '@/componentes/dominio/Ocorrencias'
import {
  ROTULO_PRIORIDADE,
  ROTULO_STATUS_MANUTENCAO,
  resumoPorLocalizacao,
  useAdicionarNota,
  useExcluirManutencao,
  useManutencoes,
  useRemoverNota,
  useSalvarManutencao,
  type DadosManutencao,
} from '@/consultas/manutencoes'
import { useUrlAnexo } from '@/consultas/ocorrencias'
import { useContextoEmpresa } from '@/consultas/funcionarios'
import { usePerfil } from '@/lib/sessao'
import { podeOperar } from '@/lib/permissoes'
import { formatarCentavos, formatarData } from '@/lib/formato'

const TOM_PRIORIDADE: Record<PrioridadeManutencao, Tom> = { urgente: 'perigo', alta: 'alerta', media: 'ouro', baixa: 'neutro' }
const TOM_STATUS: Record<StatusManutencao, Tom> = { planejada: 'neutro', em_andamento: 'info', concluida: 'sucesso', cancelada: 'neutro' }

/** situação do gasto frente ao orçamento */
function frenteOrcamento(m: Manutencao): { tom: Tom; texto: string; pct: number } {
  if (!m.orcamento_centavos) return { tom: 'neutro', texto: 'Sem preço médio', pct: 0 }
  const pct = Math.round((m.gasto_centavos / m.orcamento_centavos) * 100)
  if (m.gasto_centavos > m.orcamento_centavos)
    return { tom: 'perigo', texto: `${formatarCentavos(m.gasto_centavos - m.orcamento_centavos)} acima da média`, pct }
  return { tom: pct >= 90 ? 'alerta' : 'sucesso', texto: `Dentro da média (${pct}%)`, pct }
}

export function PaginaManutencao() {
  const perfil = usePerfil()
  const editar = podeOperar(perfil.papel)
  const lista = useManutencoes()
  const [editando, setEditando] = useState<Manutencao | null | 'nova'>(null)
  const [status, setStatus] = useState<'abertas' | StatusManutencao | 'todas'>('abertas')
  const [local, setLocal] = useState('')

  const todas = useMemo(() => lista.data ?? [], [lista.data])
  const locais = useMemo(() => [...new Set(todas.map((m) => m.localizacao.trim()))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [todas])
  const filtradas = todas.filter(
    (m) =>
      (status === 'todas' || (status === 'abertas' ? m.status === 'planejada' || m.status === 'em_andamento' : m.status === status)) &&
      (!local || m.localizacao.trim() === local),
  )
  const abertas = todas.filter((m) => m.status === 'planejada' || m.status === 'em_andamento')
  const acima = todas.filter((m) => m.status !== 'cancelada' && m.orcamento_centavos > 0 && m.gasto_centavos > m.orcamento_centavos)
  const ativas = todas.filter((m) => m.status !== 'cancelada')
  const orcamentoTotal = ativas.reduce((s, m) => s + m.orcamento_centavos, 0)
  const gastoTotal = ativas.reduce((s, m) => s + m.gasto_centavos, 0)
  const porLocal = useMemo(() => resumoPorLocalizacao(todas), [todas])

  return (
    <div className="mx-auto w-full max-w-7xl">
      <CabecalhoPagina
        sobrancelha="Casa"
        titulo={
          <>
            Manutenção <span className="titulo-italico">da casa</span>
          </>
        }
        subtitulo="O que precisa ser feito, onde, quanto deve custar e quanto já foi gasto em notas fiscais."
        acoes={
          editar && (
            <Botao icone={<Plus aria-hidden className="size-4" />} onClick={() => setEditando('nova')}>
              Nova manutenção
            </Botao>
          )
        }
      />

      {lista.isLoading ? (
        <Carregando texto="Carregando as manutenções…" />
      ) : lista.error ? (
        <ErroCarga erro={lista.error} aoTentar={() => void lista.refetch()} />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Indicador rotulo="Em aberto" valor={abertas.length} detalhe={`${abertas.filter((m) => m.prioridade === 'urgente').length} urgente(s)`} tom={abertas.some((m) => m.prioridade === 'urgente') ? 'alerta' : undefined} />
            <Indicador rotulo="Preço médio previsto" valor={formatarCentavos(orcamentoTotal)} detalhe="soma dos orçamentos" />
            <Indicador rotulo="Gasto em notas" valor={formatarCentavos(gastoTotal)} tom={gastoTotal > orcamentoTotal && orcamentoTotal > 0 ? 'perigo' : 'sucesso'} detalhe={orcamentoTotal ? `${Math.round((gastoTotal / orcamentoTotal) * 100)}% do previsto` : 'sem orçamento'} />
            <Indicador rotulo="Acima da média" valor={acima.length} tom={acima.length ? 'perigo' : undefined} detalhe="manutenções que passaram do orçamento" />
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <Campo rotulo="Situação" htmlFor="mn-status">
                  <Selecao id="mn-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
                    <option value="abertas">Em aberto</option>
                    <option value="em_andamento">Em andamento</option>
                    <option value="planejada">Planejadas</option>
                    <option value="concluida">Concluídas</option>
                    <option value="cancelada">Canceladas</option>
                    <option value="todas">Todas</option>
                  </Selecao>
                </Campo>
                <Campo rotulo="Localização" htmlFor="mn-local">
                  <Selecao id="mn-local" value={local} onChange={(e) => setLocal(e.target.value)}>
                    <option value="">Todas</option>
                    {locais.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </Selecao>
                </Campo>
              </div>
              {filtradas.length === 0 ? (
                <Vazio
                  icone={<Wrench className="size-8" />}
                  titulo={todas.length ? 'Nenhuma manutenção com esses filtros' : 'Nenhuma manutenção cadastrada'}
                  descricao={todas.length ? undefined : 'Cadastre o que precisa ser feito, onde e o preço médio do material.'}
                />
              ) : (
                filtradas.map((m) => <CartaoManutencao key={m.id} m={m} editar={editar} aoEditar={() => setEditando(m)} />)
              )}
            </div>

            <Cartao sobrancelha="Por localização" titulo="Preço médio" semPreenchimento>
              {porLocal.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-lavanda">Aparece quando houver manutenções cadastradas.</p>
              ) : (
                <table className="w-full text-sm" data-teste="por-localizacao">
                  <thead>
                    <tr className="bg-cartao-2/70 text-[11px] font-bold tracking-[0.12em] text-lavanda uppercase">
                      <th scope="col" className="px-4 py-2 text-left">Local</th>
                      <th scope="col" className="px-2 py-2 text-right">Médio previsto</th>
                      <th scope="col" className="px-4 py-2 text-right">Médio gasto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {porLocal.map((x) => (
                      <tr key={x.localizacao} className="border-t border-borda">
                        <td className="px-4 py-2.5">
                          <p className="font-semibold text-creme">{x.localizacao}</p>
                          <p className="text-xs whitespace-nowrap text-lavanda">{x.qtd} manutenção(ões)</p>
                        </td>
                        <td className="numero px-2 py-2.5 text-right whitespace-nowrap">{formatarCentavos(x.orcamentoMedio)}</td>
                        <td className={clsx('numero px-4 py-2.5 text-right font-semibold whitespace-nowrap', x.gastoMedio > x.orcamentoMedio && x.orcamentoMedio > 0 ? 'text-perigo' : 'text-creme')}>
                          {formatarCentavos(x.gastoMedio)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Cartao>
          </div>
        </>
      )}

      {editando && <ModalManutencao manutencao={editando === 'nova' ? null : editando} aoFechar={() => setEditando(null)} locais={locais} />}
    </div>
  )
}

function CartaoManutencao({ m, editar, aoEditar }: { m: Manutencao; editar: boolean; aoEditar(): void }) {
  const avisos = useAvisos()
  const excluir = useExcluirManutencao()
  const [lancando, setLancando] = useState(false)
  const f = frenteOrcamento(m)
  const barra = m.orcamento_centavos ? Math.min(100, Math.round((m.gasto_centavos / m.orcamento_centavos) * 100)) : 0

  async function apagar() {
    if (!(await avisos.confirmar({ titulo: `Excluir "${m.titulo}"?`, mensagem: 'As notas fiscais e os arquivos também são apagados.', textoConfirmar: 'Excluir', perigo: true }))) return
    try {
      await excluir.mutateAsync(m.id)
      avisos.sucesso('Manutenção excluída')
    } catch (e) {
      avisos.erro(e)
    }
  }

  return (
    <Cartao
      sobrancelha={m.localizacao}
      titulo={m.titulo}
      acoes={
        editar && (
          <span className="flex gap-1">
            <Botao variante="fantasma" tamanho="p" aria-label={`Editar ${m.titulo}`} icone={<Pencil aria-hidden className="size-4" />} onClick={aoEditar} />
            <Botao variante="fantasma" tamanho="p" aria-label={`Excluir ${m.titulo}`} icone={<Trash2 aria-hidden className="size-4" />} disabled={excluir.isPending} onClick={() => void apagar()} />
          </span>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Selo tom={TOM_PRIORIDADE[m.prioridade]}>Prioridade {ROTULO_PRIORIDADE[m.prioridade].toLowerCase()}</Selo>
        <Selo tom={TOM_STATUS[m.status]}>{ROTULO_STATUS_MANUTENCAO[m.status]}</Selo>
        <span className="text-xs text-lavanda">
          {m.data_inicio ? `Início ${formatarData(m.data_inicio)}` : 'Sem data de início'}
          {m.data_fim ? ` · Fim ${formatarData(m.data_fim)}` : ''}
        </span>
      </div>
      {m.descricao && <p className="mt-2 text-sm text-lavanda">{m.descricao}</p>}

      <div className="mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-lavanda">
            Gasto <b className="numero text-creme">{formatarCentavos(m.gasto_centavos)}</b> de <span className="numero">{formatarCentavos(m.orcamento_centavos)}</span> (preço médio)
          </span>
          <Selo tom={f.tom}>{f.texto}</Selo>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-cartao-2" role="presentation">
          <div className={clsx('h-full rounded-full', f.tom === 'perigo' ? 'bg-perigo' : f.tom === 'alerta' ? 'bg-alerta' : 'bg-ouro')} style={{ width: `${barra}%` }} />
        </div>
      </div>

      <div className="mt-4 border-t border-borda pt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-xs font-bold tracking-[0.12em] text-lavanda uppercase">Notas fiscais ({m.notas.length})</p>
          {editar && !lancando && (
            <Botao variante="secundario" tamanho="p" icone={<Receipt aria-hidden className="size-4" />} onClick={() => setLancando(true)}>
              Lançar nota
            </Botao>
          )}
        </div>
        {m.notas.length === 0 && !lancando && <p className="text-sm text-lavanda">Nenhuma nota lançada.</p>}
        <ul className="flex flex-col divide-y divide-borda">
          {m.notas.map((n) => (
            <LinhaNota key={n.id} n={n} editar={editar} />
          ))}
        </ul>
        {lancando && <NovaNota manutencaoId={m.id} aoFechar={() => setLancando(false)} />}
      </div>
    </Cartao>
  )
}

function LinhaNota({ n, editar }: { n: NotaManutencao; editar: boolean }) {
  const avisos = useAvisos()
  const remover = useRemoverNota()
  const [abrir, setAbrir] = useState(false)
  const url = useUrlAnexo(abrir ? n.caminho : null)
  const pdf = !!n.caminho && /\.pdf$/i.test(n.caminho)
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <span className="min-w-0 flex-1">
        <span className="font-semibold text-creme">{n.descricao || 'Nota fiscal'}</span>
        {n.data && <span className="text-xs text-lavanda"> · {formatarData(n.data)}</span>}
      </span>
      {n.caminho && (
        <Botao variante="fantasma" tamanho="p" icone={pdf ? <FileText aria-hidden className="size-4" /> : <Paperclip aria-hidden className="size-4" />} onClick={() => setAbrir(true)}>
          {n.nome_arquivo ?? 'Arquivo'}
        </Botao>
      )}
      <span className="numero font-semibold text-creme">{formatarCentavos(n.valor_centavos)}</span>
      {editar && (
        <Botao
          variante="fantasma"
          tamanho="p"
          aria-label="Remover nota"
          icone={<X aria-hidden className="size-4" />}
          disabled={remover.isPending}
          onClick={async () => {
            if (!(await avisos.confirmar({ titulo: 'Remover esta nota?', textoConfirmar: 'Remover', perigo: true }))) return
            try {
              await remover.mutateAsync(n.id)
            } catch (e) {
              avisos.erro(e)
            }
          }}
        />
      )}
      <Modal aberto={abrir} aoFechar={() => setAbrir(false)} titulo={n.nome_arquivo ?? 'Nota fiscal'} largura="g">
        {url.isLoading ? (
          <Carregando texto="Abrindo…" />
        ) : url.error ? (
          <ErroCarga erro={url.error} />
        ) : pdf ? (
          <a href={url.data} target="_blank" rel="noreferrer" className={clsx('text-ouro-claro underline', FOCO)}>
            Abrir o PDF em outra aba
          </a>
        ) : (
          url.data && <img src={url.data} alt={n.descricao ?? 'Nota fiscal'} className="mx-auto max-h-[70dvh] w-auto rounded-entrada" />
        )}
      </Modal>
    </li>
  )
}

function NovaNota({ manutencaoId, aoFechar }: { manutencaoId: string; aoFechar(): void }) {
  const avisos = useAvisos()
  const { hoje } = useContextoEmpresa()
  const adicionar = useAdicionarNota()
  const [valor, setValor] = useState<number | null>(null)
  const [descricao, setDescricao] = useState('')
  const [data, setData] = useState<string | null>(hoje)
  const [arquivo, setArquivo] = useState<ArquivoFila | null>(null)
  const [preparando, setPreparando] = useState(false)
  const id = `nota-${manutencaoId}`

  async function escolher(arquivos: File[]) {
    setPreparando(true)
    try {
      const { prontos, erros } = await prepararArquivos(arquivos.slice(0, 1))
      erros.forEach((e) => avisos.erro(e))
      if (prontos[0]) setArquivo(prontos[0])
    } finally {
      setPreparando(false)
    }
  }

  async function salvar() {
    if (valor == null || valor < 0) return avisos.erro('Informe o valor da nota')
    try {
      await adicionar.mutateAsync({ manutencaoId, valorCentavos: valor, descricao: descricao.trim() || null, data, arquivo: arquivo?.blob ?? null, nomeArquivo: arquivo?.nome ?? null })
      avisos.sucesso('Nota lançada')
      aoFechar()
    } catch (e) {
      avisos.erro(e)
    }
  }

  return (
    <div className="mt-3 grid gap-3 rounded-entrada border border-borda bg-cartao-2/40 p-3 sm:grid-cols-3" data-teste="nova-nota">
      <Campo rotulo="Valor" htmlFor={`${id}-v`} obrigatorio>
        <EntradaMoeda id={`${id}-v`} centavos={valor} aoMudar={setValor} />
      </Campo>
      <Campo rotulo="Descrição" htmlFor={`${id}-d`}>
        <Entrada id={`${id}-d`} value={descricao} maxLength={200} placeholder="Ex.: Tinta, mão de obra" onChange={(e) => setDescricao(e.target.value)} />
      </Campo>
      <Campo rotulo="Data" htmlFor={`${id}-dt`}>
        <EntradaData id={`${id}-dt`} valor={data} aoMudar={setData} />
      </Campo>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-3">
        {arquivo ? (
          <span className="flex items-center gap-2 text-sm text-creme">
            <Paperclip aria-hidden className="size-4 text-lavanda" />
            {arquivo.nome}
            <Botao variante="fantasma" tamanho="p" aria-label="Tirar arquivo" icone={<X aria-hidden className="size-4" />} onClick={() => setArquivo(null)} />
          </span>
        ) : (
          <SeletorArquivos aoEscolher={(a) => void escolher(a)} desabilitado={preparando} compacto />
        )}
        <span className="ml-auto flex gap-2">
          <Botao variante="fantasma" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao carregando={adicionar.isPending} disabled={preparando} onClick={() => void salvar()}>
            Lançar
          </Botao>
        </span>
      </div>
    </div>
  )
}

function ModalManutencao({ manutencao, aoFechar, locais }: { manutencao: Manutencao | null; aoFechar(): void; locais: string[] }) {
  const avisos = useAvisos()
  const salvar = useSalvarManutencao()
  const [d, setD] = useState<DadosManutencao>(() => ({
    titulo: manutencao?.titulo ?? '',
    descricao: manutencao?.descricao ?? null,
    localizacao: manutencao?.localizacao ?? '',
    orcamentoCentavos: manutencao?.orcamento_centavos ?? 0,
    prioridade: manutencao?.prioridade ?? 'media',
    status: manutencao?.status ?? 'planejada',
    dataInicio: manutencao?.data_inicio ?? null,
    dataFim: manutencao?.data_fim ?? null,
  }))
  const [tentou, setTentou] = useState(false)
  const mudar = (p: Partial<DadosManutencao>) => setD((x) => ({ ...x, ...p }))
  const erros = {
    titulo: !d.titulo.trim() ? 'Informe qual é a manutenção' : null,
    localizacao: !d.localizacao.trim() ? 'Informe a localização' : null,
    datas: d.dataInicio && d.dataFim && d.dataFim < d.dataInicio ? 'A finalização não pode ser antes do início' : null,
  }

  async function enviar() {
    setTentou(true)
    const primeiro = Object.values(erros).find(Boolean)
    if (primeiro) return avisos.erro(primeiro)
    try {
      await salvar.mutateAsync({ id: manutencao?.id, dados: { ...d, titulo: d.titulo.trim(), localizacao: d.localizacao.trim(), descricao: d.descricao?.trim() || null } })
      avisos.sucesso(manutencao ? 'Manutenção atualizada' : 'Manutenção cadastrada')
      aoFechar()
    } catch (e) {
      avisos.erro(e)
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="m"
      titulo={manutencao ? 'Editar manutenção' : 'Nova manutenção'}
      rodape={
        <>
          <Botao variante="secundario" onClick={aoFechar}>
            Cancelar
          </Botao>
          <Botao carregando={salvar.isPending} onClick={() => void enviar()}>
            Salvar
          </Botao>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Campo rotulo="Qual é a manutenção" htmlFor="mn-titulo" obrigatorio erro={tentou ? erros.titulo : null}>
            <Entrada id="mn-titulo" value={d.titulo} maxLength={120} placeholder="Ex.: Troca do filtro da coifa" onChange={(e) => mudar({ titulo: e.target.value })} />
          </Campo>
        </div>
        <Campo rotulo="Localização" htmlFor="mn-loc" obrigatorio erro={tentou ? erros.localizacao : null} ajuda="Onde: Cozinha, Salão, Areia, Bar…">
          <Entrada id="mn-loc" list="mn-locais" value={d.localizacao} maxLength={80} onChange={(e) => mudar({ localizacao: e.target.value })} />
          <datalist id="mn-locais">
            {locais.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Campo>
        <Campo rotulo="Preço médio do material" htmlFor="mn-orc" ajuda="O orçamento esperado. As notas lançadas são comparadas com ele.">
          <EntradaMoeda id="mn-orc" centavos={d.orcamentoCentavos} aoMudar={(c) => mudar({ orcamentoCentavos: c ?? 0 })} />
        </Campo>
        <Campo rotulo="Prioridade" htmlFor="mn-pri">
          <Selecao id="mn-pri" value={d.prioridade} onChange={(e) => mudar({ prioridade: e.target.value as PrioridadeManutencao })}>
            {(['urgente', 'alta', 'media', 'baixa'] as const).map((p) => (
              <option key={p} value={p}>
                {ROTULO_PRIORIDADE[p]}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Situação" htmlFor="mn-st">
          <Selecao id="mn-st" value={d.status} onChange={(e) => mudar({ status: e.target.value as StatusManutencao })}>
            {(['planejada', 'em_andamento', 'concluida', 'cancelada'] as const).map((s) => (
              <option key={s} value={s}>
                {ROTULO_STATUS_MANUTENCAO[s]}
              </option>
            ))}
          </Selecao>
        </Campo>
        <Campo rotulo="Data de início" htmlFor="mn-ini">
          <EntradaData id="mn-ini" valor={d.dataInicio} aoMudar={(v) => mudar({ dataInicio: v })} />
        </Campo>
        <Campo rotulo="Data de finalização" htmlFor="mn-fim" erro={tentou ? erros.datas : null}>
          <EntradaData id="mn-fim" valor={d.dataFim} min={d.dataInicio ?? undefined} aoMudar={(v) => mudar({ dataFim: v })} />
        </Campo>
        <div className="sm:col-span-2">
          <Campo rotulo="Detalhes" htmlFor="mn-desc">
            <AreaTexto id="mn-desc" rows={3} value={d.descricao ?? ''} onChange={(e) => mudar({ descricao: e.target.value })} placeholder="O que fazer, fornecedor, observações…" />
          </Campo>
        </div>
      </div>
    </Modal>
  )
}

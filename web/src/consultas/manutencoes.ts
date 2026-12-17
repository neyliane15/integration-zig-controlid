/**
 * Manutenção: lista (com notas e gasto), salvar, excluir, notas fiscais. Arquivos no bucket privado
 * `funcionarios-documentos`, pasta `<empresa>/manutencoes/<id>/` (upload → `manutencao_adicionar_nota`;
 * remover → RPC → storage.remove).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { CotacaoMaterial, Manutencao, PrioridadeManutencao, StatusManutencao } from '@/tipos/banco'
import { chamarRpc, exigir, supabase } from '@/lib/supabase'
import { chaves, invalidar } from '@/lib/consultas'
import { useEmpresaAtual } from '@/lib/sessao'
import { BUCKET_DOCUMENTOS } from './ocorrencias'

const num = (v: unknown) => Number(v) || 0

export function useManutencoes() {
  const { empresaId } = useEmpresaAtual()
  return useQuery({
    queryKey: chaves.manutencoes(empresaId),
    enabled: !!empresaId,
    queryFn: async (): Promise<Manutencao[]> =>
      ((await chamarRpc('manutencoes_listar', { p_empresa: empresaId })) ?? []).map((m) => ({
        ...m,
        orcamento_centavos: num(m.orcamento_centavos),
        gasto_centavos: num(m.gasto_centavos),
        materiais_centavos: num(m.materiais_centavos),
        previsto_centavos: num(m.previsto_centavos ?? m.orcamento_centavos),
        materiais: (m.materiais ?? []).map((x) => ({
          ...x,
          quantidade: num(x.quantidade),
          preco_medio_centavos: num(x.preco_medio_centavos),
          total_centavos: num(x.total_centavos),
          cotacoes: (x.cotacoes ?? []).map((c) => ({ ...c, preco_centavos: num(c.preco_centavos) })),
        })),
        notas: (m.notas ?? []).map((n) => ({ ...n, valor_centavos: num(n.valor_centavos) })),
      })),
  })
}

export interface DadosManutencao {
  titulo: string
  descricao: string | null
  localizacao: string
  orcamentoCentavos: number
  prioridade: PrioridadeManutencao
  status: StatusManutencao
  dataInicio: string | null
  dataFim: string | null
}

export function useSalvarManutencao() {
  const qc = useQueryClient()
  const { empresaId } = useEmpresaAtual()
  return useMutation({
    mutationFn: (a: { id?: string | null; dados: DadosManutencao }) =>
      chamarRpc('manutencao_salvar', {
        p_titulo: a.dados.titulo,
        p_localizacao: a.dados.localizacao,
        p_orcamento_centavos: a.dados.orcamentoCentavos,
        p_prioridade: a.dados.prioridade,
        p_status: a.dados.status,
        p_data_inicio: a.dados.dataInicio,
        p_data_fim: a.dados.dataFim,
        p_descricao: a.dados.descricao,
        p_manutencao: a.id ?? null,
        p_empresa: empresaId,
      }),
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

export function useExcluirManutencao() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const caminhos = (await chamarRpc('manutencao_excluir', { p_manutencao: id })) ?? []
      if (caminhos.length) await supabase.storage.from(BUCKET_DOCUMENTOS).remove(caminhos)
    },
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

function extensao(tipo: string): string {
  return tipo === 'application/pdf' ? 'pdf' : tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg'
}

/** Lança a nota: envia o arquivo (se houver) e registra; desfaz o upload se o registro falhar. */
export function useAdicionarNota() {
  const qc = useQueryClient()
  const { empresaId } = useEmpresaAtual()
  return useMutation({
    mutationFn: async (a: {
      manutencaoId: string
      valorCentavos: number
      descricao: string | null
      data: string | null
      arquivo?: Blob | null
      nomeArquivo?: string | null
    }) => {
      let caminho: string | null = null
      if (a.arquivo) {
        if (!empresaId) throw new Error('Informe a empresa')
        const tipo = a.arquivo.type || 'image/jpeg'
        const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : String(Date.now())
        caminho = `${empresaId}/manutencoes/${a.manutencaoId}/${id}.${extensao(tipo)}`
        exigir(await supabase.storage.from(BUCKET_DOCUMENTOS).upload(caminho, a.arquivo, { contentType: tipo, upsert: false }))
      }
      try {
        return await chamarRpc('manutencao_adicionar_nota', {
          p_manutencao: a.manutencaoId,
          p_valor_centavos: a.valorCentavos,
          p_descricao: a.descricao,
          p_data: a.data,
          p_caminho: caminho,
          p_nome_arquivo: a.nomeArquivo ?? null,
        })
      } catch (e) {
        if (caminho) await supabase.storage.from(BUCKET_DOCUMENTOS).remove([caminho])
        throw e
      }
    },
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

export function useSalvarMaterial() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (a: {
      manutencaoId: string
      id?: string | null
      nome: string
      quantidade: number
      unidade: string
      cotacoes: CotacaoMaterial[]
      precoCentavos: number | null
    }) =>
      chamarRpc('manutencao_salvar_material', {
        p_manutencao: a.manutencaoId,
        p_nome: a.nome,
        p_quantidade: a.quantidade,
        p_unidade: a.unidade,
        p_cotacoes: a.cotacoes,
        p_preco_centavos: a.precoCentavos,
        p_material: a.id ?? null,
      }),
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

export function useRemoverMaterial() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => chamarRpc('manutencao_remover_material', { p_material: id }),
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

/** Onde pesquisar o preço do material (abre a busca da loja em outra aba). A região vai na busca do Google Shopping. */
export function linksPesquisaPreco(material: string, regiao: string | null) {
  const q = encodeURIComponent(material.trim())
  const comRegiao = encodeURIComponent(`${material.trim()}${regiao ? ` ${regiao}` : ''}`)
  return [
    { loja: 'Leroy Merlin', url: `https://www.leroymerlin.com.br/search?term=${q}` },
    { loja: 'Mercado Livre', url: `https://lista.mercadolivre.com.br/${q}` },
    { loja: 'Google Shopping (sua região)', url: `https://www.google.com/search?tbm=shop&q=${comRegiao}` },
  ]
}

export function useRemoverNota() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (notaId: string) => {
      const caminho = await chamarRpc('manutencao_remover_nota', { p_nota: notaId })
      if (caminho) await supabase.storage.from(BUCKET_DOCUMENTOS).remove([caminho])
    },
    onSuccess: () => invalidar(qc, 'manutencoes'),
  })
}

export const ROTULO_PRIORIDADE: Record<PrioridadeManutencao, string> = {
  urgente: 'Urgente',
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
}
export const ROTULO_STATUS_MANUTENCAO: Record<StatusManutencao, string> = {
  planejada: 'Planejada',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
}

/** Resumo por localização: quantas manutenções, preço médio do material (orçamento) e gasto médio (notas). */
export function resumoPorLocalizacao(lista: Manutencao[]) {
  const mapa = new Map<string, { localizacao: string; qtd: number; orcamento: number; gasto: number }>()
  for (const m of lista) {
    if (m.status === 'cancelada') continue
    const chave = m.localizacao.trim().toLocaleLowerCase('pt-BR')
    const x = mapa.get(chave) ?? { localizacao: m.localizacao.trim(), qtd: 0, orcamento: 0, gasto: 0 }
    x.qtd += 1
    x.orcamento += m.previsto_centavos
    x.gasto += m.gasto_centavos
    mapa.set(chave, x)
  }
  return [...mapa.values()]
    .map((x) => ({ ...x, orcamentoMedio: Math.round(x.orcamento / x.qtd), gastoMedio: Math.round(x.gasto / x.qtd) }))
    .sort((a, b) => b.gasto - a.gasto || a.localizacao.localeCompare(b.localizacao, 'pt-BR'))
}

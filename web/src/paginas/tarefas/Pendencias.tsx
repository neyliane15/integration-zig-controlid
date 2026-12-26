/**
 * Tarefas abertas de outros dias: atrasadas e próximas. Clicar leva ao dia da tarefa na página de Tarefas.
 */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import { AlarmClock, CalendarClock, ChevronDown } from 'lucide-react'
import { FOCO, Selo } from '@/componentes/ui'
import type { TarefaPendente } from '@/consultas/tarefas'
import { formatarDataCurta } from '@/lib/formato'
import { rotuloDiaSemana } from '@/lib/rotulos'
import { estaAtrasada } from '@/lib/tarefas'
import { SeloPrioridade } from './comum'

function diaSemana(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  return rotuloDiaSemana[new Date(Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay()] ?? ''
}

/** Separa as abertas em atrasadas e próximas, sem as do dia que já está na tela. */
export function separarPendentes(lista: TarefaPendente[], hoje: string, agora: string, diaTela: string | null) {
  const fora = lista.filter((t) => t.data !== diaTela)
  return {
    atrasadas: fora.filter((t) => estaAtrasada(t, hoje, agora)).sort((a, b) => b.data.localeCompare(a.data)),
    proximas: fora.filter((t) => t.data > hoje),
  }
}

export function ListaPendentes({ tarefas, vazio }: { tarefas: TarefaPendente[]; vazio?: string }) {
  if (tarefas.length === 0) return vazio ? <p className="px-1 py-2 text-sm text-lavanda">{vazio}</p> : null
  return (
    <ul className="flex flex-col">
      {tarefas.map((t) => (
        <li key={t.id}>
          <Link
            to={`/tarefas?data=${t.data}`}
            className={clsx('flex items-center gap-3 rounded-entrada px-2 py-2 text-sm transition-colors hover:bg-cartao-2', FOCO)}
          >
            <span className="numero w-[88px] shrink-0 text-xs text-lavanda">
              {diaSemana(t.data).slice(0, 3)} {formatarDataCurta(t.data)}
              {t.horario_limite ? ` ${t.horario_limite.slice(0, 5)}` : ''}
            </span>
            <span className="min-w-0 flex-1 truncate text-creme">{t.titulo}</span>
            <SeloPrioridade prioridade={t.prioridade} />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** Bloco da página de Tarefas: duas listas recolhíveis. */
export function BlocoPendencias({
  atrasadas,
  proximas,
  abrirAtrasadas,
}: {
  atrasadas: TarefaPendente[]
  proximas: TarefaPendente[]
  abrirAtrasadas?: boolean
}) {
  if (atrasadas.length === 0 && proximas.length === 0) return null
  return (
    <div className="mb-5 flex flex-col gap-2">
      {atrasadas.length > 0 && (
        <Recolhivel
          tom="perigo"
          icone={<AlarmClock aria-hidden className="size-4" />}
          titulo={`${atrasadas.length} atrasada${atrasadas.length > 1 ? 's' : ''} de outros dias`}
          inicial={!!abrirAtrasadas}
        >
          <ListaPendentes tarefas={atrasadas} />
        </Recolhivel>
      )}
      {proximas.length > 0 && (
        <Recolhivel
          tom="info"
          icone={<CalendarClock aria-hidden className="size-4" />}
          titulo={`${proximas.length} próxima${proximas.length > 1 ? 's' : ''} (já marcada${proximas.length > 1 ? 's' : ''} para outros dias)`}
          inicial={false}
        >
          <ListaPendentes tarefas={proximas} />
        </Recolhivel>
      )}
    </div>
  )
}

function Recolhivel({
  tom,
  icone,
  titulo,
  inicial,
  children,
}: {
  tom: 'perigo' | 'info'
  icone: React.ReactNode
  titulo: string
  inicial: boolean
  children: React.ReactNode
}) {
  const [aberto, setAberto] = useState(inicial)
  return (
    <div className="rounded-cartao border border-borda bg-cartao shadow-cartao">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
        className={clsx('flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-creme', FOCO)}
      >
        <Selo tom={tom}>{icone}</Selo>
        <span className="flex-1">{titulo}</span>
        <ChevronDown aria-hidden className={clsx('size-4 text-lavanda transition-transform', aberto && 'rotate-180')} />
      </button>
      {aberto && <div className="border-t border-borda px-2 py-2">{children}</div>}
    </div>
  )
}

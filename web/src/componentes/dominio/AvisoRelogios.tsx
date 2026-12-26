/**
 * Aviso discreto de relógio de ponto parado (RHiD): uma linha com bolinha vermelha e o (i) explicando o que fazer.
 */
import { Dica } from '@/componentes/ui'
import { useRelogiosSemComunicacao } from '@/consultas/painel'

function quando(iso: string): string {
  const d = new Date(iso)
  const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  return `${dia} às ${hora}`
}

export function AvisoRelogios({ empresaId, className }: { empresaId: string | null; className?: string }) {
  const r = useRelogiosSemComunicacao(empresaId)
  const lista = r.data ?? []
  if (!lista.length) return null
  return (
    <div role="status" className={className}>
      <p className="flex items-start gap-2 rounded-entrada border border-perigo/30 bg-perigo/5 px-3.5 py-2 text-sm text-creme">
        <span aria-hidden className="mt-[7px] size-2 shrink-0 rounded-full bg-perigo" />
        <span className="min-w-0 flex-1 leading-snug pt-px">
          {lista.map((x, i) => (
            <span key={`${x.integracao_id}-${x.id}`}>
              {i > 0 && ' · '}
              Relógio <strong className="font-semibold">{x.nome}</strong> sem comunicação desde {quando(x.ultima_comunicacao)}
            </span>
          ))}
        </span>
        <Dica rotulo="O que fazer" className="-my-0.5 shrink-0">
          As batidas desse relógio não estão chegando ao RHiD, então não aparecem no ponto. Confira se ele está ligado, com o
          cabo de rede ou o Wi-Fi conectado e com internet. As marcações ficam guardadas nele e entram sozinhas quando ele
          voltar; se demorar, tire o AFD pela porta USB e importe em Ponto → Importar AFD.
        </Dica>
      </p>
    </div>
  )
}

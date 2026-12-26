/**
 * Cartão do painel com a nota da loja no Google e as últimas avaliações (lidas pelo N8N, integração Google).
 */
import { useState } from 'react'
import clsx from 'clsx'
import { ExternalLink, Star } from 'lucide-react'
import type { AvaliacaoGoogle, AvaliacoesGoogle } from '@/tipos/banco'
import { Cartao, FOCO } from '@/componentes/ui'
import { formatarRelativo } from '@/lib/formato'

export function Estrelas({ nota, tamanho = 'size-3.5' }: { nota: number; tamanho?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${nota.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((i) => {
        const cheio = Math.max(0, Math.min(1, nota - (i - 1)))
        return (
          <span key={i} className={clsx('relative inline-block', tamanho)} aria-hidden>
            <Star className={clsx('absolute inset-0 text-borda-forte', tamanho)} strokeWidth={1.5} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${cheio * 100}%` }}>
              <Star className={clsx('fill-alerta text-alerta', tamanho)} strokeWidth={1.5} />
            </span>
          </span>
        )
      })}
    </span>
  )
}

function Avaliacao({ a }: { a: AvaliacaoGoogle }) {
  const [inteira, setInteira] = useState(false)
  const longa = (a.texto ?? '').length > 160
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        {a.autor_foto ? (
          <img src={a.autor_foto} alt="" referrerPolicy="no-referrer" className="size-7 shrink-0 rounded-full bg-cartao-2 object-cover" />
        ) : (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-cartao-2 text-xs font-semibold text-lavanda" aria-hidden>
            {(a.autor ?? '?').slice(0, 1).toUpperCase()}
          </span>
        )}
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-creme">{a.autor ?? 'Cliente do Google'}</p>
        {a.publicada_em && <span className="shrink-0 text-xs text-lavanda">{formatarRelativo(a.publicada_em)}</span>}
      </div>
      <div className="mt-1 pl-[38px]">
        {a.nota != null && <Estrelas nota={a.nota} />}
        {a.texto && (
          <p className={clsx('mt-1 text-sm whitespace-pre-line text-lavanda', !inteira && 'line-clamp-3')}>
            {a.texto}
          </p>
        )}
        {longa && (
          <button type="button" onClick={() => setInteira((v) => !v)} className={clsx('mt-0.5 rounded text-xs font-semibold text-ouro hover:text-ouro-claro', FOCO)}>
            {inteira ? 'Mostrar menos' : 'Ler tudo'}
          </button>
        )}
      </div>
    </li>
  )
}

export function CartaoAvaliacoesGoogle({ g }: { g: AvaliacoesGoogle }) {
  const lido = g.nota != null
  return (
    <Cartao
      sobrancelha="Google"
      titulo="Avaliações"
      dica="Nota média e as avaliações mais recentes da loja no Google Maps. O N8N atualiza a cada 6 horas."
      acoes={
        g.url ? (
          <a
            href={g.url}
            target="_blank"
            rel="noreferrer"
            className={clsx('inline-flex items-center gap-1.5 rounded text-sm font-semibold text-ouro hover:text-ouro-claro', FOCO)}
          >
            Ver no Google
            <ExternalLink aria-hidden className="size-4" />
          </a>
        ) : undefined
      }
    >
      {!lido ? (
        <p className="text-sm text-lavanda">
          {g.ultimo_erro ? `Não deu para ler o Google: ${g.ultimo_erro}` : 'Aguardando a primeira leitura do Google (até 30 minutos depois de salvar a chave).'}
        </p>
      ) : (
        <>
          <div className="mb-4 flex items-end gap-3">
            <p className="numero font-display text-4xl leading-none text-creme">{g.nota!.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</p>
            <div className="pb-0.5">
              <Estrelas nota={g.nota!} tamanho="size-4" />
              <p className="mt-0.5 text-xs text-lavanda">{(g.total ?? 0).toLocaleString('pt-BR')} avaliações</p>
            </div>
          </div>
          {g.ultimas.length === 0 ? (
            <p className="text-sm text-lavanda">Nenhuma avaliação com texto ainda.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-borda" aria-label="Últimas avaliações">
              {g.ultimas.map((a) => (
                <Avaliacao key={a.id} a={a} />
              ))}
            </ul>
          )}
        </>
      )}
    </Cartao>
  )
}

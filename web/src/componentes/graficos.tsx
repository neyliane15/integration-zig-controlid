/**
 * Gráficos simples do app (sem biblioteca), nas cores do tema:
 * - GraficoColunas: série no tempo (uma cor = acento), escala de um eixo, dica ao passar o mouse/tocar.
 * - GraficoRanking: barras horizontais ordenadas, valor escrito no fim de cada barra; aceita negativos (lado esquerdo
 *   do zero, em terracota) e uma marca de referência por linha (ex.: previsto × gasto).
 * Uma série por gráfico (cor = identidade única); polaridade também pelo lado do zero e pelo sinal no texto.
 */
import { useState, type ReactNode } from 'react'
import clsx from 'clsx'

export interface PontoColuna {
  chave: string
  /** rótulo do eixo (curto) */
  rotulo: string
  valor: number
  /** texto da dica (rótulo completo) */
  titulo?: string
}

/** "bonito" para o topo do eixo: 1, 2, 2.5, 5 × 10^n */
function topoBonito(max: number): number {
  if (max <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(max))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p
  return 10 * p
}

export function GraficoColunas({
  pontos,
  formatar,
  formatarEixo,
  altura = 200,
  rotuloA11y,
}: {
  pontos: PontoColuna[]
  formatar(v: number): string
  formatarEixo?(v: number): string
  altura?: number
  rotuloA11y: string
}) {
  const [ativo, setAtivo] = useState<number | null>(null)
  const max = topoBonito(Math.max(0, ...pontos.map((p) => p.valor)))
  const ticks = [0, max / 2, max]
  const L = 56 // espaço do eixo
  const W = 640
  const H = altura
  const base = H - 22
  const larg = (W - L) / Math.max(1, pontos.length)
  const gap = Math.min(4, larg * 0.25)
  const passoRotulo = Math.max(1, Math.ceil(pontos.length / 10))
  const y = (v: number) => base - (Math.max(0, v) / max) * (base - 8)
  const fe = formatarEixo ?? formatar
  const a = ativo != null ? pontos[ativo] : null
  return (
    <div className="relative min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={rotuloA11y} onMouseLeave={() => setAtivo(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} className="stroke-borda" strokeWidth={1} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" className="fill-lavanda text-[11px]">
              {fe(t)}
            </text>
          </g>
        ))}
        {pontos.map((p, i) => {
          // colunas de no máximo 48 de largura, centradas na faixa (poucos pontos não viram blocos)
          const w = Math.max(1, Math.min(48, larg - gap))
          const x = L + i * larg + (larg - w) / 2
          const h = base - y(p.valor)
          const r = Math.min(4, w / 2, h)
          return (
            <g key={p.chave}>
              {h > 0 && (
                <path
                  d={`M${x},${base} V${base - h + r} Q${x},${base - h} ${x + r},${base - h} H${x + w - r} Q${x + w},${base - h} ${x + w},${base - h + r} V${base} Z`}
                  className={clsx('fill-ouro transition-opacity', ativo != null && ativo !== i && 'opacity-45')}
                />
              )}
              {i % passoRotulo === 0 && (
                <text x={x + w / 2} y={H - 6} textAnchor="middle" className="fill-lavanda text-[11px]">
                  {p.rotulo}
                </text>
              )}
              {/* alvo de toque maior que a barra */}
              <rect
                x={L + i * larg}
                y={0}
                width={larg}
                height={base}
                fill="transparent"
                onMouseEnter={() => setAtivo(i)}
                onClick={() => setAtivo(i)}
              >
                <title>{`${p.titulo ?? p.rotulo}: ${formatar(p.valor)}`}</title>
              </rect>
            </g>
          )
        })}
        <line x1={L} x2={W} y1={base} y2={base} className="stroke-borda-forte" strokeWidth={1} />
      </svg>
      {a && (
        <div
          className="pointer-events-none absolute top-1 rounded-entrada border border-borda bg-cartao px-2.5 py-1.5 text-xs shadow-cartao"
          style={{ left: `clamp(0px, calc(${(((L + (ativo! + 0.5) * larg) / W) * 100).toFixed(2)}% - 70px), calc(100% - 140px))` }}
          role="status"
        >
          <p className="text-lavanda">{a.titulo ?? a.rotulo}</p>
          <p className="numero font-semibold text-creme">{formatar(a.valor)}</p>
        </div>
      )}
    </div>
  )
}

export interface LinhaRanking {
  chave: string
  nome: string
  valor: number
  /** marca de referência (ex.: previsto); mesma escala */
  referencia?: number | null
  detalhe?: string
}

export function GraficoRanking({
  linhas,
  formatar,
  rotuloReferencia,
  vazio = 'Sem dados no período.',
  rotuloA11y,
}: {
  linhas: LinhaRanking[]
  formatar(v: number): string
  rotuloReferencia?: string
  vazio?: ReactNode
  rotuloA11y: string
}) {
  if (!linhas.length) return <p className="text-sm text-lavanda">{vazio}</p>
  const temNeg = linhas.some((l) => l.valor < 0)
  const maxPos = Math.max(0, ...linhas.map((l) => Math.max(l.valor, l.referencia ?? 0)))
  const maxNeg = Math.max(0, ...linhas.map((l) => -Math.min(0, l.valor)))
  const total = maxPos + maxNeg || 1
  const zero = (maxNeg / total) * 100
  const pct = (v: number) => (Math.abs(v) / total) * 100
  return (
    <div className="flex flex-col gap-2" role="list" aria-label={rotuloA11y}>
      {rotuloReferencia && (
        <p className="flex items-center gap-3 text-xs text-lavanda">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2.5 w-4 rounded-sm bg-ouro" /> Valor
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-3 w-0.5 bg-creme" /> {rotuloReferencia}
          </span>
        </p>
      )}
      {linhas.map((l) => (
        <div key={l.chave} role="listitem" className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate text-creme" title={l.detalhe ? `${l.nome} · ${l.detalhe}` : l.nome}>
            {l.nome}
          </span>
          <span className="relative h-3.5" title={`${l.nome}: ${formatar(l.valor)}${l.referencia != null && rotuloReferencia ? ` · ${rotuloReferencia}: ${formatar(l.referencia)}` : ''}`}>
            {temNeg && <span aria-hidden className="absolute inset-y-[-3px] w-px bg-borda-forte" style={{ left: `${zero}%` }} />}
            <span
              aria-hidden
              className={clsx('absolute inset-y-0', l.valor < 0 ? 'rounded-l bg-folga' : 'rounded-r bg-ouro')}
              style={l.valor < 0 ? { right: `${100 - zero}%`, width: `${pct(l.valor)}%` } : { left: `${zero}%`, width: `${pct(l.valor)}%` }}
            />
            {l.referencia != null && l.referencia > 0 && (
              <span aria-hidden className="absolute inset-y-[-3px] w-0.5 rounded bg-creme" style={{ left: `calc(${zero + pct(l.referencia)}% - 1px)` }} />
            )}
          </span>
          <span className={clsx('numero flex flex-col items-end text-right font-semibold whitespace-nowrap', l.valor < 0 ? 'text-perigo' : 'text-creme')}>
            {formatar(l.valor)}
            {l.referencia != null && rotuloReferencia && <span className="text-[11px] font-normal text-lavanda">de {formatar(l.referencia)}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}

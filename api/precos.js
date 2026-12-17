/**
 * GET /api/precos?q=<material> — pesquisa de preço de material de construção (função do Vercel, Node).
 * Consulta a busca pública (catálogo VTEX) de lojas que a expõem e devolve os produtos com preço:
 * { resultados: [{ loja, nome, preco_centavos, link }], lojas: [{ loja, ok, erro? }] }.
 * Só lê; não grava nada. Lojas fixas (não é um proxy aberto). O preço é o do site da loja.
 */
const LOJAS = [
  { loja: 'Telhanorte', base: 'https://www.telhanorte.com.br' },
  { loja: 'Obramax', base: 'https://www.obramax.com.br' },
]
const POR_LOJA = 6

/** Produto VTEX → resultado (só com preço e estoque). */
export function produtoParaResultado(loja, p) {
  const item = Array.isArray(p?.items) ? p.items[0] : null
  const oferta = item?.sellers?.find((s) => s?.sellerDefault)?.commertialOffer ?? item?.sellers?.[0]?.commertialOffer
  const preco = Number(oferta?.Price)
  if (!p?.productName || !Number.isFinite(preco) || preco <= 0 || Number(oferta?.AvailableQuantity) <= 0) return null
  return { loja, nome: String(p.productName).slice(0, 160), preco_centavos: Math.round(preco * 100), link: typeof p.link === 'string' ? p.link : null }
}

/** Pesquisa; sem resultado com o termo inteiro, tenta de novo com as duas primeiras palavras. */
export async function pesquisarPrecos(termo, buscar = fetch) {
  const q = String(termo ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  if (q.length < 2) return { resultados: [], lojas: [] }
  const r = await pesquisarUmaVez(q, buscar)
  const curto = q.split(' ').slice(0, 2).join(' ')
  if (r.resultados.length || curto === q) return r
  return { ...(await pesquisarUmaVez(curto, buscar)), termo_usado: curto }
}

async function pesquisarUmaVez(q, buscar) {
  const consultas = await Promise.all(
    LOJAS.map(async ({ loja, base }) => {
      const url = `${base}/api/catalog_system/pub/products/search?ft=${encodeURIComponent(q)}&_from=0&_to=${POR_LOJA * 2 - 1}`
      try {
        const r = await buscar(url, { headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (MeuDiaDeGerente)' }, signal: AbortSignal.timeout(8000) })
        if (!r.ok && r.status !== 206) return { loja, ok: false, erro: `HTTP ${r.status}`, itens: [] }
        const lista = await r.json()
        const itens = (Array.isArray(lista) ? lista : []).map((p) => produtoParaResultado(loja, p)).filter(Boolean).slice(0, POR_LOJA)
        return { loja, ok: true, itens }
      } catch (e) {
        return { loja, ok: false, erro: String(e?.message ?? e).slice(0, 80), itens: [] }
      }
    }),
  )
  return {
    resultados: consultas.flatMap((c) => c.itens),
    lojas: consultas.map(({ loja, ok, erro }) => (erro ? { loja, ok, erro } : { loja, ok })),
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ erro: 'Use GET' })
    return
  }
  const dados = await pesquisarPrecos(req.query?.q)
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
  res.status(200).json(dados)
}

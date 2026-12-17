import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pesquisarPrecos, produtoParaResultado } from './precos.js'

const produto = (nome, preco, qtd = 10) => ({
  productName: nome,
  link: `https://loja/${nome}`,
  items: [{ sellers: [{ sellerDefault: true, commertialOffer: { Price: preco, AvailableQuantity: qtd } }] }],
})

test('produto VTEX: preço em centavos; sem preço ou sem estoque fica de fora', () => {
  assert.deepEqual(produtoParaResultado('Obramax', produto('Cimento 50kg', 37.9)), {
    loja: 'Obramax', nome: 'Cimento 50kg', preco_centavos: 3790, link: 'https://loja/Cimento 50kg',
  })
  assert.equal(produtoParaResultado('X', produto('Sem preço', 0)), null)
  assert.equal(produtoParaResultado('X', produto('Sem estoque', 10, 0)), null)
  assert.equal(produtoParaResultado('X', {}), null)
})

test('pesquisa: junta as lojas, aceita 206, marca loja com erro e tenta de novo com 2 palavras', async () => {
  const urls = []
  const buscar = async (url) => {
    urls.push(url)
    if (url.includes('obramax')) return { ok: false, status: 500, json: async () => [] }
    const vazio = url.includes('ft=cimento%20cp2%2050kg')
    return { ok: false, status: 206, json: async () => (vazio ? [] : [produto('Cimento CPII 50kg', 39.9)]) }
  }
  const r = await pesquisarPrecos('  cimento   cp2 50kg ', buscar)
  assert.equal(r.termo_usado, 'cimento cp2')
  assert.deepEqual(r.resultados.map((x) => [x.loja, x.preco_centavos]), [['Telhanorte', 3990]])
  assert.deepEqual(r.lojas, [{ loja: 'Telhanorte', ok: true }, { loja: 'Obramax', ok: false, erro: 'HTTP 500' }])
  assert.equal((await pesquisarPrecos('a', buscar)).resultados.length, 0)
})

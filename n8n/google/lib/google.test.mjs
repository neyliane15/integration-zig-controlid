// Roda com `node --test "n8n/**/*.test.mjs"` e com `npm test` (vitest). Funções puras da leitura de avaliações do Google.
import assert from 'node:assert/strict'
import { requisicaoBuscaLugar, lugarDaBusca, requisicaoLugar, erroGoogle, semChave, lerLugarGoogle, CAMPOS_LUGAR } from './google.mjs'

const { test } = process.env.VITEST ? await import('vitest') : await import('node:test')

const LUGAR = { id: 'ChIJx', displayName: { text: 'Macaw' }, rating: 4.7, userRatingCount: 900, reviews: [{ name: 'places/ChIJx/reviews/1', rating: 5 }] }

test('busca por texto: POST searchText com a chave no cabeçalho (nunca na URL)', () => {
  const r = requisicaoBuscaLugar(' Macaw Camboinhas Niterói ', 'AIza-chave')
  assert.equal(r.method, 'POST')
  assert.equal(r.url, 'https://places.googleapis.com/v1/places:searchText')
  assert.equal(r.headers['X-Goog-Api-Key'], 'AIza-chave')
  assert.equal(r.corpo.textQuery, 'Macaw Camboinhas Niterói')
  assert.ok(!r.url.includes('AIza'))
  assert.throws(() => requisicaoBuscaLugar('', 'k'), /nome da loja/)
  assert.throws(() => requisicaoBuscaLugar('x', ''), /Chave/)
})

test('detalhes do lugar: GET com a máscara de campos das avaliações', () => {
  const r = requisicaoLugar('ChIJ/x', 'k')
  assert.equal(r.method, 'GET')
  assert.ok(r.url.startsWith('https://places.googleapis.com/v1/places/ChIJ%2Fx?languageCode=pt-BR'))
  assert.equal(r.headers['X-Goog-FieldMask'], CAMPOS_LUGAR)
  assert.ok(CAMPOS_LUGAR.includes('reviews') && CAMPOS_LUGAR.includes('rating'))
})

test('lugar da busca e erros do Google em português, sem a chave', () => {
  assert.equal(lugarDaBusca({ places: [{ id: 'a' }] }, 'x').id, 'a')
  assert.throws(() => lugarDaBusca({ places: [] }, 'Loja X'), /Nenhum lugar encontrado no Google para "Loja X"/)
  assert.match(erroGoogle(403, { error: { message: 'PERMISSION_DENIED' } }), /Places API \(New\)/)
  assert.match(erroGoogle(400, { error: { message: 'API key not valid' } }), /inválida/)
  assert.match(erroGoogle(429, {}), /Limite/)
  assert.equal(semChave('erro com AIza-123 dentro', 'AIza-123'), 'erro com *** dentro')
})

test('lerLugarGoogle: sem place_id busca primeiro; com place_id vai direto', async () => {
  const chamadas = []
  const http = async (req) => {
    chamadas.push(req.method + ' ' + req.url.split('?')[0])
    if (req.url.endsWith(':searchText')) return { status: 200, corpo: { places: [{ id: 'ChIJx' }] } }
    return { status: 200, corpo: LUGAR }
  }
  const l = await lerLugarGoogle(http, { segredos: { chave: 'k' }, parametros: { busca: 'Macaw', place_id: '' } })
  assert.equal(l.rating, 4.7)
  assert.deepEqual(chamadas, ['POST https://places.googleapis.com/v1/places:searchText', 'GET https://places.googleapis.com/v1/places/ChIJx'])
  chamadas.length = 0
  await lerLugarGoogle(http, { segredos: { chave: 'k' }, parametros: { busca: 'Macaw', place_id: 'ChIJx' } })
  assert.deepEqual(chamadas, ['GET https://places.googleapis.com/v1/places/ChIJx'])
})

test('lerLugarGoogle: erro do Google vira mensagem sem a chave', async () => {
  const http = async () => ({ status: 403, corpo: { error: { message: 'key AIza-secreta blocked' } } })
  await assert.rejects(lerLugarGoogle(http, { segredos: { chave: 'AIza-secreta' }, parametros: { place_id: 'p' } }), (e) => {
    assert.ok(!e.message.includes('AIza-secreta'))
    assert.match(e.message, /Google recusou a chave/)
    return true
  })
  await assert.rejects(lerLugarGoogle(http, { segredos: {}, parametros: { place_id: 'p' } }), /Chave da API do Google não cadastrada/)
})

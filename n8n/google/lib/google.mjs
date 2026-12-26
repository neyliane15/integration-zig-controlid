// Avaliações da loja no Google pela Places API (New) — funções puras, sem import.
// Usada no nó Code do workflow "MDG · Google · Avaliações" (cópia marcada com `// @lib google/lib/google.mjs`).
// A chave fica em integracoes_segredos.chave (tela Integrações); vai no cabeçalho X-Goog-Api-Key, nunca na URL nem em log.

export const GOOGLE_PLACES_URL = 'https://places.googleapis.com/v1'

/** Campos pedidos na leitura do lugar (o preço da chamada depende deles: reviews/rating = SKU "Enterprise + Atmosphere"). */
export const CAMPOS_LUGAR = 'id,displayName,rating,userRatingCount,googleMapsUri,reviews'

/** Requisição da busca por texto (acha o place_id a partir do nome + cidade). */
export function requisicaoBuscaLugar(busca, chave, base) {
  const texto = String(busca || '').trim()
  if (!texto) throw new Error('Informe o nome da loja e a cidade (ex.: "Macaw Camboinhas Niterói") na integração do Google')
  if (!chave) throw new Error('Chave da API do Google não cadastrada na integração')
  return {
    method: 'POST',
    url: `${base || GOOGLE_PLACES_URL}/places:searchText`,
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress' },
    corpo: { textQuery: texto, languageCode: 'pt-BR', regionCode: 'BR', pageSize: 1 },
    timeoutMs: 30000,
  }
}

/** Primeiro lugar da busca (ou erro claro). */
export function lugarDaBusca(corpo, busca) {
  const lugar = corpo && Array.isArray(corpo.places) ? corpo.places[0] : null
  if (!lugar || !lugar.id) throw new Error(`Nenhum lugar encontrado no Google para "${busca}". Ajuste a busca (nome + bairro/cidade).`)
  return lugar
}

/** Requisição dos detalhes do lugar com as avaliações mais recentes. */
export function requisicaoLugar(placeId, chave, base) {
  if (!placeId) throw new Error('place_id vazio')
  if (!chave) throw new Error('Chave da API do Google não cadastrada na integração')
  return {
    method: 'GET',
    url: `${base || GOOGLE_PLACES_URL}/places/${encodeURIComponent(placeId)}?languageCode=pt-BR&regionCode=BR`,
    headers: { 'X-Goog-Api-Key': chave, 'X-Goog-FieldMask': CAMPOS_LUGAR },
    timeoutMs: 30000,
  }
}

/** Erro da API do Google → mensagem curta, sem a chave. */
export function erroGoogle(status, corpo) {
  const msg = corpo && corpo.error && (corpo.error.message || corpo.error.status)
  if (status === 400 && /API key/i.test(String(msg))) return 'Chave da API do Google inválida'
  if (status === 403) return `Google recusou a chave (ative a "Places API (New)" no projeto e libere a chave para ela)${msg ? `: ${String(msg).slice(0, 160)}` : ''}`
  if (status === 404) return 'Lugar não encontrado no Google (place_id antigo?): apague o place_id para buscar de novo'
  if (status === 429) return 'Limite de uso da API do Google atingido; tenta de novo no próximo horário'
  return `Google respondeu ${status}${msg ? `: ${String(msg).slice(0, 160)}` : ''}`
}

/** Tira a chave de qualquer texto (por segurança, antes de gravar erro). */
export function semChave(texto, chave) {
  const t = String(texto ?? '')
  return chave ? t.split(chave).join('***') : t
}

/**
 * Lê o lugar de uma integração: acha o place_id pela busca quando falta e devolve o lugar com as avaliações.
 * `http(req) → {status, corpo}` (criarHttpN8n). Lança Error com mensagem sem a chave.
 */
export async function lerLugarGoogle(http, config, base) {
  const chave = config && config.segredos ? config.segredos.chave : null
  const p = (config && config.parametros) || {}
  try {
    let placeId = String(p.place_id || '').trim()
    if (!placeId) {
      const rb = await http(requisicaoBuscaLugar(p.busca, chave, base))
      if (rb.status !== 200) throw new Error(erroGoogle(rb.status, rb.corpo))
      placeId = lugarDaBusca(rb.corpo, p.busca).id
    }
    const r = await http(requisicaoLugar(placeId, chave, base))
    if (r.status !== 200) throw new Error(erroGoogle(r.status, r.corpo))
    if (!r.corpo || !r.corpo.id) throw new Error('Resposta do Google sem o lugar')
    return r.corpo
  } catch (e) {
    throw new Error(semChave(e && e.message ? e.message : String(e), chave))
  }
}

/**
 * Tipos do banco — espelho de docs/CONTRATO.md (§5, §6, §10).
 * Dono: frontend-1 (versão inicial escrita pelo coordenador a partir do contrato).
 *
 * Convenções: `date` → 'AAAA-MM-DD'; `time` → 'HH:MM:SS'; `timestamptz` → ISO 8601;
 * dinheiro em CENTAVOS (number inteiro); minutos em number inteiro; `numeric` → number.
 */

// ------------------------------------------------------------------ escalares
export type Uuid = string
export type DataISO = string
export type HoraISO = string
export type InstanteISO = string
export type Centavos = number
export type Minutos = number

// ---------------------------------------------------------------------- enums
export type Papel = 'master' | 'administrador' | 'gerente' | 'leitura'
export type TipoIntegracao = 'zig' | 'controlid_acesso' | 'controlid_rep' | 'tagme' | 'rhid' | 'google'
export type StatusUltimaExecucao = 'sucesso' | 'parcial' | 'erro'
export type EscopoSync =
  | 'tudo'
  | 'funcionarios'
  | 'batidas'
  | 'vendas'
  | 'exportar_funcionarios'
  | 'apurar_ponto'
  | 'exportar_fechamento'
  | 'reservas'
export type StatusSolicitacao = 'pendente' | 'em_andamento' | 'concluida' | 'erro' | 'cancelada'
export type TipoExecucao =
  | 'zig_lojas'
  | 'zig_faturamento'
  | 'zig_vendas'
  | 'zig_compradores'
  | 'zig_importar'
  | 'controlid_usuarios'
  | 'controlid_batidas'
  | 'controlid_exportar_usuarios'
  | 'apurar_ponto'
  | 'tarefas_gerar'
  | 'exportar_fechamento'
  | 'tagme_importar'
  | 'rhid_pessoas'
  | 'rhid_batidas'
  | 'rhid_horarios'
  | 'google_avaliacoes'
export type GatilhoExecucao = 'agendado' | 'manual' | 'webhook'
export type StatusExecucao = 'executando' | 'sucesso' | 'parcial' | 'erro'
export type VinculoControlId = 'automatico' | 'manual'
export type Recorrencia = 'diaria' | 'semanal' | 'mensal'
export type Prioridade = 'baixa' | 'normal' | 'alta'
export type StatusTarefa = 'pendente' | 'em_andamento' | 'concluida' | 'cancelada'
export type OrigemBatida = 'controlid_acesso' | 'controlid_rep' | 'manual'
export type SituacaoDia =
  | 'completo'
  | 'incompleto'
  | 'ausente'
  | 'folga'
  | 'sem_escala'
  | 'abonado'
  | 'em_andamento'
  | 'suspenso'
  /** adendo extras v3 (§E.7.2) */
  | 'falta_justificada'
  | 'falta_injustificada'
export type TipoAlarme = 'batida_faltando' | 'batidas_impares' | 'poucas_batidas' | 'sem_batida_dia_escalado' | 'atraso'
export type BatidaEsperada = 'entrada' | 'saida_intervalo' | 'volta_intervalo' | 'saida'
export type StatusAlarme = 'aberto' | 'justificado' | 'resolvido'
export type AcaoAjuste = 'incluir' | 'desconsiderar' | 'restaurar'
export type TipoAbono = 'folga' | 'feriado' | 'ferias' | 'atestado' | 'compensacao' | 'outro' | 'suspensao'
export type TipoLancamento = 'saldo_inicial' | 'ajuste' | 'compensacao' | 'pagamento'
export type TipoZig = 'Normal' | 'Couvert' | 'ZigCard' | 'Entrance' | 'Tip' | 'Outro'
export type StatusFechamento = 'rascunho' | 'fechado'
export type ModoRateio = 'diario' | 'periodo'
export type TipoParticipanteComissao = 'funcionario' | 'extra'
export type TipoDiaria = 'extra' | 'funcionario'
/** Adendo envio Control iD (A.2). */
export type StatusEnvioControlId = 'pendente' | 'enviando' | 'enviado' | 'erro' | 'aguardando'
export type OperacaoEnvio = 'salvar' | 'remover' | 'bloquear'
export type AlvoEnvio = 'funcionario' | 'horarios'
/** Adendo extras/ocorrências/reservas. */
export type TipoOcorrencia = 'advertencia' | 'suspensao'
export type StatusReserva = 'confirmada' | 'pendente' | 'cancelada' | 'sentada' | 'concluida' | 'nao_compareceu'
export type OrigemReserva = 'tagme' | 'manual' | 'importacao'

// ---------------------------------------------------------- tabelas (backend-1)
export interface Empresa {
  id: Uuid
  nome: string
  cnpj: string | null
  telefone: string | null
  cidade: string | null
  uf: string | null
  fuso: string
  virada_dia: HoraISO
  comissao_percentual_retencao: number
  ponto_alarme_atraso: boolean
  ponto_janela_duplicada_minutos: number
  /** alarmes só dos últimos N dias (padrão 2) */
  ponto_alarme_prazo_dias: number
  /** alerta quem bateu menos que isso num dia sem horário previsto (padrão 4; 0 desliga) */
  ponto_batidas_minimas: number
  ativa: boolean
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface Perfil {
  id: Uuid
  nome: string
  email: string
  papel: Papel
  empresa_id: Uuid | null
  funcionario_id: Uuid | null
  ativo: boolean
  criado_em: InstanteISO
}

export interface Configuracao {
  id: 1
  master_email: string | null
  cadastro_aberto: boolean
}

export interface Funcionario {
  id: Uuid
  empresa_id: Uuid
  nome: string
  apelido: string | null
  matricula: string | null
  cpf: string | null
  pis: string | null
  cargo: string | null
  telefone: string | null
  email: string | null
  zig_employee_name: string | null
  pontos_comissao: number
  participa_comissao: boolean
  /** não bate ponto (ex.: chef): na comissão a presença vem da escala */
  dispensa_ponto: boolean
  data_admissao: DataISO | null
  data_desligamento: DataISO | null
  ativo: boolean
  observacoes: string | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface FuncionarioPontos {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  pontos: number
  vigente_desde: DataISO
  criado_por: Uuid | null
  criado_em: InstanteISO
}

export interface Jornada {
  id: Uuid
  empresa_id: Uuid
  nome: string
  tolerancia_batida_minutos: number
  tolerancia_diaria_minutos: number
  ativa: boolean
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface JornadaDia {
  id: Uuid
  empresa_id: Uuid
  jornada_id: Uuid
  /** 0 = domingo … 6 = sábado */
  dia_semana: number
  entrada: HoraISO
  saida_intervalo: HoraISO | null
  volta_intervalo: HoraISO | null
  saida: HoraISO
  /** gerada pelo banco (2 ou 4) — não enviar no insert/update */
  batidas_esperadas: 2 | 4
  /** gerada pelo banco — não enviar no insert/update */
  minutos_previstos: Minutos
}

export interface FuncionarioJornada {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  jornada_id: Uuid
  vigente_desde: DataISO
  criado_em: InstanteISO
}

/** Parâmetros visíveis por tipo de integração (§11.1). */
export interface ParametrosZig {
  rede?: string
  dias_retroativos?: number
}
/** Envio sistema → equipamento (adendo A.1). Padrão: desligado (opt-in por equipamento). */
export interface ParametrosEnvioControlId {
  ativo?: boolean
  foto?: boolean
  cartao?: boolean
  senha?: boolean
  horarios?: boolean
  ao_desligar?: 'remover' | 'bloquear'
}
export interface ParametrosControlIdAcesso {
  envio?: ParametrosEnvioControlId
  modelo?: string
  dias_retroativos?: number
  eventos_validos?: number[]
  relogio_em_hora_local?: boolean
}
export interface ParametrosControlIdRep {
  envio?: ParametrosEnvioControlId
  modelo?: string
  dias_retroativos?: number
  identificador?: 'cpf' | 'pis'
  /** 'arquivo': relógio sem rede (RHiD) — as marcações entram por "Importar AFD", fora do N8N e sem segredos. */
  fonte?: 'arquivo'
}
/** Adendo R.1 — o N8N pode acrescentar chaves (ex.: `mapeamento`); o front preserva as desconhecidas. */
export interface ParametrosTagme {
  url_base?: string
  restaurante_id?: string
  dias_retroativos?: number
  dias_a_frente?: number
  [chave: string]: unknown
}
/** RHiD (nuvem da Control iD, docs/CONTRATO-ADENDO-rhid.md). `equipamentos` vazio = REPs do cliente + REP-P. */
export interface ParametrosRhid {
  equipamentos?: (number | string)[]
  incluir_rep_p?: boolean
  dias_retroativos?: number
  importar_pessoas?: boolean
  /** id da integração controlid_rep trocada por esta (integracao_trocar_para_rhid). */
  substitui?: string
  [chave: string]: unknown
}
/** Google (avaliações da loja): busca = nome + cidade; place_id achado na 1ª leitura (apague para buscar de novo). */
export interface ParametrosGoogle {
  busca?: string
  place_id?: string
  [chave: string]: unknown
}
export type ParametrosIntegracao = ParametrosZig | ParametrosControlIdAcesso | ParametrosControlIdRep | ParametrosTagme | ParametrosRhid | ParametrosGoogle

/** Chaves de segredo permitidas por tipo (§11.1). Valores nunca voltam ao front. */
export type ChaveSegredoZig = 'token'
export type ChaveSegredoControlId = 'url' | 'login' | 'senha'
export type ChaveSegredoTagme = 'token' | 'cliente_id' | 'cliente_segredo'
export type ChaveSegredoRhid = 'email' | 'senha' | 'dominio'
export type ChaveSegredoGoogle = 'chave'
export type ChaveSegredo = ChaveSegredoZig | ChaveSegredoControlId | ChaveSegredoTagme | ChaveSegredoRhid | ChaveSegredoGoogle

export interface Integracao {
  id: Uuid
  empresa_id: Uuid
  tipo: TipoIntegracao
  nome: string
  ativa: boolean
  parametros: ParametrosIntegracao
  intervalo_minutos: number
  cursor: Record<string, unknown>
  ultimo_sucesso_em: InstanteISO | null
  ultima_execucao_em: InstanteISO | null
  ultimo_status: StatusUltimaExecucao | null
  ultimo_erro: string | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface ControlIdUsuario {
  id: Uuid
  empresa_id: Uuid
  integracao_id: Uuid
  user_id_externo: string
  registration: string | null
  nome: string | null
  cpf: string | null
  pis: string | null
  funcionario_id: Uuid | null
  vinculo: VinculoControlId | null
  removido_no_equipamento: boolean
  visto_em: InstanteISO
  criado_em: InstanteISO
}

export interface SyncSolicitacao {
  id: Uuid
  empresa_id: Uuid
  integracao_id: Uuid | null
  escopo: EscopoSync
  data_inicio: DataISO | null
  data_fim: DataISO | null
  parametros: Record<string, unknown>
  status: StatusSolicitacao
  solicitado_por: Uuid | null
  solicitado_em: InstanteISO
  pego_em: InstanteISO | null
  concluido_em: InstanteISO | null
  execucao_id: Uuid | null
  mensagem: string | null
}

export interface SyncExecucao {
  id: Uuid
  empresa_id: Uuid | null
  integracao_id: Uuid | null
  solicitacao_id: Uuid | null
  tipo: TipoExecucao
  gatilho: GatilhoExecucao
  workflow: string
  n8n_execution_id: string | null
  status: StatusExecucao
  iniciado_em: InstanteISO
  finalizado_em: InstanteISO | null
  periodo_inicio: DataISO | null
  periodo_fim: DataISO | null
  registros_lidos: number
  registros_gravados: number
  registros_ignorados: number
  tentativas: number
  erro: string | null
  detalhes: Record<string, unknown>
}

export interface TarefaRotina {
  id: Uuid
  empresa_id: Uuid
  titulo: string
  descricao: string | null
  recorrencia: Recorrencia
  dias_semana: number[]
  dia_mes: number | null
  horario_limite: HoraISO | null
  prioridade: Prioridade
  responsavel_funcionario_id: Uuid | null
  responsavel_perfil_id: Uuid | null
  ativa: boolean
  criado_por: Uuid | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface TarefaRotinaItem {
  id: Uuid
  empresa_id: Uuid
  rotina_id: Uuid
  ordem: number
  texto: string
}

export interface Tarefa {
  id: Uuid
  empresa_id: Uuid
  rotina_id: Uuid | null
  data: DataISO
  titulo: string
  descricao: string | null
  horario_limite: HoraISO | null
  prioridade: Prioridade
  status: StatusTarefa
  responsavel_funcionario_id: Uuid | null
  responsavel_perfil_id: Uuid | null
  concluida_por: Uuid | null
  concluida_em: InstanteISO | null
  criado_por: Uuid | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface TarefaItem {
  id: Uuid
  empresa_id: Uuid
  tarefa_id: Uuid
  ordem: number
  texto: string
  feito: boolean
  feito_por: Uuid | null
  feito_em: InstanteISO | null
}

// ------------------------------------------- envio ao Control iD (adendo, b1)
export interface ControlIdEnvio {
  id: Uuid
  empresa_id: Uuid
  integracao_id: Uuid
  alvo: AlvoEnvio
  funcionario_id: Uuid | null
  funcionario_nome: string | null
  operacao: OperacaoEnvio
  status: StatusEnvioControlId
  versao: number
  assinatura: string
  assinatura_enviada: string | null
  id_remoto: string | null
  mapa_remoto: Record<string, { time_zone_id: number; access_rule_id: number }>
  tentativas: number
  erro: string | null
  pendente_desde: InstanteISO | null
  pego_em: InstanteISO | null
  enviado_em: InstanteISO | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface ControlIdHorario {
  id: Uuid
  empresa_id: Uuid
  nome: string
  ativo: boolean
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface ControlIdHorarioFaixa {
  id: Uuid
  empresa_id: Uuid
  horario_id: Uuid
  /** 0 = domingo … 6 = sábado */
  dia_semana: number
  inicio: HoraISO
  /** '23:59:59' = até o fim do dia */
  fim: HoraISO
}

export interface FuncionarioHorario {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  horario_id: Uuid
  criado_em: InstanteISO
}

export interface FuncionarioFoto {
  funcionario_id: Uuid
  empresa_id: Uuid
  bucket: string
  caminho: string
  atualizado_por: Uuid | null
  atualizado_em: InstanteISO
}

/** Retorno de `funcionario_credenciais` — nunca a senha nem o número completo do cartão. */
export interface CredenciaisFuncionario {
  senha_definida: boolean
  cartoes: { id: Uuid; final: string; criado_em: InstanteISO }[]
  foto: { caminho: string; atualizado_em: InstanteISO } | null
}

// ---------------------------------------------------------- tabelas (backend-2)
export interface PontoBatida {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid | null
  integracao_id: Uuid | null
  origem: OrigemBatida
  id_externo: string | null
  pessoa_externa: string | null
  instante: InstanteISO
  data_trabalho: DataISO
  desconsiderada: boolean
  motivo: string | null
  criado_por: Uuid | null
  criado_em: InstanteISO
}

export interface PontoDia {
  funcionario_id: Uuid
  data: DataISO
  empresa_id: Uuid
  jornada_id: Uuid | null
  abono_tipo: TipoAbono | null
  batidas_esperadas: number
  batidas_validas: number
  batidas_duplicadas: number
  previsto_minutos: Minutos
  trabalhado_minutos: Minutos
  saldo_minutos: Minutos
  atraso_minutos: Minutos
  primeira_batida: InstanteISO | null
  ultima_batida: InstanteISO | null
  situacao: SituacaoDia
  encerrado: boolean
  alarmes_abertos: number
  apurado_em: InstanteISO
}

export interface PontoAlarme {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  data: DataISO
  tipo: TipoAlarme
  batida_esperada: BatidaEsperada | ''
  horario_previsto: InstanteISO | null
  minutos: number | null
  detalhe: string
  status: StatusAlarme
  justificativa: string | null
  justificado_por: Uuid | null
  justificado_em: InstanteISO | null
  resolvido_em: InstanteISO | null
  resolvido_automaticamente: boolean
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

export interface PontoAjuste {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  batida_id: Uuid | null
  acao: AcaoAjuste
  instante: InstanteISO
  motivo: string
  feito_por: Uuid | null
  feito_por_nome: string
  feito_em: InstanteISO
}

export interface PontoAbono {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid | null
  data: DataISO
  tipo: TipoAbono
  motivo: string | null
  criado_por: Uuid | null
  criado_em: InstanteISO
}

export interface BancoHorasLancamento {
  id: Uuid
  empresa_id: Uuid
  funcionario_id: Uuid
  data: DataISO
  tipo: TipoLancamento
  minutos: Minutos
  motivo: string
  criado_por: Uuid | null
  criado_por_nome: string
  criado_em: InstanteISO
}

export interface ZigLoja {
  id: Uuid
  empresa_id: Uuid
  integracao_id: Uuid
  loja_id_externo: string
  nome: string
  sincronizar: boolean
  visto_em: InstanteISO
  criado_em: InstanteISO
}

export interface ZigVendaItem {
  id: number
  empresa_id: Uuid
  loja_id_externo: string
  data_operacao: DataISO
  transaction_id: string
  transaction_date: InstanteISO | null
  event_id: string | null
  event_date: DataISO | null
  invoice_id: string | null
  product_id: string | null
  product_sku: string | null
  product_name: string | null
  product_category: string | null
  tipo: TipoZig
  tipo_original: string | null
  unit_value: Centavos
  quantidade: number
  fractional_amount: number | null
  fraction_unit: string | null
  discount_value: Centavos
  valor_total: Centavos
  employee_name: string | null
  additions: unknown[]
  importado_em: InstanteISO
}

export interface ZigFaturamento {
  id: number
  empresa_id: Uuid
  loja_id_externo: string
  data_operacao: DataISO
  event_id: string | null
  event_date: DataISO | null
  payment_id: number
  payment_name: string
  valor: Centavos
  importado_em: InstanteISO
}

export interface ComissaoFechamento {
  id: Uuid
  empresa_id: Uuid
  titulo: string
  data_inicio: DataISO
  data_fim: DataISO
  loja_id_externo: string | null
  status: StatusFechamento
  servico_zig_centavos: Centavos
  servico_ajuste_centavos: Centavos
  servico_bruto_centavos: Centavos
  percentual_retencao: number
  retencao_centavos: Centavos
  base_distribuivel_centavos: Centavos
  proporcional_dias: boolean
  dias_periodo: number
  soma_pontos_efetivos: number
  valor_ponto_centavos: number | null
  observacoes: string | null
  criado_por: Uuid | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
  calculado_em: InstanteISO | null
  fechado_por: Uuid | null
  fechado_em: InstanteISO | null
  /** ausências que recebem no dia (contam como presença no rateio) */
  conta_presenca: AusenciaQueConta[]
  /** adendo E.3 — 'diario' (padrão dos novos) ou 'periodo' (§9) */
  modo_rateio: ModoRateio
  /** modo diário: dias com base > 0 rateados pelo fallback (sem presença registrada) */
  dias_sem_presenca: number
  /** modo diário: dias com base > 0 sem ninguém para ratear (fechar é recusado) */
  dias_sem_participantes: number
  /** v3 (§E.7.5): extras incluídos com dia de pontuação pendente — fechar é recusado */
  extras_sem_pontuacao: number
}

export interface ComissaoItem {
  id: Uuid
  empresa_id: Uuid
  fechamento_id: Uuid
  /** adendo E.3: participante = funcionário OU extra */
  tipo: TipoParticipanteComissao
  funcionario_id: Uuid | null
  extra_id: Uuid | null
  /** snapshot do nome (funcionário ou extra) */
  funcionario_nome: string
  cargo: string | null
  incluido: boolean
  pontos: number
  /** funcionário: pontos fixados no rascunho (senão: vigentes de cada dia) */
  pontos_manual: boolean
  /** = dias_presentes (compatibilidade) */
  dias_trabalhados: number
  /** funcionário: dias com batida válida no período; extra: dias lançados */
  dias_presentes: number
  pontos_efetivos: number
  valor_centavos: Centavos
  criado_em: InstanteISO
}

// ---------------------------------------- adendo extras / ocorrências / reservas
/** documento = documento assinado; autorizacao = foto da autorização de uma alteração */
export type TipoAnexoOcorrencia = 'documento' | 'autorizacao'

export interface AnexoOcorrencia {
  id: Uuid
  caminho: string
  /** ausente nas respostas antigas = documento */
  tipo?: TipoAnexoOcorrencia
  nome_arquivo: string | null
  criado_em: InstanteISO
}

/** Item de `ocorrencias_listar` (O.4). */
export interface Ocorrencia {
  id: Uuid
  funcionario_id: Uuid
  tipo: TipoOcorrencia
  data: DataISO
  motivo: string
  descricao: string | null
  dias_suspensao: number | null
  suspensao_inicio: DataISO | null
  suspensao_fim: DataISO | null
  criado_por_nome: string
  criado_em: InstanteISO
  atualizado_em: InstanteISO
  anexos: AnexoOcorrencia[]
}

export interface ContagemOcorrencias {
  funcionario_id: Uuid
  advertencias: number
  suspensoes: number
  dias_suspensao: number
  ultima_data: DataISO | null
}

export interface OcorrenciaRecente {
  id: Uuid
  funcionario_id: Uuid
  funcionario_nome: string
  tipo: TipoOcorrencia
  data: DataISO
  motivo: string
  dias_suspensao: number | null
  suspensao_inicio: DataISO | null
  suspensao_fim: DataISO | null
}

/** `ocorrencias_resumo` e bloco `ocorrencias` do painel. */
export interface ResumoOcorrencias {
  desde: DataISO
  ate: DataISO
  advertencias: number
  suspensoes: number
  suspensos_hoje: number
  recentes: OcorrenciaRecente[]
  /** faltas (registradas + dias ausentes do ponto) e atrasos no período */
  faltas: number
  atrasos: number
  minutos_atraso: number
  ponto_recentes: OcorrenciaPonto[]
}

/** `ocorrencias_ponto`: falta registrada, dia ausente no ponto ou atraso na entrada. */
export type TipoOcorrenciaPonto = 'falta' | 'falta_justificada' | 'falta_injustificada' | 'atraso'
export interface OcorrenciaPonto {
  data: DataISO
  funcionario_id: Uuid
  funcionario_nome: string
  tipo: TipoOcorrenciaPonto
  /** minutos de atraso */
  minutos: number | null
  /** atraso: hora da 1ª batida (HH:MM) */
  chegada: string | null
  /** atraso: entrada prevista (HH:MM); falta do ponto: horas previstas ("7h20") */
  previsto: string | null
  motivo: string | null
  origem: 'registrada' | 'ponto'
}

/** `comissao_detalhe` (adendo E.3.4). */
export interface ComissaoDetalheRateio {
  item_id: Uuid
  pontos: number
  valor_centavos: Centavos
  fallback: boolean
}
export interface ComissaoDetalheDia {
  data: DataISO
  servico_zig_centavos: Centavos
  ajuste_centavos: Centavos
  servico_bruto_centavos: Centavos
  retencao_centavos: Centavos
  base_centavos: Centavos
  soma_pontos: number
  participantes: number
  sem_presenca: boolean
  sem_participantes: boolean
  rateio: ComissaoDetalheRateio[]
}
export interface ComissaoDetalheItem {
  id: Uuid
  tipo: TipoParticipanteComissao
  funcionario_id: Uuid | null
  extra_id: Uuid | null
  nome: string
  cargo: string | null
  incluido: boolean
  pontos: number
  pontos_manual: boolean
  dias_presentes: number
  pontos_efetivos: number
  valor_centavos: Centavos
  /** v3: extra com dia de pontuação pendente no período */
  pontos_pendente: boolean
  entrada: ComissaoEntradaDia[]
}
/** Motivo de não estar presente no dia (§E.7.1). */
/** Ausências que o fechamento pode contar como presença (`comissao_definir_presenca`). */
export type AusenciaQueConta =
  | 'falta_justificada'
  | 'falta_injustificada'
  | 'atestado'
  | 'banco_horas'
  | 'ferias'
  | 'folga_escala'
  /** com folga_escala: a folga logo depois de falta injustificada não paga */
  | 'perde_folga_apos_falta'

export type MotivoPresenca =
  | 'fora_vinculo'
  | 'banco_horas'
  | 'folga_manual'
  | 'folga_apos_falta'
  | 'falta_justificada'
  | 'falta_injustificada'
  | 'suspensao'
  | 'ferias'
  | 'atestado'
  | 'abono'
  | 'sem_batida'
  | 'folga_escala'
  | 'sem_registro'
/** `comissao_detalhe.itens[].entrada` (v3, §E.7.7). Funcionário: um por dia; extra: um por lançamento. */
export interface ComissaoEntradaDia {
  data: DataISO
  presente: boolean
  pontos: number
  /** funcionário: entra no rateio só se o dia tiver base > 0 (fallback individual) */
  fallback?: boolean
  /** funcionário: nunca entra (nem no último recurso) */
  bloqueado?: boolean
  motivo?: MotivoPresenca | null
  /** de onde veio a presença */
  origem?: 'ponto' | 'escala' | 'regra' | 'manual' | null
  /** extra: dia sem pontuação (vale 0) */
  pendente?: boolean
}
export interface ComissaoDetalhe {
  fechamento: ComissaoFechamento
  servico_dias: { data: DataISO; servico_zig_centavos: Centavos }[]
  dias: ComissaoDetalheDia[]
  itens: ComissaoDetalheItem[]
}

/** Linha de `extras_listar` (E.1) — freela/diarista. */
export interface Extra {
  id: Uuid
  nome: string
  funcao: string | null
  telefone: string | null
  documento: string | null
  pontos_padrao: number
  valor_diaria_centavos: Centavos | null
  ativo: boolean
  observacoes: string | null
  /** v3 (§E.7.5): importado sem pontuação */
  pontos_pendente: boolean
  dias_lancados: number
  ultimo_dia: DataISO | null
  /** v3: dias lançados com pontuação pendente */
  dias_pendentes: number
  criado_em: InstanteISO
}

/** Falta registrada (§E.7.2). */
export type TipoFalta = 'justificada' | 'injustificada'
export interface Falta {
  id: Uuid
  funcionario_id: Uuid
  funcionario_nome: string
  data: DataISO
  tipo: TipoFalta
  motivo: string | null
  anexo_caminho: string | null
  anexo_nome: string | null
  criado_por_nome: string
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

/** Linha de `extras_importar.p_itens` (§E.7.6). */
export interface ExtraImportacao {
  nome: string
  funcao?: string | null
  telefone?: string | null
  documento?: string | null
  valor_diaria_centavos?: Centavos | null
  pontos?: number | null
  dias_trabalhados?: { data: DataISO; valor_centavos?: Centavos | null; pontos?: number | null }[]
}
/** Retorno de `ponto_importar_afd` (importação do AFD pelo site). */
export interface PendenteAfd {
  cpf: string | null
  pis: string | null
  nome: string | null
  quantidade: number
  controlid_usuario_id: Uuid | null
}
export interface ResultadoImportacaoAfd {
  lidas: number
  gravadas: number
  duplicadas: number
  ignoradas: number
  sem_funcionario: PendenteAfd[]
  dias_reapurados: number
  periodo: { inicio: DataISO | null; fim: DataISO | null }
  empregados: { lidos: number; novos: number; atualizados: number; vinculados_automaticamente: number }
  execucao_id: Uuid
  erros?: { indice: number; motivo: string }[]
}
/** Linha de `ponto_afd_pendentes`: CPF/PIS do relógio sem funcionário. */
export interface UsuarioRelogioPendente {
  controlid_usuario_id: Uuid
  cpf: string | null
  pis: string | null
  nome: string | null
  nome_sugerido: string | null
  quantidade: number
  primeira: DataISO | null
  ultima: DataISO | null
}

export interface ResultadoImportacaoExtras {
  lidos: number
  criados: number
  atualizados: number
  dias_lancados: number
  pendentes_pontuacao: number
  erros: { linha: number; mensagem: string }[]
}

/** Linha de `diarias_listar` (E.2): dia trabalhado de um extra (com pontos) ou diária de funcionário (só custo). */
export interface Diaria {
  id: Uuid
  data: DataISO
  tipo: TipoDiaria
  extra_id: Uuid | null
  funcionario_id: Uuid | null
  pessoa_nome: string
  funcao: string | null
  /** só extra */
  pontos: number | null
  /** v3: dia de extra sem pontuação (vale 0 até preencher) */
  pontos_pendente: boolean
  valor_centavos: Centavos
  observacao: string | null
  pago: boolean
  pago_em: DataISO | null
  /** extra com data dentro de fechamento fechado: data e pontos travados */
  fechado: boolean
  criado_por_nome: string
  criado_em: InstanteISO
}

export interface ValorDiaria {
  funcionario_id: Uuid
  valor_diaria_centavos: Centavos
}

export interface GastosTotais {
  diarias_pagas: Centavos
  diarias_a_pagar: Centavos
  diarias: Centavos
  diarias_qtd: number
  diarias_extras: Centavos
  diarias_funcionarios: Centavos
  comissoes_fechadas: Centavos
  comissoes_previstas: Centavos
  total: Centavos
  total_com_previsto: Centavos
}

export interface GastosPessoa {
  chave: string
  tipo: TipoParticipanteComissao
  funcionario_id: Uuid | null
  extra_id: Uuid | null
  nome: string
  diarias_qtd: number
  diarias_pagas: Centavos
  diarias_a_pagar: Centavos
  comissoes_fechadas: Centavos
  comissoes_previstas: Centavos
  total: Centavos
}

export interface GastosDia {
  data: DataISO
  diarias_pagas: Centavos
  diarias_a_pagar: Centavos
  comissoes_fechadas: Centavos
  comissoes_previstas: Centavos
  total: Centavos
}

/** `gastos_periodo` (E.3). */
export interface GastosPeriodo {
  empresa_id: Uuid
  inicio: DataISO
  fim: DataISO
  totais: GastosTotais
  por_pessoa: GastosPessoa[]
  por_dia: GastosDia[]
  fechamentos: {
    id: Uuid
    titulo: string
    status: StatusFechamento
    modo_rateio: ModoRateio
    data_inicio: DataISO
    data_fim: DataISO
    base_distribuivel_centavos: Centavos
    valor_no_periodo_centavos: Centavos
  }[]
}

/** Linha de `reservas_listar` (R.3). `telefone`/`email` = null para leitura. */
export interface Reserva {
  id: Uuid
  origem: OrigemReserva
  data: DataISO
  horario: HoraISO | null
  nome_cliente: string
  pessoas: number
  status: StatusReserva
  area: string | null
  mesa: string | null
  observacao: string | null
  telefone: string | null
  email: string | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
}

/** Linha enviada a `reservas_importar`. */
export interface LinhaImportacaoReserva {
  id_externo: string | null
  data: DataISO
  horario: string | null
  nome: string
  pessoas: number | null
  telefone: string | null
  email: string | null
  status: StatusReserva | null
  area: string | null
  mesa: string | null
  observacao: string | null
}

export interface RetornoImportacaoReservas {
  lidos: number
  gravados: number
  ignorados: number
  inseridos: number
  atualizados: number
  erros: { indice: number; motivo: string }[]
}

export interface ReservaPainel {
  id: Uuid
  horario: HoraISO | null
  nome_cliente: string
  pessoas: number
  status: StatusReserva
  area: string | null
  mesa: string | null
  observacao: string | null
  origem: OrigemReserva
  telefone: string | null
}

// ------------------------------------------------------- retornos de RPC (b2)
export interface BatidaEspelho {
  id: Uuid
  instante: InstanteISO
  origem: OrigemBatida
  desconsiderada: boolean
  duplicada: boolean
  motivo: string | null
}

export interface AlarmeEspelho {
  id: Uuid
  tipo: TipoAlarme
  batida_esperada: BatidaEsperada | ''
  status: StatusAlarme
  detalhe: string
  justificativa: string | null
}

export interface EsperadaEspelho {
  batida: BatidaEsperada
  instante: InstanteISO
}

export interface LinhaEspelho {
  data: DataISO
  dia_semana: number
  situacao: SituacaoDia
  encerrado: boolean
  abono_tipo: TipoAbono | null
  jornada_nome: string | null
  previsto_minutos: Minutos
  trabalhado_minutos: Minutos
  saldo_minutos: Minutos
  atraso_minutos: Minutos
  batidas: BatidaEspelho[]
  alarmes: AlarmeEspelho[]
  esperadas: EsperadaEspelho[]
}

export interface LinhaPontoDiaEmpresa {
  funcionario_id: Uuid
  funcionario_nome: string
  cargo: string | null
  situacao: SituacaoDia
  encerrado: boolean
  previsto_minutos: Minutos
  trabalhado_minutos: Minutos
  saldo_minutos: Minutos
  atraso_minutos: Minutos
  batidas: BatidaEspelho[]
  alarmes_abertos: number
  /** horários previstos do dia (vazio em folga, abono ou sem escala) — revisão 1 */
  esperadas: EsperadaEspelho[]
}

export interface LinhaBancoHorasResumo {
  funcionario_id: Uuid
  funcionario_nome: string
  cargo: string | null
  saldo_minutos: Minutos
  saldo_mes_minutos: Minutos
  ultimo_dia_apurado: DataISO | null
}

export interface LinhaExtratoBancoHoras {
  data: DataISO
  tipo: 'saldo_anterior' | 'dia' | TipoLancamento
  descricao: string
  minutos: Minutos
  saldo_acumulado: Minutos
  referencia_id: Uuid | null
}

export interface VendasResumo {
  faturamento: Centavos
  vendas: Centavos
  servico: Centavos
  descontos: Centavos
  transacoes: number
  servico_compradores: Centavos
}

export interface FaturamentoPorDia {
  data: DataISO
  valor: Centavos
}

export interface FaturamentoPorForma {
  payment_id: number
  payment_name: string
  valor: Centavos
}

export interface VendaPorGarcom {
  employee_name: string | null
  funcionario_id: Uuid | null
  funcionario_nome: string | null
  quantidade: number
  valor_vendas: Centavos
  valor_servico: Centavos
  transacoes: number
}

/** `consultas_ponto_resumo`: ponto de cada funcionário no período (consultas rápidas). */
export interface LinhaConsultaPonto {
  funcionario_id: Uuid
  funcionario_nome: string
  cargo: string | null
  dias_com_batida: number
  faltas: number
  faltas_justificadas: number
  atrasos: number
  minutos_atraso: Minutos
  trabalhado_minutos: Minutos
  saldo_minutos: Minutos
}

/** `consultas_escala_dia`: escala de um dia. */
export interface LinhaConsultaEscala {
  funcionario_id: Uuid
  funcionario_nome: string
  setor: string
  status: StatusEscala
  chegada: string | null
  ajustado: boolean
}

/** `consultas_escala_periodo`: escala do período por funcionário. */
export interface LinhaConsultaEscalaPeriodo {
  funcionario_id: Uuid
  funcionario_nome: string
  setor: string
  trabalha: number
  folgas: number
  banco_horas: number
  ferias: number
}

// ------------------------------------------------------------------ manutenção
export type PrioridadeManutencao = 'baixa' | 'media' | 'alta' | 'urgente'
export type StatusManutencao = 'planejada' | 'em_andamento' | 'concluida' | 'cancelada'

/** Nota fiscal da manutenção (valor; arquivo opcional no Storage). */
export interface NotaManutencao {
  id: Uuid
  valor_centavos: Centavos
  descricao: string | null
  data: DataISO | null
  caminho: string | null
  nome_arquivo: string | null
  criado_em: InstanteISO
}

/** Cotação de um material numa loja (preço unitário). */
export interface CotacaoMaterial {
  loja: string
  preco_centavos: Centavos
  link?: string | null
}

/** Material da manutenção: preço médio = média das cotações (ou o informado). */
export interface MaterialManutencao {
  id: Uuid
  nome: string
  quantidade: number
  unidade: string
  cotacoes: CotacaoMaterial[]
  preco_medio_centavos: Centavos
  total_centavos: Centavos
}

/** Item de `manutencoes_listar`. */
export interface Manutencao {
  id: Uuid
  titulo: string
  descricao: string | null
  localizacao: string
  /** preço médio do material (orçamento) */
  orcamento_centavos: Centavos
  prioridade: PrioridadeManutencao
  status: StatusManutencao
  data_inicio: DataISO | null
  data_fim: DataISO | null
  criado_por_nome: string | null
  criado_em: InstanteISO
  atualizado_em: InstanteISO
  /** soma das notas */
  gasto_centavos: Centavos
  /** soma dos materiais (quantidade × preço médio) */
  materiais_centavos: Centavos
  /** previsto = materiais + orcamento_centavos (mão de obra e outros) */
  previsto_centavos: Centavos
  materiais: MaterialManutencao[]
  notas: NotaManutencao[]
}

export interface PainelDoDia {
  empresa_id: Uuid
  dia_trabalho: DataISO
  ontem: DataISO
  faturamento: { hoje: Centavos; ontem: Centavos; mes: Centavos; tem_zig: boolean }
  servico: { ontem: Centavos; mes: Centavos }
  ponto: {
    alarmes_abertos: number
    alarmes: {
      id: Uuid
      funcionario_id: Uuid
      funcionario_nome: string
      data: DataISO
      tipo: TipoAlarme
      batida_esperada: BatidaEsperada | ''
      detalhe: string
    }[]
    presentes_agora: number
    escalados_hoje: number
    batidas_sem_funcionario: number
  }
  tarefas: { total: number; concluidas: number; pendentes: number; atrasadas: number }
  sincronizacao: {
    integracao_id: Uuid
    tipo: TipoIntegracao
    nome: string
    ativa: boolean
    ultimo_sucesso_em: InstanteISO | null
    ultimo_status: StatusUltimaExecucao | null
    ultimo_erro: string | null
    executando: boolean
    /** Relógio por arquivo (RHiD/AFD): sem "Sincronizar", entra por "Importar AFD". */
    por_arquivo?: boolean
  }[]
  /** adendo R.4 */
  reservas?: {
    total: number
    pessoas: number
    canceladas: number
    nao_compareceu: number
    sentadas: number
    tem_tagme: boolean
    proximas: ReservaPainel[]
  }
  /** adendo R.4: null para leitura */
  ocorrencias?: ResumoOcorrencias | null
}

// --------------------------------------------------------- mapa das RPCs [api]
type ArgsPeriodoVendas = { p_inicio: DataISO; p_fim: DataISO; p_loja?: string | null; p_empresa?: Uuid | null }

/** Nome → { args, retorno }. Só RPCs `[api]` (as `[servico]` são do N8N). */
// ------------------------------------------------------------ escala (adendo escala v2)
/** Dia da semana da escala: 0 = SEG … 6 = DOM (diferente do dow do Postgres). */
export type DiaSemanaEscala = 0 | 1 | 2 | 3 | 4 | 5 | 6
/** banco_horas = folga de banco de horas (BH): o previsto do dia sai do banco */
export type StatusEscala = 'trabalha' | 'folga' | 'ferias' | 'banco_horas' | 'fora'
export type StatusAjusteEscala = 'trabalha' | 'folga' | 'ferias' | 'banco_horas'

export interface EscalaDiaMembro {
  data: DataISO
  status: StatusEscala
  origem: 'auto' | 'ajuste'
  /** 'HH:MM' só quando trabalha */
  chegada: string | null
  ajustado: boolean
  motivo: string | null
  /** v3 (§S.11): falta registrada no dia (código FJ/FI) */
  falta?: TipoFalta | null
  /** cobertura: quem cobre o dia deste funcionário (ele fica de folga) */
  substituto?: string | null
  substituto_id?: Uuid | null
}
export interface EscalaDiaFuncionario extends EscalaDiaMembro {
  funcionario_id: Uuid
}
export interface EscalaCaminho {
  caminho: number
  funcionarios: Uuid[]
  /** escala_semana: área (1..N) em que o caminho trabalha no mês da semana */
  area?: number | null
}
export interface EscalaMembroMes {
  membro_id: Uuid
  funcionario_id: Uuid
  nome: string
  cargo: string | null
  chegada_padrao: string | null
  folgas_base: number[]
  caminho: number | null
  posicao: number | null
  folga_fixa: boolean
  /** só cobre outras pessoas (entrou pela escala do mês): aparece nos dias em que cobre */
  cobertura?: boolean
  /** semanas fora do 5x2 (cada semana precisa de 2 folgas) */
  alertas?: AlertaEscala[]
  /** 5x2: true = todas as semanas com 2 folgas (verde); false = alguma semana fora (vermelho); null = não conferido */
  escala_5x2?: boolean | null
  /** área (1..N) do caminho no mês (rodízio mensal de área); null = folga fixa */
  area?: number | null
  trabalha: number
  folgas: number
  ferias: number
  /** dias de folga de banco de horas (BH) no mês */
  banco_horas: number
  /** v3: nº de faltas no mês */
  faltas?: number
  dias: EscalaDiaMembro[]
}
/** Semana fora da regra 5x2 na escala do mês. */
export interface AlertaEscala {
  nivel: 'vermelho' | 'amarelo'
  /** "07/12 a 13/12: 1 folga (o 5x2 pede 2)" */
  texto: string
  folgas?: number
  inicio: DataISO
  fim: DataISO
}

export interface EscalaSetorMes {
  id: Uuid
  nome: string
  ordem: number
  fase: number
  /** nomes das áreas, na ordem dos caminhos */
  areas?: string[]
  /** mês de partida do rodízio mensal de área (null = desligado) */
  rodizio_areas_desde?: DataISO | null
  caminhos: EscalaCaminho[]
  membros: EscalaMembroMes[]
  na_escala: number[]
}
export interface EscalaMes {
  empresa_id: Uuid
  ano_mes: string
  inicio: DataISO
  fim: DataISO
  configurada: boolean
  ancora: DataISO | null
  fase: number | null
  pode_editar: boolean
  hoje: DataISO
  dias: { data: DataISO; dia_semana: number; semana: number | null }[]
  setores: EscalaSetorMes[]
  na_escala: number[]
}
export interface EscalaMembroSemana {
  funcionario_id: Uuid
  nome: string
  cargo: string | null
  chegada_padrao: string | null
  caminho: number | null
  posicao: number | null
  folga_fixa: boolean
  /** só cobre outras pessoas: aparece na semana em que cobre (não entra na equipe nem nos caminhos) */
  cobertura?: boolean
  folgas_base: number[]
  /** dias (0=SEG..6=DOM) sem trabalho nesta semana, como está na escala (rodízio + ajustes + coberturas) */
  folgas_semana: number[]
}
export interface EscalaSetorSemana {
  id: Uuid
  nome: string
  ordem: number
  fase: number
  total: number
  areas?: string[]
  rodizio_areas_desde?: DataISO | null
  caminhos: (EscalaCaminho & { nomes: string[] })[]
  membros: EscalaMembroSemana[]
  na_escala_base: number[]
  na_escala_semana: number[]
}
export interface EscalaSemana {
  empresa_id: Uuid
  configurada: boolean
  ancora: DataISO | null
  fase: number | null
  semana_inicio: DataISO
  semana: number | null
  setores: EscalaSetorSemana[]
  na_escala_base: number[]
  na_escala_semana: number[]
}
export interface EscalaMembroEntrada {
  funcionario_id: Uuid
  folgas_base: number[]
  chegada_padrao: string | null
  caminho: number | null
  posicao: number | null
}

export interface Rpcs {
  // usuários e empresas (b1)
  admin_criar_usuario: {
    args: { p_email: string; p_senha: string; p_nome: string; p_papel: Papel; p_empresa_id: Uuid | null; p_funcionario_id?: Uuid | null }
    retorno: Uuid
  }
  admin_atualizar_usuario: {
    args: { p_usuario: Uuid; p_nome: string; p_papel: Papel; p_ativo: boolean; p_funcionario_id?: Uuid | null }
    retorno: null
  }
  admin_redefinir_senha: { args: { p_usuario: Uuid; p_senha: string }; retorno: null }
  admin_excluir_usuario: { args: { p_usuario: Uuid }; retorno: null }
  atualizar_meu_perfil: { args: { p_nome: string }; retorno: null }
  criar_minha_empresa: { args: { p_nome: string; p_cnpj?: string | null }; retorno: Uuid }
  master_criar_empresa: {
    args: { p_nome: string; p_cnpj: string | null; p_admin_email: string; p_admin_senha: string; p_admin_nome: string }
    retorno: Uuid
  }
  // cadastros, integrações, sync (b1)
  dia_de_trabalho_atual: { args: { p_empresa?: Uuid | null }; retorno: DataISO }
  pontos_vigentes: { args: { p_funcionario: Uuid; p_data: DataISO }; retorno: number }
  funcionario_vincular_controlid: { args: { p_controlid_usuario: Uuid; p_funcionario: Uuid | null }; retorno: null }
  integracao_definir_segredos: { args: { p_integracao: Uuid; p_segredos: Partial<Record<ChaveSegredo, string | null>> }; retorno: null }
  integracao_segredos_preenchidos: { args: { p_integracao: Uuid }; retorno: ChaveSegredo[] }
  sync_solicitar: {
    args: {
      p_integracao?: Uuid | null
      p_escopo?: EscopoSync
      p_data_inicio?: DataISO | null
      p_data_fim?: DataISO | null
      p_parametros?: Record<string, unknown>
      p_empresa?: Uuid | null
    }
    retorno: number
  }
  // envio ao Control iD (adendo, b1)
  funcionario_definir_senha: { args: { p_funcionario: Uuid; p_senha: string | null }; retorno: null }
  funcionario_adicionar_cartao: { args: { p_funcionario: Uuid; p_numero: string }; retorno: Uuid }
  funcionario_remover_cartao: { args: { p_cartao: Uuid }; retorno: null }
  funcionario_definir_foto: { args: { p_funcionario: Uuid; p_caminho: string | null }; retorno: null }
  funcionario_credenciais: { args: { p_funcionario: Uuid }; retorno: CredenciaisFuncionario }
  controlid_envio_reenviar: {
    args: { p_integracao?: Uuid | null; p_funcionario?: Uuid | null; p_empresa?: Uuid | null }
    retorno: number
  }
  // tarefas (b1)
  tarefas_gerar_do_dia: { args: { p_data?: DataISO | null; p_empresa?: Uuid | null }; retorno: number }
  tarefa_mudar_status: { args: { p_tarefa: Uuid; p_status: StatusTarefa }; retorno: null }
  tarefa_marcar_item: { args: { p_item: Uuid; p_feito: boolean }; retorno: null }
  // ponto e banco de horas (b2)
  ponto_espelho: { args: { p_funcionario: Uuid; p_inicio: DataISO; p_fim: DataISO }; retorno: LinhaEspelho[] }
  ponto_dia_empresa: { args: { p_data?: DataISO | null; p_empresa?: Uuid | null }; retorno: LinhaPontoDiaEmpresa[] }
  ponto_reapurar: {
    args: { p_inicio: DataISO; p_fim: DataISO; p_funcionario?: Uuid | null; p_empresa?: Uuid | null }
    retorno: number
  }
  ponto_integracao_arquivo: { args: { p_empresa?: Uuid | null }; retorno: Uuid }
  integracao_trocar_para_rhid: { args: { p_integracao: Uuid; p_nome?: string | null }; retorno: Uuid }
  relogios_sem_comunicacao: { args: { p_empresa?: Uuid | null; p_horas?: number }; retorno: RelogioSemComunicacao[] }
  avaliacoes_google_resumo: { args: { p_empresa?: Uuid | null; p_limite?: number }; retorno: AvaliacoesGoogle | null }
  ponto_importar_afd: {
    args: {
      p_integracao: Uuid
      p_marcacoes: { id_externo?: string; nsr: number; instante?: string; instante_local?: string; cpf?: string; pis?: string }[]
      p_empregados?: { cpf?: string; pis?: string; nome: string | null }[]
      p_arquivo_nome?: string | null
    }
    retorno: ResultadoImportacaoAfd
  }
  ponto_afd_pendentes: { args: { p_integracao: Uuid }; retorno: UsuarioRelogioPendente[] }
  ponto_afd_ligar: {
    args: { p_controlid_usuario: Uuid; p_funcionario: Uuid; p_renomear?: boolean; p_cadastrar_documento?: boolean }
    retorno: { funcionario_id: Uuid; nome: string; renomeado: boolean; documento_cadastrado: boolean; batidas: number }
  }
  ponto_incluir_batida: { args: { p_funcionario: Uuid; p_instante: InstanteISO; p_motivo: string }; retorno: Uuid }
  ponto_desconsiderar_batida: { args: { p_batida: Uuid; p_motivo: string }; retorno: null }
  ponto_restaurar_batida: { args: { p_batida: Uuid; p_motivo: string }; retorno: null }
  ponto_justificar_alarme: { args: { p_alarme: Uuid; p_justificativa: string }; retorno: null }
  ponto_reabrir_alarme: { args: { p_alarme: Uuid }; retorno: null }
  ponto_abonar: {
    args: {
      p_inicio: DataISO
      p_fim: DataISO
      p_tipo: TipoAbono
      p_motivo?: string | null
      p_funcionario?: Uuid | null
      p_empresa?: Uuid | null
    }
    retorno: number
  }
  ponto_remover_abono: { args: { p_abono: Uuid }; retorno: null }
  banco_horas_saldo: { args: { p_funcionario: Uuid; p_ate?: DataISO | null }; retorno: number }
  banco_horas_resumo: { args: { p_ate?: DataISO | null; p_empresa?: Uuid | null }; retorno: LinhaBancoHorasResumo[] }
  banco_horas_extrato: {
    args: { p_funcionario: Uuid; p_inicio: DataISO; p_fim: DataISO }
    retorno: LinhaExtratoBancoHoras[]
  }
  banco_horas_lancar: {
    args: { p_funcionario: Uuid; p_data: DataISO; p_tipo: TipoLancamento; p_minutos: number; p_motivo: string }
    retorno: Uuid
  }
  banco_horas_excluir_lancamento: { args: { p_lancamento: Uuid }; retorno: null }
  // vendas (b2)
  vendas_resumo: { args: ArgsPeriodoVendas; retorno: VendasResumo[] }
  vendas_faturamento_por_dia: { args: ArgsPeriodoVendas; retorno: FaturamentoPorDia[] }
  vendas_faturamento_por_forma: { args: ArgsPeriodoVendas; retorno: FaturamentoPorForma[] }
  vendas_por_garcom: { args: ArgsPeriodoVendas; retorno: VendaPorGarcom[] }
  // comissões (b2)
  comissao_criar_fechamento: {
    args: {
      p_data_inicio: DataISO
      p_data_fim: DataISO
      p_titulo?: string | null
      p_loja?: string | null
      p_proporcional_dias?: boolean
      p_empresa?: Uuid | null
      p_modo_rateio?: ModoRateio
    }
    retorno: Uuid
  }
  comissao_atualizar_fechamento: {
    args: {
      p_fechamento: Uuid
      p_titulo: string
      p_servico_ajuste_centavos: Centavos
      p_percentual_retencao: number
      p_proporcional_dias: boolean
      p_observacoes: string | null
      p_modo_rateio?: ModoRateio | null
    }
    retorno: null
  }
  comissao_definir_item: {
    /** p_pontos null = automático (pontos vigentes de cada dia) */
    args: { p_fechamento: Uuid; p_funcionario: Uuid; p_pontos: number | null; p_incluido?: boolean }
    retorno: null
  }
  comissao_definir_extra: { args: { p_fechamento: Uuid; p_extra: Uuid; p_incluido: boolean }; retorno: null }
  comissao_definir_presenca: { args: { p_fechamento: Uuid; p_conta: AusenciaQueConta[] }; retorno: null }
  comissao_pontos_para_cadastro: { args: { p_fechamento: Uuid }; retorno: number }
  comissao_definir_presenca_dia: { args: { p_fechamento: Uuid; p_funcionario: Uuid; p_data: DataISO; p_presente: boolean | null }; retorno: null }
  comissao_detalhe: { args: { p_fechamento: Uuid }; retorno: ComissaoDetalhe }
  comissao_remover_item: { args: { p_fechamento: Uuid; p_funcionario: Uuid }; retorno: null }
  comissao_recalcular: { args: { p_fechamento: Uuid }; retorno: null }
  comissao_fechar: { args: { p_fechamento: Uuid }; retorno: null }
  comissao_excluir_rascunho: { args: { p_fechamento: Uuid }; retorno: null }
  // painel (b2)
  painel_do_dia: { args: { p_empresa?: Uuid | null }; retorno: PainelDoDia }
  // ocorrências (adendo O.4)
  ocorrencia_criar: {
    args: {
      p_funcionario: Uuid
      p_tipo: TipoOcorrencia
      p_data: DataISO
      p_motivo: string
      p_descricao?: string | null
      p_dias_suspensao?: number | null
      p_suspensao_inicio?: DataISO | null
    }
    retorno: Uuid
  }
  ocorrencia_atualizar: {
    args: {
      p_ocorrencia: Uuid
      p_tipo: TipoOcorrencia
      p_data: DataISO
      p_motivo: string
      p_descricao: string | null
      p_dias_suspensao?: number | null
      p_suspensao_inicio?: DataISO | null
    }
    retorno: null
  }
  ocorrencia_excluir: { args: { p_ocorrencia: Uuid }; retorno: string[] | null }
  ocorrencia_adicionar_anexo: {
    args: { p_ocorrencia: Uuid; p_caminho: string; p_nome_arquivo?: string | null; p_tipo?: TipoAnexoOcorrencia }
    retorno: Uuid
  }
  ocorrencia_remover_anexo: { args: { p_anexo: Uuid }; retorno: string }
  ocorrencias_listar: { args: { p_funcionario: Uuid }; retorno: Ocorrencia[] }
  ocorrencias_contagem: { args: { p_funcionario?: Uuid | null; p_empresa?: Uuid | null }; retorno: ContagemOcorrencias[] }
  ocorrencias_resumo: { args: { p_dias?: number; p_empresa?: Uuid | null }; retorno: ResumoOcorrencias }
  consultas_ponto_resumo: { args: { p_inicio: DataISO; p_fim: DataISO; p_empresa?: Uuid | null }; retorno: LinhaConsultaPonto[] }
  manutencoes_listar: { args: { p_empresa?: Uuid | null }; retorno: Manutencao[] }
  manutencao_salvar: {
    args: {
      p_titulo: string
      p_localizacao: string
      p_orcamento_centavos: number
      p_prioridade: PrioridadeManutencao
      p_status: StatusManutencao
      p_data_inicio: DataISO | null
      p_data_fim: DataISO | null
      p_descricao?: string | null
      p_manutencao?: Uuid | null
      p_empresa?: Uuid | null
    }
    retorno: Uuid
  }
  manutencao_excluir: { args: { p_manutencao: Uuid }; retorno: string[] }
  manutencao_adicionar_nota: {
    args: {
      p_manutencao: Uuid
      p_valor_centavos: number
      p_descricao?: string | null
      p_data?: DataISO | null
      p_caminho?: string | null
      p_nome_arquivo?: string | null
    }
    retorno: Uuid
  }
  manutencao_remover_nota: { args: { p_nota: Uuid }; retorno: string | null }
  manutencao_salvar_material: {
    args: {
      p_manutencao: Uuid
      p_nome: string
      p_quantidade: number
      p_unidade: string
      p_cotacoes?: CotacaoMaterial[]
      p_preco_centavos?: number | null
      p_material?: Uuid | null
    }
    retorno: Uuid
  }
  manutencao_remover_material: { args: { p_material: Uuid }; retorno: null }
  consultas_escala_dia: { args: { p_data: DataISO; p_empresa?: Uuid | null }; retorno: LinhaConsultaEscala[] }
  consultas_escala_periodo: { args: { p_inicio: DataISO; p_fim: DataISO; p_empresa?: Uuid | null }; retorno: LinhaConsultaEscalaPeriodo[] }
  ocorrencias_ponto: {
    args: { p_inicio: DataISO; p_fim: DataISO; p_funcionario?: Uuid | null; p_empresa?: Uuid | null }
    retorno: OcorrenciaPonto[]
  }
  // extras (adendo E)
  extra_criar: {
    args: {
      p_nome: string
      p_funcao?: string | null
      p_pontos_padrao?: number | null
      p_valor_diaria_centavos?: Centavos | null
      p_telefone?: string | null
      p_documento?: string | null
      p_observacoes?: string | null
      p_empresa?: Uuid | null
    }
    retorno: Uuid
  }
  extra_atualizar: {
    args: {
      p_extra: Uuid
      p_nome: string
      p_funcao: string | null
      p_pontos_padrao: number | null
      p_valor_diaria_centavos: Centavos | null
      p_telefone: string | null
      p_documento: string | null
      p_ativo: boolean | null
      p_observacoes: string | null
    }
    retorno: null
  }
  extra_excluir: { args: { p_extra: Uuid }; retorno: null }
  extras_listar: { args: { p_incluir_inativos?: boolean; p_empresa?: Uuid | null }; retorno: Extra[] }
  funcionario_definir_valor_diaria: { args: { p_funcionario: Uuid; p_valor_centavos: Centavos | null }; retorno: null }
  funcionario_valores_diaria_listar: { args: { p_empresa?: Uuid | null }; retorno: ValorDiaria[] }
  diaria_lancar: {
    args: {
      p_data: DataISO
      p_extra?: Uuid | null
      p_funcionario?: Uuid | null
      p_pontos?: number | null
      p_valor_centavos?: Centavos | null
      p_funcao?: string | null
      p_observacao?: string | null
      p_pago?: boolean
      p_pago_em?: DataISO | null
    }
    retorno: Uuid
  }
  diaria_atualizar: {
    args: {
      p_diaria: Uuid
      p_data: DataISO | null
      p_pontos: number | null
      p_valor_centavos: Centavos | null
      p_funcao: string | null
      p_observacao: string | null
      p_pago: boolean | null
      p_pago_em: DataISO | null
    }
    retorno: null
  }
  diaria_marcar_paga: { args: { p_diaria: Uuid; p_pago: boolean; p_pago_em?: DataISO | null }; retorno: null }
  diaria_excluir: { args: { p_diaria: Uuid }; retorno: null }
  diarias_listar: {
    args: {
      p_inicio: DataISO
      p_fim: DataISO
      p_tipo?: TipoDiaria | null
      p_extra?: Uuid | null
      p_funcionario?: Uuid | null
      p_pago?: boolean | null
      p_empresa?: Uuid | null
    }
    retorno: Diaria[]
  }
  gastos_periodo: { args: { p_inicio: DataISO; p_fim: DataISO; p_empresa?: Uuid | null }; retorno: GastosPeriodo }
  // reservas (adendo R.3)
  reserva_criar: {
    args: {
      p_data: DataISO
      p_horario: string | null
      p_nome_cliente: string
      p_pessoas?: number
      p_telefone?: string | null
      p_area?: string | null
      p_mesa?: string | null
      p_observacao?: string | null
      p_status?: StatusReserva
      p_email?: string | null
      p_empresa?: Uuid | null
    }
    retorno: Uuid
  }
  reserva_atualizar: {
    args: {
      p_reserva: Uuid
      p_data: DataISO
      p_horario: string | null
      p_nome_cliente: string
      p_pessoas: number
      p_telefone: string | null
      p_area: string | null
      p_mesa: string | null
      p_observacao: string | null
      p_status: StatusReserva
      p_email: string | null
    }
    retorno: null
  }
  reserva_mudar_status: { args: { p_reserva: Uuid; p_status: StatusReserva }; retorno: null }
  reserva_cancelar: { args: { p_reserva: Uuid }; retorno: null }
  reserva_excluir: { args: { p_reserva: Uuid }; retorno: null }
  reservas_listar: {
    args: { p_inicio: DataISO; p_fim?: DataISO | null; p_status?: StatusReserva[] | null; p_empresa?: Uuid | null }
    retorno: Reserva[]
  }
  reservas_importar: { args: { p_linhas: LinhaImportacaoReserva[]; p_empresa?: Uuid | null }; retorno: RetornoImportacaoReservas }
  // escala (adendo escala v2)
  escala_configurar: {
    args: { p_ancora: DataISO; p_fase?: number; p_empresa?: Uuid | null }
    retorno: { empresa_id: Uuid; ancora: DataISO; fase: number }
  }
  escala_substituir: { args: { p_funcionario: Uuid; p_datas: DataISO[]; p_substituto: Uuid | null }; retorno: number }
  escala_definir_areas: { args: { p_setor: Uuid; p_rodizio: boolean; p_areas?: string[] | null }; retorno: null }
  escala_salvar_setor: {
    args: { p_nome: string; p_ordem?: number | null; p_fase?: number; p_setor?: Uuid | null; p_empresa?: Uuid | null }
    retorno: Uuid
  }
  escala_excluir_setor: { args: { p_setor: Uuid }; retorno: null }
  escala_salvar_membro: {
    args: {
      p_setor: Uuid
      p_funcionario: Uuid
      p_folgas_base?: number[]
      p_chegada_padrao?: string | null
      p_caminho?: number | null
      p_posicao?: number | null
      p_ordem?: number | null
    }
    retorno: Uuid
  }
  escala_definir_membros: { args: { p_setor: Uuid; p_membros: EscalaMembroEntrada[] }; retorno: number }
  escala_remover_membro: { args: { p_funcionario: Uuid }; retorno: null }
  escala_mover_linha: { args: { p_funcionario: Uuid; p_setor: Uuid; p_antes?: Uuid | null }; retorno: null }
  escala_adicionar_funcionario: {
    args: {
      p_setor: Uuid
      p_nome: string
      p_cargo?: string | null
      p_folgas_base?: number[]
      p_chegada_padrao?: string | null
      p_caminho?: number | null
      p_posicao?: number | null
    }
    retorno: Uuid
  }
  escala_aplicar_modelo_macaw: {
    args: { p_empresa?: Uuid | null; p_ancora?: DataISO | null }
    retorno: { ancora: DataISO; setores: number; membros: number; funcionarios_criados: number }
  }
  escala_ajustar: {
    args: {
      p_funcionario: Uuid
      p_data: DataISO
      p_status?: StatusAjusteEscala | 'falta_justificada' | 'falta_injustificada' | 'auto' | null
      p_chegada?: string | null
      p_motivo?: string | null
    }
    retorno: EscalaDiaFuncionario
  }
  // faltas, pontuação pendente e importação de extras (adendo extras v3, §E.7)
  falta_registrar: {
    args: {
      p_funcionario: Uuid
      p_data: DataISO
      p_tipo: TipoFalta
      p_motivo?: string | null
      p_anexo_caminho?: string | null
      p_anexo_nome?: string | null
    }
    retorno: Falta & { anexo_anterior: string | null }
  }
  falta_remover: { args: { p_funcionario: Uuid; p_data: DataISO }; retorno: string | null }
  falta_definir_anexo: { args: { p_funcionario: Uuid; p_data: DataISO; p_caminho: string | null; p_nome_arquivo?: string | null }; retorno: string | null }
  faltas_listar: {
    args: { p_inicio: DataISO; p_fim: DataISO; p_funcionario?: Uuid | null; p_empresa?: Uuid | null }
    retorno: Falta[]
  }
  extra_definir_pontuacao: { args: { p_extra: Uuid; p_pontos: number }; retorno: number }
  extras_importar: { args: { p_itens: ExtraImportacao[]; p_empresa?: Uuid | null }; retorno: ResultadoImportacaoExtras }
  escala_ajustar_periodo: {
    args: { p_funcionario: Uuid; p_inicio: DataISO; p_fim: DataISO; p_status: StatusAjusteEscala | 'auto' | null; p_motivo?: string | null }
    retorno: number
  }
  escala_trocar: {
    args: { p_funcionario_a: Uuid; p_data_a: DataISO; p_funcionario_b?: Uuid | null; p_data_b?: DataISO | null; p_motivo?: string | null }
    retorno: EscalaDiaFuncionario[]
  }
  escala_mes: { args: { p_ano_mes: string; p_empresa?: Uuid | null }; retorno: EscalaMes }
  escala_semana: { args: { p_data?: DataISO | null; p_empresa?: Uuid | null }; retorno: EscalaSemana }
}

export type NomeRpc = keyof Rpcs

/** Avaliações do Google da loja (avaliacoes_google_resumo). */
export interface AvaliacaoGoogle {
  id: Uuid
  autor: string | null
  autor_foto: string | null
  nota: number | null
  texto: string | null
  publicada_em: string | null
  link: string | null
}
export interface AvaliacoesGoogle {
  integracao_id: Uuid
  nome: string | null
  nota: number | null
  total: number | null
  url: string | null
  lido_em: string | null
  ultimo_erro: string | null
  ultimas: AvaliacaoGoogle[]
}

/** Relógio do RHiD em uso que parou de se comunicar (relogios_sem_comunicacao). */
export interface RelogioSemComunicacao {
  integracao_id: Uuid
  id: number
  nome: string
  status: string | null
  ultima_comunicacao: string
}

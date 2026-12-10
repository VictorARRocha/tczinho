// =====================================================================
// QaDataSource - contrato da camada de dados do dashboard.
// Implementacao atual: ApiQaDataSource.
// =====================================================================
import type {
  Modulo,
  Rodagem,
  Falha,
  Evidencia,
  Agrupamento,
  ProximoPasso,
  AtrasoRodagem,
} from "@/types/db";
import type {
  TestcaseHierarchyNode,
  RerunRequest,
  RodagemListItem,
  CasoReexecutavel,
  ResultadoReexecucao,
  CasoInstavel,
} from "@/services/qa";

export interface CreateRerunPayload {
  vm_name: string;
  versao: string;
  casos_teste: string;
  paralelo?: string;
  ct_desmarcar?: string;
  data_hora?: string;
  branch?: string;
  /** Rodagem de onde a reexecucao saiu (liga o resultado de volta na aba Falhas). */
  source_run_id?: string;
}

/** "merge": bloco de merges entre branches (tela de merge); os outros sao da rodagem Jenkins. */
export type RunPresetMode = "simplificada" | "configurada" | "merge";

/** Pre-definicao de rodagem Jenkins salva na API (compartilhada entre usuarios). */
export interface RunPreset {
  id: string;
  name: string;
  mode: RunPresetMode;
  config_json: Record<string, unknown>;
  created_by?: string | null;
  updated_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveRunPresetPayload {
  nome?: string;
  modo?: RunPresetMode;
  config?: Record<string, unknown>;
}

export type TipoSolicitacao = "inovacao" | "adaptativa" | "ajuste" | "incremental" | "erro_versao";
export type PrioridadeSolicitacao = "alta" | "media" | "baixa";

/** Solicitacao de teste (aba de Casos de teste): pedida por um analista ou trazida do Kanboard. */
export interface CasoTc {
  codigo: string | null;
  nome: string | null;
}

export interface SolicitacaoTeste {
  id: string;
  modulo: string;
  nome: string;
  codigo_fabrica: string | null;
  tipo: TipoSolicitacao | null;
  prioridade: PrioridadeSolicitacao;
  observacoes: string | null;
  /** Casos do TC feitos a partir do cartao (um cartao pode ser base de varios). */
  casos_tc: CasoTc[];
  /** AAAA-MM-DD; preenchida = entregue (sai da lista). */
  data_entrega: string | null;
  versao: string | null;
  responsavel: string | null;
  situacao_kanboard: string | null;
  origem: "manual" | "kanboard";
  solicitado_por: string | null;
  created_at: string;
  updated_at: string;
}

/** Campos editaveis; "" ou null limpa o campo. */
export type SalvarSolicitacaoPayload = Partial<
  Pick<SolicitacaoTeste, "modulo" | "nome" | "codigo_fabrica" | "tipo" | "prioridade" | "observacoes" | "casos_tc" | "data_entrega" | "versao" | "responsavel">
>;

/** Busca "Pronto para TC" no Kanboard (uma por vez para todos). */
export interface BuscaKanboard {
  rodando: boolean;
  /** So na resposta do POST: "em_andamento" = outra pessoa ja tinha disparado. */
  status?: "iniciada" | "em_andamento";
  solicitado_por?: string;
  iniciado_em?: string;
  terminado_em?: string;
  novos?: number;
  atualizados?: number;
  erro?: string | null;
}

/** Campos lidos de um cartao do Kanboard ("Preencher pelo cartao"); nada e gravado. */
export interface CartaoKanboard {
  codigo_fabrica: string;
  nome: string;
  modulo: string | null;
  tipo: TipoSolicitacao | null;
  versao: string | null;
  responsavel: string | null;
  situacao_kanboard: string | null;
  quadro: string | null;
  /** Ja ha solicitacao com esse codigo da fabrica. */
  ja_existe: boolean;
}

/** Caso de teste marcado como desativado no dashboard (so visual: nome riscado na lista). */
export interface CasoDesativado {
  node_id: string;
  module_slug: string | null;
  reason: string | null;
  disabled_by: string | null;
  disabled_at: string;
}

/** Diferenca de uma rodagem e se pode ser regravada (GET /runs/:id/regravacao). */
export interface RegravacaoItem {
  difference_id: string;
  occurrence_id: string | null;
  id_caso_teste: string | null;
  arquivo_base: string | null;
  arquivo_atual: string | null;
  base_evidence_id: string | null;
  current_evidence_id: string | null;
  caminho_base: string | null;
  linhas_alteradas: number | null;
  regravavel: boolean;
  motivo: string | null;
  motivo_texto: string | null;
}

export interface RegravacaoCandidatos {
  run_id: string;
  /** Branch em que a rodagem rodou. */
  repository_url: string | null;
  /** Para onde vai a regravacao (a da rodagem ou a outra branch escolhida). */
  destino_url?: string | null;
  repository_revision: string | null;
  itens: RegravacaoItem[];
}

export interface RegravacaoResultadoItem {
  difference_id: string;
  arquivo_atual?: string | null;
  caminho_base?: string | null;
  status: string;
  mensagem?: string | null;
}

/** Pedido de regravacao (executado pelo RegravacaoBridge na D01). */
export interface RegravacaoPedido {
  id: string;
  run_id: string;
  status: "solicitado" | "processando" | "concluido" | "erro" | "cancelado" | string;
  requested_by: string | null;
  repository_url: string;
  commit_message: string | null;
  items_json: { difference_id: string; id_caso_teste: string | null; arquivo_atual: string | null; caminho_base: string }[];
  result_json: { itens?: RegravacaoResultadoItem[]; simulacao?: boolean; revisao_conferida?: string; conflito?: boolean } | null;
  svn_revision: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

export interface CreateRegravacaoPayload {
  run_id: string;
  difference_ids: string[];
  mensagem?: string;
  /** Regravar em outra branch (URL da lista do SVN); vazio = a branch da rodagem. */
  branch_url?: string;
}

/** Branch do projeto do TC (lista enviada pelo MergeBridge). "trunk" = principal (Unico). */
export interface SvnBranch {
  name: string;
  url: string;
  kind: "trunk" | "branch";
  last_revision?: string | null;
  last_author?: string | null;
  last_date?: string | null;
}

export interface MergeBranches {
  branches: SvnBranch[];
  updated_at: string | null;
}

/** Versoes do Unico lidas do menu do Gerenciador SCI na D01 (VersoesUnico), no formato que o TC entende. */
export interface VersoesUnico {
  versoes: string[];
  updated_at: string | null;
  /** Botao "Atualizar lista" (admin): o MergeBridge dispara a leitura na D01. */
  pedido_em?: string | null;
  pedido_por?: string | null;
  pedido_pendente?: boolean;
}

export interface MergeRevisao {
  revisao: string;
  autor: string | null;
  data: string | null;
  mensagem: string;
}

export interface MergeArquivo {
  caminho: string;
  acao: string;
}

export interface MergeConflito {
  caminho: string;
  tipo: string;
}

/** Previa do merge (dry-run feito pelo MergeBridge). */
export interface MergePreview {
  source_revision?: string;
  target_revision?: string;
  gerada_em?: string;
  revisoes?: MergeRevisao[];
  total_revisoes?: number;
  arquivos?: MergeArquivo[];
  total_arquivos?: number;
  conflitos?: MergeConflito[];
  mensagem_padrao?: string;
}

/** Pedido de merge entre branches (executado pelo MergeBridge na D01). */
export interface MergePedido {
  id: string;
  status: string;
  requested_by: string | null;
  source_url: string;
  source_name: string | null;
  target_url: string;
  target_name: string | null;
  target_kind: string | null;
  commit_message: string | null;
  preview_json: MergePreview | null;
  result_json: { conflitos?: MergeConflito[]; arquivos?: MergeArquivo[]; total_arquivos?: number; simulacao?: boolean; retomado?: boolean } | null;
  svn_revision: string | null;
  error_message: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

/** Merge direto (sem previa): mensagem e confirmacao da principal vao junto com o pedido. */
export interface CreateMergePayload {
  source_url: string;
  target_url: string;
  direto?: boolean;
  mensagem?: string;
  confirma_trunk?: boolean;
}

export interface ConfirmMergePayload {
  mensagem?: string;
  confirma_trunk?: boolean;
}

/** Importacao de rodagem pelo dashboard (GET/POST /imports): o RegravacaoBridge roda o .bat na D01. */
export interface ImportPedido {
  id: string;
  status: string;
  requested_by: string | null;
  run_folder: string;
  vm: string | null;
  branch_url?: string | null;
  exit_code: number | null;
  output: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
}

/** Item de GET /modules/latest-runs: o modulo e sua rodagem mais recente (null se nunca rodou). */
export interface ModuleLatestRun {
  modulo: Modulo;
  rodagem: Rodagem | null;
}

export interface QaDataSource {
  // Módulos e visão geral
  fetchModules(): Promise<Modulo[]>;
  fetchLatestRunsByModule(): Promise<ModuleLatestRun[]>;
  fetchApiHealth(): Promise<boolean>;

  // Rodagens
  fetchRunsByModule(slug: string): Promise<Rodagem[]>;
  fetchRunById(id: string): Promise<Rodagem | null>;
  fetchAllRuns(): Promise<RodagemListItem[]>;

  // Falhas / evidências / agrupamentos / passos
  fetchFailuresByRun(runId: string): Promise<Falha[]>;
  fetchEvidenceByRun(runId: string): Promise<Evidencia[]>;
  fetchEvidenceByFailure(failureId: string): Promise<Evidencia[]>;
  fetchGroupsByRun(runId: string): Promise<Agrupamento[]>;
  fetchGroupLinksByRun(runId: string): Promise<Record<string, string[]>>;
  fetchNextStepsByRun(runId: string): Promise<ProximoPasso[]>;
  fetchPerformanceByRun(runId: string): Promise<AtrasoRodagem[]>;

  // Hierarquia de casos de teste
  fetchTestcaseHierarchy(slug: string): Promise<TestcaseHierarchyNode[]>;

  // Casos reexecutáveis
  fetchCasosReexecutaveis(runId: string): Promise<CasoReexecutavel[]>;
  fetchResultadosReexecucao(runId: string): Promise<ResultadoReexecucao[]>;
  fetchCasosInstaveis(runId: string): Promise<Record<string, CasoInstavel>>;

  // Rerun requests (Jenkins)
  fetchRerunRequests(limit?: number): Promise<RerunRequest[]>;
  createRerunRequest(payload: CreateRerunPayload): Promise<RerunRequest>;
  cancelRerunRequest(id: string, reason?: string): Promise<RerunRequest>;

  // Pre-definicoes de rodagem (Jenkins)
  fetchRunPresets(): Promise<RunPreset[]>;
  createRunPreset(payload: SaveRunPresetPayload): Promise<RunPreset>;
  updateRunPreset(id: string, payload: SaveRunPresetPayload): Promise<RunPreset>;
  deleteRunPreset(id: string): Promise<void>;

  // Solicitacoes de teste (aba de Casos de teste)
  fetchSolicitacoes(entregues: boolean): Promise<SolicitacaoTeste[]>;
  criarSolicitacao(payload: SalvarSolicitacaoPayload): Promise<SolicitacaoTeste>;
  editarSolicitacao(id: string, payload: SalvarSolicitacaoPayload): Promise<SolicitacaoTeste>;
  excluirSolicitacao(id: string): Promise<void>;
  fetchBuscaKanboard(): Promise<BuscaKanboard>;
  buscarNoKanboard(): Promise<BuscaKanboard>;
  lerCartaoKanboard(codigo: string): Promise<CartaoKanboard>;

  // Tempo de cada caso (aba Performance)
  fetchHistoricoTempo(nodeId: string): Promise<HistoricoTempo>;
  trocarBaseTempo(nodeId: string, segundos: number): Promise<HistoricoTempo>;

  // Casos de teste desativados (lista da aba Casos de teste)
  fetchCasosDesativados(slug: string): Promise<CasoDesativado[]>;
  desativarCaso(nodeId: string, motivo?: string): Promise<CasoDesativado>;
  reativarCaso(nodeId: string): Promise<void>;

  // Regravacao de bases (SVN)
  fetchRegravacaoCandidatos(runId: string, branchUrl?: string): Promise<RegravacaoCandidatos>;
  fetchRegravacoes(runId?: string): Promise<RegravacaoPedido[]>;
  createRegravacao(payload: CreateRegravacaoPayload): Promise<RegravacaoPedido>;
  cancelRegravacao(id: string): Promise<void>;

  // Merge entre branches do TC (SVN)
  fetchMergeBranches(): Promise<MergeBranches>;
  fetchVersoesUnico(): Promise<VersoesUnico>;
  atualizarVersoesUnico(): Promise<VersoesUnico>;
  fetchMerges(): Promise<MergePedido[]>;
  createMerge(payload: CreateMergePayload): Promise<MergePedido>;
  confirmMerge(id: string, payload: ConfirmMergePayload): Promise<MergePedido>;
  cancelMerge(id: string): Promise<void>;

  // Importar rodagem (pasta do log compactado)
  fetchImports(): Promise<ImportPedido[]>;
  createImport(pasta: string, branchUrl?: string): Promise<ImportPedido>;
}

/** Historico de tempo de um caso (GET /testcase-times/:id). */
export interface HistoricoTempo {
  codigo_teste: string;
  base_segundos: number | null;
  base_origem: "planilha" | "primeira_medicao" | "substituida" | null;
  base_anterior_segundos: number | null;
  base_definida_em: string | null;
  base_definida_por: string | null;
  limite_segundos: number | null;
  medicoes: {
    medido_em: string;
    segundos: number;
    run_id: string | null;
    /** Versao da rodagem (null quando a rodagem nao foi registrada no AgenteTC). */
    versao?: string | null;
    status: "mais_lento" | "mais_rapido" | "igual";
  }[];
}

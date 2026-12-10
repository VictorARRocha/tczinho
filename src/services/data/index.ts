// =====================================================================
// Ponto de entrada da camada de dados.
//
//   import { fetchModules } from "@/services/data";
//
// Telas devem preferir os hooks com cache de @/services/queries.
// =====================================================================
import { ApiQaDataSource } from "./apiSource";
import type { QaDataSource } from "./types";

export const qaData: QaDataSource = ApiQaDataSource;

export type {
  QaDataSource, CreateRerunPayload, ModuleLatestRun, RunPreset, RunPresetMode, SaveRunPresetPayload, CasoDesativado, HistoricoTempo,
  RegravacaoItem, RegravacaoCandidatos, RegravacaoPedido, RegravacaoResultadoItem, CreateRegravacaoPayload,
  SvnBranch, MergeBranches, VersoesUnico, MergePedido, MergePreview, MergeRevisao, MergeArquivo, MergeConflito, ConfirmMergePayload, CreateMergePayload,
  ImportPedido, SolicitacaoTeste, SalvarSolicitacaoPayload, TipoSolicitacao, PrioridadeSolicitacao, BuscaKanboard, CartaoKanboard,
} from "./types";
export { ApiQaDataSource } from "./apiSource";
export { getDataConfig } from "./config";
export type {
  TestcaseHierarchyNode,
  RerunRequest,
  RodagemListItem,
  CasoReexecutavel,
  ResultadoReexecucao,
  CasoInstavel,
} from "@/services/qa";
export {
  extractVmName,
  formatNowBr,
  formatNowMinusOneMinuteBr,
} from "@/services/qa";

export const fetchModules = () => qaData.fetchModules();
export const fetchLatestRunsByModule = () => qaData.fetchLatestRunsByModule();
export const fetchApiHealth = () => qaData.fetchApiHealth();
export const fetchRunsByModule = (slug: string) => qaData.fetchRunsByModule(slug);
export const fetchRunById = (id: string) => qaData.fetchRunById(id);
export const fetchAllRuns = () => qaData.fetchAllRuns();
export const fetchFailuresByRun = (runId: string) => qaData.fetchFailuresByRun(runId);
export const fetchEvidenceByRun = (runId: string) => qaData.fetchEvidenceByRun(runId);
export const fetchEvidenceByFailure = (failureId: string) => qaData.fetchEvidenceByFailure(failureId);
export const fetchGroupsByRun = (runId: string) => qaData.fetchGroupsByRun(runId);
export const fetchGroupLinksByRun = (runId: string) => qaData.fetchGroupLinksByRun(runId);
export const fetchNextStepsByRun = (runId: string) => qaData.fetchNextStepsByRun(runId);
export const fetchPerformanceByRun = (runId: string) => qaData.fetchPerformanceByRun(runId);
export const fetchTestcaseHierarchy = (slug: string) => qaData.fetchTestcaseHierarchy(slug);
export const fetchCasosReexecutaveis = (runId: string) => qaData.fetchCasosReexecutaveis(runId);
export const fetchResultadosReexecucao = (runId: string) => qaData.fetchResultadosReexecucao(runId);
export const fetchCasosInstaveis = (runId: string) => qaData.fetchCasosInstaveis(runId);
export const fetchRerunRequests = (limit?: number) => qaData.fetchRerunRequests(limit);
export const createRerunRequest = (payload: import("./types").CreateRerunPayload) =>
  qaData.createRerunRequest(payload);
export const cancelRerunRequest = (id: string, reason?: string) =>
  qaData.cancelRerunRequest(id, reason);
export const fetchRunPresets = () => qaData.fetchRunPresets();
export const createRunPreset = (payload: import("./types").SaveRunPresetPayload) => qaData.createRunPreset(payload);
export const updateRunPreset = (id: string, payload: import("./types").SaveRunPresetPayload) =>
  qaData.updateRunPreset(id, payload);
export const deleteRunPreset = (id: string) => qaData.deleteRunPreset(id);
export const fetchSolicitacoes = (entregues: boolean) => qaData.fetchSolicitacoes(entregues);
export const criarSolicitacao = (payload: import("./types").SalvarSolicitacaoPayload) => qaData.criarSolicitacao(payload);
export const editarSolicitacao = (id: string, payload: import("./types").SalvarSolicitacaoPayload) =>
  qaData.editarSolicitacao(id, payload);
export const excluirSolicitacao = (id: string) => qaData.excluirSolicitacao(id);
export const fetchBuscaKanboard = () => qaData.fetchBuscaKanboard();
export const buscarNoKanboard = () => qaData.buscarNoKanboard();
export const lerCartaoKanboard = (codigo: string) => qaData.lerCartaoKanboard(codigo);
export const fetchHistoricoTempo = (nodeId: string) => qaData.fetchHistoricoTempo(nodeId);
export const trocarBaseTempo = (nodeId: string, segundos: number) => qaData.trocarBaseTempo(nodeId, segundos);
export const fetchCasosDesativados = (slug: string) => qaData.fetchCasosDesativados(slug);
export const desativarCaso = (nodeId: string, motivo?: string) => qaData.desativarCaso(nodeId, motivo);
export const reativarCaso = (nodeId: string) => qaData.reativarCaso(nodeId);
export const fetchRegravacaoCandidatos = (runId: string, branchUrl?: string) => qaData.fetchRegravacaoCandidatos(runId, branchUrl);
export const fetchRegravacoes = (runId?: string) => qaData.fetchRegravacoes(runId);
export const createRegravacao = (payload: import("./types").CreateRegravacaoPayload) => qaData.createRegravacao(payload);
export const cancelRegravacao = (id: string) => qaData.cancelRegravacao(id);
export const fetchMergeBranches = () => qaData.fetchMergeBranches();
export const fetchVersoesUnico = () => qaData.fetchVersoesUnico();
export const atualizarVersoesUnico = () => qaData.atualizarVersoesUnico();
export const fetchMerges = () => qaData.fetchMerges();
export const createMerge = (payload: import("./types").CreateMergePayload) => qaData.createMerge(payload);
export const confirmMerge = (id: string, payload: import("./types").ConfirmMergePayload) => qaData.confirmMerge(id, payload);
export const cancelMerge = (id: string) => qaData.cancelMerge(id);
export const fetchImports = () => qaData.fetchImports();
export const createImport = (pasta: string, branchUrl?: string) => qaData.createImport(pasta, branchUrl);

// =====================================================================
// Consultas com cache (React Query) compartilhadas pelas telas.
//
// Mesma chave = mesma busca: a barra lateral e a visao geral nao baixam os
// modulos duas vezes, e a hierarquia de casos fica em cache por modulo.
// Os intervalos de atualizacao pausam com a aba do navegador em segundo plano.
// =====================================================================
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { hasActiveRerun } from "@/lib/rerunStatus";
import {
  fetchAllRuns,
  fetchApiHealth,
  fetchFailuresByRun,
  fetchLatestRunsByModule,
  fetchModules,
  fetchRerunRequests,
  fetchRunPresets,
  fetchSolicitacoes,
  fetchBuscaKanboard,
  fetchCasosDesativados,
  fetchHistoricoTempo,
  fetchRegravacaoCandidatos,
  fetchRegravacoes,
  fetchMergeBranches,
  fetchVersoesUnico,
  fetchMerges,
  fetchImports,
  type ImportPedido,
  type MergePedido,
  fetchEvidenceByRun,
  type RegravacaoPedido,
  fetchTestcaseHierarchy,
  type RerunRequest,
} from "@/services/data";

export const queryKeys = {
  modules: ["modules"] as const,
  latestRuns: ["latest-runs"] as const,
  health: ["api-health"] as const,
  allRuns: ["all-runs"] as const,
  hierarchy: (slug: string) => ["testcase-hierarchy", slug] as const,
  runFailures: (runId: string) => ["run-failures", runId] as const,
  rerunRequests: ["rerun-requests"] as const,
  runPresets: ["run-presets"] as const,
  solicitacoes: (entregues: boolean) => ["test-requests", entregues] as const,
  buscaKanboard: ["kanboard-sync"] as const,
  casosDesativados: (slug: string) => ["casos-desativados", slug] as const,
  historicoTempo: (nodeId: string) => ["historico-tempo", nodeId] as const,
  regravacaoCandidatos: (runId: string) => ["regravacao-candidatos", runId] as const,
  regravacoes: (runId: string) => ["regravacoes", runId] as const,
  mergeBranches: ["merge-branches"] as const,
  versoesUnico: ["versoes-unico"] as const,
  merges: ["merges"] as const,
  imports: ["imports"] as const,
  runEvidences: (runId: string) => ["run-evidences", runId] as const,
};

const MODULES_STALE_MS = 5 * 60_000;
const HIERARCHY_STALE_MS = 10 * 60_000;
/** Checagem de rodagem nova: uma chamada leve (/modules/latest-runs) por minuto. */
export const LATEST_RUNS_POLL_MS = 60_000;
const RERUN_ACTIVE_POLL_MS = 10_000;
const RERUN_IDLE_POLL_MS = 60_000;

export function useModules() {
  return useQuery({ queryKey: queryKeys.modules, queryFn: fetchModules, staleTime: MODULES_STALE_MS });
}

export function useLatestRuns() {
  return useQuery({
    queryKey: queryKeys.latestRuns,
    queryFn: fetchLatestRunsByModule,
    refetchInterval: LATEST_RUNS_POLL_MS,
  });
}

export function useApiHealth() {
  return useQuery({ queryKey: queryKeys.health, queryFn: fetchApiHealth, refetchInterval: 60_000, retry: 0 });
}

/** Falhas de uma rodagem (a lista de uma rodagem ja importada nao muda; cache de 5 min). */
export function useRunFailures(runId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.runFailures(runId || ""),
    queryFn: () => fetchFailuresByRun(runId as string),
    enabled: !!runId,
    staleTime: 5 * 60_000,
  });
}

export function useAllRuns() {
  return useQuery({ queryKey: queryKeys.allRuns, queryFn: fetchAllRuns, staleTime: 60_000 });
}

/** Historico do Jenkins: 10s enquanto houver pedido ativo, senao 1 minuto. */
export function rerunRefetchInterval(requests: RerunRequest[] | undefined): number {
  return hasActiveRerun(requests) ? RERUN_ACTIVE_POLL_MS : RERUN_IDLE_POLL_MS;
}

export function useRerunRequests(limit = 50) {
  return useQuery({
    queryKey: [...queryKeys.rerunRequests, limit],
    queryFn: () => fetchRerunRequests(limit),
    refetchInterval: (query) => rerunRefetchInterval(query.state.data),
  });
}

export function invalidateRerunRequests() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.rerunRequests });
}

/** Pre-definicoes de rodagem Jenkins (compartilhadas): mudam pouco, recarregam ao salvar. */
export function useRunPresets() {
  return useQuery({ queryKey: queryKeys.runPresets, queryFn: fetchRunPresets, staleTime: 30_000 });
}

export function invalidateRunPresets() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.runPresets });
}

/** Solicitacoes de teste; `entregues` inclui as que ja tem data de entrega. */
export function useSolicitacoes(entregues: boolean) {
  return useQuery({ queryKey: queryKeys.solicitacoes(entregues), queryFn: () => fetchSolicitacoes(entregues), staleTime: 30_000 });
}

export function invalidateSolicitacoes() {
  return queryClient.invalidateQueries({ queryKey: ["test-requests"] });
}

/** Estado da busca "Pronto para TC": so consulta enquanto a tela acompanha uma busca (a cada 2 s). */
export function useBuscaKanboard(acompanhando: boolean) {
  return useQuery({
    queryKey: queryKeys.buscaKanboard,
    queryFn: fetchBuscaKanboard,
    enabled: acompanhando,
    refetchInterval: acompanhando ? 2_000 : false,
  });
}

/** Historico de tempo de um caso (painel da aba Performance). */
export function useHistoricoTempo(nodeId: string | null) {
  return useQuery({ queryKey: queryKeys.historicoTempo(nodeId || ""), queryFn: () => fetchHistoricoTempo(nodeId as string), enabled: !!nodeId, staleTime: 30_000 });
}

/** Casos marcados como desativados no modulo (aba Casos de teste). */
export function useCasosDesativados(slug: string) {
  return useQuery({ queryKey: queryKeys.casosDesativados(slug), queryFn: () => fetchCasosDesativados(slug), enabled: !!slug, staleTime: 30_000 });
}

const ACTIVE_REGRAVACAO = new Set(["solicitado", "processando"]);

/** Pedidos de regravacao da rodagem: 10s enquanto houver pedido ativo, senao 1 minuto. */
export function regravacaoRefetchInterval(pedidos: RegravacaoPedido[] | undefined): number {
  return (pedidos || []).some((p) => ACTIVE_REGRAVACAO.has(p.status)) ? 10_000 : 60_000;
}

/** Situacao dos arquivos para regravar; com branchUrl, na outra branch (o "ja regravado" vale por branch). */
export function useRegravacaoCandidatos(runId: string | null, branchUrl?: string) {
  return useQuery({
    queryKey: [...queryKeys.regravacaoCandidatos(runId || ""), branchUrl || ""],
    queryFn: () => fetchRegravacaoCandidatos(runId as string, branchUrl || undefined),
    enabled: !!runId,
    staleTime: 30_000,
  });
}

export function useRegravacoes(runId: string | null) {
  return useQuery({
    queryKey: queryKeys.regravacoes(runId || ""),
    queryFn: () => fetchRegravacoes(runId as string),
    enabled: !!runId,
    refetchInterval: (query) => regravacaoRefetchInterval(query.state.data),
  });
}

export function useRunEvidences(runId: string | null) {
  return useQuery({
    queryKey: queryKeys.runEvidences(runId || ""),
    queryFn: () => fetchEvidenceByRun(runId as string),
    enabled: !!runId,
    staleTime: 5 * 60_000,
  });
}

const ACTIVE_MERGE = new Set(["previa_solicitada", "previa_processando", "solicitado", "processando"]);

/** Merges: 5s enquanto houver previa ou merge em andamento, senao 30s. */
export function mergeRefetchInterval(pedidos: MergePedido[] | undefined): number {
  return (pedidos || []).some((p) => ACTIVE_MERGE.has(p.status)) ? 5_000 : 30_000;
}

/** Lista de branches do TC (o MergeBridge atualiza a cada ~2 minutos). */
export function useMergeBranches() {
  return useQuery({ queryKey: queryKeys.mergeBranches, queryFn: fetchMergeBranches, staleTime: 60_000, refetchInterval: 120_000 });
}

/** Versoes do Unico (o VersoesUnico atualiza uma vez por dia; com pedido do admin em andamento, confere a cada 10 s). */
export function useVersoesUnico() {
  return useQuery({
    queryKey: queryKeys.versoesUnico,
    queryFn: fetchVersoesUnico,
    staleTime: 10 * 60_000,
    retry: false,
    refetchInterval: (query) => (query.state.data?.pedido_pendente ? 10_000 : false),
  });
}

export function useMerges() {
  return useQuery({
    queryKey: queryKeys.merges,
    queryFn: fetchMerges,
    refetchInterval: (query) => mergeRefetchInterval(query.state.data),
  });
}

export function invalidateMerges() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.merges });
}

const ACTIVE_IMPORT = new Set(["solicitado", "processando"]);

/** Importacoes: 5s enquanto houver uma na fila ou rodando; parado nao consulta (so ao abrir a janela). */
export function importRefetchInterval(pedidos: ImportPedido[] | undefined): number | false {
  return (pedidos || []).some((p) => ACTIVE_IMPORT.has(p.status)) ? 5_000 : false;
}

export function useImports(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.imports,
    queryFn: fetchImports,
    enabled,
    refetchInterval: (query) => importRefetchInterval(query.state.data),
  });
}

export function invalidateImports() {
  return queryClient.invalidateQueries({ queryKey: queryKeys.imports });
}

/** Pedido mudou de status (ex.: o Bridge terminou): a situacao dos arquivos muda junto. */
export function invalidateRegravacaoCandidatos(runId: string) {
  return queryClient.invalidateQueries({ queryKey: queryKeys.regravacaoCandidatos(runId) });
}

/** Depois de criar/cancelar: recarrega pedidos e a situacao dos arquivos da rodagem. */
export function invalidateRegravacao(runId: string) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.regravacoes(runId) }),
    queryClient.invalidateQueries({ queryKey: queryKeys.regravacaoCandidatos(runId) }),
  ]);
}

/** Arvore de casos do .mds do modulo (pagina Casos de teste); mesmo cache da pagina do modulo. */
export function useHierarchy(slug: string) {
  return useQuery({
    queryKey: queryKeys.hierarchy(slug),
    queryFn: () => fetchTestcaseHierarchy(slug),
    staleTime: HIERARCHY_STALE_MS,
    enabled: !!slug,
  });
}

/** Para carregamentos imperativos (ModulePage): usa o cache se ainda estiver valido. */
export function getModulesCached() {
  return queryClient.fetchQuery({ queryKey: queryKeys.modules, queryFn: fetchModules, staleTime: MODULES_STALE_MS });
}

export function getHierarchyCached(slug: string) {
  return queryClient.fetchQuery({
    queryKey: queryKeys.hierarchy(slug),
    queryFn: () => fetchTestcaseHierarchy(slug),
    staleTime: HIERARCHY_STALE_MS,
  });
}

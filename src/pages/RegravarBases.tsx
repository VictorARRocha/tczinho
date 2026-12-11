import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, FileDiff, GitCommitHorizontal, RotateCcw,
  Search, XCircle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePermissao } from "@/hooks/use-permissao";
import { nomeModulo, podeNoModulo } from "@/lib/permissoes";
import { formatarVersao, formatarVm, ordenarVersoes } from "@/lib/rodagemTexto";
import { TOM_STATUS } from "@/lib/statusPedido";
import { ConfirmarAcao } from "@/components/ConfirmarAcao";
import { mensagemDaApi } from "@/lib/apiErro";
import { opcoesBranch } from "@/lib/branchVm";
import { cn } from "@/lib/utils";
import { SemPermissao } from "@/components/SemPermissao";
import { SelectBusca } from "@/components/SelectBusca";
import { EtapasNav } from "@/components/EtapasNav";
import { useFocoNaEtapa, useUltimoValor } from "@/hooks/usePainel";
import { combinaBusca } from "@/lib/merge";
import {
  cancelRegravacao, createRegravacao, extractVmName, type RegravacaoItem, type RegravacaoPedido, type RodagemListItem,
} from "@/services/data";
import { ApiError } from "@/services/data/apiSource";
import {
  invalidateRegravacao, invalidateRegravacaoCandidatos, useAllRuns, useMergeBranches, useRegravacaoCandidatos, useRegravacoes,
  useRunEvidences, useRunFailures,
} from "@/services/queries";
import {
  branchTc, caminhoBridge, defaultCommitMessage, destinoLabel, ITEM_CONFLITO, ITEM_STATUS, LIMITE_ARQUIVOS, LIMITE_MENSAGEM,
  MOTIVO_CURTO, pedidoStatus,
} from "@/lib/regravacao";
import type { ComparisonPair } from "@/lib/occurrence";
import type { Falha } from "@/types/db";

const FileComparatorDialog = lazy(() =>
  import("@/components/FileComparator").then((m) => ({ default: m.FileComparatorDialog })),
);
const FailureDetailSheet = lazy(() =>
  import("@/components/FailureDetailSheet").then((m) => ({ default: m.FailureDetailSheet })),
);

const runVm = (r: RodagemListItem) =>
  (r.vm_name || extractVmName(r.id_rodagem) || extractVmName(r.caminho_logs) || "").toLowerCase();
const runModulo = (r: RodagemListItem) => (r.modulo_slug || r.sistema || "").toString();

type Etapa = 1 | 2 | 3;
const ETAPAS: { n: Etapa; label: string }[] = [
  { n: 1, label: "Rodagem" },
  { n: 2, label: "Arquivos" },
  { n: 3, label: "Confirmar" },
];

type SortKey = "caso" | "atual" | "base";
type SortDir = "asc" | "desc";

// Caso 2.5.1.1.12 depois de 2.5.1.1.5 (cada parte comparada como numero).
function compareCaso(a: string, b: string): number {
  const pa = a.split("."), pb = b.split(".");
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === undefined) return -1;
    if (pb[i] === undefined) return 1;
    const c = pa[i].localeCompare(pb[i], "pt-BR", { numeric: true });
    if (c) return c;
  }
  return 0;
}

const sortValue = (item: RegravacaoItem, key: SortKey) =>
  key === "caso" ? item.id_caso_teste || "" : key === "atual" ? item.arquivo_atual || "" : item.caminho_base ? caminhoBridge(item.caminho_base) : "";

function apiMessage(e: unknown): string {
  if (e instanceof ApiError && e.status === 409) return "Algum arquivo já está num pedido em andamento.";
  // O motivo que a API devolve (ex.: limite de arquivos), em vez de so "[api 400]".
  return mensagemDaApi(e);
}

export default function RegravarBases() {
  const { isAdmin, profile } = useAuth();
  const podeRegravar = usePermissao("regravar");
  // Cancelar: quem pediu (com a permissao) ou um administrador.
  const podeCancelar = (p: RegravacaoPedido) => podeRegravar && (isAdmin || p.requested_by === profile?.username);
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const { data: todasRodagens = [] } = useAllRuns();
  // So as rodagens dos modulos da pessoa (a API confere de novo no envio).
  const runs = useMemo(
    () => todasRodagens.filter((r) => podeNoModulo(profile, isAdmin, r.modulo_slug)),
    [todasRodagens, profile, isAdmin],
  );
  const [fVm, setFVm] = useState("all");
  const [fModulo, setFModulo] = useState("all");
  const [fVersao, setFVersao] = useState("all");
  const runId = params.get("rodagem") || "";
  const rodagemAtual = runs.find((r) => r.id_rodagem === runId) || null;
  const setRunId = (id: string) => setParams(id ? { rodagem: id } : {}, { replace: true });
  // Aberta pelo link de uma rodagem: ja comeca nos arquivos.
  const [etapa, setEtapa] = useState<Etapa>(() => (runId ? 2 : 1));
  const tituloEtapa = useFocoNaEtapa(etapa);
  // A lista de rodagens abre sempre para baixo; com pouco espaco embaixo, a pagina sobe antes de abrir.
  const rodagemTriggerRef = useRef<HTMLButtonElement>(null);
  const abrirListaRodagens = (aberta: boolean) => {
    const trigger = rodagemTriggerRef.current;
    if (!aberta || !trigger) return;
    const { top, bottom } = trigger.getBoundingClientRect();
    if (window.innerHeight - bottom < 320) window.scrollBy({ top: top - 80 });
  };

  const vmOptions = useMemo(() => Array.from(new Set(runs.map(runVm).filter(Boolean))).sort(), [runs]);
  const moduloOptions = useMemo(() => Array.from(new Set(runs.map(runModulo).filter(Boolean))).sort(), [runs]);
  // Versoes na mesma ordem da Reexecucao e so as que a VM (e o modulo) escolhidos ja rodaram.
  const versaoOptions = useMemo(
    () => ordenarVersoes(Array.from(new Set(runs
      .filter((r) => (fVm === "all" || runVm(r) === fVm) && (fModulo === "all" || runModulo(r) === fModulo))
      .map((r) => (r.versao || "").toString()).filter(Boolean)))),
    [runs, fVm, fModulo],
  );
  useEffect(() => {
    if (fVersao !== "all" && !versaoOptions.includes(fVersao)) setFVersao("all");
  }, [fVersao, versaoOptions]);
  const filteredRuns = useMemo(
    () => runs.filter((r) =>
      (fVm === "all" || runVm(r) === fVm) &&
      (fModulo === "all" || runModulo(r) === fModulo) &&
      (fVersao === "all" || (r.versao || "") === fVersao)),
    [runs, fVm, fModulo, fVersao],
  );

  // Opcao avancada: regravar em outra branch do SVN (a base de la tambem precisa ser a da rodagem).
  const [avancadasOpen, setAvancadasOpen] = useState(false);
  const [outraBranch, setOutraBranch] = useState(false);
  const [branchUrl, setBranchUrl] = useState("");
  const destinoEscolhido = outraBranch && branchUrl ? branchUrl : undefined;
  const { data: branchesSvn } = useMergeBranches();
  const { data: candidatos, isLoading: loadingItens, isError: itensError, error: erroItens } = useRegravacaoCandidatos(runId || null, destinoEscolhido);
  const destinoUrl = candidatos?.destino_url || candidatos?.repository_url || null;
  const mesmaUrl = (a?: string | null, b?: string | null) => (a || "").replace(/\/+$/, "").toLowerCase() === (b || "").replace(/\/+$/, "").toLowerCase();
  // Branches do SVN (trunk primeiro, as de solicitacao por ultimo), sem a da rodagem.
  const outrasBranches = useMemo(() => {
    const lista = branchesSvn?.branches || [];
    const urlPorNome = new Map(lista.map((b) => [b.kind === "trunk" ? "local" : b.name, b.url]));
    return opcoesBranch(lista)
      .map((o) => ({ url: urlPorNome.get(o.valor) || "", rotulo: o.rotulo }))
      .filter((o) => o.url && !mesmaUrl(o.url, candidatos?.repository_url));
  }, [branchesSvn, candidatos?.repository_url]);
  // Aberta por link numa rodagem de outro modulo: a API nao entrega nada e diz por que.
  const foraDoModulo = erroItens instanceof ApiError && erroItens.status === 403;
  const erroItensTexto = foraDoModulo ? mensagemDaApi(erroItens) : "Não foi possível carregar as diferenças desta rodagem.";
  const { data: pedidos = [] } = useRegravacoes(runId || null);
  const { data: evidencias = [] } = useRunEvidences(runId || null);
  const { data: falhas = [] } = useRunFailures(runId || null);
  const [casoAberto, setCasoAberto] = useState<Falha | null>(null);
  // Paineis montados depois de abertos uma vez: a saida anima inteira (o foco ja volta pelo proprio painel).
  const casoPainel = useUltimoValor(casoAberto);
  const evidenciasDoCaso = useMemo(
    () => (casoPainel ? evidencias.filter((e) => e.falha_id === casoPainel.id) : []),
    [casoPainel, evidencias],
  );
  // Mesmo painel da aba Falhas: abre a falha (caso) dona da diferenca.
  const abrirCaso = (item: RegravacaoItem) => {
    const falha = falhas.find((f) => f.id === item.occurrence_id);
    if (!falha) return toast.error("Caso não encontrado nesta rodagem.");
    setCasoAberto(falha);
  };
  const itens = useMemo(() => candidatos?.itens || [], [candidatos]);
  // Pedido mais recente que terminou em conflito no SVN (os pedidos vem do mais novo ao mais antigo).
  const pedidoConflito = pedidos.find((p) => p.status === "erro" && p.result_json?.conflito) || null;
  const regravaveis = useMemo(() => itens.filter((i) => i.regravavel), [itens]);

  const podeIrPara = (n: Etapa) =>
    n === 1 || (n === 2 && !!runId) || (n === 3 && !!runId && marcados.size > 0 && !arquivosDemais && !(outraBranch && !branchUrl));

  // Quando um pedido muda de status (o Bridge pegou/terminou), recarrega a situacao dos arquivos.
  const statusPedidos = pedidos.map((p) => p.id + ":" + p.status).join("|");
  const statusAnterior = useRef(statusPedidos);
  useEffect(() => {
    if (statusAnterior.current !== statusPedidos && runId) invalidateRegravacaoCandidatos(runId);
    statusAnterior.current = statusPedidos;
  }, [statusPedidos, runId]);

  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const arquivosDemais = marcados.size > LIMITE_ARQUIVOS;
  const [soRegravaveis, setSoRegravaveis] = useState(false);
  const [buscaCaso, setBuscaCaso] = useState("");
  const [listaAberta, setListaAberta] = useState(true);
  const [mensagem, setMensagem] = useState("");
  const [mensagemEditada, setMensagemEditada] = useState(false);
  const mensagemLonga = mensagemEditada && mensagem.length > LIMITE_MENSAGEM;
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Outra branch: alem da confirmacao de sempre, a pessoa marca que sabe que nao e a branch da rodagem.
  const [aceiteOutraBranch, setAceiteOutraBranch] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [detalhe, setDetalhe] = useState<RegravacaoPedido | null>(null);
  const [avisoOculto, setAvisoOculto] = useState<string | null>(null);
  const [comparar, setComparar] = useState<ComparisonPair | null>(null);
  const compararPainel = useUltimoValor(comparar);
  const [paraCancelar, setParaCancelar] = useState<RegravacaoPedido | null>(null);
  const [cancelando, setCancelando] = useState(false);

  // Troca de rodagem limpa a selecao, volta a mensagem para o padrao e desliga a outra branch.
  useEffect(() => {
    setMarcados(new Set());
    setMensagemEditada(false);
    setOutraBranch(false);
    setBranchUrl("");
  }, [runId]);
  // Arquivo que deixou de ser regravavel (ex.: entrou num pedido) sai da selecao. Enquanto a lista
  // recarrega (ex.: trocou para outra branch) ela vem vazia: so confere depois que chegar, senao a
  // selecao inteira sumia.
  useEffect(() => {
    if (!candidatos) return;
    setMarcados((prev) => {
      const ok = new Set(regravaveis.map((i) => i.difference_id));
      const next = new Set([...prev].filter((id) => ok.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [candidatos, regravaveis]);

  const selecionados = useMemo(() => itens.filter((i) => marcados.has(i.difference_id)), [itens, marcados]);
  const padrao = useMemo(
    () => defaultCommitMessage(runId, profile?.username || null, selecionados),
    [runId, profile?.username, selecionados],
  );
  // Enquanto nao editada, a mensagem acompanha a selecao.
  useEffect(() => {
    if (!mensagemEditada) setMensagem(padrao);
  }, [padrao, mensagemEditada]);

  // Padrao: pelo codigo do caso (2.6.1.2.1.18 antes de 2.6.1.2.10.31); a API devolve por texto.
  // "Ordem original" (null) continua disponivel na lista do celular.
  const [sortKey, setSortKey] = useState<SortKey | null>("caso");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  };
  const visiveis = useMemo(() => {
    const lista = (soRegravaveis ? regravaveis : itens).filter((i) => combinaBusca(i.id_caso_teste || "", buscaCaso));
    if (!sortKey) return lista;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...lista].sort((a, b) => {
      const va = sortValue(a, sortKey), vb = sortValue(b, sortKey);
      if (!va || !vb) return va ? -1 : vb ? 1 : 0; // sem valor sempre no fim
      const c = sortKey === "caso" ? compareCaso(va, vb) : va.localeCompare(vb, "pt-BR", { numeric: true });
      return (c || compareCaso(a.id_caso_teste || "", b.id_caso_teste || "")) * dir;
    });
  }, [soRegravaveis, regravaveis, itens, buscaCaso, sortKey, sortDir]);
  const toggle = (id: string) =>
    setMarcados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Clicar em qualquer lugar da linha marca/desmarca (menos nos botoes e links dela, e sem atrapalhar quem seleciona texto).
  const clicarLinha = (e: MouseEvent, item: RegravacaoItem) => {
    if (!item.regravavel) return;
    if ((e.target as HTMLElement).closest("button, a, input, label, [role='checkbox']")) return;
    if (window.getSelection()?.toString()) return;
    toggle(item.difference_id);
  };

  const abrirComparacao = (item: RegravacaoItem) => {
    const base = evidencias.find((e) => e.id === item.base_evidence_id);
    const atual = evidencias.find((e) => e.id === item.current_evidence_id);
    if (!base || !atual) return toast.error("Evidências desta diferença não encontradas.");
    setComparar({ key: item.difference_id, base, atual });
  };

  const enviar = async () => {
    setEnviando(true);
    try {
      // Sem edicao, o Bridge monta a mesma mensagem padrao (com todos os arquivos, sem o limite de tamanho).
      await createRegravacao({
        run_id: runId, difference_ids: [...marcados],
        ...(mensagemEditada ? { mensagem } : {}),
        ...(destinoEscolhido ? { branch_url: destinoEscolhido } : {}),
      });
      toast.success("Pedido de regravação enviado", { description: "Ele entra na fila e a base é conferida antes de gravar no SVN." });
      setConfirmOpen(false);
      setMarcados(new Set());
      setMensagemEditada(false);
      setOutraBranch(false);
      setBranchUrl("");
      setEtapa(2);
      await invalidateRegravacao(runId);
    } catch (e) {
      toast.error("Não foi possível enviar o pedido", { description: apiMessage(e) });
    } finally {
      setEnviando(false);
    }
  };

  // Confirmacao numa janela propria, com os arquivos do pedido (antes window.confirm).
  const cancelar = async () => {
    if (!paraCancelar) return;
    setCancelando(true);
    try {
      await cancelRegravacao(paraCancelar.id);
      toast.success("Pedido cancelado");
      setParaCancelar(null);
      await invalidateRegravacao(runId);
    } catch (e) {
      toast.error("Não foi possível cancelar", { description: apiMessage(e) });
    } finally {
      setCancelando(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-10 animate-fade-in">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Regravar arquivos</h1>
        <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
          Quando a diferença de arquivo é esperada, troca o arquivo base do teste no SVN pelo arquivo novo da rodagem.
          Antes de gravar, o sistema confere se a base não mudou desde a rodagem.
        </p>
      </div>

      <EtapasNav etapas={ETAPAS} atual={etapa} podeIrPara={podeIrPara} onIr={setEtapa} />

      {/* 1. Rodagem */}
      {etapa === 1 && (
        <Card className="p-4 sm:p-5 mb-5 animate-fade-in">
          <h2 ref={tituloEtapa} tabIndex={-1} className="mb-3 text-base font-semibold focus:outline-none">Escolha a rodagem</h2>
        <div className="grid gap-3 sm:grid-cols-3 mb-3">
          {[
            { label: "VM", value: fVm, set: setFVm, options: vmOptions, all: "Todas" },
            { label: "Módulo", value: fModulo, set: setFModulo, options: moduloOptions, all: "Todos" },
            { label: "Versão", value: fVersao, set: setFVersao, options: versaoOptions, all: "Todas", busca: true },
          ].map((f) => (
            <div key={f.label}>
              <label className="mb-1.5 block text-sm font-medium">{f.label}</label>
              {"busca" in f ? (
                <SelectBusca
                  ariaLabel={f.label} value={f.value} onChange={f.set}
                  opcoes={[{ valor: "all", rotulo: f.all }, ...f.options.map((v) => ({ valor: v, rotulo: v }))]}
                  buscaPlaceholder="Buscar versão…" vazio="Nenhuma versão encontrada."
                />
              ) : (
                <Select value={f.value} onValueChange={f.set}>
                  <SelectTrigger aria-label={f.label}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{f.all}</SelectItem>
                    {f.options.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
          ))}
        </div>
        <Select value={runId} onValueChange={setRunId} onOpenChange={abrirListaRodagens}>
          {/* No celular o texto da rodagem quebra linha em vez de ser cortado. */}
          <SelectTrigger ref={rodagemTriggerRef} className="w-full max-sm:h-auto max-sm:min-h-10 max-sm:text-left max-sm:[&>span]:line-clamp-2" aria-label="Rodagem">
            <SelectValue placeholder="Selecione uma rodagem analisada" />
          </SelectTrigger>
          {/* Sempre abre para baixo (a lista e longa e, aberta para cima, cobria os filtros); a altura vai ate o fim da tela. */}
          <SelectContent
            side="bottom"
            avoidCollisions={false}
            className="max-h-[min(24rem,var(--radix-select-content-available-height))] max-sm:max-w-[var(--radix-select-trigger-width)]"
          >
            {filteredRuns.map((r) => (
              <SelectItem key={r.id_rodagem} value={r.id_rodagem} className="max-sm:whitespace-normal">
                {formatarVersao(r.versao) || "—"} — {formatarVm(runVm(r)) || "—"} — {nomeModulo(runModulo(r)) || "—"} —{" "}
                {r.data_inicio ? new Date(r.data_inicio).toLocaleString("pt-BR") : "—"} — {r.total_falhas ?? 0} {(r.total_falhas ?? 0) === 1 ? "falha" : "falhas"}
                {" "}— TC: {branchTc(r.repository_url) || "sem branch registrada"}
              </SelectItem>
            ))}
            {filteredRuns.length === 0 && (
              <div className="px-3 py-2 text-xs text-muted-foreground">Nenhuma rodagem com os filtros atuais.</div>
            )}
          </SelectContent>
        </Select>
        {candidatos && (
          <dl className="mt-3 grid gap-x-3 gap-y-1 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
            <dt>Versão testada:</dt>
            <dd><strong className="text-foreground">{rodagemAtual?.versao || "—"}</strong></dd>
            <dt>Branch do TC (destino):</dt>
            <dd>
              {candidatos.repository_url ? (
                <>
                  <strong className="text-foreground">{destinoLabel(candidatos.repository_url)}</strong>{" "}
                  <span className="font-mono break-all">{candidatos.repository_url}</span>
                  {candidatos.repository_revision && <> (rodagem na revisão {candidatos.repository_revision})</>}
                </>
              ) : (
                <span className="text-warning">
                  esta rodagem não registrou a branch do TC; não é possível regravar.
                </span>
              )}
            </dd>
            {outraBranch && branchUrl && (
              <>
                <dt>Regravar em:</dt>
                <dd>
                  <strong className="text-warning">{destinoLabel(branchUrl)}</strong>{" "}
                  <span className="font-mono break-all">{branchUrl}</span>
                </dd>
              </>
            )}
          </dl>
        )}
          <div className="mt-4 flex justify-end border-t border-border/60 pt-4">
            <Button onClick={() => setEtapa(2)} disabled={!runId} className="max-sm:w-full">
              Escolher arquivos <ArrowRight className="h-4 w-4 ml-2" />
            </Button>
          </div>
        </Card>
      )}

      {/* 2. Arquivos */}
      {etapa === 2 && runId && (
        <Card className="overflow-hidden mb-5 animate-fade-in">
          <div className="space-y-1 px-4 pt-4 sm:px-5">
            <h2 ref={tituloEtapa} tabIndex={-1} className="text-base font-semibold focus:outline-none">Marque os arquivos para regravar</h2>
          {candidatos && (
            <dl className="mt-3 grid gap-x-3 gap-y-1 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
              <dt>Versão testada:</dt>
              <dd><strong className="text-foreground">{rodagemAtual?.versao || "—"}</strong></dd>
              <dt>Branch do TC (destino):</dt>
              <dd>
                {candidatos.repository_url ? (
                  <>
                    <strong className="text-foreground">{destinoLabel(candidatos.repository_url)}</strong>{" "}
                    <span className="font-mono break-all">{candidatos.repository_url}</span>
                    {candidatos.repository_revision && <> (rodagem na revisão {candidatos.repository_revision})</>}
                  </>
                ) : (
                  <span className="text-warning">
                    esta rodagem não registrou a branch do TC; não é possível regravar.
                  </span>
                )}
              </dd>
              {outraBranch && branchUrl && (
                <>
                  <dt>Regravar em:</dt>
                  <dd>
                    <strong className="text-warning">{destinoLabel(branchUrl)}</strong>{" "}
                    <span className="font-mono break-all">{branchUrl}</span>
                  </dd>
                </>
              )}
            </dl>
          )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative max-sm:w-full">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search" value={buscaCaso} onChange={(e) => setBuscaCaso(e.target.value)}
                  placeholder="Buscar pelo caso…" aria-label="Buscar pelo id do caso de teste"
                  className="h-11 w-full pl-8 text-xs sm:w-[220px] md:h-9"
                />
              </div>
              <Button size="sm" variant="outline" className="max-md:h-11" disabled={!visiveis.some((i) => i.regravavel)}
                onClick={() => setMarcados((prev) => new Set([...prev, ...visiveis.filter((i) => i.regravavel).map((i) => i.difference_id)]))}>
                Marcar todos
              </Button>
              <Button size="sm" variant="outline" className="max-md:h-11" disabled={!marcados.size} onClick={() => setMarcados(new Set())}>
                Desmarcar
              </Button>
              {regravaveis.length < itens.length && (
                <label className="inline-flex h-11 items-center gap-2 px-1 text-sm text-muted-foreground cursor-pointer md:h-9">
                  <Checkbox checked={soRegravaveis} onCheckedChange={(v) => setSoRegravaveis(v === true)} />
                  Esconder os não regraváveis
                </label>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground" role="status">
                <span className="font-mono text-foreground">{marcados.size}</span> {marcados.size === 1 ? "marcado" : "marcados"}
                {regravaveis.length < itens.length && ` · ${itens.length - regravaveis.length} não ${itens.length - regravaveis.length === 1 ? "regravável" : "regraváveis"}`}
              </span>
              <Button
                size="sm" variant="ghost" className="max-md:h-11" aria-expanded={listaAberta} aria-controls="lista-arquivos"
                onClick={() => setListaAberta((v) => !v)}
              >
                <ChevronDown className={cn("h-3.5 w-3.5 mr-1 transition-transform duration-200 ease-out-strong", !listaAberta && "-rotate-90")} aria-hidden />
                {listaAberta ? "Minimizar lista" : "Mostrar lista"}
              </Button>
            </div>
          </div>
          {listaAberta && (
          <div id="lista-arquivos">
            {isMobile ? (
              <>
                <div className="flex items-center gap-2 border-b border-border/60 p-3">
                  <Select
                    value={sortKey ?? "none"}
                    onValueChange={(v) => { setSortKey(v === "none" ? null : (v as SortKey)); setSortDir("asc"); }}
                  >
                    <SelectTrigger className="h-11 flex-1 text-xs" aria-label="Ordenar por"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Ordem original</SelectItem>
                      {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
                        <SelectItem key={k} value={k}>Ordenar por {SORT_LABEL[k].toLowerCase()}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="icon" variant="outline" className="h-11 w-11 shrink-0" disabled={!sortKey}
                    aria-label={sortDir === "asc" ? "Ordem crescente" : "Ordem decrescente"}
                    onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                  >
                    {sortDir === "asc" ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                  </Button>
                </div>
                {loadingItens ? (
                  <p className="py-8 text-center text-sm text-muted-foreground" role="status">Carregando…</p>
                ) : itensError ? (
                  <p className="py-8 text-center text-sm text-destructive">{erroItensTexto}</p>
                ) : visiveis.length === 0 ? (
                  <p className="py-8 px-4 text-center text-sm text-muted-foreground">
                    {buscaCaso.trim() ? `Nenhum arquivo do caso “${buscaCaso.trim()}”.` : itens.length ? "Nenhum arquivo regravável nesta rodagem." : "Esta rodagem não tem diferenças de arquivo."}
                  </p>
                ) : (
                  <ul className="divide-y divide-border/60">
                    {visiveis.map((item) => (
                      <li
                        key={item.difference_id}
                        onClick={(e) => clicarLinha(e, item)}
                        className={cn("flex gap-3 p-3", item.regravavel ? "cursor-pointer" : "text-muted-foreground", marcados.has(item.difference_id) && "bg-muted/40")}
                      >
                        {/* area de toque maior que a caixa */}
                        <label className="-m-2 flex h-10 w-10 shrink-0 items-center justify-center">
                          <Checkbox
                            aria-label={`Selecionar ${item.arquivo_atual}`}
                            disabled={!item.regravavel}
                            checked={marcados.has(item.difference_id)}
                            onCheckedChange={() => toggle(item.difference_id)}
                            className="h-5 w-5"
                          />
                        </label>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button type="button" className="-my-3 inline-flex min-h-11 items-center font-mono text-xs text-primary hover:underline" onClick={() => abrirCaso(item)} aria-label={`Abrir o caso ${item.id_caso_teste}`}>
                              {item.id_caso_teste}
                            </button>
                            <SituacaoBadge item={item} />
                          </div>
                          <p className="break-all text-sm">{item.arquivo_atual}</p>
                          <p className="break-all font-mono text-[11px] text-muted-foreground">
                            {item.caminho_base ? caminhoBridge(item.caminho_base) : "Sem base no repositório"}
                          </p>
                          {!item.regravavel && item.motivo_texto && (
                            <p className="text-[11px] text-warning">{item.motivo_texto}</p>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted-foreground">
                              {item.linhas_alteradas ?? "—"} {item.linhas_alteradas === 1 ? "linha alterada" : "linhas alteradas"}
                            </span>
                            <Button size="sm" variant="outline" className="h-11" onClick={() => abrirComparacao(item)}>
                              <FileDiff className="h-3.5 w-3.5 mr-1" /> Comparar
                            </Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10" />
                    <SortableHead label="Caso" sortKey="caso" active={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableHead label="Arquivo atual" sortKey="atual" active={sortKey} dir={sortDir} onSort={toggleSort} />
                    <SortableHead label="Base no repositório" sortKey="base" active={sortKey} dir={sortDir} onSort={toggleSort} />
                    <TableHead className="text-right">Linhas</TableHead>
                    <TableHead className="w-24 text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingItens ? (
                    <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground"><span role="status">Carregando…</span></TableCell></TableRow>
                  ) : itensError ? (
                    <TableRow><TableCell colSpan={6} className="py-8 text-center text-destructive">{erroItensTexto}</TableCell></TableRow>
                  ) : visiveis.length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      {buscaCaso.trim() ? `Nenhum arquivo do caso “${buscaCaso.trim()}”.` : itens.length ? "Nenhum arquivo regravável nesta rodagem." : "Esta rodagem não tem diferenças de arquivo."}
                    </TableCell></TableRow>
                  ) : visiveis.map((item) => (
                    <TableRow
                      key={item.difference_id}
                      onClick={(e) => clicarLinha(e, item)}
                      data-state={marcados.has(item.difference_id) ? "selected" : undefined}
                      className={item.regravavel ? "cursor-pointer" : "text-muted-foreground"}
                    >
                      <TableCell>
                        <Checkbox
                          aria-label={`Selecionar ${item.arquivo_atual}`}
                          disabled={!item.regravavel}
                          checked={marcados.has(item.difference_id)}
                          onCheckedChange={() => toggle(item.difference_id)}
                        />
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        <button
                          type="button"
                          className="text-primary hover:underline"
                          title="Abrir o caso"
                          onClick={() => abrirCaso(item)}
                        >
                          {item.id_caso_teste}
                        </button>
                      </TableCell>
                      <TableCell className="text-xs max-w-[260px] break-all" title={item.arquivo_atual || ""}>
                        {item.arquivo_atual}
                        {!item.regravavel && <div className="mt-1"><SituacaoBadge item={item} /></div>}
                      </TableCell>
                      <TableCell className="text-xs font-mono max-w-[340px] break-all" title={item.caminho_base || ""}>
                        {item.caminho_base ? caminhoBridge(item.caminho_base) : "—"}
                      </TableCell>
                      <TableCell className="text-xs text-right">{item.linhas_alteradas ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => abrirComparacao(item)}>
                          <FileDiff className="h-3.5 w-3.5 mr-1" /> Comparar
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            )}
          </div>
          )}
          <div className="border-t border-border/60 px-4 py-3 sm:px-5">
            <Collapsible open={avancadasOpen} onOpenChange={setAvancadasOpen}>
              <CollapsibleTrigger asChild>
                <button type="button" className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-foreground md:min-h-0">
                  <ChevronRight className={cn("h-3.5 w-3.5 transition-transform duration-200 ease-out-strong", avancadasOpen && "rotate-90")} aria-hidden />
                  Opções avançadas
                  {outraBranch && <span className="ml-1 rounded-full bg-warning/15 px-1.5 text-[10px] text-warning">outra branch</span>}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <div className="mt-3 space-y-2 pl-5">
                  <label htmlFor="outra-branch" className="flex w-fit cursor-pointer select-none items-center gap-2 text-sm">
                    <Checkbox
                      id="outra-branch"
                      checked={outraBranch}
                      onCheckedChange={(v) => { setOutraBranch(!!v); if (!v) setBranchUrl(""); }}
                    />
                    Regravar arquivos em outra branch
                  </label>
                  {outraBranch && (
                    <>
                      <SelectBusca
                        className="ml-6 h-9 w-[280px] max-w-[calc(100%-1.5rem)]" ariaLabel="Branch para regravar" placeholder="Escolha a branch"
                        value={branchUrl} onChange={setBranchUrl} opcoes={outrasBranches.map((b) => ({ valor: b.url, rotulo: b.rotulo }))}
                        buscaPlaceholder="Buscar branch…" vazio="Nenhuma branch encontrada."
                      />
                      {outrasBranches.length === 0 && (
                        <p className="ml-6 text-xs text-muted-foreground">A lista de branches do SVN ainda não chegou. Tente de novo em alguns minutos.</p>
                      )}
                      <p className="flex items-start gap-1.5 text-xs text-warning">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                        A base nessa branch precisa ser igual à da rodagem. Se for diferente, nada é gravado (mesma conferência de sempre).
                      </p>
                    </>
                  )}
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 p-4 sm:px-5">
            <Button variant="ghost" onClick={() => setEtapa(1)}>
              <ArrowLeft className="h-4 w-4 mr-2" /> Voltar
            </Button>
            <div className="flex flex-wrap items-center gap-3 max-sm:w-full">
              {outraBranch && !branchUrl && <span className="text-xs text-warning">Escolha a branch nas opções avançadas.</span>}
              {arquivosDemais && (
                <span className="text-xs text-warning">
                  No máximo {LIMITE_ARQUIVOS} arquivos por pedido ({marcados.size} marcados). Desmarque alguns e faça outro pedido depois.
                </span>
              )}
              <Button onClick={() => setEtapa(3)} disabled={!podeIrPara(3)} className="max-sm:w-full">
                Revisar <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          </div>
        </Card>
      )}

      {/* 3. Mensagem + envio */}
      {etapa === 3 && runId && (
        <Card className="p-4 sm:p-5 mb-5 space-y-3 animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h2 ref={tituloEtapa} tabIndex={-1} className="text-base font-semibold focus:outline-none">Confirme a regravação</h2>
              <p className="text-xs text-muted-foreground">
                {marcados.size} {marcados.size === 1 ? "arquivo" : "arquivos"} para {destinoLabel(destinoUrl)}{outraBranch ? " (outra branch)" : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {mensagemEditada && (
                <Badge variant="outline" className={`text-[10px] ${TOM_STATUS.aviso}`}>Editada</Badge>
              )}
              <Button size="sm" variant="ghost" disabled={!mensagemEditada} onClick={() => setMensagemEditada(false)}>
                <RotateCcw className="h-3.5 w-3.5 mr-1" /> Restaurar padrão
              </Button>
            </div>
          </div>
          <label className="block text-sm font-medium" htmlFor="mensagem-commit">Mensagem do commit</label>
          <Textarea
            id="mensagem-commit"
            value={mensagem}
            onChange={(e) => { setMensagem(e.target.value); setMensagemEditada(true); }}
            spellCheck={false}
            className="min-h-[170px] font-mono text-xs"
            aria-describedby="mensagem-commit-ajuda"
          />
          <p id="mensagem-commit-ajuda" className="text-xs text-muted-foreground">
            <code className="font-mono">{"{pedido}"}</code> é trocado pelo número do pedido no commit. Enquanto não for editada, a mensagem acompanha
            os arquivos selecionados.
            {mensagemLonga && (
              <span className="mt-1 block text-warning">
                A mensagem editada tem {mensagem.length.toLocaleString("pt-BR")} caracteres; o máximo é {LIMITE_MENSAGEM.toLocaleString("pt-BR")}.
                Encurte o texto ou use “Restaurar padrão” (a padrão não tem limite).
              </span>
            )}
          </p>
          <Button
            size="lg"
            className="w-full"
            disabled={!podeRegravar || foraDoModulo || !marcados.size || arquivosDemais || mensagemLonga || !mensagem.trim() || (outraBranch && !branchUrl)}
            onClick={() => { setAceiteOutraBranch(false); setConfirmOpen(true); }}
          >
            <GitCommitHorizontal className="h-4 w-4 mr-2" />
            {outraBranch && !branchUrl
              ? "Escolha a branch nas opções avançadas"
              : marcados.size === 0
                ? "Marque os arquivos para regravar"
                : `Regravar ${marcados.size} ${marcados.size === 1 ? "arquivo" : "arquivos"}${outraBranch ? ` na ${destinoLabel(branchUrl)}` : ""}`}
          </Button>
          {!podeRegravar && <SemPermissao permissao="regravar" />}
          <div className="flex border-t border-border/60 pt-4">
            <Button variant="ghost" onClick={() => setEtapa(2)}>
              <ArrowLeft className="h-4 w-4 mr-2" /> Voltar
            </Button>
          </div>
        </Card>
      )}

      {/* Pedidos da rodagem */}
      {runId && (
        <div>
          <h2 className="mb-3 text-base sm:text-lg font-semibold">Pedidos de regravação desta rodagem</h2>
          {pedidoConflito && avisoOculto !== pedidoConflito.id && (
            <ConflitoAviso
              pedido={pedidoConflito}
              destino={pedidoConflito.repository_url || candidatos?.repository_url || null}
              onOcultar={() => setAvisoOculto(pedidoConflito.id)}
            />
          )}
          <Card className="overflow-hidden">
            {isMobile ? (
              pedidos.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Nenhum pedido ainda.</p>
              ) : (
                <ul className="divide-y divide-border/60">
                  {pedidos.map((p) => {
                    const meta = pedidoStatus(p);
                    return (
                      <li key={p.id} className="space-y-2 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs">{new Date(p.created_at).toLocaleString("pt-BR")}</span>
                          <div className="flex items-center gap-2">
                            {p.result_json?.simulacao && <span className="text-[10px] text-muted-foreground">simulação</span>}
                            <Badge variant="outline" className={meta.className}>{meta.label}</Badge>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {p.requested_by || "—"} · {p.items_json?.length ?? 0} {(p.items_json?.length ?? 0) === 1 ? "arquivo" : "arquivos"}
                          {p.svn_revision && <> · <span className="font-mono text-foreground">r{p.svn_revision}</span></>}
                          {p.repository_url && candidatos?.repository_url && !mesmaUrl(p.repository_url, candidatos.repository_url) && (
                            <> · em {destinoLabel(p.repository_url)}</>
                          )}
                        </p>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" className="h-11 flex-1" onClick={() => setDetalhe(p)}>Detalhes</Button>
                          {podeCancelar(p) && p.status === "solicitado" && (
                            <Button size="sm" variant="outline" className="h-11 flex-1 text-destructive" onClick={() => setParaCancelar(p)}>
                              <XCircle className="h-3.5 w-3.5 mr-1" /> Cancelar
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )
            ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data/hora</TableHead>
                    <TableHead>Solicitado por</TableHead>
                    <TableHead>Arquivos</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Revisão</TableHead>
                    <TableHead className="w-40 text-right" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pedidos.length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhum pedido ainda.</TableCell></TableRow>
                  ) : pedidos.map((p) => {
                    const meta = pedidoStatus(p);
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="text-xs">{new Date(p.created_at).toLocaleString("pt-BR")}</TableCell>
                        <TableCell className="text-xs">{p.requested_by || "—"}</TableCell>
                        <TableCell className="text-xs">
                          {p.items_json?.length ?? 0}
                          {p.repository_url && candidatos?.repository_url && !mesmaUrl(p.repository_url, candidatos.repository_url) && (
                            <span className="ml-1 text-muted-foreground">· em {destinoLabel(p.repository_url)}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={meta.className}>{meta.label}</Badge>
                          {p.result_json?.simulacao && <span className="ml-2 text-[10px] text-muted-foreground">simulação</span>}
                        </TableCell>
                        <TableCell className="text-xs font-mono">{p.svn_revision ? `r${p.svn_revision}` : "—"}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" onClick={() => setDetalhe(p)}>Detalhes</Button>
                            {podeCancelar(p) && p.status === "solicitado" && (
                              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setParaCancelar(p)}>
                                <XCircle className="h-3.5 w-3.5 mr-1" /> Cancelar
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            )}
          </Card>
        </div>
      )}

      {/* Celular: o botao de regravar fica longe da lista; barra fixa leva ate ele. */}
      {isMobile && etapa === 2 && marcados.size > 0 && (
        <>
          <div className="h-16" />
          <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-border bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] animate-in slide-in-from-bottom fade-in-0 duration-200 ease-out-strong">
            <span className="text-sm">{marcados.size} {marcados.size === 1 ? "marcado" : "marcados"}</span>
            <Button size="sm" className="h-11"
              onClick={() => setEtapa(3)}>
              <GitCommitHorizontal className="h-4 w-4 mr-1" /> Ir para regravar
            </Button>
          </div>
        </>
      )}

      {/* Confirmacao */}
      <Dialog open={confirmOpen} onOpenChange={(o) => !enviando && setConfirmOpen(o)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Regravar {selecionados.length} {selecionados.length === 1 ? "arquivo" : "arquivos"}?</DialogTitle>
            <DialogDescription>
              Destino: {destinoLabel(destinoUrl)}{outraBranch ? " (outra branch)" : ""}. Se alguma base {outraBranch ? "nessa branch for diferente da rodagem" : "tiver mudado no SVN desde a rodagem"},
              nada é gravado.
            </DialogDescription>
          </DialogHeader>
          <ul className="rounded-md border border-border px-3 py-2 text-xs space-y-1">
            {selecionados.map((i) => (
              <li key={i.difference_id} className="break-all">
                <span className="font-mono">{i.id_caso_teste}</span> — {caminhoBridge(i.caminho_base)}
              </li>
            ))}
          </ul>
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Mensagem do commit</p>
            <pre className="whitespace-pre-wrap break-all rounded-md border border-border bg-muted/40 p-3 text-xs">{mensagem}</pre>
          </div>
          {outraBranch && (
            <label
              htmlFor="aceite-outra-branch"
              className="flex cursor-pointer select-none items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <Checkbox
                id="aceite-outra-branch"
                checked={aceiteOutraBranch}
                onCheckedChange={(v) => setAceiteOutraBranch(!!v)}
                className="mt-0.5"
              />
              <span>
                Confirmo que quero regravar na <strong>{destinoLabel(destinoUrl)}</strong>, que <strong>não é a branch desta rodagem</strong>{" "}
                ({destinoLabel(candidatos?.repository_url || null)}).
              </span>
            </label>
          )}
          <DialogFooter>
            <Button variant="ghost" disabled={enviando} onClick={() => setConfirmOpen(false)}>Cancelar</Button>
            <Button disabled={enviando || (outraBranch && !aceiteOutraBranch)} onClick={enviar}>{enviando ? "Enviando…" : "Confirmar regravação"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detalhes do pedido */}
      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Pedido de regravação</DialogTitle>
            <DialogDescription className="font-mono text-xs break-all">{detalhe?.id}</DialogDescription>
          </DialogHeader>
          {detalhe && (
            <div className="space-y-3 text-sm">
              <p>
                Status: <strong>{pedidoStatus(detalhe).label}</strong>
                {detalhe.svn_revision && <> · revisão <span className="font-mono">r{detalhe.svn_revision}</span></>}
              </p>
              {detalhe.result_json?.conflito ? (
                <ConflitoAviso pedido={detalhe} destino={detalhe.repository_url || candidatos?.repository_url || null} />
              ) : (
                detalhe.error_message && <p className="text-destructive text-xs">{detalhe.error_message}</p>
              )}
              <ul className="rounded-md border border-border px-3 py-2 text-xs space-y-1">
                {(detalhe.items_json || []).map((item) => {
                  const resultado = detalhe.result_json?.itens?.find((r) => r.difference_id === item.difference_id);
                  return (
                    <li key={item.difference_id} className="break-all">
                      <span className="font-mono">{item.id_caso_teste}</span> — {item.caminho_base}
                      {resultado && (
                        <span className="ml-1 text-muted-foreground">
                          · {ITEM_STATUS[resultado.status] || resultado.status}
                          {resultado.mensagem ? ` (${resultado.mensagem})` : ""}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Mensagem do commit</p>
                <pre className="whitespace-pre-wrap break-all rounded-md border border-border bg-muted/40 p-3 text-xs">
                  {detalhe.commit_message || "(padrão)"}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {casoPainel && (
        <Suspense fallback={null}>
          <FailureDetailSheet
            falha={casoPainel}
            open={!!casoAberto}
            onClose={() => setCasoAberto(null)}
            evidencias={evidenciasDoCaso}
          />
        </Suspense>
      )}

      {compararPainel && (
        <Suspense fallback={null}>
          <FileComparatorDialog open={!!comparar} pair={compararPainel} onClose={() => setComparar(null)} />
        </Suspense>
      )}

      <ConfirmarAcao
        aberto={!!paraCancelar}
        titulo="Cancelar este pedido de regravação?"
        descricao="O pedido sai da fila e nada é gravado no SVN."
        acao="Cancelar pedido"
        ocupado={cancelando}
        onConfirmar={cancelar}
        onFechar={() => setParaCancelar(null)}
      >
        {paraCancelar && (
          <ul className="rounded-md border border-border px-3 py-2 text-xs space-y-1">
            {(paraCancelar.items_json || []).map((i) => (
              <li key={i.difference_id} className="break-all"><span className="font-mono">{i.id_caso_teste}</span> — {i.caminho_base}</li>
            ))}
          </ul>
        )}
      </ConfirmarAcao>
    </div>
  );
}

/** Conflito no SVN: nada foi gravado; orienta a regravacao manual pelo TortoiseSVN. */
function ConflitoAviso({ pedido, destino, onOcultar }: { pedido: RegravacaoPedido; destino: string | null; onOcultar?: () => void }) {
  const arquivos = (pedido.result_json?.itens || []).filter((r) => ITEM_CONFLITO.includes(r.status));
  return (
    <div role="region" aria-label="Conflito no SVN" className="mb-3 rounded-lg border border-warning/40 bg-warning/10 p-3 sm:p-4 text-sm space-y-2">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-warning">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> Conflito no SVN: faça a regravação manualmente
        </p>
        {onOcultar && (
          <Button size="sm" variant="ghost" className="h-11 shrink-0 text-xs md:h-7" onClick={onOcultar}>Ocultar</Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Pedido de {new Date(pedido.created_at).toLocaleString("pt-BR")}: a base mudou no SVN depois da rodagem (outra pessoa
        gravou o arquivo). Para não sobrescrever o trabalho de ninguém, <strong>nada foi gravado</strong>.
      </p>
      {arquivos.length > 0 && (
        <ul className="rounded-md border border-warning/30 bg-background/60 px-3 py-2 text-xs space-y-1">
          {arquivos.map((r) => (
            <li key={r.difference_id} className="break-all font-mono">{caminhoBridge(r.caminho_base || "")}</li>
          ))}
        </ul>
      )}
      <ol className="list-decimal pl-5 text-xs space-y-1">
        <li>
          No TortoiseSVN, abra a sua cópia do projeto do TC na <strong>{destinoLabel(destino)}</strong> e faça <strong>SVN Update</strong>.
          {destino && <span className="block break-all font-mono text-[11px] text-muted-foreground">{destino}</span>}
        </li>
        <li>Em cada arquivo acima, use <strong>Show log</strong> para ver quem alterou e se a regravação ainda é necessária.</li>
        <li>Se for, substitua o arquivo pelo atual da rodagem (botão <strong>Comparar</strong> &gt; <strong>Baixar arquivos</strong>) e faça o <strong>commit</strong>.</li>
      </ol>
    </div>
  );
}

// So aparece quando o arquivo NAO e regravavel: regravando = amarelo, conflito = vermelho, regravado = verde; os demais em amarelo.
const TOM_MOTIVO: Record<string, string> = {
  em_andamento: TOM_STATUS.aviso,
  conflito_svn: TOM_STATUS.erro,
  ja_regravado: TOM_STATUS.sucesso,
};

function SituacaoBadge({ item }: { item: RegravacaoItem }) {
  return (
    <Badge variant="outline" className={`whitespace-nowrap ${TOM_MOTIVO[item.motivo || ""] || TOM_STATUS.aviso}`} title={item.motivo_texto || ""}>
      {MOTIVO_CURTO[item.motivo || ""] || item.motivo}
    </Badge>
  );
}

const SORT_LABEL: Record<SortKey, string> = { caso: "Caso", atual: "Arquivo atual", base: "Base no repositório" };

function SortableHead({
  label, sortKey, active, dir, onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: SortKey | null;
  dir: SortDir;
  onSort: (k: SortKey) => void;
}) {
  const isActive = active === sortKey;
  const Icon = !isActive ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead aria-sort={isActive ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 select-none hover:text-foreground transition-colors ${
          isActive ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        {label}
        <Icon className="h-3 w-3 opacity-70" />
      </button>
    </TableHead>
  );
}

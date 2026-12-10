// Solicitacoes de teste (aba de Casos de teste): o que os setores pedem para o TC testar, num lugar so.
// Cada um ve so as dos seus modulos; criar/editar exige a permissao "solicitar_testes" (a API confere de novo).
// A solicitacao sai da lista quando a data de entrega e preenchida ("Mostrar entregues" traz de volta).
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ChevronLeft, ExternalLink, Lock, Plus, RefreshCw, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmarAcao } from "@/components/ConfirmarAcao";
import { SeletorDataHora } from "@/components/SeletorDataHora";
import { IconeModulo } from "@/components/IconeModulo";
import { useAuth } from "@/contexts/AuthContext";
import { useModulos, usePermissao } from "@/hooks/use-permissao";
import { mensagemDaApi } from "@/lib/apiErro";
import { codigosDoCaso, linkKanboard } from "@/lib/codigosCaso";
import { formatDateTime } from "@/lib/format";
import { MODULOS_ACESSO, gruposDeSistema, nomeModulo } from "@/lib/permissoes";
import { TOM_STATUS } from "@/lib/statusPedido";
import { cn } from "@/lib/utils";
import { queryClient } from "@/lib/queryClient";
import {
  buscarNoKanboard, criarSolicitacao, editarSolicitacao, excluirSolicitacao, lerCartaoKanboard,
  type PrioridadeSolicitacao, type SalvarSolicitacaoPayload, type SolicitacaoTeste, type TipoSolicitacao,
} from "@/services/data";
import { invalidateSolicitacoes, queryKeys, useBuscaKanboard, useHierarchy, useSolicitacoes } from "@/services/queries";

// Cores das planilhas dos setores.
const TIPOS: { id: TipoSolicitacao; label: string; selo: string }[] = [
  { id: "inovacao", label: "Inovação", selo: TOM_STATUS.sucesso },
  { id: "adaptativa", label: "Adaptativa", selo: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-500/35" },
  { id: "ajuste", label: "Ajuste", selo: TOM_STATUS.erro },
  { id: "incremental", label: "Incremental", selo: TOM_STATUS.andamento },
  { id: "erro_versao", label: "Erro de versão", selo: "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/35" },
];
const PRIORIDADES: { id: PrioridadeSolicitacao; label: string; selo: string }[] = [
  { id: "alta", label: "Alta", selo: TOM_STATUS.erro },
  { id: "media", label: "Média", selo: TOM_STATUS.aviso },
  { id: "baixa", label: "Baixa", selo: TOM_STATUS.espera },
];
const TODOS = "todos";
const SEM_TIPO = "sem_tipo";

const dataCurta = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

/** Busca os cartoes com a tag "Pronto para TC" no Kanboard (so leitura) para todos os modulos.
 *  Uma busca por vez: quem clica durante a de outra pessoa so acompanha e recebe o resultado tambem. */
function BotaoKanboard() {
  const [acompanhando, setAcompanhando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const { data } = useBuscaKanboard(acompanhando);

  useEffect(() => {
    if (!acompanhando || !data || data.rodando) return;
    setAcompanhando(false);
    void invalidateSolicitacoes();
    if (data.erro) toast.error(`Não foi possível buscar no Kanboard: ${data.erro}`);
    else if (data.novos) toast.success(data.novos === 1 ? "1 nova solicitação adicionada (somando todos os setores)." : `${data.novos} novas solicitações adicionadas (somando todos os setores).`);
    else toast.success("A lista já está atualizada.");
  }, [acompanhando, data]);

  async function buscar() {
    setEnviando(true);
    try {
      const resposta = await buscarNoKanboard();
      // Sem o resultado da busca anterior no cache: o primeiro GET ja e desta busca (a API marcou "rodando" antes de responder).
      queryClient.removeQueries({ queryKey: queryKeys.buscaKanboard });
      if (resposta.status === "em_andamento") {
        toast.info(`A busca já foi solicitada por ${resposta.solicitado_por || "outro usuário"}. A lista será atualizada para você também em breve.`);
      }
      setAcompanhando(true);
    } catch (e) {
      toast.error(mensagemDaApi(e));
    } finally {
      setEnviando(false);
    }
  }

  const ocupado = enviando || acompanhando;
  return (
    <Button variant="outline" onClick={buscar} disabled={ocupado}
      title={"Traz do Kanboard os cartões com a tag \"Pronto para TC\", de todos os módulos. Não altera nada no Kanboard."}>
      <RefreshCw className={cn("mr-1 h-4 w-4", ocupado && "animate-spin")} aria-hidden />
      {ocupado ? "Buscando no Kanboard…" : "Buscar \"Pronto para TC\""}
    </Button>
  );
}

/** Nome com link para o cartao no Kanboard; sem codigo, so o texto. O clique no link nao abre a solicitacao. */
function LinkCartao({ codigo, texto }: { codigo: string | null; texto: string }) {
  if (!codigo) return <>{texto}</>;
  return (
    <a href={linkKanboard(codigo)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
      title={`Abrir o cartão #${codigo} no Kanboard`} className="text-primary underline-offset-2 hover:underline">{texto}</a>
  );
}

function Selo({ lista, id }: { lista: { id: string; label: string; selo: string }[]; id: string | null }) {
  const item = lista.find((t) => t.id === id);
  return item ? <Badge variant="outline" className={cn("whitespace-nowrap font-medium", item.selo)}>{item.label}</Badge> : null;
}

/** Cada modulo e um setor: primeiro escolhe o setor (?setor=), depois so as solicitacoes dele. Quem tem um modulo so vai direto. */
export function SolicitacoesTeste() {
  const modulos = useModulos();
  const [params, setParams] = useSearchParams();
  const meusModulos = MODULOS_ACESSO.filter((m) => modulos.pode(m.slug));
  const setor = params.get("setor") ?? (meusModulos.length === 1 ? meusModulos[0].slug : null);
  const escolher = (slug: string | null) => setParams(slug ? { tab: "solicitacoes", setor: slug } : { tab: "solicitacoes" });

  if (meusModulos.length === 0) {
    return <Card className="p-10 text-center text-sm text-muted-foreground">Você não tem acesso a nenhum módulo. Peça a um administrador.</Card>;
  }
  if (!setor) return <EscolherSetor modulos={meusModulos} onEscolher={escolher} />;
  if (!modulos.pode(setor)) {
    return (
      <Card className="flex flex-col items-center gap-3 p-10 text-center text-sm text-muted-foreground">
        <Lock className="h-6 w-6" aria-hidden />
        <p>Você não tem acesso ao módulo {nomeModulo(setor)}. Peça a um administrador.</p>
        <Button variant="outline" size="sm" onClick={() => escolher(null)}>Escolher outro setor</Button>
      </Card>
    );
  }
  return (
    <SolicitacoesDoSetor key={setor} setor={setor}
      onTrocar={meusModulos.length > 1 ? () => escolher(null) : undefined} />
  );
}

function EscolherSetor({ modulos, onEscolher }: { modulos: { slug: string; nome: string }[]; onEscolher: (slug: string) => void }) {
  const { data = [], isLoading } = useSolicitacoes(false);
  const abertas = (slug: string) => data.filter((s) => s.modulo === slug).length;
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">Escolha o setor para ver e pedir os testes dele.</p>
      {gruposDeSistema(modulos).map((grupo) => (
        <section key={grupo.titulo} aria-labelledby={`setor-${grupo.titulo}`}>
          <h2 id={`setor-${grupo.titulo}`} className="mb-3 text-sm font-semibold text-muted-foreground">{grupo.titulo}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {grupo.modulos.map((m) => {
              const n = abertas(m.slug);
              return (
                <li key={m.slug}>
                  <button type="button" onClick={() => onEscolher(m.slug)}
                    className="group flex w-full items-center gap-4 rounded-lg border border-border bg-card p-4 text-left transition-[border-color,transform] duration-150 ease-out-strong hover:border-primary/60 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-transform duration-200 ease-out-strong group-hover:scale-105" aria-hidden>
                      <IconeModulo slug={m.slug} className="h-7 w-7" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{m.nome}</span>
                      <span className="block text-sm text-muted-foreground tabular-nums">
                        {isLoading ? "…" : n === 0 ? "Nada aguardando entrega" : n === 1 ? "1 aguardando entrega" : `${n} aguardando entrega`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SolicitacoesDoSetor({ setor, onTrocar }: {
  setor: string;
  onTrocar?: () => void;
}) {
  const podeSolicitar = usePermissao("solicitar_testes");
  const [entregues, setEntregues] = useState(false);
  const [filtroPrioridade, setFiltroPrioridade] = useState(TODOS);
  const [aberta, setAberta] = useState<SolicitacaoTeste | "nova" | null>(null);
  const { data = [], isLoading, isError, error } = useSolicitacoes(entregues);

  const linhas = data.filter((s) => s.modulo === setor && (filtroPrioridade === TODOS || s.prioridade === filtroPrioridade));
  const filtrando = filtroPrioridade !== TODOS;
  const limparFiltros = () => setFiltroPrioridade(TODOS);

  return (
    <div className="space-y-4">
      <div>
        {onTrocar && (
          <button type="button" onClick={onTrocar}
            className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:min-h-0 md:py-1">
            <ChevronLeft className="h-4 w-4" aria-hidden /> Setores
          </button>
        )}
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden>
            <IconeModulo slug={setor} className="h-6 w-6" />
          </span>
          <h2 className="text-xl font-bold tracking-tight">{nomeModulo(setor)}</h2>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={filtroPrioridade} onValueChange={setFiltroPrioridade}>
          <SelectTrigger className="h-11 w-full text-sm sm:w-[190px] md:h-9" aria-label="Filtrar por prioridade"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas as prioridades</SelectItem>
            {PRIORIDADES.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <label className="flex min-h-11 items-center gap-2 text-sm md:min-h-0">
          <Checkbox checked={entregues} onCheckedChange={(v) => setEntregues(v === true)} /> Mostrar entregues
        </label>
        {podeSolicitar && (
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            <BotaoKanboard />
            <Button onClick={() => setAberta("nova")}><Plus className="mr-1 h-4 w-4" aria-hidden /> Nova solicitação</Button>
          </div>
        )}
      </div>

      {!podeSolicitar && (
        <p className="text-sm text-muted-foreground">
          Para criar ou editar solicitações, peça a permissão <span className="font-medium text-foreground">Solicitar testes</span> a um administrador.
        </p>
      )}

      {isLoading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : isError ? (
        <Card className="p-6 text-sm text-destructive">Não foi possível carregar as solicitações: {mensagemDaApi(error)}</Card>
      ) : linhas.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center text-sm text-muted-foreground">
          {filtrando ? (
            <>
              <p>Nenhuma solicitação com esses filtros.</p>
              <Button variant="outline" size="sm" onClick={limparFiltros}>Limpar filtros</Button>
            </>
          ) : (
            <p>{entregues ? "Nenhuma solicitação encontrada." : "Nenhuma solicitação aguardando entrega."}</p>
          )}
        </Card>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {linhas.length === 1 ? "1 solicitação" : `${linhas.length} solicitações`}
            {entregues ? "" : " aguardando entrega"}
          </p>
          <Card className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="[&>th]:whitespace-nowrap">
                  <TableHead className="min-w-[240px]">Solicitação</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Prioridade</TableHead>
                  <TableHead>Versão</TableHead>
                  <TableHead className="min-w-[200px]">Solicitação do TC</TableHead>
                  <TableHead>Enviada em</TableHead>
                  {entregues && <TableHead>Entrega</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((s) => (
                  <TableRow key={s.id} tabIndex={0} aria-label={`Abrir a solicitação ${s.nome}`}
                    className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => setAberta(s)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setAberta(s); }}>
                    <TableCell className="font-medium"><LinkCartao codigo={s.codigo_fabrica} texto={s.nome} /></TableCell>
                    <TableCell><Selo lista={TIPOS} id={s.tipo} /></TableCell>
                    <TableCell><Selo lista={PRIORIDADES} id={s.prioridade} /></TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{s.versao}</TableCell>
                    <TableCell className="space-y-1">
                      {s.casos_tc.map((c, i) => (
                        <div key={i}><LinkCartao codigo={c.codigo} texto={c.nome || (c.codigo ? `#${c.codigo}` : "")} /></div>
                      ))}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums" title={formatDateTime(s.created_at)}>{formatDateTime(s.created_at).slice(0, 10)}</TableCell>
                    {entregues && <TableCell className="whitespace-nowrap tabular-nums">{dataCurta(s.data_entrega)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      {aberta && (
        <EditarSolicitacao
          key={aberta === "nova" ? "nova" : aberta.id}
          atual={aberta === "nova" ? null : aberta}
          setor={setor}
          onFechar={() => setAberta(null)}
        />
      )}
    </div>
  );
}

type CampoTexto = Exclude<keyof SalvarSolicitacaoPayload, "casos_tc">;
type Form = Required<{ [K in CampoTexto]: string }> & { casos_tc: { codigo: string; nome: string }[] };
const CASO_VAZIO = { codigo: "", nome: "" };

const vazio = (s: SolicitacaoTeste | null, modulo: string): Form => ({
  modulo: s?.modulo || modulo,
  nome: s?.nome || "",
  codigo_fabrica: s?.codigo_fabrica || "",
  tipo: s?.tipo || SEM_TIPO,
  prioridade: s?.prioridade || "media",
  observacoes: s?.observacoes || "",
  casos_tc: s?.casos_tc.length ? s.casos_tc.map((c) => ({ codigo: c.codigo || "", nome: c.nome || "" })) : [CASO_VAZIO],
  data_entrega: s?.data_entrega || "",
  versao: s?.versao || "",
  responsavel: s?.responsavel || "",
});

function EditarSolicitacao({ atual, setor, onFechar }: {
  atual: SolicitacaoTeste | null;
  setor: string;
  onFechar: () => void;
}) {
  const { profile, isAdmin } = useAuth();
  const podeSolicitar = usePermissao("solicitar_testes");
  const pode = useModulos().pode;
  const [form, setForm] = useState<Form>(() => vazio(atual, setor));
  const [salvando, setSalvando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [lendoCartao, setLendoCartao] = useState(false);
  const editavel = podeSolicitar && (!atual || pode(atual.modulo));
  const podeExcluir = !!atual && editavel && (isAdmin || atual.solicitado_por === profile?.username);
  const set = (campo: CampoTexto) => (valor: string) => setForm((f) => ({ ...f, [campo]: valor }));
  const setCaso = (i: number, campo: "codigo" | "nome", valor: string) =>
    setForm((f) => ({ ...f, casos_tc: f.casos_tc.map((c, j) => (j === i ? { ...c, [campo]: valor } : c)) }));
  const tirarCaso = (i: number) =>
    setForm((f) => ({ ...f, casos_tc: f.casos_tc.length > 1 ? f.casos_tc.filter((_, j) => j !== i) : [CASO_VAZIO] }));

  async function salvar() {
    if (!form.nome.trim()) {
      toast.error("Informe o nome da solicitação.");
      return;
    }
    setSalvando(true);
    try {
      const payload: SalvarSolicitacaoPayload = { ...form, tipo: form.tipo === SEM_TIPO ? null : (form.tipo as TipoSolicitacao),
        prioridade: form.prioridade as PrioridadeSolicitacao, casos_tc: form.casos_tc.filter((c) => c.codigo.trim() || c.nome.trim()) };
      if (atual) await editarSolicitacao(atual.id, payload);
      else await criarSolicitacao(payload);
      await invalidateSolicitacoes();
      toast.success(atual ? "Solicitação atualizada." : "Solicitação criada.");
      onFechar();
    } catch (e) {
      toast.error(mensagemDaApi(e));
    } finally {
      setSalvando(false);
    }
  }

  /** "Preencher pelo cartão": lê o cartão no Kanboard (só leitura) e preenche o formulário; nada é gravado. */
  async function preencherPeloCartao() {
    setLendoCartao(true);
    try {
      const c = await lerCartaoKanboard(form.codigo_fabrica);
      setForm((f) => ({ ...f, codigo_fabrica: c.codigo_fabrica, nome: c.nome, tipo: c.tipo || f.tipo, versao: c.versao || f.versao }));
      if (c.ja_existe) toast.warning(`Já existe uma solicitação com o cartão #${c.codigo_fabrica}.`);
      else if (c.modulo && c.modulo !== form.modulo) {
        toast.warning(`O cartão é do ${nomeModulo(c.modulo)}; a solicitação fica em ${nomeModulo(form.modulo)}. Se for de outro setor, peça por lá.`);
      } else toast.success(`Dados do cartão #${c.codigo_fabrica} preenchidos.`);
    } catch (e) {
      toast.error(mensagemDaApi(e));
    } finally {
      setLendoCartao(false);
    }
  }

  async function excluir() {
    if (!atual) return;
    setSalvando(true);
    try {
      await excluirSolicitacao(atual.id);
      await invalidateSolicitacoes();
      toast.success("Solicitação excluída.");
      onFechar();
    } catch (e) {
      toast.error(mensagemDaApi(e));
      setSalvando(false);
    }
  }

  const campo = (id: CampoTexto, label: string, extra?: { placeholder?: string }) => (
    <div className="space-y-1.5">
      <Label htmlFor={`sol-${id}`}>{label}</Label>
      <Input id={`sol-${id}`} placeholder={extra?.placeholder} value={form[id]} disabled={!editavel || salvando}
        onChange={(e) => set(id)(e.target.value)} />
    </div>
  );

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && !salvando && onFechar()}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{atual ? "Solicitação de teste" : "Nova solicitação de teste"}</DialogTitle>
            <DialogDescription>
              {atual
                ? `${atual.origem === "kanboard" ? "Trazida do Kanboard" : "Criada"} por ${atual.solicitado_por || "—"} em ${formatDateTime(atual.created_at)}.`
                : "Comece pelo cartão da fábrica, se houver: o Preencher traz os dados dele."}
              {atual?.situacao_kanboard ? ` Situação no Kanboard: ${atual.situacao_kanboard}.` : ""}
              {!editavel ? " Somente leitura: editar exige a permissão Solicitar testes e acesso ao módulo." : ""}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            {atual || !editavel ? <div className="sm:col-span-2">{campo("codigo_fabrica", "Código da solicitação da fábrica")}</div> : (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="sol-codigo_fabrica">Código da solicitação da fábrica</Label>
                <div className="flex gap-2">
                  <Input id="sol-codigo_fabrica" placeholder="Nº ou link do cartão" value={form.codigo_fabrica} disabled={salvando || lendoCartao}
                    autoFocus
                    onChange={(e) => set("codigo_fabrica")(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && form.codigo_fabrica.trim()) { e.preventDefault(); void preencherPeloCartao(); } }} />
                  <Button type="button" variant="outline" className="shrink-0" disabled={!form.codigo_fabrica.trim() || salvando || lendoCartao}
                    onClick={() => void preencherPeloCartao()} title="Lê o cartão no Kanboard e preenche os campos (não altera o cartão)">
                    <Search className={cn("h-4 w-4", lendoCartao && "animate-pulse")} aria-hidden />
                    {lendoCartao ? "Lendo…" : "Preencher"}
                  </Button>
                </div>
              </div>
            )}
            <div className="sm:col-span-2">{campo("nome", "Nome da solicitação *")}</div>
            <div className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="sol-tipo">Tipo</Label>
              <Select value={form.tipo} onValueChange={set("tipo")} disabled={!editavel || salvando}>
                <SelectTrigger id="sol-tipo"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEM_TIPO}>Não informado</SelectItem>
                  {TIPOS.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sol-prioridade">Prioridade</Label>
              <Select value={form.prioridade} onValueChange={set("prioridade")} disabled={!editavel || salvando}>
                <SelectTrigger id="sol-prioridade"><SelectValue /></SelectTrigger>
                <SelectContent>{PRIORIDADES.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {campo("versao", "Versão")}
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sol-observacoes">Observações e anexos (links)</Label>
              <Textarea id="sol-observacoes" rows={4} value={form.observacoes} disabled={!editavel || salvando}
                placeholder="O que precisa ser testado, cenários importantes e links de documentos ou prints."
                onChange={(e) => set("observacoes")(e.target.value)} />
            </div>
          </div>

          <section className="space-y-3 border-t border-border pt-4" aria-labelledby="sol-tc-titulo">
            <div>
              <h3 id="sol-tc-titulo" className="text-sm font-semibold">Andamento no TC</h3>
              <p className="text-xs text-muted-foreground">Preenchido pelo TC</p>
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.25rem] gap-2 text-sm font-medium" aria-hidden>
                <span>Código da solicitação do TC</span><span>Nome da solicitação do TC</span>
              </div>
              {form.casos_tc.map((c, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_2.25rem] gap-2">
                  <Input aria-label={`Código da solicitação do TC ${i + 1}`} value={c.codigo} disabled={!editavel || salvando}
                    onChange={(e) => setCaso(i, "codigo", e.target.value)} />
                  <Input aria-label={`Nome da solicitação do TC ${i + 1}`} value={c.nome} disabled={!editavel || salvando}
                    onChange={(e) => setCaso(i, "nome", e.target.value)} />
                  {editavel && (form.casos_tc.length > 1 || c.codigo || c.nome) ? (
                    <Button type="button" variant="ghost" size="icon" disabled={salvando} onClick={() => tirarCaso(i)}
                      aria-label={`Tirar o caso do TC ${i + 1}`} title="Tirar este caso"><X className="h-4 w-4" aria-hidden /></Button>
                  ) : <span />}
                </div>
              ))}
              {editavel && (
                <Button type="button" variant="ghost" size="sm" disabled={salvando}
                  onClick={() => setForm((f) => ({ ...f, casos_tc: [...f.casos_tc, CASO_VAZIO] }))}>
                  <Plus className="h-4 w-4" aria-hidden /> Adicionar caso do TC
                </Button>
              )}
            </div>
            <div className="space-y-1.5 sm:w-1/2">
              <Label htmlFor="sol-data_entrega">Data de entrega</Label>
              <SeletorDataHora id="sol-data_entrega" soData rotulo="Data de entrega" value={form.data_entrega}
                onChange={set("data_entrega")} disabled={!editavel || salvando} />
            </div>
          </section>

          {atual && <CasosLigados modulo={atual.modulo} codigos={[atual.codigo_fabrica, ...atual.casos_tc.map((c) => c.codigo)]} />}

          <DialogFooter className="gap-2 sm:gap-0">
            {podeExcluir && (
              <Button type="button" variant="ghost" className="text-destructive sm:mr-auto" disabled={salvando}
                onClick={() => setConfirmarExclusao(true)}>Excluir</Button>
            )}
            <Button type="button" variant="ghost" onClick={onFechar} disabled={salvando}>{editavel ? "Cancelar" : "Fechar"}</Button>
            {editavel && <Button type="button" onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmarAcao
        aberto={confirmarExclusao}
        titulo="Excluir solicitação?"
        descricao={`"${atual?.nome}" some da lista e do histórico. Isso não tem volta.`}
        acao="Excluir"
        ocupado={salvando}
        onConfirmar={excluir}
        onFechar={() => setConfirmarExclusao(false)}
      />
    </>
  );
}

/** Casos do modulo que ja citam o codigo da fabrica ou do TC na descricao (ex.: "#225396 - ..."). */
function CasosLigados({ modulo, codigos }: { modulo: string; codigos: (string | null)[] }) {
  const alvo = codigos.filter((c): c is string => !!c);
  const { data: hierarquia = [], isLoading } = useHierarchy(alvo.length ? modulo : "");
  const casos = useMemo(
    () => hierarquia.filter((n) => codigosDoCaso(n).some((c) => alvo.includes(c)) && n.procedure_name),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hierarquia, alvo.join(",")],
  );
  if (!alvo.length) return null;
  return (
    <div className="rounded-md border border-border p-3 text-sm">
      <p className="mb-2 font-medium">Casos de teste com {alvo.map((c) => `#${c}`).join(" ou ")}</p>
      {isLoading ? (
        <Skeleton className="h-6" />
      ) : casos.length === 0 ? (
        <p className="text-muted-foreground">Nenhum caso cita esse código ainda.</p>
      ) : (
        <ul className="space-y-1">
          {casos.map((n) => (
            <li key={n.node_id}>
              <Link to={`/casos-de-teste/${modulo}`} className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
                [{n.node_id}] {n.node_name} <ExternalLink className="h-3 w-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

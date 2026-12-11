import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { RegravacaoCandidatos, RegravacaoPedido } from "@/services/data";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const auth = { isAdmin: true, profile: { username: "ana", permissions: [] as string[] } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

const api = {
  candidatos: null as RegravacaoCandidatos | null,
  erroCandidatos: null as Error | null,
  pedidos: [] as RegravacaoPedido[],
  branchPedida: undefined as string | undefined,
  branches: [
    { name: "Unico", url: "https://svn/testcomplete/unico/ProjetoUnico/Unico", kind: "trunk" as const },
    { name: "minha-branch", url: "https://svn/testcomplete/unico/ProjetoUnico/branches/minha-branch", kind: "branch" as const },
    { name: "Proxima10_0", url: "https://svn/testcomplete/unico/ProjetoUnico/branches/Proxima10_0", kind: "branch" as const },
  ],
  createRegravacao: vi.fn(),
  cancelRegravacao: vi.fn(),
};
vi.mock("@/services/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/data")>();
  return {
    ...actual,
    fetchAllRuns: async () => [{ id_rodagem: "rod_1", versao: "PROXIMA", vm_name: "a07", sistema: "Tarefas", data_inicio: null, caminho_logs: null, total_falhas: 3, total_clusters: 0, created_at: null,
                                   repository_url: "https://svn/testcomplete/unico/ProjetoUnico/branches/minha-branch" }],
    fetchRegravacaoCandidatos: async (_runId: string, branchUrl?: string) => {
      if (api.erroCandidatos) throw api.erroCandidatos;
      api.branchPedida = branchUrl;
      return branchUrl && api.candidatos ? { ...api.candidatos, destino_url: branchUrl } : api.candidatos;
    },
    fetchMergeBranches: async () => ({ branches: api.branches, updated_at: null }),
    fetchRegravacoes: async () => api.pedidos,
    fetchEvidenceByRun: async () => [],
    fetchEvidenceByFailure: async () => [],
    fetchFailuresByRun: async () => [
      { id: "f1", id_caso_teste: "9.1.4.2.5", caso_teste_provavel: "Baixa automática de tarefas", tipo_ocorrencia: "report_difference" },
    ],
    createRegravacao: (...args: unknown[]) => api.createRegravacao(...args),
    cancelRegravacao: (...args: unknown[]) => api.cancelRegravacao(...args),
  };
});

const limites = { arquivos: 2000 };
vi.mock("@/lib/regravacao", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/regravacao")>()),
  get LIMITE_ARQUIVOS() { return limites.arquivos; },
}));

import { queryClient } from "@/lib/queryClient";
import RegravarBases from "@/pages/RegravarBases";
import { branchTc, defaultCommitMessage, destinoLabel } from "@/lib/regravacao";
import { ApiError } from "@/services/data/apiSource";
import { toast } from "sonner";

beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const item = (id: string, ct: string, caminho: string | null, regravavel: boolean, motivo: string | null = null) => ({
  difference_id: id, occurrence_id: "f1", id_caso_teste: ct, arquivo_base: id + "_Antigo.txt", arquivo_atual: id + "_Atual.txt",
  base_evidence_id: "eb_" + id, current_evidence_id: "ea_" + id, caminho_base: caminho, linhas_alteradas: 2,
  regravavel, motivo, motivo_texto: motivo ? "Motivo " + motivo : null,
});

function renderPage() {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/regravar?rodagem=rod_1"]}>
        <RegravarBases />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const textarea = () => screen.getByLabelText("Mensagem do commit") as HTMLTextAreaElement;
const revisar = () => fireEvent.click(screen.getByRole("button", { name: /Revisar/ }));
const voltar = () => fireEvent.click(screen.getByRole("button", { name: /Voltar/ }));
const etapa = (nome: string) => fireEvent.click(within(screen.getByRole("navigation", { name: "Etapas" })).getByRole("button", { name: new RegExp(nome) }));

beforeEach(() => {
  queryClient.clear();
  auth.isAdmin = true;
  auth.profile = { username: "ana", permissions: [] };
  api.erroCandidatos = null;
  api.pedidos = [];
  api.createRegravacao.mockReset();
  api.cancelRegravacao.mockReset();
  api.candidatos = {
    run_id: "rod_1",
    repository_url: "https://svn/testcomplete/unico/ProjetoUnico/branches/minha-branch",
    repository_revision: "23463",
    itens: [
      item("d1", "9.1.4.2.5", "Files\\Tarefas\\Processos\\Central de tarefas\\RelTarefas_248408 balancete.txt", true),
      item("d2", "9.1.4.2.5", "Files\\Tarefas\\Relatórios\\Relatório de tarefas\\RelatorioTarefa_232498.txt", true),
      item("d3", "9.1.4.2.5", "Files\\Tarefas\\x conferenci.txt", false, "caminho_nao_confirmado"),
    ],
  };
});
afterEach(() => vi.restoreAllMocks());

describe("mensagem padrao", () => {
  it("e identica a do RegravacaoBridge (default_commit_message)", () => {
    expect(defaultCommitMessage("rod_1", "ana", [{ id_caso_teste: "9.1.4.1.3", caminho_base: "Files\\Folha\\Rel\\A.txt" }])).toBe(
      "Regravação de bases pelo dashboard (AgenteTC)\n\nPedido: {pedido}\nRodagem: rod_1\nSolicitado por: ana\n\n" +
        "- CT 9.1.4.1.3: Files/Folha/Rel/A.txt",
    );
  });

  it("mostra o destino pela URL do SVN", () => {
    expect(destinoLabel("https://svn/x/ProjetoUnico/branches/minha%20branch")).toBe("branch minha branch");
    expect(destinoLabel("https://svn/x/ProjetoUnico/Unico")).toBe("principal (Unico)");
  });

  it("nome da branch do TC vem da URL do SVN, nao da versao testada", () => {
    expect(branchTc("https://svn/x/ProjetoUnico/branches/Proxima%2010.0")).toBe("Proxima 10.0");
    expect(branchTc("https://svn/x/ProjetoUnico/Unico/")).toBe("Unico");
    expect(branchTc(null)).toBeNull();
  });
});

describe("tela de regravacao", () => {
  it("lista os arquivos: so os regravaveis podem ser marcados e o motivo aparece nos outros", async () => {
    renderPage();
    expect(await screen.findByText("Caminho errado no script")).toBeInTheDocument();
    expect(screen.getByLabelText("Selecionar d3_Atual.txt")).toBeDisabled();
    expect(screen.getByLabelText("Selecionar d1_Atual.txt")).not.toBeDisabled();
    expect(screen.getByText("branch minha-branch")).toBeInTheDocument();
    // Versao testada (sistema) e branch do TC (SVN) aparecem separadas.
    expect(screen.getByText("Versão testada:")).toBeInTheDocument();
    expect(screen.getByText("PROXIMA")).toBeInTheDocument();
    expect(screen.getByText("Branch do TC (destino):")).toBeInTheDocument();
    expect(screen.getByText(/1 não regravável/)).toBeInTheDocument();
    expect(screen.queryByText("Regravável")).toBeNull(); // so o que nao e regravavel ganha indicador
    expect(screen.queryByRole("columnheader", { name: "Situação" })).toBeNull();
    etapa("Rodagem");
    expect(screen.getByRole("combobox", { name: "Rodagem" })).toHaveTextContent("TC: minha-branch");
  });

  it("a mensagem vem com o padrao, acompanha a selecao ate ser editada e pode ser restaurada", async () => {
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    expect(textarea().value).toContain("Pedido: {pedido}");
    expect(textarea().value).toContain("- CT 9.1.4.2.5: Files/Tarefas/Processos/Central de tarefas/RelTarefas_248408 balancete.txt");
    expect(textarea().value).not.toContain("RelatorioTarefa_232498");

    voltar();
    fireEvent.click(screen.getByLabelText("Selecionar d2_Atual.txt"));
    revisar();
    expect(textarea().value).toContain("Files/Tarefas/Relatórios/Relatório de tarefas/RelatorioTarefa_232498.txt");

    fireEvent.change(textarea(), { target: { value: "Minha mensagem" } });
    expect(screen.getByText("Editada")).toBeInTheDocument();
    voltar();
    fireEvent.click(screen.getByLabelText("Selecionar d2_Atual.txt")); // desmarca: nao mexe no texto editado
    revisar();
    expect(textarea().value).toBe("Minha mensagem");

    fireEvent.click(screen.getByRole("button", { name: /Restaurar padrão/ }));
    expect(textarea().value).toContain("balancete.txt");
    expect(textarea().value).not.toContain("RelatorioTarefa_232498");
    expect(screen.queryByText("Editada")).toBeNull();
  });

  it("envia os arquivos marcados com a mensagem que esta na tela", async () => {
    api.createRegravacao.mockResolvedValue({});
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    fireEvent.change(textarea(), { target: { value: "Ajuste esperado do relatório (#248408)\nPedido {pedido}" } });
    fireEvent.click(screen.getByRole("button", { name: /Regravar 1 arquivo/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Ajuste esperado do relatório/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar regravação" }));

    await waitFor(() => expect(api.createRegravacao).toHaveBeenCalledTimes(1));
    expect(api.createRegravacao).toHaveBeenCalledWith({
      run_id: "rod_1",
      difference_ids: ["d1"],
      mensagem: "Ajuste esperado do relatório (#248408)\nPedido {pedido}",
    });
  });

  it("opcao avancada: regravar em outra branch da lista do SVN", async () => {
    api.createRegravacao.mockResolvedValue({});
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    fireEvent.click(screen.getByRole("button", { name: /Opções avançadas/ }));
    const opcao = screen.getByRole("checkbox", { name: "Regravar arquivos em outra branch" });
    expect(opcao).not.toBeChecked();
    fireEvent.click(opcao);
    expect(screen.getByText("Escolha a branch nas opções avançadas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Revisar/ })).toBeDisabled();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Branch para regravar" }), { key: "ArrowDown" });
    const lista = await screen.findByRole("listbox");
    // Sem a branch da rodagem; trunk primeiro.
    expect(within(lista).getAllByRole("option").map((o) => o.textContent)).toEqual(["Unico (principal)", "Proxima10_0"]);
    fireEvent.click(within(lista).getByText("Proxima10_0"));
    const proxima = "https://svn/testcomplete/unico/ProjetoUnico/branches/Proxima10_0";
    // A situacao dos arquivos passa a ser a da outra branch.
    await waitFor(() => expect(api.branchPedida).toBe(proxima));
    expect(screen.getByText("Regravar em:")).toBeInTheDocument();

    // A selecao feita antes de trocar a branch continua (a lista recarrega vazia e antes limpava tudo).
    expect(await screen.findByLabelText("Selecionar d1_Atual.txt")).toBeChecked();
    revisar();
    fireEvent.click(screen.getByRole("button", { name: "Regravar 1 arquivo na branch Proxima10_0" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Destino: branch Proxima10_0 \(outra branch\)/)).toBeInTheDocument();
    // Confirmacao extra: so libera depois de marcar que nao e a branch da rodagem.
    const confirmar = within(dialog).getByRole("button", { name: "Confirmar regravação" });
    expect(confirmar).toBeDisabled();
    const aceite = within(dialog).getByRole("checkbox", { name: /não é a branch desta rodagem/ });
    expect(aceite.closest("label")).toHaveTextContent("branch Proxima10_0, que não é a branch desta rodagem (branch minha-branch)");
    fireEvent.click(aceite);
    fireEvent.click(confirmar);
    await waitFor(() => expect(api.createRegravacao).toHaveBeenCalledTimes(1));
    expect(api.createRegravacao.mock.calls[0][0]).toMatchObject({ run_id: "rod_1", difference_ids: ["d1"], branch_url: proxima });
  });

  it("clicar em qualquer lugar da linha marca e desmarca (menos nos botoes da linha)", async () => {
    renderPage();
    const caixa = await screen.findByLabelText("Selecionar d1_Atual.txt");
    fireEvent.click(screen.getByText("d1_Atual.txt"));
    expect(caixa).toBeChecked();
    expect(caixa.closest("tr")).toHaveAttribute("data-state", "selected");
    fireEvent.click(screen.getByText("d1_Atual.txt"));
    expect(caixa).not.toBeChecked();
    // Comparar e o numero do caso fazem a acao deles, sem marcar.
    const linha = caixa.closest("tr") as HTMLElement;
    fireEvent.click(within(linha).getByRole("button", { name: /Comparar/ }));
    expect(caixa).not.toBeChecked();
    // Linha que nao pode ser regravada nao marca.
    fireEvent.click(screen.getByText("d3_Atual.txt"));
    expect(screen.getByLabelText("Selecionar d3_Atual.txt")).not.toBeChecked();
  });

  it("quando o Bridge termina o pedido, a situacao dos arquivos e recarregada", async () => {
    const pedido = { id: "p1", run_id: "rod_1", requested_by: "ana", repository_url: "u", commit_message: null,
                     error_message: null, updated_at: "", finished_at: null, result_json: {}, svn_revision: null,
                     created_at: "2026-10-05T12:00:00Z", items_json: [] };
    api.pedidos = [{ ...pedido, status: "processando" }];
    api.candidatos!.itens[0] = { ...api.candidatos!.itens[0], regravavel: false, motivo: "em_andamento" };
    renderPage();
    expect(await screen.findByText("Pedido em andamento")).toBeInTheDocument();

    api.pedidos = [{ ...pedido, status: "concluido", svn_revision: "23501" }];
    api.candidatos = { ...api.candidatos!, itens: [{ ...api.candidatos!.itens[0], motivo: "ja_regravado" }, ...api.candidatos!.itens.slice(1)] };
    await queryClient.invalidateQueries({ queryKey: ["regravacoes", "rod_1"] });

    expect(await screen.findByText("Já regravado")).toBeInTheDocument();
    expect(screen.queryByText("Pedido em andamento")).toBeNull();
  });

  it("clicar no caso abre o painel do caso, como na aba Falhas", async () => {
    renderPage();
    const links = await screen.findAllByRole("button", { name: "9.1.4.2.5" });
    fireEvent.click(links[0]);
    // O painel e carregado sob demanda (lazy); com a suite em paralelo pode passar de 1s.
    expect(await screen.findByRole("dialog", {}, { timeout: 10000 })).toBeInTheDocument();
    expect(await screen.findByText(/Baixa automática de tarefas/, {}, { timeout: 10000 })).toBeInTheDocument();
  });

  it("ordena por caso, arquivo atual e base clicando no cabecalho", async () => {
    api.candidatos!.itens = [
      item("b_lanc", "2.5.1.1.12", "Files\\Fiscal\\c.txt", true),
      item("a_serv", "2.5.1.1.5", "Files\\Fiscal\\a.txt", true),
      item("c_outro", "2.5.2.1.13", null, false, "sem_manifesto"),
    ];
    renderPage();
    await screen.findByLabelText("Selecionar a_serv_Atual.txt");
    const ordem = () =>
      screen.getAllByRole("checkbox", { name: /^Selecionar / }).map((c) => c.getAttribute("aria-label")!.replace("Selecionar ", ""));

    // Sem clicar: ja vem pelo codigo do caso (a API manda 2.5.1.1.12 antes de 2.5.1.1.5).
    expect(ordem()).toEqual(["a_serv_Atual.txt", "b_lanc_Atual.txt", "c_outro_Atual.txt"]);
    fireEvent.click(screen.getByRole("button", { name: "Caso" }));
    expect(ordem()).toEqual(["c_outro_Atual.txt", "b_lanc_Atual.txt", "a_serv_Atual.txt"]);
    fireEvent.click(screen.getByRole("button", { name: "Caso" }));
    expect(ordem()).toEqual(["a_serv_Atual.txt", "b_lanc_Atual.txt", "c_outro_Atual.txt"]);

    fireEvent.click(screen.getByRole("button", { name: "Arquivo atual" }));
    expect(ordem()).toEqual(["a_serv_Atual.txt", "b_lanc_Atual.txt", "c_outro_Atual.txt"]);

    fireEvent.click(screen.getByRole("button", { name: "Base no repositório" }));
    expect(ordem()).toEqual(["a_serv_Atual.txt", "b_lanc_Atual.txt", "c_outro_Atual.txt"]); // sem base fica no fim
  });

  it("no celular mostra cartoes (sem tabela), ordena pela lista e a barra leva ao botao de regravar", async () => {
    const largura = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    try {
      api.candidatos!.itens = [
        item("b_lanc", "2.5.1.1.12", "Files\\Fiscal\\c.txt", true),
        item("a_serv", "2.5.1.1.5", "Files\\Fiscal\\a.txt", true),
      ];
      renderPage();
      await screen.findByLabelText("Selecionar a_serv_Atual.txt");
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.getByLabelText("Ordenar por")).toBeInTheDocument();
      expect(screen.queryByText(/Ir para regravar/)).toBeNull();

      fireEvent.click(screen.getByLabelText("Selecionar a_serv_Atual.txt"));
      expect(screen.getByRole("button", { name: /Ir para regravar/ })).toBeInTheDocument();
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: largura });
    }
  });

  it("sem a permissao de regravar: ve tudo, mas o botao fica bloqueado com o aviso", async () => {
    auth.isAdmin = false;
    auth.profile = { username: "ana", permissions: ["rodagem", "merge"] };
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    expect(screen.getByRole("button", { name: /Regravar 1 arquivo/ })).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent("Você não tem permissão para regravar arquivos");
  });

  it("rodagem de modulo sem acesso, aberta pelo link: a API nao entrega os arquivos e a tela diz por que", async () => {
    auth.isAdmin = false;
    auth.profile = { username: "ana", permissions: ["regravar"], modules: ["folha"] } as typeof auth.profile;
    api.erroCandidatos = new ApiError(403, "/runs/rod_1/regravacao", "Voce nao tem acesso ao modulo Fiscal. Peca a um administrador.");
    renderPage();
    expect((await screen.findAllByText(/nao tem acesso ao modulo Fiscal/, undefined, { timeout: 5000 })).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Selecionar d1_Atual.txt")).toBeNull();
    expect(screen.queryByText("Não foi possível carregar as diferenças desta rodagem.")).toBeNull();
  });

  it("usuario comum com a permissao de regravar consegue (antes era so admin)", async () => {
    auth.isAdmin = false;
    auth.profile = { username: "ana", permissions: ["regravar"] };
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    expect(screen.getByRole("button", { name: /Regravar 1 arquivo/ })).not.toBeDisabled();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("conflito no SVN: status Conflito, aviso com o passo a passo manual e o arquivo bloqueado", async () => {
    api.pedidos = [{
      id: "p1", run_id: "rod_1", requested_by: "ana", status: "erro", commit_message: null, svn_revision: null,
      repository_url: "https://svn/testcomplete/unico/ProjetoUnico/branches/Proxima%2010.0",
      error_message: "Conflito no SVN: a base mudou depois da rodagem e nada foi gravado.",
      created_at: "2026-10-05T12:00:00Z", updated_at: "", finished_at: null,
      items_json: [{ difference_id: "d1", id_caso_teste: "9.1.4.2.5", arquivo_atual: "d1_Atual.txt", caminho_base: "Files/Tarefas/A.txt" }],
      result_json: { conflito: true, itens: [{ difference_id: "d1", caminho_base: "Files/Tarefas/A.txt", status: "base_mudou" }] },
    }];
    api.candidatos!.itens[0] = { ...api.candidatos!.itens[0], regravavel: false, motivo: "conflito_svn" };
    renderPage();

    const aviso = await screen.findByRole("region", { name: "Conflito no SVN" });
    expect(within(aviso).getByText(/faça a regravação manualmente/)).toBeInTheDocument();
    expect(within(aviso).getByText("Files/Tarefas/A.txt")).toBeInTheDocument();
    expect(within(aviso).getByText("branch Proxima 10.0")).toBeInTheDocument();
    expect(within(aviso).getByText("SVN Update")).toBeInTheDocument();
    expect(screen.getAllByText("Conflito").length).toBeGreaterThan(0); // status do pedido
    expect(screen.getByText("Conflito no SVN")).toBeInTheDocument(); // situacao do arquivo
    expect(screen.getByLabelText("Selecionar d1_Atual.txt")).toBeDisabled();

    fireEvent.click(within(aviso).getByRole("button", { name: "Ocultar" }));
    expect(screen.queryByRole("region", { name: "Conflito no SVN" })).toBeNull();
  });

  it("erro que nao e conflito continua aparecendo como Erro, sem o aviso", async () => {
    api.pedidos = [{
      id: "p1", run_id: "rod_1", requested_by: "ana", status: "erro", commit_message: null, svn_revision: null,
      repository_url: "u", error_message: "Nao foi possivel baixar o arquivo atual", created_at: "2026-10-05T12:00:00Z",
      updated_at: "", finished_at: null, items_json: [], result_json: { conflito: false, itens: [] },
    }];
    renderPage();
    expect(await screen.findByText("Erro")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Conflito no SVN" })).toBeNull();
  });

  it("mostra os pedidos da rodagem e cancela o que esta na fila", async () => {
    api.cancelRegravacao.mockResolvedValue(undefined);
    const base = { run_id: "rod_1", requested_by: "ana", repository_url: "u", commit_message: null, error_message: null,
                   updated_at: "", finished_at: null, result_json: {}, svn_revision: null,
                   items_json: [{ difference_id: "d1", id_caso_teste: "9.1", arquivo_atual: "a", caminho_base: "Files/A.txt" }] };
    api.pedidos = [
      { ...base, id: "p1", status: "solicitado", created_at: "2026-10-05T12:00:00Z" },
      { ...base, id: "p2", status: "concluido", svn_revision: "23501", created_at: "2026-10-05T11:00:00Z" },
    ];
    renderPage();
    expect(await screen.findByText("r23501")).toBeInTheDocument();
    expect(screen.getByText("Na fila")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Cancelar/ })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Cancelar/ }));
    // Janela propria com os arquivos do pedido (antes window.confirm).
    const janela = await screen.findByRole("dialog", { name: "Cancelar este pedido de regravação?" });
    expect(janela).toHaveTextContent("Files/A.txt");
    fireEvent.click(within(janela).getByRole("button", { name: "Cancelar pedido" }));
    await waitFor(() => expect(api.cancelRegravacao).toHaveBeenCalledWith("p1"));
  });
});

describe("auditoria parte 4: regravacao", () => {
  it("a rodagem escrita como no resto do app", async () => {
    renderPage();
    await screen.findByText("Caminho errado no script");
    etapa("Rodagem");
    expect(screen.getByRole("combobox", { name: "Rodagem" })).not.toHaveTextContent(/\b1 falhas\b/);
  });
});

describe("limites do pedido (a API recusa com 400)", () => {
  it("sem editar, a mensagem padrao nao vai no pedido: o Bridge monta a mesma, sem limite de tamanho", async () => {
    api.createRegravacao.mockResolvedValue({});
    renderPage();
    await screen.findByLabelText("Selecionar d1_Atual.txt");
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos" }));
    revisar();
    expect(textarea().value).toContain("Pedido: {pedido}"); // a padrao aparece na tela
    fireEvent.click(screen.getByRole("button", { name: /Regravar 2 arquivos/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirmar regravação" }));
    await waitFor(() => expect(api.createRegravacao).toHaveBeenCalledTimes(1));
    expect(api.createRegravacao.mock.calls[0][0]).not.toHaveProperty("mensagem");
  });

  it("mensagem editada acima de 200 mil caracteres: avisa e bloqueia o envio", async () => {
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    fireEvent.change(textarea(), { target: { value: "x".repeat(200_001) } });
    expect(screen.getByText(/tem 200\.001 caracteres; o máximo é 200\.000/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Regravar 1 arquivo/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Restaurar padrão/ }));
    expect(screen.getByRole("button", { name: /Regravar 1 arquivo/ })).not.toBeDisabled();
  });

  it("acima do limite de arquivos: avisa e nao deixa revisar", async () => {
    limites.arquivos = 1; // na tela o limite e 2000; aqui reduzido para o teste ser rapido
    try {
      renderPage();
      fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
      expect(screen.getByRole("button", { name: /Revisar/ })).not.toBeDisabled();
      fireEvent.click(screen.getByLabelText("Selecionar d2_Atual.txt"));
      expect(screen.getByText(/No máximo 1 arquivos por pedido \(2 marcados\)/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Revisar/ })).toBeDisabled();
    } finally {
      limites.arquivos = 2000;
    }
  });

  it("erro da API mostra o motivo, nao so o codigo", async () => {
    api.createRegravacao.mockRejectedValue(new ApiError(400, "/regravacoes", "A mensagem pode ter no maximo 4000 caracteres."));
    renderPage();
    fireEvent.click(await screen.findByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    fireEvent.click(screen.getByRole("button", { name: /Regravar 1 arquivo/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Confirmar regravação" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      "Não foi possível enviar o pedido", { description: "A mensagem pode ter no maximo 4000 caracteres." },
    ));
  });
});

describe("regravacao em etapas", () => {
  it("aberta pelo link ja vai para os arquivos; confirmar so com arquivo marcado", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Marque os arquivos para regravar" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Etapas" })).getByRole("button", { name: /Arquivos/ })).toHaveAttribute("aria-current", "step");
    expect(screen.getByRole("button", { name: /Revisar/ })).toBeDisabled();
    expect(screen.queryByLabelText("Mensagem do commit")).toBeNull();

    fireEvent.click(screen.getByLabelText("Selecionar d1_Atual.txt"));
    revisar();
    expect(screen.getByRole("heading", { name: "Confirme a regravação" })).toBeInTheDocument();
    expect(screen.getByText(/1 arquivo para branch minha-branch/)).toBeInTheDocument();
    // Voltando, a selecao continua.
    voltar();
    expect(screen.getByLabelText("Selecionar d1_Atual.txt")).toBeChecked();
    etapa("Rodagem");
    expect(screen.getByRole("heading", { name: "Escolha a rodagem" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Escolher arquivos/ }));
    expect(screen.getByLabelText("Selecionar d1_Atual.txt")).toBeChecked();
  });

  it("busca pelo id do caso filtra a lista e o marcar regravaveis respeita a busca", async () => {
    api.candidatos!.itens = [
      item("b_lanc", "2.5.1.1.12", "Files\\Fiscal\\c.txt", true),
      item("a_serv", "2.5.1.1.5", "Files\\Fiscal\\a.txt", true),
      item("c_outro", "9.1.4.2.5", "Files\\Tarefas\\b.txt", true),
    ];
    renderPage();
    await screen.findByLabelText("Selecionar a_serv_Atual.txt");
    fireEvent.change(screen.getByLabelText("Buscar pelo id do caso de teste"), { target: { value: "2.5.1.1" } });
    expect(screen.queryByLabelText("Selecionar c_outro_Atual.txt")).toBeNull();
    expect(screen.getByLabelText("Selecionar a_serv_Atual.txt")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Marcar todos" }));
    fireEvent.change(screen.getByLabelText("Buscar pelo id do caso de teste"), { target: { value: "" } });
    expect(screen.getByLabelText("Selecionar a_serv_Atual.txt")).toBeChecked();
    expect(screen.getByLabelText("Selecionar b_lanc_Atual.txt")).toBeChecked();
    expect(screen.getByLabelText("Selecionar c_outro_Atual.txt")).not.toBeChecked();
  });

  it("a lista de arquivos pode ser minimizada e aberta de novo", async () => {
    renderPage();
    await screen.findByLabelText("Selecionar d1_Atual.txt");
    const botao = screen.getByRole("button", { name: /Minimizar lista/ });
    expect(botao).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(botao);
    expect(screen.queryByLabelText("Selecionar d1_Atual.txt")).toBeNull();
    expect(screen.getByText(/1 não regravável/)).toBeInTheDocument(); // o resumo continua
    fireEvent.click(screen.getByRole("button", { name: /Mostrar lista/ }));
    expect(screen.getByLabelText("Selecionar d1_Atual.txt")).toBeInTheDocument();
  });
});

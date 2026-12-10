import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { BuscaKanboard, CartaoKanboard, SalvarSolicitacaoPayload, SolicitacaoTeste, TestcaseHierarchyNode } from "@/services/data";

const auth = { isAdmin: false, profile: { username: "ana", permissions: ["solicitar_testes"] as string[], modules: ["contabil", "folha"] } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const sol = (id: string, nome: string, extra: Partial<SolicitacaoTeste> = {}): SolicitacaoTeste => ({
  id, nome, modulo: "folha", codigo_fabrica: null, tipo: "incremental", prioridade: "media", observacoes: null, casos_tc: [],
  data_entrega: null, versao: "1.26.12.0", responsavel: "Gilberto", situacao_kanboard: null, origem: "manual",
  solicitado_por: "ana", created_at: "2026-12-01T17:21:00Z", updated_at: "2026-12-01T17:21:00Z", ...extra,
});
const ABERTA = sol("s1", "Reclamatória trabalhista", { codigo_fabrica: "185438", casos_tc: [{ codigo: "255007", nome: "Teste da reclamatória" }, { codigo: "255008", nome: null }] });
const ENTREGUE = sol("s2", "Competência nos protocolos", { data_entrega: "2026-12-02" });

const caso: TestcaseHierarchyNode = {
  node_id: "1.4.2", node_name: "Reclamatória S-2500", node_type: "caso", descricao: "#185438 - eventos S-2500 e S-2501",
  parent_node_id: "1.4", full_path_ids: null, full_path_names: null, full_path_label: null, script_name: null,
  procedure_name: "pReclamatoria", modulo_codigo: "1", modulo_nome: "Folha", sistema: "Unico",
};

const api = vi.hoisted(() => ({
  fetchSolicitacoes: vi.fn<(entregues: boolean) => Promise<SolicitacaoTeste[]>>(),
  criarSolicitacao: vi.fn<(payload: SalvarSolicitacaoPayload) => Promise<unknown>>(async () => ({})),
  editarSolicitacao: vi.fn<(id: string, payload: SalvarSolicitacaoPayload) => Promise<unknown>>(async () => ({})),
  buscarNoKanboard: vi.fn<() => Promise<BuscaKanboard>>(),
  fetchBuscaKanboard: vi.fn<() => Promise<BuscaKanboard>>(),
  lerCartaoKanboard: vi.fn<(codigo: string) => Promise<CartaoKanboard>>(),
}));
vi.mock("@/services/data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/data")>()),
  fetchModules: async () => [],
  fetchSolicitacoes: api.fetchSolicitacoes,
  criarSolicitacao: api.criarSolicitacao,
  editarSolicitacao: api.editarSolicitacao,
  buscarNoKanboard: api.buscarNoKanboard,
  fetchBuscaKanboard: api.fetchBuscaKanboard,
  lerCartaoKanboard: api.lerCartaoKanboard,
  fetchTestcaseHierarchy: async () => [caso],
}));

import { queryClient } from "@/lib/queryClient";
import CasosDeTeste from "@/pages/CasosDeTeste";

function renderAba(url = "/casos-de-teste?tab=solicitacoes&setor=folha") {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes><Route path="/casos-de-teste" element={<CasosDeTeste />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  queryClient.clear();
  api.fetchSolicitacoes.mockImplementation(async (entregues: boolean) => (entregues ? [ABERTA, ENTREGUE] : [ABERTA]));
  api.criarSolicitacao.mockClear();
  api.editarSolicitacao.mockClear();
  Object.values(toast).forEach((f) => f.mockClear());
  auth.profile = { username: "ana", permissions: ["solicitar_testes"], modules: ["contabil", "folha"] };
});

describe("Solicitações de teste", () => {
  it("começa pela escolha do setor, só com os módulos da pessoa, e mostra só as do setor escolhido", async () => {
    api.fetchSolicitacoes.mockImplementation(async () => [ABERTA, sol("s3", "DRE comparativa", { modulo: "contabil" })]);
    renderAba("/casos-de-teste?tab=solicitacoes");
    expect(await screen.findByRole("button", { name: /Folha\s*1 aguardando entrega/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Contábil\s*1 aguardando entrega/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Fiscal/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Reclamatória trabalhista")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Contábil/ }));
    expect(await screen.findByText("DRE comparativa")).toBeInTheDocument();
    expect(screen.queryByText("Reclamatória trabalhista")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Setores" }));
    expect(await screen.findByRole("button", { name: /Folha/ })).toBeInTheDocument();
  });

  it("com um módulo só vai direto para o setor, sem botão de voltar", async () => {
    auth.profile = { username: "leo", permissions: ["solicitar_testes"], modules: ["folha"] };
    renderAba("/casos-de-teste?tab=solicitacoes");
    expect(await screen.findByText("Reclamatória trabalhista")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Folha" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Setores" })).not.toBeInTheDocument();
  });

  it("lista as que aguardam entrega e mostra as entregues só no filtro", async () => {
    renderAba();
    expect(await screen.findByText("Reclamatória trabalhista")).toBeInTheDocument();
    // Os nomes levam ao cartao da fabrica e ao do TC; sem codigos soltos embaixo do nome e sem Modulo/Responsavel.
    expect(screen.getByRole("link", { name: "Reclamatória trabalhista" })).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/185438");
    expect(screen.getByRole("link", { name: "Teste da reclamatória" })).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/255007");
    expect(screen.getByRole("link", { name: "#255008" })).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/255008");
    expect(screen.queryByText("#185438")).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Responsável" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Módulo" })).not.toBeInTheDocument();
    expect(screen.queryByText("Competência nos protocolos")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox"));
    expect(await screen.findByText("Competência nos protocolos")).toBeInTheDocument();
    expect(screen.getByText("02/12/2026")).toBeInTheDocument();
  });

  it("sem a permissão não oferece criar e abre só para leitura", async () => {
    auth.profile = { username: "leo", permissions: [], modules: ["folha"] };
    renderAba();
    fireEvent.click(await screen.findByRole("row", { name: "Abrir a solicitação Reclamatória trabalhista" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByLabelText("Nome da solicitação *")).toBeDisabled();
    expect(within(dialogo).queryByLabelText("Módulo")).not.toBeInTheDocument();
    expect(within(dialogo).queryByLabelText("Responsável")).not.toBeInTheDocument();
    expect(within(dialogo).queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nova solicitação/ })).not.toBeInTheDocument();
  });

  it("cria no setor aberto", async () => {
    renderAba();
    fireEvent.click(await screen.findByRole("button", { name: /Nova solicitação/ }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.change(within(dialogo).getByLabelText("Nome da solicitação *"), { target: { value: "Plano de tarefas" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled());
    expect(api.criarSolicitacao.mock.calls[0][0]).toMatchObject({ modulo: "folha", nome: "Plano de tarefas", tipo: null, prioridade: "media", casos_tc: [] });
  });

  it("data de entrega no calendário: aceita dia passado, sem horário, e pode ser limpa", async () => {
    renderAba();
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(await screen.findByRole("row", { name: "Abrir a solicitação Competência nos protocolos" }));
    const dialogo = await screen.findByRole("dialog");
    const campo = within(dialogo).getByRole("button", { name: "Data de entrega" });
    expect(campo).toHaveTextContent("02/12/2026");
    expect(campo).not.toHaveTextContent("às");
    fireEvent.click(campo);
    const dias = await screen.findByRole("group", { name: "Dias do mês" });
    const dia1 = within(dias).getByRole("button", { name: /, 1 de dezembro de 2026/ });
    expect(dia1).toBeEnabled(); // retroativa
    expect(screen.queryByRole("combobox", { name: "Hora" })).not.toBeInTheDocument();
    fireEvent.click(dia1);
    expect(campo).toHaveTextContent("01/12/2026");
    fireEvent.click(campo);
    fireEvent.click(await screen.findByRole("button", { name: "Limpar" }));
    expect(campo).toHaveTextContent("Escolha a data");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.editarSolicitacao).toHaveBeenCalled());
    expect(api.editarSolicitacao.mock.calls[0][1].data_entrega).toBe("");
  });

  it("um cartão pode ter vários casos do TC", async () => {
    renderAba();
    fireEvent.click(await screen.findByRole("row", { name: "Abrir a solicitação Reclamatória trabalhista" }));
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByLabelText("Nome da solicitação do TC 1")).toHaveValue("Teste da reclamatória");
    expect(within(dialogo).getByLabelText("Código da solicitação do TC 2")).toHaveValue("255008");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Adicionar caso do TC" }));
    fireEvent.change(within(dialogo).getByLabelText("Código da solicitação do TC 3"), { target: { value: "255009" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Tirar o caso do TC 1" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.editarSolicitacao).toHaveBeenCalled());
    expect(api.editarSolicitacao.mock.calls[0][1].casos_tc).toEqual([{ codigo: "255008", nome: "" }, { codigo: "255009", nome: "" }]);
  });

  it("preenche a nova solicitação pelo número do cartão", async () => {
    const cartao: CartaoKanboard = {
      codigo_fabrica: "255604", nome: "Competência nos protocolos", modulo: "contabil", tipo: "erro_versao", versao: "1.26.12.0",
      responsavel: "Gilberto", situacao_kanboard: "TESTE", quadro: "ÚNICO Contábil - 1.26.12.0", ja_existe: false,
    };
    api.lerCartaoKanboard.mockResolvedValueOnce(cartao).mockResolvedValueOnce({ ...cartao, ja_existe: true });
    renderAba();
    fireEvent.click(await screen.findByRole("button", { name: /Nova solicitação/ }));
    const dialogo = await screen.findByRole("dialog");
    const preencher = within(dialogo).getByRole("button", { name: /Preencher/ });
    expect(preencher).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText("Código da solicitação da fábrica"), { target: { value: "#255604" } });
    fireEvent.click(preencher);
    await waitFor(() => expect(within(dialogo).getByLabelText("Nome da solicitação *")).toHaveValue("Competência nos protocolos"));
    expect(api.lerCartaoKanboard).toHaveBeenCalledWith("#255604");
    expect(within(dialogo).getByLabelText("Versão")).toHaveValue("1.26.12.0");
    // Cartao de outro setor: so avisa, a solicitacao fica no setor aberto (o dialogo nao tem mais o campo Modulo).
    expect(toast.warning).toHaveBeenCalledWith("O cartão é do Contábil; a solicitação fica em Folha. Se for de outro setor, peça por lá.");

    fireEvent.click(within(dialogo).getByRole("button", { name: /Preencher/ }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith("Já existe uma solicitação com o cartão #255604."));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(api.criarSolicitacao).toHaveBeenCalled());
    expect(api.criarSolicitacao.mock.calls[0][0]).toMatchObject({ modulo: "folha", codigo_fabrica: "255604", tipo: "erro_versao" });
  });

  it("busca no Kanboard e avisa quando não há nada novo", async () => {
    api.buscarNoKanboard.mockResolvedValue({ status: "iniciada", rodando: true, solicitado_por: "ana" });
    api.fetchBuscaKanboard.mockResolvedValue({ rodando: false, solicitado_por: "ana", novos: 0, atualizados: 1, erro: null });
    renderAba();
    fireEvent.click(await screen.findByRole("button", { name: /Buscar "Pronto para TC"/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("A lista já está atualizada."));
    expect(screen.getByRole("button", { name: /Buscar "Pronto para TC"/ })).toBeEnabled();
  });

  it("com a busca de outra pessoa rodando, só acompanha e recebe o resultado", async () => {
    api.buscarNoKanboard.mockResolvedValue({ status: "em_andamento", rodando: true, solicitado_por: "bia" });
    api.fetchBuscaKanboard.mockResolvedValue({ rodando: false, solicitado_por: "bia", novos: 2, atualizados: 0, erro: null });
    renderAba();
    fireEvent.click(await screen.findByRole("button", { name: /Buscar "Pronto para TC"/ }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(expect.stringContaining("já foi solicitada por bia")));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("2 novas solicitações adicionadas (somando todos os setores)."));
  });

  it("mostra os casos que já citam o código da solicitação", async () => {
    renderAba();
    fireEvent.click(await screen.findByRole("row", { name: "Abrir a solicitação Reclamatória trabalhista" }));
    const dialogo = await screen.findByRole("dialog");
    expect(await within(dialogo).findByRole("link", { name: /\[1\.4\.2\] Reclamatória S-2500/ })).toHaveAttribute("href", "/casos-de-teste/folha");
  });
});

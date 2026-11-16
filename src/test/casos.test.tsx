import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { CasoDesativado, TestcaseHierarchyNode } from "@/services/data";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const auth = { isAdmin: false, profile: { username: "ana", permissions: ["rodagem"], modules: ["contabil"] as string[] } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

const api = { desativados: [] as CasoDesativado[] };
const historico = (node_id: string) => ({
  node_id, base_segundos: 120, base_origem: "primeira_medicao", base_definida_em: "2026-10-01T10:00:00+00:00",
  base_definida_por: null, base_anterior_segundos: null, limite_segundos: 60,
  medicoes: [
    { medido_em: "2026-11-12T22:00:00+00:00", segundos: 200, versao: "PROXIMA1.26.11.0", status: "mais_lento" },
    { medido_em: "2026-11-10T22:00:00+00:00", segundos: 125, versao: "PROXIMA1.26.11.0", status: "igual" },
  ],
});
vi.mock("@/services/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/data")>();
  return {
    ...actual,
    fetchCasosDesativados: async () => api.desativados,
    fetchHistoricoTempo: async (nodeId: string) => historico(nodeId),
  };
});

import { queryClient } from "@/lib/queryClient";
import { CasosTab as Aba } from "@/pages/module/CasosTab";

function CasosTab(props: Omit<Parameters<typeof Aba>[0], "moduloSlug">) {
  return <Aba moduloSlug="contabil" {...props} />;
}

function renderAba(ui: ReactElement) {
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  queryClient.clear();
  api.desativados = [];
  window.localStorage.clear();
});

const no = (node_id: string, node_name: string, node_type: "grupo" | "caso", descricao = ""): TestcaseHierarchyNode => ({
  node_id, node_name, node_type, descricao,
  parent_node_id: node_id.includes(".") ? node_id.split(".").slice(0, -1).join(".") : null,
  full_path_ids: null, full_path_names: null, full_path_label: null, script_name: null, procedure_name: null,
  modulo_codigo: node_id.split(".")[0], modulo_nome: "Contábil", sistema: "Unico",
});

// [3] Contabil > [3.1] Contabil (pasta unica) > grupos de verdade
const ARVORE = [
  no("3", "Contábil", "grupo"),
  no("3.1", "Contábil", "grupo"),
  no("3.1.2", "Planos", "grupo"),
  no("3.1.2.1", "Plano de contas", "caso", "#171353 - Cadastra o plano e confere o balancete."),
  no("3.1.10", "Lançamentos", "grupo", "Rotinas de lançamento"),
  no("3.1.10.1", "Lançamento padrão", "caso"),
  no("3.1.10.2", "Lançamento em lote", "caso", "Importa um lote de lançamentos."),
  no("4", "Lalur", "grupo"),
  no("4.2", "Lalur Mensal", "grupo"),
  no("4.2.1", "Apuração mensal", "caso"),
];

const MOTIVO = "Desmarcado em toda rodagem pelo mod_xml.py (exceto na A09)";
const desativado = (node_id: string, disabled_by = "mod_xml"): CasoDesativado => ({
  node_id, module_slug: "contabil", reason: MOTIVO, disabled_by, disabled_at: "2026-10-08T13:00:00+00:00",
});

/** Abre a pasta [3] Contabil (o modulo tem [3] e [4], cada codigo e uma pasta). */
function abrirContabil() {
  fireEvent.click(screen.getByRole("button", { name: /^3\s*Contábil/ }));
}

/** Clica no caso: abre o Resumo do caso (descricao, chamados e historico de tempo). */
function abrirCaso(id: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + id.replace(/\./g, "\\.") + "(?!\\.)") }));
  return screen.getByRole("dialog");
}

/** Fecha o Resumo do caso (Esc), devolvendo a lista. */
function fecharResumo() {
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
}

describe("Casos de teste (lista do modulo)", () => {
  it("um codigo por pasta no primeiro nivel ([3] Contabil, [4] Lalur), grupos em ordem numerica, com a contagem de casos", () => {
    renderAba(<CasosTab hierarchy={ARVORE} />);
    expect(screen.getAllByText("4")).toHaveLength(2); // 4 casos e o codigo da pasta [4] Lalur
    const raizes = screen.getAllByRole("button", { expanded: false }).map((b) => b.textContent);
    expect(raizes[0]).toMatch(/^3Contábil3 casos$/);
    expect(raizes[1]).toMatch(/^4Lalur1 caso$/);
    abrirContabil();
    // [3.1] (so repete o nome do modulo) some dentro de [3]; 3.1.2 antes de 3.1.10.
    const grupos = screen.getAllByRole("button", { expanded: false }).map((b) => b.textContent);
    expect(grupos[0]).toMatch(/^3\.1\.2Planos/);
    expect(grupos[1]).toMatch(/^3\.1\.10Lançamentos2 casos$/);
    expect(grupos[2]).toMatch(/^4Lalur/);
  });

  it("sem nada de falhas: e so a lista dos casos atuais", () => {
    renderAba(<CasosTab hierarchy={ARVORE} />);
    expect(screen.queryByText(/falh/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /falharam/ })).toBeNull();
  });

  it("caso em uma linha; clicar abre o Resumo do caso com a descricao e o historico de tempo", async () => {
    renderAba(<CasosTab hierarchy={ARVORE} />);
    abrirContabil();
    fireEvent.click(screen.getByRole("button", { name: /Planos/ }));
    expect(screen.getByText("Plano de contas")).toBeInTheDocument();
    // O codigo na linha e o link do Kanboard (azul, com o icone) e clicar nele nao abre a linha.
    const link = screen.getByRole("link", { name: "Abrir #171353 no Kanboard" });
    expect(link).toHaveTextContent("#171353");
    expect(link).toHaveClass("text-primary");
    expect(link).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/171353");
    fireEvent.click(link);
    expect(screen.queryByText("Cadastra o plano e confere o balancete.")).toBeNull();
    expect(screen.queryByText("Cadastra o plano e confere o balancete.")).toBeNull(); // fechado: so a linha
    const resumo = abrirCaso("3.1.2.1");
    expect(within(resumo).getByText("CT [3.1.2.1]")).toBeInTheDocument();
    expect(within(resumo).getByText("Cadastra o plano e confere o balancete.")).toBeInTheDocument();
    expect(within(resumo).getByRole("link", { name: /#171353/ })).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/171353");
    // Historico de tempo, como no painel da aba Performance.
    expect(await within(resumo).findByRole("list", { name: /Tempo do caso em cada rodagem/ })).toBeInTheDocument();
    expect(within(resumo).getAllByRole("listitem")).toHaveLength(2);
    expect(within(resumo).getByText("primeira medição, em 01/10/2026")).toBeInTheDocument();
    fecharResumo();
    expect(screen.queryByText("Cadastra o plano e confere o balancete.")).toBeNull();
    // Clicar no espaco vazio da linha tambem abre.
    fireEvent.click(screen.getByText("Plano de contas").closest("button")!.parentElement!.parentElement!);
    expect(screen.getByRole("dialog")).toHaveTextContent("Cadastra o plano e confere o balancete.");
  });

  it("sem os botoes de desativar, reativar ou copiar", async () => {
    api.desativados = [desativado("3.1.2.1")];
    renderAba(<CasosTab hierarchy={ARVORE} />);
    abrirContabil();
    fireEvent.click(screen.getByRole("button", { name: /Planos/ }));
    await screen.findByText("mod_xml");
    abrirCaso("3.1.2.1");
    expect(screen.queryByRole("button", { name: /Desativar|Reativar|Copiar/ })).toBeNull();
  });

  it("busca mantem a arvore: so os grupos com caso encontrado, ja abertos", async () => {
    renderAba(<CasosTab hierarchy={ARVORE} />);
    const busca = screen.getByRole("textbox", { name: "Buscar casos de teste" });
    fireEvent.change(busca, { target: { value: "lancamento" } });
    // A busca espera uma pausa curta na digitacao; o total e anunciado.
    const arvore = await screen.findByRole("list", { name: "Casos encontrados" });
    expect(screen.getByRole("status")).toHaveTextContent("2 casos encontrados");
    // O grupo aberto e o unico com aria-expanded=true (o realce muda o nome acessivel, por isso o texto).
    const grupo = within(arvore).getAllByRole("button", { expanded: true }).find((b) => /Lançamentos/.test(b.textContent || ""))!;
    expect(grupo).toHaveTextContent(/^3\.1\.10Lançamentos2 casos$/);
    expect(within(arvore).queryByRole("button", { name: /Planos/ })).toBeNull();
    expect(within(arvore).getByRole("button", { name: /^3\.1\.10\.1/ })).toBeInTheDocument();
    // Dá para fechar o grupo durante a busca.
    fireEvent.click(grupo);
    expect(within(arvore).queryByRole("button", { name: /^3\.1\.10\.1/ })).toBeNull();
    fireEvent.change(busca, { target: { value: "[4.2.1]" } });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 caso encontrado"));
    expect(screen.getByText("Apuração mensal")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent)).toContain("4.2Lalur Mensal1 caso");
    fireEvent.change(busca, { target: { value: "nada disso" } });
    expect(await screen.findByText("Nada encontrado com essa busca e esses filtros.")).toBeInTheDocument();
  });

  it("modo lista: os casos encontrados com o caminho; a escolha fica guardada", async () => {
    const { unmount } = renderAba(<CasosTab hierarchy={ARVORE} />);
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    expect(screen.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Expandir tudo/ })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar casos de teste" }), { target: { value: "[4.2.1]" } });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 caso encontrado"));
    const lista = screen.getByRole("list", { name: "Casos encontrados" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(1);
    expect(within(lista).getByText("Lalur › Lalur Mensal")).toBeInTheDocument(); // caminho
    unmount();
    renderAba(<CasosTab hierarchy={ARVORE} />);
    expect(screen.getByRole("button", { name: "Lista" })).toHaveAttribute("aria-pressed", "true");
  });

  it("o texto buscado fica realcado (sem diferenciar acento)", async () => {
    const { container } = renderAba(<CasosTab hierarchy={ARVORE} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar casos de teste" }), { target: { value: "lancamento" } });
    await screen.findByRole("list", { name: "Casos encontrados" });
    const marcas = () => Array.from(container.querySelectorAll("mark"), (m) => m.textContent);
    expect(marcas()).toEqual(["Lançamento", "Lançamento", "Lançamento"]); // o grupo "Lançamentos" + os 2 casos
    abrirCaso("3.1.10.2");
    expect(Array.from(document.querySelectorAll("[role=dialog] mark"), (m) => m.textContent)).toContain("lançamento"); // tambem no resumo
    fecharResumo();
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar casos de teste" }), { target: { value: "#171353" } });
    await waitFor(() => expect(marcas()).toEqual(["#171353"]));
  });

  it("mod_xml: caso e grupo desmarcados aparecem travados e os de dentro do grupo tambem", async () => {
    api.desativados = [desativado("3.1.2.1"), desativado("3.1.10")];
    renderAba(<CasosTab hierarchy={ARVORE} />);
    abrirContabil();
    expect(await screen.findByText("Desmarcado no mod_xml")).toBeInTheDocument(); // selo no grupo [3.1.10]
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "3 desmarcados no mod_xml")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Planos/ }));
    fireEvent.click(screen.getByRole("button", { name: /Lançamentos/ }));
    expect(screen.getByText("Plano de contas")).toHaveClass("line-through");
    expect(screen.getByText("Lançamento em lote")).toHaveClass("line-through");
    expect(screen.getByText("mod_xml")).toBeInTheDocument();
    expect(screen.getAllByText("grupo desmarcado")).toHaveLength(2);
    abrirCaso("3.1.2.1");
    expect(screen.getByText(`${MOTIVO}. Para mudar, edite a lista no mod_xml.py.`)).toBeInTheDocument();
    fecharResumo();
    abrirCaso("3.1.10.2");
    expect(screen.getByText(/Fica de fora porque o grupo \[3\.1\.10\] está desmarcado no mod_xml/)).toBeInTheDocument();
    fecharResumo();
    // Filtro dos desmarcados (na lista, um item por caso).
    fireEvent.click(screen.getByRole("button", { name: "Lista" }));
    fireEvent.click(screen.getByRole("button", { name: "Só os desmarcados" }));
    expect(within(screen.getByRole("list", { name: "Casos encontrados" })).getAllByRole("listitem")).toHaveLength(3);
  });

  it("marcacao antiga feita a mao no dashboard nao conta: so o mod_xml", async () => {
    api.desativados = [desativado("3.1.2.1", "bia"), desativado("4.2.1")];
    renderAba(<CasosTab hierarchy={ARVORE} />);
    expect(await screen.findByText((_, el) => el?.tagName === "SPAN" && el.textContent === "1 desmarcado no mod_xml")).toBeInTheDocument();
    abrirContabil();
    fireEvent.click(screen.getByRole("button", { name: /Planos/ }));
    expect(screen.getByText("Plano de contas")).not.toHaveClass("line-through");
  });

  it("codigo do caso na linha e o link do cartao no Kanboard", async () => {
    const arvore = [
      no("3", "Contábil", "grupo"),
      no("3.2", "Kanboard", "grupo"),
      no("3.2.1", "Com codigo", "caso", "#252397 - Confere o balancete, ver tambem #175763."),
      { ...no("3.2.2", "So na procedure", "caso"), procedure_name: "pConsultaFeriado_245993" },
      no("3.2.3", "Sem codigo", "caso", "Caso antigo, sem chamado."),
      no("3.2.4", "Dois chamados", "caso", "DAPI/MG - sem movimento #74934 #93721"),
      no("3.2.5", "Dois no inicio", "caso", "#239134 e #251535 - Relatorio de apoio"),
    ];
    renderAba(<CasosTab hierarchy={arvore} />);
    fireEvent.click(screen.getByRole("button", { name: /Kanboard/ }));
    expect(screen.getByText("#252397")).toBeInTheDocument();
    expect(screen.getByText("#245993")).toBeInTheDocument();
    const link = (nome: RegExp) => screen.getByRole("link", { name: nome });
    expect(link(/Abrir #252397 no Kanboard/)).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/252397");
    expect(link(/Abrir #252397 no Kanboard/)).toHaveAttribute("target", "_blank");
    expect(link(/Abrir #245993 no Kanboard/)).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/245993");
    // Todos os chamados da descricao ficam na linha, lado a lado (o citado no meio do texto tambem).
    expect(link(/Abrir #175763 no Kanboard/)).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/175763");
    expect(link(/Abrir #74934 no Kanboard/)).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/74934");
    expect(link(/Abrir #93721 no Kanboard/)).toHaveAttribute("href", "https://kanboard.sci.com.br/sprint/0/solicitacao/93721");
    // Sem codigo: nada de link na linha (2 + procedure + 2 + 2 = 7).
    expect(screen.getAllByRole("link", { name: /no Kanboard/ })).toHaveLength(7);
    // Varios codigos no inicio ("#a e #b -"): todos na linha, nenhum sobra na descricao.
    const resumo = abrirCaso("3.2.5");
    expect(within(resumo).getByText("Relatorio de apoio")).toBeInTheDocument();
    expect(within(resumo).getAllByRole("link", { name: /#251535/ })).toHaveLength(1); // so na lista de chamados
    fecharResumo();
    // O texto aberto continua inteiro, com os chamados como link (e na lista de chamados do resumo).
    expect(within(abrirCaso("3.2.4")).getAllByRole("link", { name: /#93721/ })).toHaveLength(2);
    fecharResumo();
    // A busca acha pelo codigo, inclusive o que so esta na procedure.
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar casos de teste" }), { target: { value: "245993" } });
    expect(within(await screen.findByRole("list", { name: "Casos encontrados" })).getByText("So na procedure")).toBeInTheDocument();
  });

  it("sem a arvore (modulo sem rodagem com o .mds), explica", () => {
    renderAba(<CasosTab hierarchy={[]} />);
    expect(screen.getByText(/aparece depois da próxima rodagem/)).toBeInTheDocument();
  });
});

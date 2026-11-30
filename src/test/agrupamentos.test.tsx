import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { Agrupamento, Falha } from "@/types/db";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/services/aiGrouping", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/aiGrouping")>()),
  fetchAiGroupStatus: async () => ({ status: "completed", grouped: true }),
}));

import { AgrupamentosTab } from "@/pages/module/AgrupamentosTab";

const falha = (id: string, caso: string, nome: string) =>
  ({ id, id_caso_teste: caso, caso_teste_provavel: nome }) as unknown as Falha;
const grupo = (id: string, titulo: string) => ({ id, titulo }) as unknown as Agrupamento;

const falhas = [
  falha("f1", "2.1.1", "Caso A"), falha("f2", "2.1.2", "Caso B"),
  falha("f3", "2.2.1", "Caso C"), falha("f4", "2.2.2", "Caso D"), falha("f5", "2.2.3", "Caso E"),
  falha("f6", "2.3.1", "Caso F"), falha("f7", "2.4.1", "Caso G"),
];
const grupos = [grupo("g2", "Grupo de dois"), grupo("g3", "Grupo de tres"), grupo("u1", "Campo nao encontrado"), grupo("u2", "Mensagem inesperada")];
const links = { g2: ["f1", "f2"], g3: ["f3", "f4", "f5"], u1: ["f6"], u2: ["f7"] };

describe("aba Agrupamentos", () => {
  it("ordena pelos casos e junta as falhas de um caso so num bloco", async () => {
    const onSelect = vi.fn();
    render(<AgrupamentosTab runId="r1" grupos={grupos} falhas={falhas} links={links} onSelect={onSelect} onReload={() => {}} />);

    const titulos = (await screen.findAllByRole("heading", { level: 2 })).map((h) => h.textContent);
    expect(titulos).toEqual(["Grupo de tres", "Grupo de dois"]);

    const bloco = screen.getByRole("button", { name: /Falhas de um caso só/ });
    expect(bloco).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Causa: Campo nao encontrado")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /\[2\.4\.1\] Caso G/ }));
    expect(onSelect).toHaveBeenCalledWith(falhas[6]);

    fireEvent.click(bloco);
    expect(screen.queryByText("Causa: Campo nao encontrado")).not.toBeInTheDocument();
    expect(within(bloco).getByText("×2")).toBeInTheDocument();
  });
});

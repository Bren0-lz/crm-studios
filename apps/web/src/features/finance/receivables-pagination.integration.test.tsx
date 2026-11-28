import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";
import {
  isReceivableListUrl,
  receivableListResponse,
} from "../../test-support/receivable-list";

describe("receivables pagination on the server", () => {
  it("asks the server for each page, shows the totals and goes back to page 1 on a filter", async () => {
    localStorage.setItem("crm.auth.token", "test-token");
    localStorage.setItem(
      "crm.auth.user",
      storedUser({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Aryana Dutra",
        email: "admin@movimenta.local",
        role: "owner",
      }),
    );
    const receivables = Array.from({ length: 30 }, (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      clinicId: "11111111-1111-4111-8111-111111111111",
      patientId: `66666666-6666-4666-8666-${String(index).padStart(12, "0")}`,
      patientName: `Cliente ${String(index + 1).padStart(2, "0")}`,
      description: `Parcela ${String(index + 1).padStart(2, "0")}`,
      installmentNumber: 1,
      installmentCount: 1,
      dueDate: `2041-01-${String(index + 1).padStart(2, "0")}`,
      amountInCents: 1000,
      status: index < 3 ? "paid" : "open",
      paidAt: index < 3 ? "2041-01-01T12:00:00.000Z" : undefined,
      overdue: false,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-01T12:00:00.000Z",
    }));
    const workspace = {
      summary: {
        openInCents: 0,
        overdueInCents: 0,
        paidThisMonthInCents: 0,
        receivables,
      },
      categories: [],
      costCenters: [],
      payables: [],
      payableOpenInCents: 0,
      payableOverdueInCents: 0,
      paidExpensesThisMonthInCents: 0,
      cashBalanceThisMonthInCents: 0,
      commissionRules: [],
      commissions: [],
      commissionOpenInCents: 0,
      paidCommissionsThisMonthInCents: 0,
    };
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      urls.push(String(input));
      const body = isReceivableListUrl(input)
        ? receivableListResponse(input, receivables)
        : String(input).includes("/finance/workspace")
          ? workspace
          : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/financeiro"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Cliente 01")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 30 parcelas")).toBeInTheDocument();
    expect(screen.queryByText("Cliente 26")).not.toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/finance/receivables/page?offset=0&limit=25"),
      ),
    ).toBe(true);
    // Contagem dos chips vem do servidor, não da página.
    const chips = screen.getByRole("group", {
      name: "Filtrar parcelas por situação",
    });
    expect(
      within(chips).getByRole("button", { name: "Todas 30" }),
    ).toBeInTheDocument();
    expect(
      within(chips).getByRole("button", { name: "Em aberto 27" }),
    ).toBeInTheDocument();
    expect(
      urls.some((url) => url.includes("/finance/receivables/counts")),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Cliente 26")).toBeInTheDocument();
    expect(screen.getByText("Página 2 de 2 · 30 parcelas")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/finance/receivables/page?offset=25&limit=25"),
      ),
    ).toBe(true);

    // Filtro novo: o servidor conta de novo e a lista volta à página 1.
    fireEvent.click(
      within(chips).getByRole("button", { name: "Em aberto 27" }),
    );
    expect(await screen.findByText("Cliente 04")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 27 parcelas")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith(
          "/finance/receivables/page?situation=open&offset=0&limit=25",
        ),
      ),
    ).toBe(true);
    expect(screen.queryByText("Cliente 01")).not.toBeInTheDocument();
  });

  it("keeps the installments selected on other pages when selecting all on a page", async () => {
    localStorage.setItem("crm.auth.token", "test-token");
    localStorage.setItem(
      "crm.auth.user",
      storedUser({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Aryana Dutra",
        email: "admin@movimenta.local",
        role: "owner",
      }),
    );
    const receivables = Array.from({ length: 30 }, (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      clinicId: "11111111-1111-4111-8111-111111111111",
      patientId: "66666666-6666-4666-8666-000000000001",
      patientName: `Cliente ${String(index + 1).padStart(2, "0")}`,
      description: `Parcela ${String(index + 1).padStart(2, "0")}`,
      installmentNumber: 1,
      installmentCount: 1,
      dueDate: `2041-01-${String(index + 1).padStart(2, "0")}`,
      amountInCents: 1000,
      status: "open",
      overdue: false,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-01T12:00:00.000Z",
    }));
    const workspace = {
      summary: {
        openInCents: 30000,
        overdueInCents: 0,
        paidThisMonthInCents: 0,
        receivables,
      },
      categories: [],
      costCenters: [],
      payables: [],
      payableOpenInCents: 0,
      payableOverdueInCents: 0,
      paidExpensesThisMonthInCents: 0,
      cashBalanceThisMonthInCents: 0,
      commissionRules: [],
      commissions: [],
      commissionOpenInCents: 0,
      paidCommissionsThisMonthInCents: 0,
    };
    const renegotiations: unknown[] = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (init?.method === "POST") {
        renegotiations.push(JSON.parse(String(init.body)));
        return { ok: true, status: 201, json: async () => ({}) } as Response;
      }
      const body = isReceivableListUrl(input)
        ? receivableListResponse(input, receivables)
        : String(input).includes("/finance/workspace")
          ? workspace
          : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/financeiro"]}>
        <App />
      </MemoryRouter>,
    );
    const checkbox = (name: string) =>
      screen.getByRole("checkbox", { name: `Selecionar parcela de ${name}` });
    const selectAll = () =>
      screen.getByRole("checkbox", { name: "Selecionar todas" });
    await screen.findByText("Cliente 02");
    fireEvent.click(checkbox("Cliente 02"));
    expect(screen.getByText("1 parcela selecionada")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    await screen.findByText("Cliente 26");
    expect(selectAll()).not.toBeChecked();
    // Marcar todas soma a página à seleção, sem perder a parcela da página 1.
    fireEvent.click(selectAll());
    expect(screen.getByText("6 parcelas selecionadas")).toBeInTheDocument();
    expect(selectAll()).toBeChecked();
    // Desmarcar tira só as da página.
    fireEvent.click(selectAll());
    expect(screen.getByText("1 parcela selecionada")).toBeInTheDocument();
    expect(checkbox("Cliente 26")).not.toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /Anterior/ }));
    await screen.findByText("Cliente 02");
    expect(checkbox("Cliente 02")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    await screen.findByText("Cliente 26");
    fireEvent.click(selectAll());
    expect(screen.getByText("6 parcelas selecionadas")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Renegociar" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Renegociar parcelas",
    });
    fireEvent.change(within(dialog).getByLabelText("Motivo da renegociação"), {
      target: { value: "Cliente pediu para parcelar" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(renegotiations).toHaveLength(1));
    expect(
      [
        ...(renegotiations[0] as { receivableIds: string[] }).receivableIds,
      ].sort(),
    ).toEqual([1, 25, 26, 27, 28, 29].map((index) => receivables[index]!.id));
  });
});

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
  isPayableListUrl,
  payableListResponse,
} from "../../test-support/payable-list";

const clinicId = "11111111-1111-4111-8111-111111111111";

function login() {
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
}

function workspaceWith(lists: {
  payables?: unknown[];
  commissions?: unknown[];
}) {
  return {
    summary: {
      openInCents: 0,
      overdueInCents: 0,
      paidThisMonthInCents: 0,
      receivables: [],
    },
    categories: [],
    costCenters: [],
    payables: lists.payables ?? [],
    payableOpenInCents: 0,
    payableOverdueInCents: 0,
    paidExpensesThisMonthInCents: 0,
    cashBalanceThisMonthInCents: 0,
    commissionRules: [],
    commissions: lists.commissions ?? [],
    commissionOpenInCents: 0,
    paidCommissionsThisMonthInCents: 0,
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

describe("payables and commissions pagination on the server", () => {
  it("asks the server for each page of payables, shows the server totals and goes back to page 1 on a filter", async () => {
    login();
    const payables = Array.from({ length: 30 }, (_, index) => ({
      id: `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`,
      clinicId,
      description: `Conta ${pad(index + 1)}`,
      supplier: index < 12 ? "Fornecedor Norte" : "Fornecedor Sul",
      categoryId: "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1",
      categoryName: "Operacional",
      dueDate: `2041-01-${pad(index + 1)}`,
      amountInCents: 1000,
      status: "open",
      overdue: false,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-01T12:00:00.000Z",
    }));
    const workspace = workspaceWith({ payables });
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      urls.push(`${init?.method ?? "GET"} ${url}`);
      const body = isPayableListUrl(input)
        ? payableListResponse(input, workspace)
        : url.includes("/finance/workspace")
          ? workspace
          : url.includes("/pay")
            ? { ...payables[0], status: "paid" }
            : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/financeiro?aba=contas-a-pagar"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Conta 01")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 30 contas")).toBeInTheDocument();
    expect(screen.queryByText("Conta 26")).not.toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/finance/payables/page?offset=0&limit=25"),
      ),
    ).toBe(true);
    // Totais do grupo e resumo do topo vêm do servidor, não da página.
    const upcoming = screen.getByRole("region", { name: /^A vencer/ });
    expect(upcoming.querySelector("h3")?.textContent).toBe("A vencer30");
    expect(
      within(upcoming).getByText(/300,00/, {
        selector: ".payables-group-total",
      }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("list", {
      name: "Resumo das contas a pagar",
    });
    expect(within(summary).getAllByRole("listitem")[2]?.textContent).toMatch(
      /^Total em aberto.*300,00.*30 contas$/,
    );
    expect(urls.some((url) => url.includes("/finance/payables/summary"))).toBe(
      true,
    );

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Conta 26")).toBeInTheDocument();
    expect(screen.getByText("Página 2 de 2 · 30 contas")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/finance/payables/page?offset=25&limit=25"),
      ),
    ).toBe(true);

    // Busca nova: o servidor filtra e conta de novo e a lista volta à página 1.
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Buscar conta a pagar" }),
      { target: { value: "norte" } },
    );
    expect(await screen.findByText("Conta 01")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: /^A vencer/ }).querySelector("h3")
          ?.textContent,
      ).toBe("A vencer12"),
    );
    expect(screen.queryByText(/^Página \d/)).not.toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith(
          "/finance/payables/page?search=norte&allPaid=true&offset=0&limit=25",
        ),
      ),
    ).toBe(true);
    expect(screen.queryByText("Conta 26")).not.toBeInTheDocument();

    // Depois de pagar, a página e o resumo são pedidos de novo.
    const pages = urls.filter((url) =>
      url.includes("/finance/payables/page"),
    ).length;
    const summaries = urls.filter((url) =>
      url.includes("/finance/payables/summary"),
    ).length;
    fireEvent.click(screen.getByRole("button", { name: "Pagar Conta 01" }));
    const dialog = await screen.findByRole("dialog", { name: "Pagar despesa" });
    // Abrir o modal renderiza a página de novo, mas não pede o resumo outra vez.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      urls.filter((url) => url.includes("/finance/payables/summary")).length,
    ).toBe(summaries);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirmar pagamento" }),
    );
    await waitFor(() =>
      expect(
        urls.filter((url) => url.includes("/finance/payables/page")).length,
      ).toBeGreaterThan(pages),
    );
    await waitFor(() =>
      expect(
        urls.filter((url) => url.includes("/finance/payables/summary")).length,
      ).toBeGreaterThan(summaries),
    );
    expect(
      urls.some((url) => url.startsWith("POST ") && url.includes("/pay")),
    ).toBe(true);
  });

  it("pages the commissions on the server with the linked expense of each row", async () => {
    login();
    const commissions = Array.from({ length: 30 }, (_, index) => ({
      id: `88888888-8888-4888-8888-${String(index).padStart(12, "0")}`,
      clinicId,
      professionalId: "99999999-9999-4999-8999-999999999999",
      professionalName: `Profissional ${pad(index + 1)}`,
      appointmentId: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`,
      competence: "2041-01",
      baseAmountInCents: 10000,
      percentage: 10,
      amountInCents: 1000,
      status: "open",
      createdAt: "2026-01-01T12:00:00.000Z",
    }));
    const workspace = workspaceWith({
      commissions,
      payables: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          description: "Comissão vinculada",
          categoryName: "Comissões",
          dueDate: "2041-01-10",
          amountInCents: 1000,
          status: "open",
          overdue: false,
          commissionId: commissions[0]!.id,
        },
      ],
    });
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      const body = isPayableListUrl(input)
        ? payableListResponse(input, workspace)
        : url.includes("/finance/workspace")
          ? workspace
          : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/financeiro"]}>
        <App />
      </MemoryRouter>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Comissões (30)" }),
    );
    expect(await screen.findByText("Profissional 01")).toBeInTheDocument();
    expect(
      screen.getByText("Página 1 de 2 · 30 comissões"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Profissional 26")).not.toBeInTheDocument();
    // A despesa vinculada vem marcada na própria linha da página.
    expect(screen.getAllByText("Baixa pela despesa vinculada")).toHaveLength(1);
    expect(
      urls.some((url) =>
        url.endsWith("/finance/commissions/page?offset=0&limit=25"),
      ),
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Profissional 26")).toBeInTheDocument();
    expect(
      screen.getByText("Página 2 de 2 · 30 comissões"),
    ).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/finance/commissions/page?offset=25&limit=25"),
      ),
    ).toBe(true);
  });
});

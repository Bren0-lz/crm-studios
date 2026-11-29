import {
  BRANCH_HEADER,
  type Receivable,
  filterReceivablePage,
  paginateArray,
  receivablePageQuerySchema,
} from "@crm/contracts";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

const patient = {
  id: "99999999-9999-4999-8999-999999999999",
  clinicId: "11111111-1111-4111-8111-111111111111",
  recordNumber: "PAC-00001",
  fullName: "Helena Almeida",
  phone: "11987654321",
  whatsapp: "11987654321",
  email: "helena@example.com",
  tags: [],
  status: "active",
  createdAt: "2026-01-01T12:00:00.000Z",
  updatedAt: "2026-01-01T12:00:00.000Z",
};

const year = new Date().getFullYear();

function receivable(
  id: string,
  input: Partial<Receivable> & Pick<Receivable, "description" | "dueDate">,
): Receivable {
  return {
    id,
    clinicId: patient.clinicId,
    patientId: patient.id,
    patientName: patient.fullName,
    installmentNumber: 1,
    installmentCount: 1,
    amountInCents: 16000,
    status: "open",
    overdue: false,
    createdAt: "2026-01-01T12:00:00.000Z",
    updatedAt: "2026-01-01T12:00:00.000Z",
    source: "manual",
    ...input,
  };
}

/** Responde a ficha; as parcelas vêm só da rota paginada, filtradas como no servidor. */
function mockRecord(receivables: Receivable[], pageRequests: string[] = []) {
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = new URL(String(input), "http://localhost");
    let body: unknown = [];
    if (url.pathname.endsWith(`/patients/${patient.id}`)) body = patient;
    else if (url.pathname.endsWith("/finance/receivables/page")) {
      pageRequests.push(
        `${url.search}|${new Headers(init?.headers).get(BRANCH_HEADER) ?? ""}`,
      );
      const query = receivablePageQuerySchema.parse(
        Object.fromEntries(url.searchParams),
      );
      body = paginateArray(
        filterReceivablePage(receivables, query).items,
        query,
      );
    } else if (url.pathname.endsWith("/finance/summary"))
      throw new Error("a ficha não deve ler o resumo financeiro inteiro");
    return { ok: true, status: 200, json: async () => body } as Response;
  });
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

async function openFinanceTab() {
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
  render(
    <MemoryRouter initialEntries={[`/clientes/${patient.id}`]}>
      <App />
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole("tab", { name: "Financeiro" }));
  return screen.getByRole("tabpanel");
}

describe("histórico de pagamentos na ficha do cliente (EN12)", () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("copia o histórico com os filtros aplicados e avisa", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    const pageRequests: string[] = [];
    mockRecord(
      [
        receivable("r1", {
          description: "Pilates 2x · 1/3",
          installmentCount: 3,
          dueDate: `${year}-01-05`,
          status: "paid",
        }),
        receivable("r2", {
          description: "Pilates 2x · 2/3",
          installmentNumber: 2,
          installmentCount: 3,
          dueDate: `${year}-02-05`,
          overdue: true,
        }),
        receivable("r3", {
          description: "Comanda",
          amountInCents: 5000,
          dueDate: `${year}-02-10`,
          status: "cancelled",
        }),
        receivable("r4", {
          description: "Pilates 2x · 3/3",
          installmentNumber: 3,
          installmentCount: 3,
          dueDate: `${year}-03-05`,
        }),
      ],
      pageRequests,
    );
    const panel = await openFinanceTab();
    expect(await within(panel).findByText("Comanda")).toBeInTheDocument();
    // Só as parcelas do cliente, de todas as filiais, pela rota paginada.
    expect(pageRequests[0]).toContain(`patientId=${patient.id}`);
    expect(pageRequests[0]).toContain("limit=100");
    expect(pageRequests[0]).toMatch(/\|all$/);

    fireEvent.click(within(panel).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenLastCalledWith(
      [
        "*Helena Almeida*",
        "• Pilates 2x · 1/3 — R$ 160,00 — vence 05/jan — Paga",
        "• Pilates 2x · 2/3 — R$ 160,00 — vence 05/fev — Vencida",
        "• Pilates 2x · 3/3 — R$ 160,00 — vence 05/mar — Em aberto",
        "*Total em atraso: R$ 160,00*",
      ].join("\n"),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Copiado!");

    // Filtro "Vencidas": a lista e o texto copiado só têm a vencida.
    fireEvent.click(within(panel).getByRole("button", { name: "Vencidas" }));
    await waitFor(() =>
      expect(within(panel).queryByText("Comanda")).toBeNull(),
    );
    expect(pageRequests.at(-1)).toContain("situation=overdue");
    expect(within(panel).getByText("Pilates 2x · 2/3")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText).toHaveBeenLastCalledWith(
      [
        "*Helena Almeida*",
        "• Pilates 2x · 2/3 — R$ 160,00 — vence 05/fev — Vencida",
        "*Total em atraso: R$ 160,00*",
      ].join("\n"),
    );

    // Período pelo vencimento: "Todas" de março em diante.
    fireEvent.click(within(panel).getByRole("button", { name: "Todas" }));
    fireEvent.change(within(panel).getByLabelText("Vencimento de"), {
      target: { value: `${year}-03-01` },
    });
    await waitFor(() =>
      expect(within(panel).queryByText("Pilates 2x · 2/3")).toBeNull(),
    );
    expect(pageRequests.at(-1)).toContain(`from=${year}-03-01`);
    fireEvent.click(within(panel).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(3));
    expect(writeText).toHaveBeenLastCalledWith(
      [
        "*Helena Almeida*",
        "• Pilates 2x · 3/3 — R$ 160,00 — vence 05/mar — Em aberto",
        "*Total em atraso: R$ 0,00*",
      ].join("\n"),
    );

    // Período invertido: avisa sem consultar.
    const requests = pageRequests.length;
    fireEvent.change(within(panel).getByLabelText("Vencimento até"), {
      target: { value: `${year}-02-01` },
    });
    expect(
      await within(panel).findByText(
        "A data final deve ser posterior à inicial.",
      ),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Copiar" }),
    ).toBeDisabled();
    expect(pageRequests).toHaveLength(requests);
  });

  it("busca todas as páginas do cliente para copiar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    stubClipboard(writeText);
    const pageRequests: string[] = [];
    mockRecord(
      Array.from({ length: 120 }, (_, index) =>
        receivable(`r${index}`, {
          description: `Aula ${index + 1}`,
          dueDate: `${year}-01-01`,
          status: "paid",
          createdAt: `2026-01-01T12:00:00.${String(index).padStart(3, "0")}Z`,
        }),
      ),
      pageRequests,
    );
    const panel = await openFinanceTab();
    expect(await within(panel).findByText("Aula 120")).toBeInTheDocument();
    expect(pageRequests).toHaveLength(2);
    expect(pageRequests[1]).toContain("offset=100");
    expect(panel).toHaveTextContent("120 parcelas");
    fireEvent.click(within(panel).getByRole("button", { name: "Copiar" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = String(writeText.mock.calls[0]?.[0]);
    expect(
      text.split("\n").filter((line) => line.startsWith("• ")),
    ).toHaveLength(120);
  });

  it("mostra erro quando a área de transferência falha", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("negado"));
    stubClipboard(writeText);
    mockRecord([
      receivable("r1", { description: "Avaliação", dueDate: `${year}-01-05` }),
    ]);
    const panel = await openFinanceTab();
    expect(await within(panel).findByText("Avaliação")).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole("button", { name: "Copiar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível copiar o histórico de pagamentos.",
    );
    expect(screen.queryByText("Copiado!")).toBeNull();
  });
});

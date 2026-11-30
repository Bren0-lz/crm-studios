import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import {
  buildEventIndicators,
  type CommercialEventDetail,
  type EventImportAnalysis,
} from "@crm/contracts";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";

const eventId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const event: CommercialEventDetail = {
  id: eventId,
  clinicId: "clinic",
  name: "Aulão de Pilates",
  startsAt: "2039-06-10T13:00:00.000Z",
  participantCount: 0,
  createdAt: "2039-01-01T00:00:00Z",
  updatedAt: "2039-01-01T00:00:00Z",
  participants: [],
  indicators: buildEventIndicators([]),
};
const row = (
  line: number,
  fullName: string,
  phone: string,
  extra: Partial<EventImportAnalysis["rows"][number]> = {},
) => ({
  line,
  fullName,
  phone,
  status: "valid" as const,
  errors: [],
  ...extra,
});

describe("prévia de duplicados ao importar participantes (EV6)", () => {
  it("mostra já clientes e repetidos antes de gravar e conta só quem será importado", async () => {
    localStorage.setItem("crm.auth.token", "test-token");
    localStorage.setItem(
      "crm.auth.user",
      storedUser({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Aryana",
        email: "admin@example.com",
        role: "owner",
      }),
    );
    const preview: EventImportAnalysis = {
      columns: [
        { index: 0, title: "Nome", samples: ["Ana"] },
        { index: 1, title: "Telefone", samples: ["11988880010"] },
      ],
      mapping: ["fullName", "phone"],
      rows: [
        row(2, "Ana", "11988880010", { plan: "create" }),
        row(3, "Bia", "11988880001", {
          plan: "link",
          warnings: ["Já é cliente: Bia Cliente. Entra ligado ao cadastro."],
        }),
        row(4, "Caio", "11988880002", {
          plan: "skip",
          warnings: [
            "Já participa do evento: Caio Participante. Não será importada.",
          ],
        }),
        row(5, "Ana de novo", "11988880010", {
          plan: "skip",
          warnings: ["Repete a linha 2. Não será importada."],
        }),
      ],
      errors: [],
      totals: { valid: 4, error: 0 },
    };
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      const body = url.endsWith("/import/preview")
        ? preview
        : url.endsWith(`/events/${eventId}/import`)
          ? { created: 1, linked: 1, skipped: 2, errors: 0 }
          : url.endsWith(`/events/${eventId}`)
            ? event
            : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={[`/eventos/${eventId}`]}>
        <App />
      </MemoryRouter>,
    );
    const open = await screen.findByRole("button", {
      name: "Importar participantes",
    });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const dialog = await screen.findByRole("dialog", {
      name: "Importar participantes",
    });
    fireEvent.change(
      within(dialog).getByLabelText("Planilha de participantes"),
      { target: { files: [new File(["Nome;Telefone\n"], "lista.csv")] } },
    );
    const confirm = await within(dialog).findByRole("button", {
      name: "Importar 2 participantes",
    });
    expect(within(dialog).getByText("1 já cliente")).toBeVisible();
    expect(within(dialog).getByText("2 repetidas")).toBeVisible();
    expect(
      within(dialog).getByText(
        "Já é cliente: Bia Cliente. Entra ligado ao cadastro.",
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByText(
        "Já participa do evento: Caio Participante. Não será importada.",
      ),
    ).toBeVisible();
    expect(
      within(dialog).getByText("Repete a linha 2. Não será importada."),
    ).toBeVisible();
    expect(within(dialog).getAllByText("Repetida")).toHaveLength(2);
    expect(within(dialog).getByText("Já cliente")).toBeVisible();
    // Nada foi gravado só com a prévia.
    expect(
      vi
        .mocked(fetch)
        .mock.calls.some(([url]) =>
          String(url).endsWith(`/events/${eventId}/import`),
        ),
    ).toBe(false);
    fireEvent.click(confirm);
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "1 participante novo, 1 já cliente vinculado, 2 ignorados por já estarem no evento e 0 com erro.",
    );
  });

  it("não deixa importar quando todas as linhas válidas são repetidas", async () => {
    localStorage.setItem("crm.auth.token", "test-token");
    localStorage.setItem(
      "crm.auth.user",
      storedUser({
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Aryana",
        email: "admin@example.com",
        role: "owner",
      }),
    );
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      const body = url.endsWith("/import/preview")
        ? {
            columns: [
              { index: 0, title: "Telefone", samples: ["11988880002"] },
            ],
            mapping: ["phone"],
            rows: [
              row(2, "", "11988880002", {
                plan: "skip",
                warnings: ["Já participa do evento: Caio. Não será importada."],
              }),
            ],
            errors: [],
            totals: { valid: 1, error: 0 },
          }
        : url.endsWith(`/events/${eventId}`)
          ? event
          : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={[`/eventos/${eventId}`]}>
        <App />
      </MemoryRouter>,
    );
    const open = await screen.findByRole("button", {
      name: "Importar participantes",
    });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const dialog = await screen.findByRole("dialog", {
      name: "Importar participantes",
    });
    fireEvent.change(
      within(dialog).getByLabelText("Planilha de participantes"),
      { target: { files: [new File(["Telefone\n"], "lista.csv")] } },
    );
    expect(
      await within(dialog).findByRole("button", {
        name: "Importar 0 participantes",
      }),
    ).toBeDisabled();
  });
});

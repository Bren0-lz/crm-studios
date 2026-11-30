import type { CommercialEvent, ContactSuggestion } from "@crm/contracts";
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
import {
  relationshipSettingsFixture,
  storedUser,
} from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";
import { pagedResponse } from "../../test-support/paged-list";
import { patientOptionsPageResponse } from "../../test-support/patient-options";
import { suggestionListResponse } from "../../test-support/suggestion-list";

const pilatesId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function signIn() {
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
}

const two = (index: number) => String(index).padStart(2, "0");
const json = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as Response;

/** Prova mínima da rodada: 30 itens, "Página 1 de 2", "Próxima" pede `offset=25`. */
async function expectTwoPages(
  region: HTMLElement,
  urls: string[],
  route: string,
  rowsOf: (region: HTMLElement) => HTMLElement[],
) {
  await waitFor(() => expect(rowsOf(region)).toHaveLength(25));
  expect(within(region).getByText(/Página 1 de 2/)).toBeInTheDocument();
  fireEvent.click(within(region).getByRole("button", { name: /Próxima/ }));
  await waitFor(() => expect(rowsOf(region)).toHaveLength(5));
  expect(
    urls.some((url) => url.includes(route) && url.includes("offset=25")),
  ).toBe(true);
}

describe("PG9: paginação no servidor", () => {
  it("pagina os eventos e o filtro de serviço volta à página 1", async () => {
    signIn();
    const events: CommercialEvent[] = Array.from(
      { length: 30 },
      (_, index) => ({
        id: `ev-${two(index)}`,
        clinicId: "clinic",
        name: `Evento ${two(index)}`,
        startsAt: new Date(Date.UTC(2039, 0, 30 - index, 12)).toISOString(),
        participantCount: 0,
        ...(index < 10 ? { serviceId: pilatesId, serviceName: "Pilates" } : {}),
        createdAt: "2039-01-01T00:00:00Z",
        updatedAt: "2039-01-01T00:00:00Z",
      }),
    );
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/events/page")) {
        const serviceId = new URL(url, "http://localhost").searchParams.get(
          "serviceId",
        );
        return json(
          pagedResponse(
            url,
            serviceId
              ? events.filter((item) => item.serviceId === serviceId)
              : events,
          ),
        );
      }
      if (url.endsWith("/services"))
        return json([{ id: pilatesId, name: "Pilates", active: true }]);
      if (url.includes("branding"))
        return json({ name: "Studio", timezone: "America/Sao_Paulo" });
      return json([]);
    });
    render(
      <MemoryRouter initialEntries={["/eventos"]}>
        <App />
      </MemoryRouter>,
    );
    const region = await screen.findByRole("region", {
      name: "Lista de eventos",
    });
    const rows = (element: HTMLElement) =>
      within(element).queryAllByRole("heading", { level: 3 });
    await expectTwoPages(region, urls, "/events/page", rows);
    fireEvent.change(within(region).getByLabelText("Serviço"), {
      target: { value: pilatesId },
    });
    await waitFor(() => expect(rows(region)).toHaveLength(10));
    expect(within(region).getByText(/Página 1 de 1/)).toBeInTheDocument();
    expect(urls.at(-1)).toContain(`serviceId=${pilatesId}&offset=0`);
  });

  it("pagina a lista de clientes de Prontuários com busca no servidor", async () => {
    signIn();
    const patients = Array.from({ length: 30 }, (_, index) => ({
      id: `p-${two(index)}`,
      fullName: `Cliente ${two(index)}`,
    }));
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      return json(patientOptionsPageResponse(url, patients) ?? []);
    });
    render(
      <MemoryRouter initialEntries={["/prontuarios"]}>
        <App />
      </MemoryRouter>,
    );
    const region = await screen.findByRole("region", { name: "Clientes" });
    const rows = (element: HTMLElement) =>
      within(element).queryAllByRole("button", { name: /^Cliente/ });
    await expectTwoPages(region, urls, "/patients/options/page", rows);
    fireEvent.change(within(region).getByLabelText("Buscar cliente"), {
      target: { value: "cliente 1" },
    });
    await waitFor(() => expect(rows(region)).toHaveLength(10));
    expect(urls.at(-1)).toContain("search=cliente+1&offset=0");
  });

  it("pagina os contatos sugeridos por cliente e filtra o motivo no servidor", async () => {
    signIn();
    const suggestions: ContactSuggestion[] = Array.from(
      { length: 30 },
      (_, index) => ({
        patientId: `p-${two(index)}`,
        patientName: `Cliente ${two(index)}`,
        phone: "11999990000",
        reason: index < 4 ? "plan_expiring" : "single_no_return",
        referenceKey: `ref-${index}`,
        detail: "Detalhe",
        priority: index,
      }),
    );
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("/relationship/settings"))
        return json(relationshipSettingsFixture());
      return json(suggestionListResponse(url, suggestions) ?? []);
    });
    render(
      <MemoryRouter initialEntries={["/relacionamento"]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByText("Cliente 00");
    const region = document.querySelector<HTMLElement>(".plans-panel")!;
    const rows = (element: HTMLElement) =>
      Array.from(element.querySelectorAll<HTMLElement>("article"));
    await expectTwoPages(region, urls, "/relationship/suggestions/page", rows);
    fireEvent.click(
      within(screen.getByRole("group", { name: "Situação" })).getByRole(
        "button",
        { name: /Plano acabando\s*4/ },
      ),
    );
    await waitFor(() => expect(rows(region)).toHaveLength(4));
    expect(urls.at(-1)).toContain("reason=plan_expiring&offset=0");
  });
});

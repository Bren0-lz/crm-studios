import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";
import {
  isPatientListUrl,
  patientListResponse,
} from "../../test-support/patient-list";

describe("patients pagination on the server", () => {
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
    const patients = Array.from({ length: 30 }, (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      clinicId: "11111111-1111-4111-8111-111111111111",
      recordNumber: `P-${index}`,
      fullName: `Cliente ${String(index + 1).padStart(2, "0")}`,
      phone: "11987654321",
      status: index < 3 ? "inactive" : "active",
      tags: index < 4 ? ["VIP"] : [],
    }));
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      urls.push(String(input));
      const body = isPatientListUrl(input)
        ? patientListResponse(input, patients)
        : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/clientes"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Cliente 01")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 30 clientes")).toBeInTheDocument();
    expect(screen.queryByText("Cliente 26")).not.toBeInTheDocument();
    // A tela não baixa mais a lista inteira.
    expect(urls.some((url) => /\/patients(\?|$)/.test(url))).toBe(false);
    expect(
      urls.some((url) => url.endsWith("/patients/page?offset=0&limit=25")),
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Cliente 26")).toBeInTheDocument();
    expect(screen.getByText("Página 2 de 2 · 30 clientes")).toBeInTheDocument();
    expect(
      urls.some((url) => url.endsWith("/patients/page?offset=25&limit=25")),
    ).toBe(true);

    // Filtro novo: o servidor conta de novo e a lista volta à página 1.
    fireEvent.click(screen.getByRole("button", { name: /Filtros/ }));
    fireEvent.click(screen.getByRole("button", { name: "Ativos" }));
    expect(await screen.findByText("Cliente 04")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 27 clientes")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/patients/page?status=active&offset=0&limit=25"),
      ),
    ).toBe(true);
    expect(screen.getByText("de 30 clientes")).toBeInTheDocument();
    fireEvent.change(
      screen.getByRole("combobox", { name: "Itens por página" }),
      {
        target: { value: "10" },
      },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Página 3" }));
    expect(await screen.findByText("Cliente 24")).toBeInTheDocument();
    expect(urls).toContainEqual(
      expect.stringContaining("status=active&offset=20&limit=10"),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: "Itens por página" }),
      {
        target: { value: "50" },
      },
    );
    expect(await screen.findByText("Cliente 04")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 1 · 27 clientes")).toBeInTheDocument();
    expect(urls).toContainEqual(
      expect.stringContaining("status=active&offset=0&limit=50"),
    );
    // Contagem dos chips vem do servidor, não da página.
    expect(urls.some((url) => url.includes("/patients/tag-counts"))).toBe(true);
  });
});

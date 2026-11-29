import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../../App";
import { storedUser } from "../../test-support/legacy-fixtures";
import "../../test-support/legacy-setup";
import { planListOr } from "../../test-support/plan-list";

// PG5: a página Planos pede cada página ao servidor e as métricas numa rota própria.
describe("plans pagination on the server", () => {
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
    const plans = Array.from({ length: 30 }, (_, index) => ({
      id: `55555555-5555-4555-8555-${String(index).padStart(12, "0")}`,
      clinicId: "11111111-1111-4111-8111-111111111111",
      patientId: "99999999-9999-4999-8999-999999999999",
      patientName: `Cliente ${String(index + 1).padStart(2, "0")}`,
      serviceId: "77777777-7777-4777-8777-777777777777",
      serviceName: "Pilates",
      services: [],
      name: "Pilates 2x",
      kind: "fixed_package",
      totalSessions: 8,
      remainingSessions: 5,
      validFrom: "2026-01-01",
      validUntil: "2099-12-31",
      totalValueInCents: 40000,
      installments: 1,
      firstDueDate: "2026-01-05",
      // Os 3 primeiros estão pausados.
      status: index < 3 ? "paused" : "active",
      autoRenew: false,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-01T12:00:00.000Z",
    }));
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      urls.push(String(input));
      const body = String(input).includes("/plans")
        ? planListOr(input, plans)
        : [];
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/planos"]}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText("Cliente 01")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 30 planos")).toBeInTheDocument();
    expect(screen.queryByText("Cliente 26")).not.toBeInTheDocument();
    // A tela não baixa mais a lista inteira de planos.
    expect(urls.some((url) => /\/plans(\?|$)/.test(url))).toBe(false);
    expect(
      urls.some((url) => url.endsWith("/plans/page?offset=0&limit=25")),
    ).toBe(true);
    // Cartões e contagens vêm das métricas do servidor, não da página.
    expect(urls.some((url) => url.includes("/plans/metrics"))).toBe(true);
    expect(
      (await screen.findByText("planos ativos")).previousElementSibling
        ?.textContent,
    ).toBe("27");

    fireEvent.click(screen.getByRole("button", { name: /Próxima/ }));
    expect(await screen.findByText("Cliente 26")).toBeInTheDocument();
    expect(screen.getByText("Página 2 de 2 · 30 planos")).toBeInTheDocument();
    expect(
      urls.some((url) => url.endsWith("/plans/page?offset=25&limit=25")),
    ).toBe(true);

    // Filtro novo: o servidor conta de novo e a lista volta à página 1.
    const group = screen.getByRole("group", { name: "Situação" });
    fireEvent.click(within(group).getByRole("button", { name: /^Ativo/ }));
    expect(await screen.findByText("Cliente 04")).toBeInTheDocument();
    expect(screen.getByText("Página 1 de 2 · 27 planos")).toBeInTheDocument();
    expect(
      urls.some((url) =>
        url.endsWith("/plans/page?status=active&offset=0&limit=25"),
      ),
    ).toBe(true);
  });
});

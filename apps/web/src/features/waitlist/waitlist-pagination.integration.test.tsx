import {
  legacyPermissions,
  type AppModule,
  type WaitlistEntry,
} from "@crm/contracts";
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
import "../../test-support/legacy-setup";
import { waitlistListResponse } from "../../test-support/pending-list";

function signIn(modules: AppModule[]) {
  localStorage.setItem("crm.auth.token", "test-token");
  localStorage.setItem(
    "crm.auth.user",
    JSON.stringify({
      id: "55555555-5555-4555-8555-555555555555",
      fullName: "Rita Recepção",
      email: "rita@movimenta.local",
      role: "user",
      modules,
      editModules: modules,
      permissions: legacyPermissions("user", modules, modules),
    }),
  );
}

const entry = (index: number): WaitlistEntry => ({
  id: `w${String(index).padStart(2, "0")}`,
  clinicId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  patientId: `p${index}`,
  patientName: `Cliente ${String(index).padStart(2, "0")}`,
  patientPhone: "",
  kind: "service",
  serviceId: index < 20 ? "s1" : "s2",
  productId: null,
  itemName: index < 20 ? "Pilates" : "Dança",
  status: index % 3 === 0 ? "contacted" : "waiting",
  notes: "",
  createdAt: new Date(Date.UTC(2026, 9, 1, 12, index)).toISOString(),
  updatedAt: new Date(Date.UTC(2026, 9, 1, 12, index)).toISOString(),
  resolvedAt: null,
});

describe("Lista de espera paginada no servidor (PG8)", () => {
  it("mostra Página 1 de 2, Próxima pede offset 25 e o filtro volta à página 1", async () => {
    signIn(["waitlist"]);
    const entries = Array.from({ length: 30 }, (_, index) => entry(index));
    const urls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      urls.push(url);
      const body = url.includes("/waitlist/options")
        ? { services: [], products: [] }
        : (waitlistListResponse(url, entries) ?? []);
      return { ok: true, status: 200, json: async () => body } as Response;
    });
    render(
      <MemoryRouter initialEntries={["/lista-de-espera"]}>
        <App />
      </MemoryRouter>,
    );
    const list = await screen.findByRole("region", {
      name: "Clientes na lista de espera",
    });
    const rows = (count: number) =>
      waitFor(() =>
        expect(within(list).getAllByRole("row").slice(1)).toHaveLength(count),
      );
    await rows(25);
    expect(within(list).getByText(/Página 1 de 2/)).toBeInTheDocument();
    expect(within(list).getByText("30 entradas · na fila")).toBeInTheDocument();
    // A procura vem do resumo do servidor, não da página.
    const overview = screen.getByRole("region", { name: "Maior procura" });
    expect(
      within(overview).getByText("30 clientes na fila · 2 itens"),
    ).toBeInTheDocument();

    fireEvent.click(within(list).getByRole("button", { name: /Próxima/ }));
    await rows(5);
    expect(urls.some((url) => /\/waitlist\/page\?.*offset=25/.test(url))).toBe(
      true,
    );

    fireEvent.change(within(list).getByLabelText("Item"), {
      target: { value: "service:s2" },
    });
    await rows(10);
    expect(within(list).getByText(/Página 1 de 1/)).toBeInTheDocument();
    const last = urls.filter((url) => url.includes("/waitlist/page")).at(-1);
    expect(last).toContain("item=service%3As2");
    expect(last).toContain("offset=0");
  });
});

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { nextTestCpf } from "../../../../api/src/test-support/cpf.js";
import { actorId, clinicId, setupApi } from "../../test-support/api-server";
import { open } from "../../test-support/workflow-ui";

/** URLs de `GET /sales/history/page` pedidas pela tela, na ordem. */
const pageRequests = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([input]) => new URL(String(input), "http://localhost"))
    .filter((url) => url.pathname.endsWith("/sales/history/page"));

// PG7: "Vendas realizadas" paginadas no servidor (25 por página).
describe("vendas realizadas paginadas", () => {
  it("pages 30 sales on the server and goes back to page 1 when a filter changes", async () => {
    const { repository } = await setupApi();
    const patient = (fullName: string) =>
      repository.createPatient(clinicId, {
        cpf: nextTestCpf(),
        fullName,
        phone: "11988887777",
        tags: [],
      });
    const ana = await patient("Ana Paginada");
    const bruno = await patient("Bruno Paginado");
    const cream = await repository.createProduct(clinicId, actorId, {
      name: "Creme paginado",
      sku: "CREME-PG",
      unit: "un",
      costInCents: 1_000,
      salePriceInCents: 4_000,
      initialStock: 30,
    });
    for (let index = 0; index < 30; index += 1)
      await repository.createProductSale(clinicId, actorId, {
        patientId: index < 20 ? ana.id : bruno.id,
        items: [{ productId: cream.id, quantity: 1 }],
        settlement: "receivable",
        dueDate: "2099-01-10",
      });

    open("/vendas?aba=vendas");
    const history = await screen.findByRole("region", {
      name: "Vendas realizadas",
    });
    const rows = () => within(history).getAllByRole("row").slice(1);
    await waitFor(() => expect(rows()).toHaveLength(25));
    const nav = within(history).getByRole("navigation", {
      name: "Paginação das vendas",
    });
    expect(within(nav).getByText("Página 1 de 2 · 30 vendas")).toBeVisible();
    expect(
      await within(history).findByText("30 vendas no período"),
    ).toBeVisible();
    expect(pageRequests().at(-1)?.searchParams.get("offset")).toBe("0");
    expect(pageRequests().at(-1)?.searchParams.get("limit")).toBe("25");

    fireEvent.click(within(nav).getByRole("button", { name: /Próxima/ }));
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(pageRequests().at(-1)?.searchParams.get("offset")).toBe("25");
    expect(within(nav).getByText("Página 2 de 2 · 30 vendas")).toBeVisible();

    // A busca vai para o servidor e a lista volta à página 1.
    fireEvent.change(within(history).getByLabelText("Cliente"), {
      target: { value: "bruno" },
    });
    await waitFor(() => expect(rows()).toHaveLength(10));
    const last = pageRequests().at(-1)!;
    expect(last.searchParams.get("search")).toBe("bruno");
    expect(last.searchParams.get("offset")).toBe("0");
    expect(
      within(history).queryByRole("navigation", {
        name: "Paginação das vendas",
      }),
    ).toBeNull();
    expect(
      await within(history).findByText("10 vendas no período"),
    ).toBeVisible();
  });
});

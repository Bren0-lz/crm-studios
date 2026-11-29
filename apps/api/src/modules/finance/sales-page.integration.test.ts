import { saoPauloToday } from "@crm/contracts";
import { describe, expect, it } from "vitest";
import { nextTestCpf } from "../../test-support/cpf.js";
import {
  authenticatedApp,
  OWNER_ID,
} from "../../test-support/legacy-fixtures.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

// PG7: "Vendas realizadas" paginadas, resumo de vendas agregado e produtos sem as comandas.
describe("GET /sales/history/page, /sales/history/summary e /sales/summary", () => {
  it("pages 30 sales, filters and summarizes on the server and keeps the workspace", async () => {
    const { app, token, repository } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const today = saoPauloToday();
    const patient = (fullName: string) =>
      repository.createPatient(clinicId, {
        cpf: nextTestCpf(),
        fullName,
        phone: "11988887777",
        tags: [],
      });
    const ana = await patient("Pg7 Ana Rota");
    const bruno = await patient("Pg7 Bruno Rota");
    const product = await repository.createProduct(clinicId, OWNER_ID, {
      name: "Pg7 Sérum",
      sku: "PG7-SERUM",
      unit: "un",
      costInCents: 1_000,
      salePriceInCents: 2_500,
      initialStock: 30,
    });
    for (let index = 0; index < 30; index += 1)
      await repository.createProductSale(clinicId, OWNER_ID, {
        patientId: index < 20 ? ana.id : bruno.id,
        items: [{ productId: product.id, quantity: 1 }],
        settlement: "receivable",
        dueDate: today,
      });

    const first = await get(
      `/sales/history/page?search=Pg7&from=${today}&to=${today}&limit=25`,
    );
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({
      patientName: expect.stringMatching(/^Pg7/),
      items: [expect.objectContaining({ productId: product.id })],
    });
    const second = await get(
      `/sales/history/page?search=Pg7&from=${today}&to=${today}&offset=25&limit=25`,
    );
    expect(second.items).toHaveLength(5);
    expect(
      (
        await get(
          `/sales/history/page?search=${encodeURIComponent("pg7 bruno")}`,
        )
      ).total,
    ).toBe(10);

    expect(
      await get(
        `/sales/history/summary?search=${encodeURIComponent("Pg7 Ana")}&productId=${product.id}`,
      ),
    ).toMatchObject({
      count: 20,
      totalInCents: 50_000,
      periodCount: 20,
      products: [{ value: product.id, label: "Pg7 Sérum" }],
      sizes: [{ value: "none", label: "Sem tamanho" }],
    });

    const summary = await get(`/sales/summary?from=${today}&to=${today}`);
    expect(
      summary.topProducts.find(
        (item: { productId: string }) => item.productId === product.id,
      ),
    ).toMatchObject({ quantity: 30, revenueInCents: 75_000 });

    const products = await get("/inventory/products");
    expect(
      products.find((item: { id: string }) => item.id === product.id),
    ).toMatchObject({ name: "Pg7 Sérum", currentStock: 0 });
    expect(products[0]).not.toHaveProperty("tabs");

    // A rota antiga continua igual (a API externa lê as comandas do workspace).
    const workspace = await get("/inventory/workspace");
    expect(
      workspace.tabs.filter(
        (tab: { patientId: string }) =>
          tab.patientId === ana.id || tab.patientId === bruno.id,
      ),
    ).toHaveLength(30);

    const invalid = await app.inject({
      method: "GET",
      url: `/sales/history/page?from=2026-10-10&to=2026-10-01`,
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    const missing = await app.inject({
      method: "GET",
      url: "/sales/summary",
      headers,
    });
    expect(missing.statusCode).toBe(400);
    await app.close();
  });
});

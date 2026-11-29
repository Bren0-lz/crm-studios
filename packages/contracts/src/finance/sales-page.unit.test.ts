import { describe, expect, it } from "vitest";
import {
  filterSalesHistory,
  productSales,
  salesHistoryFilterSchema,
  salesHistoryQuerySchema,
  summarizeProductSales,
} from "./sales-page.js";
import type { PatientTab, Product } from "./types.js";

const tab = (overrides: Partial<PatientTab>): PatientTab => ({
  id: "t",
  clinicId: "c",
  patientId: "p",
  patientName: "Ana Souza",
  status: "closed",
  paymentStatus: "paid",
  totalInCents: 0,
  items: [],
  openedAt: "2026-10-10T12:00:00.000Z",
  closedAt: "2026-10-10T12:30:00.000Z",
  ...overrides,
});
const item = (productId: string, quantity: number, unit: number) => ({
  id: `${productId}-${quantity}`,
  productId,
  productName: productId === "a" ? "Creme" : "Óleo",
  quantity,
  unitPriceInCents: unit,
  unitCostInCents: 0,
  totalInCents: quantity * unit,
});
const october = { from: "2026-10-01", to: "2026-10-31" };
const filter = (input: Record<string, unknown>) =>
  salesHistoryFilterSchema.parse(input);

// Versão em memória de "Vendas realizadas" e do resumo (PG7); o SQL faz o mesmo.
describe("vendas de produtos (memória)", () => {
  it("lista vendas com produto no período, sem comandas abertas, da mais recente", () => {
    const tabs = [
      tab({ id: "1", items: [item("a", 1, 1000)] }),
      tab({ id: "2", status: "open", items: [item("a", 1, 1000)] }),
      tab({ id: "3", items: [] }),
      tab({
        id: "4",
        items: [item("a", 1, 1000)],
        closedAt: "2026-09-10T12:00:00.000Z",
      }),
      tab({
        id: "5",
        patientName: "Bruno Ávila",
        items: [item("b", 1, 500)],
        closedAt: "2026-10-11T12:00:00.000Z",
      }),
    ];
    expect(productSales(tabs, october).map((sale) => sale.id)).toEqual([
      "5",
      "1",
    ]);
    expect(
      productSales(tabs, { ...october, search: "AVILA" }).map(
        (sale) => sale.id,
      ),
    ).toEqual(["5"]);
    // Dia da clínica: 01h UTC de 1º/11 ainda é 31/10 em São Paulo.
    expect(
      productSales(
        [
          tab({
            id: "6",
            items: [item("a", 1, 1000)],
            closedAt: "2026-11-01T01:00:00.000Z",
          }),
        ],
        october,
      ).map((sale) => sale.id),
    ).toEqual(["6"]);
  });

  it("resume o período ignorando canceladas e ordena por receita", () => {
    const summary = summarizeProductSales(
      [
        tab({ id: "1", items: [item("a", 2, 1000), item("b", 1, 3000)] }),
        tab({ id: "2", items: [item("b", 1, 3000)] }),
        tab({ id: "3", status: "cancelled", items: [item("a", 9, 1000)] }),
      ],
      [{ id: "a", categoryId: "cat" }],
      october,
    );
    expect(summary).toMatchObject({
      totalInCents: 8000,
      salesCount: 2,
      itemsCount: 4,
      averageTicketInCents: 4000,
    });
    expect(summary.topProducts.map((entry) => entry.productId)).toEqual([
      "b",
      "a",
    ]);
    expect(summary.soldItems).toEqual([
      {
        productId: "a",
        productName: "Creme",
        categoryId: "cat",
        size: null,
        quantity: 2,
        revenueInCents: 2000,
      },
      {
        productId: "b",
        productName: "Óleo",
        categoryId: null,
        size: null,
        quantity: 2,
        revenueInCents: 6000,
      },
    ]);
  });

  it("filtra vendas por vendedor, produto e tamanho, situação e faixa de valor", () => {
    const sized = (size: "p" | "m") => ({ ...item("b", 1, 2000), size });
    const sales = [
      tab({
        id: "1",
        soldByUserId: "u1",
        soldByName: "Carla",
        items: [item("a", 2, 1000)],
        closedAt: "2026-10-10T12:03:00.000Z",
      }),
      tab({
        id: "2",
        soldByUserId: "u2",
        soldByName: "Bruno",
        paymentStatus: "receivable",
        items: [sized("p")],
        closedAt: "2026-10-10T12:02:00.000Z",
      }),
      tab({
        id: "3",
        status: "cancelled",
        paymentStatus: "cancelled",
        items: [sized("m")],
        closedAt: "2026-10-10T12:01:00.000Z",
      }),
    ];
    const product = { id: "b", sizes: ["p", "m", "g"] } as unknown as Product;
    const ids = (input: Record<string, unknown>) =>
      filterSalesHistory(
        sales,
        [product],
        filter({ ...october, ...input }),
      ).items.map((sale) => sale.id);
    expect(ids({})).toEqual(["1", "2", "3"]);
    expect(ids({ sellerId: "u1" })).toEqual(["1"]);
    expect(ids({ sellerId: "none" })).toEqual(["3"]);
    expect(ids({ status: "receivable" })).toEqual(["2"]);
    expect(ids({ status: "cancelled" })).toEqual(["3"]);
    expect(ids({ productId: "b" })).toEqual(["2", "3"]);
    expect(ids({ productId: "b", size: "m" })).toEqual(["3"]);
    expect(ids({ minInCents: 2000, maxInCents: 2000 })).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(ids({ minInCents: "2001" })).toEqual([]);

    const { summary } = filterSalesHistory(
      sales,
      [product],
      filter({ ...october, productId: "b", status: "receivable" }),
    );
    expect(summary).toMatchObject({
      count: 1,
      totalInCents: 2000,
      periodCount: 3,
    });
    expect(summary.sellers.map((option) => option.label)).toEqual([
      "Bruno",
      "Carla",
      "Sem registro",
    ]);
    expect(summary.products.map((option) => option.label)).toEqual([
      "Creme",
      "Óleo",
    ]);
    expect(summary.sizes.map((option) => option.label)).toEqual([
      "P",
      "M",
      "G",
    ]);
    expect(
      filterSalesHistory(sales, [product], filter(october)).summary.sizes,
    ).toEqual([]);
  });

  it("valida a query: vazios ignorados, período invertido recusado", () => {
    expect(
      salesHistoryQuerySchema.parse({ search: "", status: "", offset: "25" }),
    ).toEqual({ offset: 25, limit: 25 });
    expect(
      salesHistoryFilterSchema.safeParse({
        from: "2026-10-10",
        to: "2026-10-01",
      }).success,
    ).toBe(false);
  });
});

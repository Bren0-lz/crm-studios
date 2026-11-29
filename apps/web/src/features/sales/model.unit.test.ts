import type { Product } from "@crm/contracts";
import { describe, expect, it } from "vitest";
import {
  emptySalesHistoryFilters,
  hasSalesHistoryFilters,
  monthPeriod,
  salesHistoryParams,
  salesTabFromParam,
  sizeStockSummary,
  sizeStockText,
} from "./model";

const october = { from: "2026-10-01", to: "2026-10-31" };

describe("vendas de produtos", () => {
  it("reconhece só as sub-abas conhecidas de ?aba=", () => {
    expect(salesTabFromParam("resumo")).toBe("summary");
    expect(salesTabFromParam("comandas")).toBeNull();
    expect(salesTabFromParam("outra")).toBeNull();
    expect(salesTabFromParam(null)).toBeNull();
  });

  it("calcula o mês com o último dia correto", () => {
    expect(monthPeriod(new Date(2026, 1, 10))).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(monthPeriod(new Date(2026, 0, 10), -1)).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
  });
});

describe("estoque por tamanho", () => {
  const shirt = {
    currentStock: 40,
    restockAlertAt: 3,
    sizes: ["P", "M", "G", "XG"],
    sizeStock: [
      { size: "P", currentStock: 4 },
      { size: "M", currentStock: 10 },
      { size: "G", currentStock: 0 },
      { size: "XG", currentStock: 2 },
      { size: null, currentStock: 24 },
    ],
  } as unknown as Product;

  it("marca cada tamanho como esgotado, a repor ou em dia", () => {
    expect(
      sizeStockSummary(shirt).map(({ label, stock, state }) => [
        label,
        stock,
        state,
      ]),
    ).toEqual([
      ["P", 4, "ok"],
      ["M", 10, "ok"],
      ["G", 0, "sold_out"],
      ["XG", 2, "restock"],
      ["Sem tamanho", 24, "ok"],
    ]);
    expect(sizeStockText(shirt)).toBe(
      "P: 4 · M: 10 · G: 0 · XG: 2 · Sem tamanho: 24",
    );
  });

  it("não marca tamanhos quando o produto todo está sem estoque", () => {
    const empty = {
      ...shirt,
      currentStock: 0,
      sizeStock: shirt.sizeStock.map((entry) => ({
        ...entry,
        currentStock: 0,
      })),
    } as Product;
    expect(sizeStockSummary(empty).every((entry) => entry.state === "ok")).toBe(
      true,
    );
  });
});

describe("filtros de vendas realizadas", () => {
  it("leva período, busca e filtros para a query do servidor", () => {
    expect(
      salesHistoryParams(october, "ana", {
        ...emptySalesHistoryFilters,
        seller: "u1",
        size: "m",
        minInCents: 0,
      }),
    ).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
      search: "ana",
      sellerId: "u1",
      productId: "",
      size: "",
      status: undefined,
      minInCents: 0,
      maxInCents: undefined,
    });
    expect(
      salesHistoryParams(october, "", {
        ...emptySalesHistoryFilters,
        product: "b",
        size: "m",
        status: "paid",
      }),
    ).toMatchObject({ productId: "b", size: "m", status: "paid" });
    expect(hasSalesHistoryFilters(emptySalesHistoryFilters)).toBe(false);
    expect(
      hasSalesHistoryFilters({ ...emptySalesHistoryFilters, minInCents: 0 }),
    ).toBe(true);
  });
});

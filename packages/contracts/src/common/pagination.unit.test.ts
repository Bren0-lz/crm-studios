import { describe, expect, it } from "vitest";
import { leadPageSchema } from "../commercial/board.js";
import { LIST_PAGE_SIZE, listPageSchema, paginateArray } from "./pagination.js";

describe("paginação por deslocamento (PG1)", () => {
  it("lê offset e limit da query string com padrão de 25 itens", () => {
    expect(listPageSchema.parse({})).toEqual({ offset: 0, limit: 25 });
    expect(LIST_PAGE_SIZE).toBe(25);
    expect(listPageSchema.parse({ offset: "25", limit: "10" })).toEqual({
      offset: 25,
      limit: 10,
    });
  });

  it("recusa limit fora de 1..100 e offset fora de 0..100000", () => {
    for (const query of [
      { limit: "0" },
      { limit: "101" },
      { offset: "-1" },
      { offset: "100001" },
      { offset: "1.5" },
    ])
      expect(listPageSchema.safeParse(query).success).toBe(false);
    expect(listPageSchema.parse({ offset: "100000", limit: "100" })).toEqual({
      offset: 100_000,
      limit: 100,
    });
  });

  it("o funil reaproveita a paginação mantendo o padrão de 30 cartões", () => {
    expect(leadPageSchema.parse({})).toEqual({ offset: 0, limit: 30 });
    expect(leadPageSchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(leadPageSchema.safeParse({ offset: "100001" }).success).toBe(false);
  });

  it("paginateArray fatia a lista e informa o total", () => {
    const items = Array.from({ length: 30 }, (_, index) => index);
    const first = paginateArray(items, { offset: 0, limit: 25 });
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    const second = paginateArray(items, { offset: 25, limit: 25 });
    expect(second.items).toEqual([25, 26, 27, 28, 29]);
    expect(second.total).toBe(30);
    expect(paginateArray(items, { offset: 40, limit: 25 })).toEqual({
      items: [],
      total: 30,
      offset: 40,
      limit: 25,
    });
  });
});

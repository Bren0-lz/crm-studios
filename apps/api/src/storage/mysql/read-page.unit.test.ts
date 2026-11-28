import { describe, expect, it } from "vitest";
import type { Queryable } from "../../infrastructure/mysql-client.js";
import { toMysqlSql } from "../../infrastructure/mysql-client.js";
import { readPage } from "./sql.js";

function fakeClient(total: unknown, rows: unknown[]) {
  const calls: Array<{ sql: string; params: readonly unknown[] }> = [];
  const client: Queryable = {
    async query<T>(sql: string, params: readonly unknown[] = []) {
      calls.push({ sql, params });
      const result = calls.length === 1 ? [{ total }] : rows;
      return { rows: result as T[], rowCount: result.length };
    },
  };
  return { client, calls };
}

const countSql = "SELECT COUNT(*) AS total FROM items WHERE clinic_id = $1";
const rowsSql = "SELECT id FROM items WHERE clinic_id = $1 ORDER BY name, id";

describe("readPage (PG1)", () => {
  it("conta com os filtros e lê só a página com LIMIT/OFFSET em parâmetros", async () => {
    const { client, calls } = fakeClient(30, [{ id: "a" }, { id: "b" }]);
    const page = await readPage<{ id: string }>(client, {
      countSql,
      rowsSql,
      params: ["clinic"],
      page: { offset: 25, limit: 25 },
    });
    expect(page).toEqual({
      items: [{ id: "a" }, { id: "b" }],
      total: 30,
      offset: 25,
      limit: 25,
    });
    expect(calls[0]).toEqual({ sql: countSql, params: ["clinic"] });
    expect(calls[1]!.sql).toBe(`${rowsSql} LIMIT $2 OFFSET $3`);
    expect(calls[1]!.params).toEqual(["clinic", 25, 25]);
    // Os `$n` viram `?` com inteiros na ordem certa para o mysql2.
    expect(toMysqlSql(calls[1]!.sql, calls[1]!.params)).toEqual({
      sql: "SELECT id FROM items WHERE clinic_id = ? ORDER BY name, id LIMIT ? OFFSET ?",
      values: ["clinic", 25, 25],
    });
  });

  it("aceita o total como texto (BIGINT) e não lê linhas sem resultado", async () => {
    const empty = fakeClient("0", []);
    expect(
      await readPage(empty.client, {
        countSql,
        rowsSql,
        params: ["clinic"],
        page: { offset: 0, limit: 25 },
      }),
    ).toEqual({ items: [], total: 0, offset: 0, limit: 25 });
    expect(empty.calls).toHaveLength(1);

    const past = fakeClient("30", [{ id: "x" }]);
    expect(
      await readPage(past.client, {
        countSql,
        rowsSql,
        params: ["clinic"],
        page: { offset: 50, limit: 25 },
      }),
    ).toEqual({ items: [], total: 30, offset: 50, limit: 25 });
    expect(past.calls).toHaveLength(1);
  });
});

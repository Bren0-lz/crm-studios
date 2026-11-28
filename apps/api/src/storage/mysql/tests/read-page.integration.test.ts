import { paginateArray } from "@crm/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { readPage } from "../sql.js";

// `readPage` no banco de verdade: LIMIT/OFFSET em parâmetros e COUNT(*) com os mesmos
// filtros, conferido contra `paginateArray` (a versão da memória) sobre os mesmos dados.
describe.skipIf(!process.env.TEST_DATABASE_URL)("mysql: readPage (PG1)", () => {
  let database: TestDatabase;
  const rows = Array.from({ length: 30 }, (_, index) => ({
    id: `id-${String(index).padStart(2, "0")}`,
    name: `Item ${String(29 - index).padStart(2, "0")}`,
    kind: index % 3 === 0 ? "a" : "b",
  }));
  const sorted = [...rows].sort(
    (x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id),
  );

  beforeAll(async () => {
    database = await createTestDatabase("readpage", { seed: false });
    await database.pool.query(
      `CREATE TABLE "page_probe" (
        "id" VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
        "name" VARCHAR(191) NOT NULL,
        "kind" VARCHAR(191) NOT NULL
      )`,
    );
    for (const row of rows)
      await database.pool.query(
        `INSERT INTO "page_probe" ("id", "name", "kind") VALUES ($1, $2, $3)`,
        [row.id, row.name, row.kind],
      );
  }, 60_000);

  afterAll(async () => {
    await database?.drop();
  });

  const read = (kind: string | null, offset: number, limit = 25) => {
    const where = kind ? `"kind" = $1` : "1 = 1";
    return readPage<{ id: string; name: string; kind: string }>(database.pool, {
      countSql: `SELECT COUNT(*) AS total FROM "page_probe" WHERE ${where}`,
      rowsSql: `SELECT "id", "name", "kind" FROM "page_probe" WHERE ${where} ORDER BY "name", "id"`,
      params: kind ? [kind] : [],
      page: { offset, limit },
    });
  };

  it("30 linhas: a 1ª página traz 25 e a 2ª as 5 restantes, com total 30", async () => {
    expect(await read(null, 0)).toEqual(
      paginateArray(sorted, { offset: 0, limit: 25 }),
    );
    const second = await read(null, 25);
    expect(second).toEqual(paginateArray(sorted, { offset: 25, limit: 25 }));
    expect(second.items).toHaveLength(5);
    expect(second.total).toBe(30);
    expect(await read(null, 30)).toEqual({
      items: [],
      total: 30,
      offset: 30,
      limit: 25,
    });
  });

  it("o filtro muda o total e as linhas da página", async () => {
    const filtered = sorted.filter((row) => row.kind === "a");
    const page = await read("a", 0, 4);
    expect(page.total).toBe(10);
    expect(page).toEqual(paginateArray(filtered, { offset: 0, limit: 4 }));
    expect(await read("a", 8, 4)).toEqual(
      paginateArray(filtered, { offset: 8, limit: 4 }),
    );
  });
});

import type { Database as Pool } from "../../../infrastructure/mysql-client.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222",
  logoDataUrl =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: marca pública do estúdio`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      let pool: Pool | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("pubbrand");
        pool = database.pool;
        repository = new MysqlClinicRepository(pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("devolve o nome e o logotipo do único estúdio", async () => {
        const settings = (await repository.getClinicSettings(clinicId))!;
        await repository.updateClinicSettings(clinicId, actorId, {
          name: "Estúdio Público",
          timezone: settings.timezone,
          logoDataUrl,
        });
        expect(await repository.getPublicBranding()).toEqual({
          name: "Estúdio Público",
          logoDataUrl,
        });
        await repository.updateClinicSettings(clinicId, actorId, {
          name: "Estúdio Público",
          timezone: settings.timezone,
          logoDataUrl: "",
        });
        expect(await repository.getPublicBranding()).toEqual({
          name: "Estúdio Público",
          logoDataUrl: "",
        });
      });

      it.skipIf(storage === "memory")(
        "com mais de um estúdio não escolhe nenhum",
        async () => {
          await pool!.query(
            `INSERT INTO clinics (id, name, legal_name, timezone)
             VALUES ('99999999-9999-4999-8999-999999999999', 'Outro', 'Outro Ltda.', 'America/Sao_Paulo')`,
          );
          try {
            expect(await repository.getPublicBranding()).toBeNull();
          } finally {
            await pool!.query(
              "DELETE FROM clinics WHERE id = '99999999-9999-4999-8999-999999999999'",
            );
          }
        },
      );
    },
  );
}

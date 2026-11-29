import { eventInputSchema, paginateArray } from "@crm/contracts";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  otherClinicId = "99999999-9999-4999-8999-999999999999",
  actorId = "22222222-2222-4222-8222-222222222222";

// PG9: `listEventPage` devolve a fatia de `listEvents` com o total do mesmo filtro.
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: eventos paginados`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("eventpage");
        repository = new MysqlClinicRepository(database.pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("pagina com total, filtra por serviço e isola a clínica", async () => {
        const services = await repository.listServices(clinicId);
        for (let index = 0; index < 30; index += 1)
          await repository.createEvent(
            clinicId,
            actorId,
            eventInputSchema.parse({
              name: `Evento ${String(index).padStart(2, "0")} ${randomUUID().slice(0, 6)}`,
              startsAt: new Date(
                Date.UTC(2031, 0, 1 + index, 12),
              ).toISOString(),
              ...(index % 3 === 0 ? { serviceId: services[0]!.id } : {}),
            }),
          );
        for (const filter of [{}, { serviceId: services[0]!.id }]) {
          const all = await repository.listEvents(clinicId, filter);
          for (const page of [
            { offset: 0, limit: 25 },
            { offset: 25, limit: 25 },
          ]) {
            expect(
              await repository.listEventPage(clinicId, { ...filter, ...page }),
            ).toEqual(paginateArray(all, page));
          }
        }
        const first = await repository.listEventPage(clinicId, {
          offset: 0,
          limit: 25,
        });
        expect(first.total).toBeGreaterThanOrEqual(30);
        expect(first.items).toHaveLength(25);
        const byService = await repository.listEventPage(clinicId, {
          serviceId: services[0]!.id,
          offset: 0,
          limit: 25,
        });
        expect(
          byService.items.every((item) => item.serviceId === services[0]!.id),
        ).toBe(true);
        expect(
          (
            await repository.listEventPage(otherClinicId, {
              offset: 0,
              limit: 25,
            })
          ).total,
        ).toBe(0);
      });
    },
  );
}

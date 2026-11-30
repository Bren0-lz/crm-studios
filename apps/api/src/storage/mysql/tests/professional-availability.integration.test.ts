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
  ana = "33333333-3333-4333-8333-333333333333",
  paulo = "44444444-4444-4444-8444-444444444444";

for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: expediente das profissionais`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      let pool: Pool | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("availability");
        pool = database.pool;
        repository = new MysqlClinicRepository(pool);
      }, 60_000);

      beforeEach(async () => {
        if (storage === "memory") repository = new MemoryClinicRepository();
        else
          for (const id of [ana, paulo])
            await repository.saveProfessionalAvailability(
              clinicId,
              actorId,
              id,
              { intervals: [] },
            );
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("salva, relê em ordem e substitui o expediente da profissional", async () => {
        expect(
          await repository.getProfessionalAvailability(clinicId, ana),
        ).toEqual({ professionalId: ana, intervals: [] });
        const saved = await repository.saveProfessionalAvailability(
          clinicId,
          actorId,
          ana,
          {
            intervals: [
              { weekday: 1, start: "14:00", end: "18:00" },
              { weekday: 1, start: "08:00", end: "12:00" },
              { weekday: 6, start: "20:00", end: "24:00" },
            ],
          },
        );
        const expected = [
          { weekday: 1, start: "08:00", end: "12:00" },
          { weekday: 1, start: "14:00", end: "18:00" },
          { weekday: 6, start: "20:00", end: "24:00" },
        ];
        expect(saved).toEqual({ professionalId: ana, intervals: expected });
        await repository.saveProfessionalAvailability(
          clinicId,
          actorId,
          paulo,
          {
            intervals: [{ weekday: 0, start: "09:05", end: "10:00" }],
          },
        );
        const all = await repository.listProfessionalAvailability(clinicId);
        expect(all.find((item) => item.professionalId === ana)).toEqual({
          professionalId: ana,
          intervals: expected,
        });
        expect(all.find((item) => item.professionalId === paulo)).toEqual({
          professionalId: paulo,
          intervals: [{ weekday: 0, start: "09:05", end: "10:00" }],
        });

        await repository.saveProfessionalAvailability(clinicId, actorId, ana, {
          intervals: [{ weekday: 3, start: "07:00", end: "07:30" }],
        });
        expect(
          (await repository.getProfessionalAvailability(clinicId, ana))
            ?.intervals,
        ).toEqual([{ weekday: 3, start: "07:00", end: "07:30" }]);
        // Salvar uma profissional não mexe no expediente da outra.
        expect(
          (await repository.getProfessionalAvailability(clinicId, paulo))
            ?.intervals,
        ).toEqual([{ weekday: 0, start: "09:05", end: "10:00" }]);
      });

      it("recusa sobreposição sem apagar o expediente gravado", async () => {
        await repository.saveProfessionalAvailability(clinicId, actorId, ana, {
          intervals: [{ weekday: 2, start: "08:00", end: "12:00" }],
        });
        await expect(
          repository.saveProfessionalAvailability(clinicId, actorId, ana, {
            intervals: [
              { weekday: 2, start: "08:00", end: "12:00" },
              { weekday: 2, start: "09:00", end: "10:00" },
            ],
          }),
        ).rejects.toThrow();
        expect(
          (await repository.getProfessionalAvailability(clinicId, ana))
            ?.intervals,
        ).toEqual([{ weekday: 2, start: "08:00", end: "12:00" }]);
      });

      it("profissional de outra clínica ou inexistente devolve null", async () => {
        const otherClinic = "99999999-9999-4999-8999-999999999999";
        expect(
          await repository.getProfessionalAvailability(otherClinic, ana),
        ).toBeNull();
        expect(
          await repository.saveProfessionalAvailability(
            otherClinic,
            actorId,
            ana,
            { intervals: [] },
          ),
        ).toBeNull();
        expect(
          await repository.listProfessionalAvailability(otherClinic),
        ).toEqual([]);
      });
    },
  );
}

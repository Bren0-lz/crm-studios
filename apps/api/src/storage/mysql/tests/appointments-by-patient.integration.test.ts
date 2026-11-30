import type { Appointment } from "@crm/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../../../app.js";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222";

// PG10: a ficha do cliente pede só os atendimentos dele (`GET /appointments?patientId=`).
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: atendimentos de um cliente`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("apptpatient");
        repository = new MysqlClinicRepository(database.pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("filtra por cliente no repositório e na rota", async () => {
        const [professional] = await repository.listProfessionals(clinicId),
          [room] = await repository.listRooms(clinicId),
          [service] = await repository.listServices(clinicId),
          [ana, bruno] = await repository.listPatients(clinicId);
        const book = (patientId: string, day: number) =>
          repository.createAppointment(clinicId, {
            patientId,
            professionalId: professional!.id,
            roomId: room!.id,
            serviceId: service!.id,
            startsAt: new Date(Date.UTC(2041, 2, day, 13)).toISOString(),
            visitType: "regular",
            notes: "",
          });
        const anaFirst = await book(ana!.id, 1);
        await book(bruno!.id, 2);
        const anaSecond = await book(ana!.id, 3);
        const from = "2041-03-01T00:00:00.000Z",
          to = "2041-03-31T00:00:00.000Z";

        const all = await repository.listAppointments(clinicId, from, to);
        expect(all.length).toBeGreaterThanOrEqual(3);
        const ofAna = await repository.listAppointments(
          clinicId,
          from,
          to,
          ana!.id,
        );
        expect(ofAna.map((item) => item.id)).toEqual([
          anaFirst.id,
          anaSecond.id,
        ]);
        expect(ofAna).toEqual(all.filter((item) => item.patientId === ana!.id));

        const app = await buildApp({ repository, logger: false });
        try {
          const headers = {
            authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
          };
          const response = await app.inject({
            method: "GET",
            url: `/appointments?from=${from}&to=${to}&patientId=${ana!.id}`,
            headers,
          });
          expect(response.statusCode, response.body).toBe(200);
          expect(response.json<Appointment[]>().map((item) => item.id)).toEqual(
            [anaFirst.id, anaSecond.id],
          );
          const invalid = await app.inject({
            method: "GET",
            url: `/appointments?from=${from}&to=${to}&patientId=x`,
            headers,
          });
          expect(invalid.statusCode).toBe(400);
        } finally {
          await app.close();
        }
      });
    },
  );
}

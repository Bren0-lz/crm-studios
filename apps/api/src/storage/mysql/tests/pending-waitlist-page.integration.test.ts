import { randomUUID } from "node:crypto";
import {
  filterPendingFinalization,
  filterWaitlistPage,
  groupWaitlistItems,
  paginateArray,
  patientInputSchema,
  pendingFinalizationOptions,
  waitlistSummary,
  type PendingFinalizationFilter,
  type WaitlistPageFilter,
} from "@crm/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";

// PG8: o SQL das listas paginadas devolve o mesmo que as versões em memória do contrato.
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: A finalizar e Lista de espera paginadas`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("pendingwaitlist");
        repository = new MysqlClinicRepository(database.pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      const createPatient = (name: string) =>
        repository.createPatient(
          clinicId,
          patientInputSchema.parse({
            cpf: nextTestCpf(),
            fullName: `${name} ${randomUUID().slice(0, 8)}`,
            phone: "11988887777",
            whatsapp: "11988887777",
            emergencyContactName: "Contato de Emergência",
            emergencyContactPhone: "11988887777",
            emergencyContactWhatsapp: "11988887777",
          }),
        );

      it("pagina os atendimentos a finalizar com busca e filtros no banco", async () => {
        const joao = await createPatient("João Finaliza");
        const maria = await createPatient("Mária Finaliza");
        const professionals = await repository.listProfessionals(clinicId),
          [room] = await repository.listRooms(clinicId),
          services = await repository.listServices(clinicId);
        const ids: string[] = [];
        // 30 atendimentos em 2001 (passado distante, sem dados demo), um por dia.
        for (let index = 0; index < 30; index += 1) {
          const day = new Date(Date.UTC(2001, 2, 1 + index, 13));
          const created = await repository.createAppointment(clinicId, {
            patientId: (index === 3 ? maria : joao).id,
            professionalId: professionals[index % 2]!.id,
            roomId: room!.id,
            serviceId: services[index % 3 === 0 ? 1 : 0]!.id,
            startsAt: day.toISOString(),
            visitType: "regular",
            notes: "",
          });
          if (index % 4 === 0)
            await repository.updateAppointmentStatus(
              clinicId,
              created.id,
              "confirmed",
            );
          ids.push(created.id);
        }
        const now = new Date().toISOString();
        const pending = (
          await repository.listPendingFinalizationAppointments(clinicId, now)
        ).sort(
          (left, right) =>
            left.startsAt.localeCompare(right.startsAt) ||
            left.id.localeCompare(right.id),
        );
        const period = { from: "2001-03-01", to: "2001-03-30" };
        const filters: PendingFinalizationFilter[] = [
          period,
          { ...period, status: "confirmed" },
          { ...period, professionalId: professionals[1]!.id },
          { ...period, serviceId: services[1]!.id },
          { ...period, search: "maria finaliza" },
          { from: "2001-03-05", to: "2001-03-06" },
        ];
        for (const filter of filters) {
          const expected = filterPendingFinalization(pending, filter);
          const page = await repository.listPendingFinalizationPage(
            clinicId,
            now,
            { ...filter, offset: 0, limit: 25 },
          );
          expect(page.total, JSON.stringify(filter)).toBe(expected.length);
          expect(page.items.map((item) => item.id)).toEqual(
            expected.slice(0, 25).map((item) => item.id),
          );
        }
        const first = await repository.listPendingFinalizationPage(
          clinicId,
          now,
          { ...period, offset: 0, limit: 25 },
        );
        expect([first.total, first.items.length]).toEqual([30, 25]);
        const second = await repository.listPendingFinalizationPage(
          clinicId,
          now,
          { ...period, offset: 25, limit: 25 },
        );
        expect(second.items.map((item) => item.id)).toEqual(ids.slice(25));
        const searched = await repository.listPendingFinalizationPage(
          clinicId,
          now,
          { ...period, search: "MARIA", offset: 0, limit: 25 },
        );
        expect(searched.items.map((item) => item.id)).toEqual([ids[3]]);

        // Escopo do profissional: só o primeiro.
        const scoped = await repository.listPendingFinalizationPage(
          clinicId,
          now,
          { ...period, offset: 0, limit: 25 },
          [professionals[0]!.id],
        );
        expect(scoped.total).toBe(15);
        expect(
          await repository.getPendingFinalizationOptions(clinicId, now),
        ).toEqual(pendingFinalizationOptions(pending));
        const scopedOptions = await repository.getPendingFinalizationOptions(
          clinicId,
          now,
          [professionals[0]!.id],
        );
        expect(scopedOptions.professionals.map((item) => item.id)).toEqual([
          professionals[0]!.id,
        ]);
      });

      it("pagina a lista de espera (entradas e espera das turmas) e agrega a procura", async () => {
        const ana = await createPatient("Ana Espera");
        const bruno = await createPatient("Bruno Espera");
        const carla = await createPatient("Cárla Espera");
        const daniel = await createPatient("Daniel Espera");
        const [professional] = await repository.listProfessionals(clinicId),
          rooms = await repository.listRooms(clinicId),
          services = await repository.listServices(clinicId);
        const room = rooms.find((item) => item.capacity >= 3)!;
        const product = await repository.createProduct(clinicId, actorId, {
          name: `Faixa ${randomUUID().slice(0, 8)}`,
          sku: `PG8-${nextTestCpf()}`,
          unit: "un",
          costInCents: 500,
          salePriceInCents: 1000,
          initialStock: 0,
        });
        const entry = (
          patientId: string,
          item: { serviceId: string } | { productId: string },
        ) =>
          repository.createWaitlistEntry(
            clinicId,
            actorId,
            "serviceId" in item
              ? {
                  patientId,
                  kind: "service",
                  serviceId: item.serviceId,
                  productId: null,
                  notes: "",
                }
              : {
                  patientId,
                  kind: "product",
                  serviceId: null,
                  productId: item.productId,
                  notes: "",
                },
          );
        await entry(ana.id, { serviceId: services[0]!.id });
        const brunoEntry = await entry(bruno.id, {
          serviceId: services[0]!.id,
        });
        const served = await entry(carla.id, { productId: product.id });
        await repository.updateWaitlistEntry(clinicId, actorId, served.id, {
          status: "served",
        });
        await entry(daniel.id, { productId: product.id });
        await repository.updateWaitlistEntry(clinicId, actorId, brunoEntry.id, {
          status: "contacted",
        });
        // Turma cheia do serviço 0: Ana ativa; Bruno (já na fila pela lista) e Carla na espera.
        const group = await repository.createGroupClass(clinicId, {
          name: `TESTE Turma ${randomUUID().slice(0, 8)}`,
          serviceId: services[0]!.id,
          professionalId: professional!.id,
          roomId: room.id,
          capacity: 1,
          weeklySlots: [{ weekday: 0, startTime: "21:00", endTime: "22:00" }],
        });
        for (const patient of [ana, bruno, carla])
          await repository.createGroupEnrollment(clinicId, {
            groupId: group.id,
            patientId: patient.id,
          });

        const now = new Date().toISOString();
        const entries = await repository.listWaitlist(clinicId);
        const groupItems = groupWaitlistItems(
          await repository.getGroupWorkspace(clinicId, now, now),
        );
        const filters: WaitlistPageFilter[] = [
          { status: "queue" },
          { status: "all" },
          { status: "served" },
          { status: "contacted" },
          { status: "waiting", item: `service:${services[0]!.id}` },
          { status: "all", item: `product:${product.id}` },
          { status: "all", search: "carla espera" },
        ];
        for (const filter of filters) {
          const expected = filterWaitlistPage(entries, groupItems, filter);
          for (const page of [
            { offset: 0, limit: 2 },
            { offset: 2, limit: 25 },
          ]) {
            const result = await repository.listWaitlistPage(clinicId, {
              ...filter,
              ...page,
            });
            expect(result, JSON.stringify([filter, page])).toEqual(
              paginateArray(expected, page),
            );
          }
        }
        const carlaRows = await repository.listWaitlistPage(clinicId, {
          status: "all",
          search: "CARLA",
          offset: 0,
          limit: 25,
        });
        expect(
          carlaRows.items.map((row) =>
            row.type === "entry" ? row.entry.status : "group",
          ),
        ).toEqual(["served", "group"]);
        const summary = await repository.getWaitlistSummary(clinicId);
        expect(summary).toEqual(waitlistSummary(entries, groupItems));
        const serviceDemand = summary.demand.find(
          (item) => item.key === `service:${services[0]!.id}`,
        );
        // Ana e Bruno pela lista; Carla só pela espera da turma (Bruno conta uma vez).
        expect(serviceDemand).toMatchObject({
          total: 3,
          waiting: 2,
          contacted: 1,
        });
      });
    },
  );
}

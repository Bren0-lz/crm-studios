import {
  INCOMPLETE_REGISTRATION_TAG,
  MISSING_CPF_TAG,
  MISSING_EMAIL_TAG,
  OVERDUE_PAYMENT_TAG,
  patientImportInputSchema,
  patientInputSchema,
  patientPageFilterSchema,
  patientPageQuerySchema,
  type Patient,
  type PatientListContext,
  type PatientPlanInput,
} from "@crm/contracts";
import { randomUUID } from "node:crypto";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import { clinicDateOf } from "../../../modules/finance/daily-cash.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";
const timezone = "America/Sao_Paulo";

const plusDays = (days: number) =>
  clinicDateOf(new Date(Date.now() + days * 86_400_000), timezone);

const context: PatientListContext = {
  today: plusDays(0),
  renewalHorizon: plusDays(30),
  birthMonth: 3,
  overdueToday: plusDays(0),
};

// Clientes paginados (PG2): página, total, filtros, segmentos e contagens calculados no banco
// e iguais na memória. Todos os cadastros do teste começam com "Pg2" (a busca isola da demo).
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: clientes paginados no servidor`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      const ids: Record<string, string> = {};

      const page = (query: Record<string, unknown>) =>
        repository.listPatientPage(
          clinicId,
          patientPageQuerySchema.parse({ search: "Pg2", ...query }),
          context,
        );
      const names = (items: Patient[]) => items.map((item) => item.fullName);
      const total = async (query: Record<string, unknown>) =>
        (await page(query)).total;

      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("patientpage");
          repository = new MysqlClinicRepository(database.pool);
        } else repository = new MemoryClinicRepository();

        const extras: Record<number, Record<string, unknown>> = {
          1: {
            city: "Belo Horizonte",
            interests: ["Postura"],
            gender: "female",
            tags: ["VIP"],
          },
          2: { city: "Contagem", tags: ["VIP", "Ação"] },
          4: { birthDate: "1990-03-10" },
          6: { email: "pg2.seis@example.com" },
        };
        for (let index = 1; index <= 29; index += 1) {
          const label = String(index).padStart(2, "0");
          const patient = await repository.createPatient(
            clinicId,
            patientInputSchema.parse({
              cpf: nextTestCpf(),
              fullName: `Pg2 Cliente ${label}`,
              phone: "11988887777",
              whatsapp: "11988887777",
              emergencyContactName: "Contato",
              emergencyContactPhone: "11988887777",
              emergencyContactWhatsapp: "11988887777",
              tags: [],
              ...extras[index],
            }),
          );
          ids[label] = patient.id;
        }
        // Importado sem CPF, WhatsApp nem e-mail: "Falta CPF", "Cadastro incompleto", "Sem e-mail".
        await repository.importPatients(clinicId, [
          patientImportInputSchema.parse({
            fullName: "Pg2 Importado",
            phone: "11955580001",
            tags: [],
          }),
        ]);
        // Na lixeira: fora da lista.
        const trashed = await repository.createPatient(
          clinicId,
          patientInputSchema.parse({
            cpf: nextTestCpf(),
            fullName: "Pg2 Lixeira",
            phone: "11988887777",
            whatsapp: "11988887777",
            emergencyContactName: "Contato",
            emergencyContactPhone: "11988887777",
            emergencyContactWhatsapp: "11988887777",
            tags: [],
          }),
        );
        await repository.sendToTrash(clinicId, actorId, "patients", trashed.id);
        await repository.setPatientStatus(
          clinicId,
          actorId,
          ids["03"]!,
          "inactive",
        );

        const service = await repository.createService(clinicId, {
          name: `Pg2 ${randomUUID()}`,
          durationMinutes: 30,
        });
        const services = [
          { serviceId: service.id, totalSessions: 4, totalValueInCents: 8_000 },
        ];
        const template = await repository.createPlanTemplate(
          clinicId,
          actorId,
          { name: `Pg2 ${randomUUID()}`, totalValueInCents: 8_000, services },
        );
        const plan = (
          patientId: string,
          extra: Partial<PatientPlanInput>,
        ): PatientPlanInput => ({
          patientId,
          planTemplateId: template.id,
          name: template.name,
          kind: "fixed_package",
          services,
          totalValueInCents: 8_000,
          installments: 1,
          validFrom: "2020-01-01",
          validUntil: "2040-12-31",
          firstDueDate: "2020-01-01",
          autoRenew: false,
          ...extra,
        });
        // 07: plano vigente com parcela vencida; 10: renova em 10 dias, parcela a vencer.
        await repository.createPatientPlan(
          clinicId,
          actorId,
          plan(ids["07"]!, {}),
        );
        await repository.createPatientPlan(
          clinicId,
          actorId,
          plan(ids["10"]!, {
            validFrom: plusDays(-20),
            validUntil: plusDays(10),
            firstDueDate: plusDays(5),
          }),
        );
        // 09 na turma (sem plano), 08 na fila de espera.
        const [professional] = await repository.listProfessionals(clinicId);
        const room = (await repository.listRooms(clinicId))[0]!;
        const group = await repository.createGroupClass(clinicId, {
          serviceId: service.id,
          professionalId: professional!.id,
          roomId: room.id,
          capacity: 1,
          weeklySlots: [{ weekday: 0, startTime: "21:00", endTime: "22:00" }],
        });
        await repository.createGroupEnrollment(clinicId, {
          groupId: group.id,
          patientId: ids["09"]!,
        });
        await repository.createGroupEnrollment(clinicId, {
          groupId: group.id,
          patientId: ids["08"]!,
        });
      }, 120_000);

      afterAll(async () => {
        await database?.drop();
      });

      it("pagina com LIMIT/OFFSET e conta o total com os mesmos filtros", async () => {
        const first = await page({ limit: 25 });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        expect(first.items[0]!.fullName).toBe("Pg2 Cliente 01");
        const second = await page({ limit: 25, offset: 25 });
        expect(second.total).toBe(30);
        expect(names(second.items)).toEqual([
          "Pg2 Cliente 26",
          "Pg2 Cliente 27",
          "Pg2 Cliente 28",
          "Pg2 Cliente 29",
          "Pg2 Importado",
        ]);
        expect((await page({ offset: 40 })).items).toEqual([]);
        expect(await total({ search: "Pg2 Cliente 0" })).toBe(9);
        // Mesma busca de `listPatients`.
        expect(await total({ search: "pg2 importado" })).toBe(1);
      });

      it("ordena por nome e cadastro com desempate estável", async () => {
        const desc = await page({ sort: "name_desc", limit: 2 });
        expect(names(desc.items)).toEqual(["Pg2 Importado", "Pg2 Cliente 29"]);
        const oldest = (await page({ sort: "oldest", limit: 100 })).items;
        const newest = (await page({ sort: "newest", limit: 100 })).items;
        expect(newest.map((item) => item.id)).toEqual(
          oldest.map((item) => item.id).reverse(),
        );
      });

      it("filtra situação, cadastro, perfil e etiquetas no banco", async () => {
        expect(await total({ status: "inactive" })).toBe(1);
        expect(await total({ status: "active" })).toBe(29);
        expect(await total({ record: "with_email" })).toBe(1);
        expect(await total({ record: "without_email" })).toBe(29);
        expect(names((await page({ record: "birthday_month" })).items)).toEqual(
          ["Pg2 Cliente 04"],
        );
        expect(await total({ city: "belo" })).toBe(1);
        expect(await total({ interest: "Postura" })).toBe(1);
        expect(await total({ gender: "female" })).toBe(1);
        expect(await total({ tags: "VIP" })).toBe(2);
        expect(await total({ tags: "Ação,VIP" })).toBe(2);
        expect(await total({ tags: "Ação", status: "active" })).toBe(1);
        expect(await total({ tags: MISSING_CPF_TAG })).toBe(1);
        expect(await total({ tags: INCOMPLETE_REGISTRATION_TAG })).toBe(1);
        expect(await total({ tags: MISSING_EMAIL_TAG })).toBe(1);
        expect(
          names((await page({ tags: OVERDUE_PAYMENT_TAG })).items),
        ).toEqual(["Pg2 Cliente 07"]);
        // Sem Financeiro, "Pagamento atrasado" não se aplica.
        expect(
          (
            await repository.listPatientPage(
              clinicId,
              patientPageQuerySchema.parse({
                search: "Pg2",
                tags: OVERDUE_PAYMENT_TAG,
              }),
              { ...context, overdueToday: null },
            )
          ).total,
        ).toBe(0);
      });

      it("resolve segmento e assinantes sem turma no servidor", async () => {
        const segment = async (value: string) =>
          names((await page({ segment: value, limit: 100 })).items);
        expect(await segment("active_plan")).toEqual([
          "Pg2 Cliente 07",
          "Pg2 Cliente 10",
        ]);
        expect(await total({ segment: "no_plan" })).toBe(28);
        expect(await segment("renewal")).toEqual(["Pg2 Cliente 10"]);
        expect(await segment("waiting")).toEqual(["Pg2 Cliente 08"]);
        expect(await segment("pending")).toEqual([
          "Pg2 Cliente 07",
          "Pg2 Cliente 10",
        ]);
        expect(await segment("overdue")).toEqual(["Pg2 Cliente 07"]);
        expect(await total({ segment: "replacement" })).toBe(0);
        expect(names((await page({ withoutGroup: "true" })).items)).toEqual([
          "Pg2 Cliente 07",
          "Pg2 Cliente 10",
        ]);
      });

      it("conta etiquetas com os filtros e lista as opções distintas", async () => {
        const counts = await repository.countPatientTags(
          clinicId,
          patientPageFilterSchema.parse({ search: "Pg2" }),
          context,
        );
        expect(counts).toEqual({
          total: 30,
          tags: {
            VIP: 2,
            Ação: 1,
            [OVERDUE_PAYMENT_TAG]: 1,
            [MISSING_CPF_TAG]: 1,
            [INCOMPLETE_REGISTRATION_TAG]: 1,
            [MISSING_EMAIL_TAG]: 1,
          },
        });
        expect(
          await repository.countPatientTags(
            clinicId,
            patientPageFilterSchema.parse({ search: "Pg2", city: "Contagem" }),
            context,
          ),
        ).toEqual({ total: 1, tags: { VIP: 1, Ação: 1 } });
        const options = await repository.listPatientFilterOptions(clinicId);
        expect(options.city).toEqual(
          expect.arrayContaining(["Belo Horizonte", "Contagem"]),
        );
        expect(options.interest).toContain("Postura");
      });
    },
  );
}

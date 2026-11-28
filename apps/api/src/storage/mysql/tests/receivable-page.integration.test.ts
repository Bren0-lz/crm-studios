import {
  patientInputSchema,
  receivablePageFilterSchema,
  receivablePageQuerySchema,
  type Receivable,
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

// Contas a receber paginadas (PG3): página, total, filtros e contagens calculados no banco e
// iguais na memória. Todos os clientes do teste começam com "Pg3" (a busca isola da demo).
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: contas a receber paginadas no servidor`,
    () => {
      let repository: ClinicRepository &
        Pick<MemoryClinicRepository, "branchScope">;
      let database: TestDatabase | undefined;
      const ids: Record<string, string> = {};
      let serviceId = "";
      let planName = "";

      const page = (query: Record<string, unknown>) =>
        repository.listReceivablePage(
          clinicId,
          receivablePageQuerySchema.parse({ search: "Pg3", ...query }),
        );
      const total = async (query: Record<string, unknown>) =>
        (await page(query)).total;
      const descriptions = (items: Receivable[]) =>
        items.map((item) => item.description);
      const patient = async (fullName: string) =>
        (
          await repository.createPatient(
            clinicId,
            patientInputSchema.parse({
              cpf: nextTestCpf(),
              fullName,
              phone: "11988887777",
              whatsapp: "11988887777",
              emergencyContactName: "Contato",
              emergencyContactPhone: "11988887777",
              emergencyContactWhatsapp: "11988887777",
              tags: [],
            }),
          )
        ).id;
      const manual = (
        patientId: string,
        description: string,
        dueDate: string,
      ) =>
        repository.createManualReceivable(clinicId, actorId, {
          patientId,
          description,
          amountInCents: 1_000,
          dueDate,
        });

      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("receivablepage");
          repository = new MysqlClinicRepository(database.pool);
        } else repository = new MemoryClinicRepository();

        ids.ana = await patient("Pg3 Ana");
        ids.bia = await patient("Pg3 Bia");
        const trashed = await patient("Pg3 Lixeira");
        const created: Receivable[] = [];
        for (let index = 1; index <= 30; index += 1)
          created.push(
            await manual(
              ids.ana,
              `Pg3 ${String(index).padStart(2, "0")}`,
              `2041-01-${String(index).padStart(2, "0")}`,
            ),
          );
        for (const item of created.slice(0, 2))
          await repository.settleReceivable(clinicId, actorId, item.id, "pix");
        await manual(ids.bia, "Pg3 antiga", "2020-01-10");
        await manual(trashed, "Pg3 da lixeira", "2041-01-15");
        await repository.sendToTrash(clinicId, actorId, "patients", trashed);

        const service = await repository.createService(clinicId, {
          name: `Pg3 ${randomUUID()}`,
          durationMinutes: 30,
        });
        serviceId = service.id;
        const services = [
          { serviceId, totalSessions: 4, totalValueInCents: 9_000 },
        ];
        const template = await repository.createPlanTemplate(
          clinicId,
          actorId,
          { name: `Pg3 ${randomUUID()}`, totalValueInCents: 9_000, services },
        );
        planName = template.name;
        const plan = await repository.createPatientPlan(clinicId, actorId, {
          patientId: ids.bia,
          planTemplateId: template.id,
          name: template.name,
          kind: "fixed_package",
          services,
          totalValueInCents: 9_000,
          installments: 3,
          validFrom: "2041-03-01",
          validUntil: "2041-12-31",
          firstDueDate: "2041-03-10",
          autoRenew: false,
        });
        ids.plan = plan.id;
      });

      afterAll(async () => {
        await database?.drop();
      });

      it("pages 30 receivables with the total of the same filters", async () => {
        const first = await page({ patientId: ids.ana, limit: 25 });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        expect(first.items[0]).toMatchObject({
          description: "Pg3 01",
          patientName: "Pg3 Ana",
          status: "paid",
          source: "manual",
          overdue: false,
        });
        const second = await page({ patientId: ids.ana, offset: 25 });
        expect(second.total).toBe(30);
        expect(descriptions(second.items)).toEqual([
          "Pg3 26",
          "Pg3 27",
          "Pg3 28",
          "Pg3 29",
          "Pg3 30",
        ]);
        expect(await page({ patientId: ids.ana, offset: 100 })).toMatchObject({
          items: [],
          total: 30,
        });
        // Cliente na lixeira fica fora; a busca ignora acentos e maiúsculas.
        expect(await total({})).toBe(34);
        expect(await total({ search: "pg3 ána" })).toBe(30);
      });

      it("filters by situation, period, origin, plan, service, method and installments", async () => {
        expect(
          descriptions((await page({ situation: "overdue" })).items),
        ).toEqual(["Pg3 antiga"]);
        expect(await total({ situation: "paid" })).toBe(2);
        expect(await total({ situation: "open" })).toBe(31);
        expect(await total({ situation: "cancelled" })).toBe(0);
        expect(await total({ from: "2041-03-01", to: "2041-05-31" })).toBe(3);
        const today = clinicDateOf(new Date(), "America/Sao_Paulo");
        expect(
          await total({ dateField: "paidAt", from: today, to: today }),
        ).toBe(2);
        expect(await total({ source: "plan" })).toBe(3);
        expect(await total({ source: "manual" })).toBe(31);
        expect(await total({ source: "tab" })).toBe(0);
        expect(await total({ source: "plan", planName })).toBe(3);
        expect(await total({ planName: "Outro plano" })).toBe(0);
        expect(await total({ serviceId })).toBe(3);
        expect(await total({ planId: ids.plan })).toBe(3);
        expect(await total({ paymentMethod: "pix" })).toBe(2);
        expect(await total({ paymentMethod: "unspecified" })).toBe(32);
        expect(await total({ installments: "installments" })).toBe(3);
        expect(await total({ installments: "single" })).toBe(31);
        const plan = await page({ planId: ids.plan });
        expect(plan.items[0]).toMatchObject({
          source: "plan",
          planName,
          services: [expect.objectContaining({ id: serviceId })],
          installmentCount: 3,
          // Resumo das parcelas do plano para a baixa, sem baixar a lista inteira.
          planInstallments: { installmentCount: 3, paidCount: 0 },
        });
      });

      it("counts the chips with the same filters, ignoring the situation", async () => {
        const counts = (query: Record<string, unknown>) =>
          repository.countReceivables(
            clinicId,
            receivablePageFilterSchema.parse({ search: "Pg3", ...query }),
          );
        // `total` vem antes da busca: todas as parcelas da clínica (inclusive a demo).
        const clinicTotal = (
          await repository.listReceivablePage(
            clinicId,
            receivablePageQuerySchema.parse({}),
          )
        ).total;
        expect(clinicTotal).toBeGreaterThanOrEqual(34);
        expect(await counts({ situation: "paid" })).toEqual({
          total: clinicTotal,
          unsigned: 2,
          situations: { all: 34, open: 31, overdue: 1, paid: 2, cancelled: 0 },
        });
        expect(await counts({ unsignedOnly: "true" })).toEqual({
          total: clinicTotal,
          unsigned: 2,
          situations: { all: 2, open: 0, overdue: 0, paid: 2, cancelled: 0 },
        });
        expect(await counts({ search: "Pg3 Bia" })).toEqual({
          total: clinicTotal,
          unsigned: 0,
          situations: { all: 4, open: 3, overdue: 1, paid: 0, cancelled: 0 },
        });
        expect(await total({ unsignedOnly: "true" })).toBe(2);
        expect(
          await counts({ patientId: ids.bia, search: undefined }),
        ).toMatchObject({ total: 4, situations: { all: 4 } });
      });

      it("reads only the receivables of the selected branches", async () => {
        const centro = (await repository.saveBranch(clinicId, actorId, {
          name: "Pg3 Centro " + randomUUID().slice(0, 8),
        }))!;
        const [matriz] = await repository.listBranches(clinicId);
        const inCentro = { branchIds: [centro.id], writeBranchId: centro.id };
        const inMatriz = { branchIds: [matriz!.id], writeBranchId: matriz!.id };
        await repository.branchScope.run(inCentro, () =>
          manual(ids.ana!, "Pg3 do Centro", "2041-06-01"),
        );
        const scoped = (scope: typeof inCentro) =>
          repository.branchScope.run(scope, async () =>
            descriptions((await page({ from: "2041-06-01" })).items),
          );
        expect(await scoped(inCentro)).toEqual(["Pg3 do Centro"]);
        expect(await scoped(inMatriz)).toEqual([]);
        expect(
          await repository.branchScope.run(inMatriz, () =>
            repository.countReceivables(
              clinicId,
              receivablePageFilterSchema.parse({
                search: "Pg3",
                from: "2041-06-01",
              }),
            ),
          ),
        ).toMatchObject({ total: 0 });
      });
    },
  );
}

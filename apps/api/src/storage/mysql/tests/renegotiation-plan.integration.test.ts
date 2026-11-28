import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222";

for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: renegociação de parcelas de plano`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;

      beforeAll(async () => {
        if (storage === "memory") return;
        database = await createTestDatabase("renegplan");
        repository = new MysqlClinicRepository(database.pool);
      }, 60_000);

      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });

      afterAll(async () => {
        await database?.drop();
      });

      async function createPlan(name: string, installments: number) {
        const [service] = await repository.listServices(clinicId);
        const [patient] = await repository.listPatients(clinicId);
        const services = [
          {
            serviceId: service!.id,
            totalSessions: 3,
            totalValueInCents: 30000,
          },
        ];
        const template = await repository.createPlanTemplate(
          clinicId,
          actorId,
          {
            name,
            totalValueInCents: 30000,
            kind: "fixed_package",
            maxInstallments: 3,
            services,
          },
        );
        const plan = await repository.createPatientPlan(clinicId, actorId, {
          planTemplateId: template.id,
          patientId: patient!.id,
          name,
          kind: "fixed_package",
          services,
          validFrom: "2039-06-01",
          totalValueInCents: 30000,
          installments,
          firstDueDate: "2039-06-10",
        });
        return { plan, patientId: patient!.id };
      }

      async function planReceivables(planId: string) {
        return (await repository.getFinancialSummary(clinicId)).receivables
          .filter(
            (item) => item.planId === planId && item.status !== "cancelled",
          )
          .sort(
            (a, b) =>
              (a.renegotiationId ?? "").localeCompare(
                b.renegotiationId ?? "",
              ) || a.installmentNumber - b.installmentNumber,
          );
      }

      async function summary(planId: string, patientId: string) {
        return (await repository.listPatientPlans(clinicId, patientId)).find(
          (item) => item.id === planId,
        )?.paymentSummary;
      }

      it("keeps renegotiated installments on the plan and counts them as open", async () => {
        const { plan, patientId } = await createPlan("Pacote renegociado", 3);
        const [first, second, third] = await planReceivables(plan.id);
        await repository.settleReceivable(clinicId, actorId, first!.id, "pix");
        const renegotiation = await repository.renegotiateReceivables(
          clinicId,
          actorId,
          {
            receivableIds: [second!.id, third!.id],
            totalAmountInCents: 44000,
            installments: 2,
            firstDueDate: "2039-08-10",
            reason: "Acordo com o cliente",
          },
        );
        expect(renegotiation.newReceivables).toHaveLength(2);
        expect(
          renegotiation.newReceivables.map((item) => ({
            planId: item.planId,
            renegotiationId: item.renegotiationId,
            installmentNumber: item.installmentNumber,
            installmentCount: item.installmentCount,
          })),
        ).toEqual([
          {
            planId: plan.id,
            renegotiationId: renegotiation.id,
            installmentNumber: 1,
            installmentCount: 2,
          },
          {
            planId: plan.id,
            renegotiationId: renegotiation.id,
            installmentNumber: 2,
            installmentCount: 2,
          },
        ]);
        // A parcela paga do plano e as duas da renegociação (as renegociadas ficam fora).
        expect(await summary(plan.id, patientId)).toEqual({
          installmentCount: 3,
          paidCount: 1,
          openCount: 2,
          overdueCount: 0,
          paidInCents: 10000,
          openInCents: 44000,
        });

        // Baixa parcial de uma parcela da renegociação: o saldo conta junto da origem.
        const [renegotiated] = renegotiation.newReceivables;
        await repository.settleReceivable(
          clinicId,
          actorId,
          renegotiated!.id,
          "pix",
          undefined,
          { receivedInCents: 2000 },
        );
        const balance = (await planReceivables(plan.id)).find(
          (item) => item.status === "open" && item.balanceOfInstallment === 1,
        );
        expect(balance).toMatchObject({
          renegotiationId: renegotiation.id,
          amountInCents: 20000,
        });
        expect(await summary(plan.id, patientId)).toMatchObject({
          installmentCount: 3,
          paidCount: 1,
          openCount: 2,
          paidInCents: 12000,
          openInCents: 42000,
        });

        // Quitando tudo, o plano fica pago.
        for (const item of await planReceivables(plan.id))
          if (item.status === "open")
            await repository.settleReceivable(
              clinicId,
              actorId,
              item.id,
              "pix",
            );
        expect(await summary(plan.id, patientId)).toMatchObject({
          installmentCount: 3,
          paidCount: 3,
          openCount: 0,
          openInCents: 0,
        });
      });

      it("leaves installments without a plan when the originals mix plans and manual charges", async () => {
        const { plan, patientId } = await createPlan("Pacote misto", 1);
        const [charge] = await planReceivables(plan.id);
        const manual = await repository.createManualReceivable(
          clinicId,
          actorId,
          {
            patientId,
            description: "Cobrança avulsa",
            amountInCents: 5000,
            dueDate: "2039-06-15",
          },
        );
        const renegotiation = await repository.renegotiateReceivables(
          clinicId,
          actorId,
          {
            receivableIds: [charge!.id, manual.id],
            totalAmountInCents: 35000,
            installments: 1,
            firstDueDate: "2039-07-10",
            reason: "Acordo com o cliente",
          },
        );
        expect(renegotiation.newReceivables[0]?.planId).toBeUndefined();
        expect(await summary(plan.id, patientId)).toBeUndefined();
      });

      it.skipIf(storage === "memory")(
        "links renegotiations made before the fix to their plan",
        async () => {
          const { plan, patientId } = await createPlan("Pacote antigo", 3);
          const [, second, third] = await planReceivables(plan.id);
          const renegotiation = await repository.renegotiateReceivables(
            clinicId,
            actorId,
            {
              receivableIds: [second!.id, third!.id],
              totalAmountInCents: 20000,
              installments: 2,
              firstDueDate: "2039-08-10",
              reason: "Acordo com o cliente",
            },
          );
          // Como ficava antes da correção: parcelas novas sem plano.
          await database!.pool.query(
            "UPDATE receivables SET plan_id = NULL WHERE renegotiation_id = $1",
            [renegotiation.id],
          );
          expect(await summary(plan.id, patientId)).toMatchObject({
            installmentCount: 1,
            openCount: 1,
          });
          const migration = await readFile(
            fileURLToPath(
              new URL(
                "../../../../migrations/0072_renegotiation_plan_link.sql",
                import.meta.url,
              ),
            ),
            "utf8",
          );
          const backfill = migration
            .slice(migration.indexOf("UPDATE"))
            .split(";")
            .map((statement) => statement.trim())
            .filter(Boolean);
          expect(backfill).toHaveLength(3);
          for (const statement of backfill)
            await database!.pool.query(statement);
          expect(await summary(plan.id, patientId)).toMatchObject({
            installmentCount: 3,
            openCount: 3,
          });
        },
      );
    },
  );
}

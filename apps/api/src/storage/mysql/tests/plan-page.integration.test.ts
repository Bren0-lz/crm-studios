import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  patientInputSchema,
  saoPauloToday,
  type PatientPlanInput,
} from "@crm/contracts";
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

// PG5: planos paginados no servidor (busca, situação, cliente) e métricas da página Planos.
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: planos paginados (PG5)`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("pg5");
          repository = new MysqlClinicRepository(database.pool);
        }
      }, 60_000);
      beforeEach(() => {
        if (storage === "memory") repository = new MemoryClinicRepository();
      });
      afterAll(async () => {
        await database?.drop();
      });

      async function fixture() {
        const tag = randomUUID().slice(0, 8);
        const patient = (fullName: string) =>
          repository.createPatient(
            clinicId,
            patientInputSchema.parse({
              cpf: nextTestCpf(),
              fullName,
              phone: "11988887777",
              whatsapp: "11988887777",
              emergencyContactName: "Contato",
              emergencyContactPhone: "11988887777",
              emergencyContactWhatsapp: "11988887777",
            }),
          );
        const agata = await patient(`Ágata Paginada ${tag}`);
        const bruno = await patient(`Bruno Paginado ${tag}`);
        const service = await repository.createService(clinicId, {
          name: `PG5 ${tag}`,
          durationMinutes: 30,
        });
        const services = [
          { serviceId: service.id, totalSessions: 4, totalValueInCents: 8_000 },
        ];
        const template = await repository.createPlanTemplate(
          clinicId,
          actorId,
          { name: `PG5 ${tag}`, totalValueInCents: 8_000, services },
        );
        const today = saoPauloToday();
        const planInput = (patientId: string): PatientPlanInput => ({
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
        });
        return { tag, agata, bruno, today, planInput, services };
      }

      it("pagina 30 planos com o total dos mesmos filtros e resolve a renovação por linha", async () => {
        const { tag, agata, bruno, today, planInput, services } =
          await fixture();
        const created: string[] = [];
        for (let index = 0; index < 30; index += 1)
          created.push(
            (
              await repository.createPatientPlan(
                clinicId,
                actorId,
                planInput(index < 27 ? agata.id : bruno.id),
              )
            ).id,
          );

        const first = await repository.listPatientPlanPage(clinicId, {
          search: tag,
          status: "all",
          offset: 0,
          limit: 25,
        });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        const second = await repository.listPatientPlanPage(clinicId, {
          search: tag,
          status: "all",
          offset: 25,
          limit: 25,
        });
        expect(second.items).toHaveLength(5);
        expect(second.total).toBe(30);
        // Ordem estável (mais recente primeiro, id no desempate): as páginas não se repetem.
        const ids = [...first.items, ...second.items].map((item) => item.id);
        expect(new Set(ids).size).toBe(30);
        expect(new Set(ids)).toEqual(new Set(created));

        // Busca sem acento nem maiúscula e filtro por cliente mudam o total.
        const searched = await repository.listPatientPlanPage(clinicId, {
          search: `agata paginada ${tag}`,
          status: "all",
          offset: 0,
          limit: 25,
        });
        expect(searched.total).toBe(27);
        const ofBruno = await repository.listPatientPlanPage(clinicId, {
          status: "all",
          patientId: bruno.id,
          offset: 0,
          limit: 25,
        });
        expect(ofBruno.total).toBe(3);
        expect(ofBruno.items.every((item) => item.patientId === bruno.id)).toBe(
          true,
        );

        // Situação: pausado, cancelado, esgotado (ativo sem saldo) e vencendo.
        await repository.updatePatientPlanStatus(
          clinicId,
          actorId,
          created[0]!,
          "paused",
        );
        await repository.updatePatientPlanStatus(
          clinicId,
          actorId,
          created[1]!,
          "cancelled",
        );
        const expiring = await repository.createPatientPlan(clinicId, actorId, {
          ...planInput(bruno.id),
          validFrom: today,
          validUntil: addDaysToIsoDate(today, 10),
        });
        const count = async (
          status: "active" | "paused" | "cancelled" | "expiring",
        ) =>
          (
            await repository.listPatientPlanPage(clinicId, {
              search: tag,
              status,
              offset: 0,
              limit: 25,
            })
          ).total;
        expect(await count("paused")).toBe(1);
        expect(await count("cancelled")).toBe(1);
        expect(await count("active")).toBe(29);
        const expiringPage = await repository.listPatientPlanPage(clinicId, {
          search: tag,
          status: "expiring",
          offset: 0,
          limit: 25,
        });
        expect(expiringPage.items.map((item) => item.id)).toEqual([
          expiring.id,
        ]);

        // Métricas: chips com busca/cliente; cartões da clínica inteira.
        const metrics = await repository.getPlanMetrics(clinicId, {
          search: tag,
        });
        expect(metrics.counts).toMatchObject({
          all: 31,
          active: 29,
          paused: 1,
          cancelled: 1,
          exhausted: 0,
          expired: 0,
          tab_credit: 0,
          expiring: 1,
        });
        const ofPatient = await repository.getPlanMetrics(clinicId, {
          patientId: bruno.id,
        });
        expect(ofPatient.counts.all).toBe(4);
        expect(ofPatient.total).toBe(metrics.total);
        expect(metrics.total).toBeGreaterThanOrEqual(31);
        const clinicPlans = await repository.listPatientPlans(clinicId);
        expect(metrics.total).toBe(clinicPlans.length);
        expect(metrics.availableSessions).toBe(
          clinicPlans
            .filter((plan) => !plan.sourceTabId && plan.kind !== "recurring")
            .reduce((sum, plan) => sum + plan.remainingSessions, 0),
        );

        // Renovação calculada no servidor: manual, automática e renovado (com a data seguinte).
        const renewable = await repository.createPatientPlan(
          clinicId,
          actorId,
          {
            ...planInput(agata.id),
            validFrom: "2040-01-01",
            validUntil: "2040-01-31",
            firstDueDate: "2040-01-01",
          },
        );
        const renewed = await repository.renewPatientPlan(
          clinicId,
          actorId,
          renewable.id,
          {
            name: renewable.name,
            services,
            validFrom: "2040-02-01",
            validUntil: "2040-02-29",
            totalValueInCents: 8_000,
            installments: 1,
            firstDueDate: "2040-02-01",
            autoRenew: true,
          },
        );
        expect(renewed).toBeTruthy();
        const renewals = new Map(
          (
            await repository.listPatientPlanPage(clinicId, {
              patientId: agata.id,
              status: "all",
              offset: 0,
              limit: 100,
            })
          ).items.map((item) => [item.id, item.renewal]),
        );
        expect(renewals.get(renewable.id)).toEqual({
          kind: "renewed",
          validFrom: "2040-02-01",
        });
        expect(renewals.get(renewed!.id)).toEqual({
          kind: "automatic",
          validFrom: "2040-03-01",
        });
        expect(renewals.get(created[2]!)).toEqual({ kind: "manual" });
      });
    },
  );
}

import { patientInputSchema } from "@crm/contracts";
import { describe, expect, it } from "vitest";
import { nextTestCpf } from "../../test-support/cpf.js";
import {
  OWNER_ID,
  authenticatedApp,
} from "../../test-support/legacy-fixtures.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

// PG5: planos paginados no servidor e métricas da página Planos.
describe("GET /plans/page", () => {
  it("pages 30 plans, filters in the server and keeps /plans complete", async () => {
    const { app, token, repository } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const patient = await repository.createPatient(
      clinicId,
      patientInputSchema.parse({
        cpf: nextTestCpf(),
        fullName: "Cecília Paginada",
        phone: "11988887777",
        whatsapp: "11988887777",
        emergencyContactName: "Contato",
        emergencyContactPhone: "11988887777",
        emergencyContactWhatsapp: "11988887777",
      }),
    );
    const [service] = await repository.listServices(clinicId);
    const services = [
      { serviceId: service!.id, totalSessions: 4, totalValueInCents: 8_000 },
    ];
    const template = await repository.createPlanTemplate(clinicId, OWNER_ID, {
      name: "Pacote paginado",
      totalValueInCents: 8_000,
      services,
    });
    const ids: string[] = [];
    for (let index = 0; index < 30; index += 1)
      ids.push(
        (
          await repository.createPatientPlan(clinicId, OWNER_ID, {
            patientId: patient.id,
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
          })
        ).id,
      );
    await repository.updatePatientPlanStatus(
      clinicId,
      OWNER_ID,
      ids[0]!,
      "paused",
    );
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };

    const first = await get(`/plans/page?patientId=${patient.id}&limit=25`);
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({
      patientName: "Cecília Paginada",
      renewal: { kind: "manual" },
    });
    const second = await get(
      `/plans/page?patientId=${patient.id}&limit=25&offset=25`,
    );
    expect(second.items).toHaveLength(5);
    expect(second.total).toBe(30);

    const paused = await get(
      `/plans/page?search=cecilia paginada&status=paused`,
    );
    expect(paused.total).toBe(1);
    expect(paused.items[0].id).toBe(ids[0]);

    const metrics = await get(`/plans/metrics?search=CECILIA`);
    expect(metrics.counts).toMatchObject({ all: 30, active: 29, paused: 1 });
    expect(metrics.total).toBeGreaterThanOrEqual(30);

    // A lista completa (também usada pela API externa) continua um array.
    const all = await get(`/plans?patientId=${patient.id}`);
    expect(Array.isArray(all)).toBe(true);
    expect(all).toHaveLength(30);

    for (const url of [
      "/plans/page?limit=101",
      "/plans/page?status=unknown",
      "/plans/metrics?patientId=abc",
    ]) {
      const invalid = await app.inject({ method: "GET", url, headers });
      expect(invalid.statusCode).toBe(400);
    }
    await app.close();
  });
});

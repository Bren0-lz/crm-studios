import type {
  ListPage,
  WaitlistPageRow,
  WaitlistSummary,
} from "@crm/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import { nextTestCpf } from "../../test-support/cpf.js";
import {
  waitlistActorId as actor,
  waitlistClinicId as clinicId,
} from "../../test-support/waitlist-suite.js";

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("GET /waitlist/page e /waitlist/summary", () => {
  it("pagina no servidor, filtra e resume a procura", async () => {
    const repository = new MemoryClinicRepository();
    const app = await buildApp({ repository, logger: false });
    apps.push(app);
    const headers = {
      authorization: `Bearer ${app.jwt.sign({ sub: actor, clinicId, role: "admin" })}`,
    };
    const [first, second] = await repository.listServices(clinicId);
    const before = await repository.listWaitlist(clinicId);
    for (let index = 0; index < 30; index += 1) {
      const patient = await repository.createPatient(clinicId, {
        cpf: nextTestCpf(),
        fullName: `Paginada ${String(index).padStart(2, "0")}`,
        phone: "11977776666",
        tags: [],
      });
      await repository.createWaitlistEntry(clinicId, actor, {
        patientId: patient.id,
        kind: "service",
        serviceId: (index < 20 ? first : second)!.id,
        productId: null,
        notes: "",
      });
    }
    const get = async <T>(url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode, response.body).toBe(200);
      return response.json<T>();
    };
    const search = "search=paginada";
    const page1 = await get<ListPage<WaitlistPageRow>>(
      `/waitlist/page?${search}&limit=25`,
    );
    expect([page1.total, page1.items.length]).toEqual([30, 25]);
    expect(page1.items[0]).toMatchObject({
      type: "entry",
      position: expect.any(Number),
      entry: { patientName: "Paginada 00" },
    });
    const page2 = await get<ListPage<WaitlistPageRow>>(
      `/waitlist/page?${search}&limit=25&offset=25`,
    );
    expect(page2.items).toHaveLength(5);
    const bySecond = await get<ListPage<WaitlistPageRow>>(
      `/waitlist/page?${search}&item=service:${second!.id}`,
    );
    expect(bySecond.total).toBe(10);
    const served = await get<ListPage<WaitlistPageRow>>(
      `/waitlist/page?${search}&status=served`,
    );
    expect(served.total).toBe(0);

    const summary = await get<WaitlistSummary>("/waitlist/summary");
    expect(summary.total).toBeGreaterThanOrEqual(before.length + 30);
    expect(
      summary.demand.find((item) => item.key === `service:${first!.id}`)?.total,
    ).toBeGreaterThanOrEqual(20);
    expect(summary.items.map((item) => item.key)).toEqual(
      expect.arrayContaining([`service:${first!.id}`, `service:${second!.id}`]),
    );

    const invalid = await app.inject({
      method: "GET",
      url: "/waitlist/page?item=turma:1",
      headers,
    });
    expect(invalid.statusCode).toBe(400);
  });
});

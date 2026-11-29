import type {
  Appointment,
  ListPage,
  PendingFinalizationOptions,
} from "@crm/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222";
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  vi.useRealTimers();
});

async function setup() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2039-06-10T18:00:00Z"));
  const repository = new MemoryClinicRepository(),
    app = await buildApp({ repository, logger: false });
  apps.push(app);
  const headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
  };
  const professionals = await repository.listProfessionals(clinicId),
    [room] = await repository.listRooms(clinicId),
    services = await repository.listServices(clinicId),
    [patient, other] = await repository.listPatients(clinicId);
  return {
    app,
    repository,
    headers,
    professionals,
    room,
    services,
    patient,
    other,
  };
}

const get = async <T>(
  app: Awaited<ReturnType<typeof buildApp>>,
  headers: Record<string, string>,
  url: string,
) => {
  const response = await app.inject({ method: "GET", url, headers });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<T>();
};

describe("GET /appointments/pending-finalization/page", () => {
  it("pagina no servidor com total e filtros, e devolve as opções", async () => {
    const {
      app,
      repository,
      headers,
      professionals,
      room,
      services,
      patient,
      other,
    } = await setup();
    const ids: string[] = [];
    // 30 atendimentos passados em janeiro de 2039, um por dia; o 1º é de outro cliente.
    for (let day = 1; day <= 30; day += 1) {
      const created = await repository.createAppointment(clinicId, {
        patientId: (day === 1 ? other : patient)!.id,
        professionalId: professionals[0]!.id,
        roomId: room!.id,
        serviceId: services[0]!.id,
        startsAt: `2039-01-${String(day).padStart(2, "0")}T12:00:00Z`,
        visitType: "regular",
        notes: "",
      });
      if (day % 2 === 0)
        await repository.updateAppointmentStatus(
          clinicId,
          created.id,
          "confirmed",
        );
      ids.push(created.id);
    }
    const period = "from=2039-01-01&to=2039-01-31";
    const first = await get<ListPage<Appointment>>(
      app,
      headers,
      `/appointments/pending-finalization/page?${period}&limit=25`,
    );
    expect(first.total).toBe(30);
    expect(first.items).toHaveLength(25);
    expect(first.items.map((item) => item.id)).toEqual(ids.slice(0, 25));
    const second = await get<ListPage<Appointment>>(
      app,
      headers,
      `/appointments/pending-finalization/page?${period}&limit=25&offset=25`,
    );
    expect(second.items.map((item) => item.id)).toEqual(ids.slice(25));

    const confirmed = await get<ListPage<Appointment>>(
      app,
      headers,
      `/appointments/pending-finalization/page?${period}&status=confirmed`,
    );
    expect(confirmed.total).toBe(15);
    const oneDay = await get<ListPage<Appointment>>(
      app,
      headers,
      "/appointments/pending-finalization/page?from=2039-01-05&to=2039-01-05",
    );
    expect(oneDay.items.map((item) => item.id)).toEqual([ids[4]]);

    const term = other!.fullName
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase();
    const searched = await get<ListPage<Appointment>>(
      app,
      headers,
      `/appointments/pending-finalization/page?${period}&search=${encodeURIComponent(term)}`,
    );
    expect(searched.items.map((item) => item.id)).toEqual([ids[0]]);

    const byService = await get<ListPage<Appointment>>(
      app,
      headers,
      `/appointments/pending-finalization/page?${period}&serviceId=${services[1]!.id}`,
    );
    expect(byService.total).toBe(0);

    const all = await get<Appointment[]>(
      app,
      headers,
      "/appointments/pending-finalization",
    );
    const options = await get<PendingFinalizationOptions>(
      app,
      headers,
      "/appointments/pending-finalization/options",
    );
    expect(options.total).toBe(all.length);
    expect(options.professionals).toContainEqual({
      id: professionals[0]!.id,
      name: professionals[0]!.fullName,
    });
    expect(options.services).toContainEqual({
      id: services[0]!.id,
      name: services[0]!.name,
    });
  });

  it("recusa período invertido", async () => {
    const { app, headers } = await setup();
    const response = await app.inject({
      method: "GET",
      url: "/appointments/pending-finalization/page?from=2039-02-01&to=2039-01-01",
      headers,
    });
    expect(response.statusCode).toBe(400);
  });
});

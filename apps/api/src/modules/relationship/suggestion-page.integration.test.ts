import {
  countContactSuggestions,
  groupSuggestionsByPatient,
  type CommercialEvent,
  type ContactSuggestion,
  type ContactSuggestionCounts,
  type ListPage,
  type PatientOption,
} from "@crm/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import { nextTestCpf } from "../../test-support/cpf.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222";
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const repository = new MemoryClinicRepository(true);
  const app = await buildApp({ repository, logger: false });
  apps.push(app);
  const headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
  };
  const get = async <T>(url: string) => {
    const response = await app.inject({ method: "GET", url, headers });
    expect(response.statusCode, response.body).toBe(200);
    return response.json<T>();
  };
  return { repository, app, headers, get };
}

describe("PG9: listas paginadas de Prontuários, Eventos e Relacionamento", () => {
  it("pagina os contatos sugeridos por cliente e filtra o motivo no servidor", async () => {
    const { get } = await setup();
    const all = await get<ContactSuggestion[]>("/relationship/suggestions");
    const groups = groupSuggestionsByPatient(all);
    expect(groups.length).toBeGreaterThan(1);
    const page = await get<ListPage<ContactSuggestion[]>>(
      "/relationship/suggestions/page?limit=1",
    );
    expect(page.total).toBe(groups.length);
    expect(page.items).toEqual(groups.slice(0, 1));
    const second = await get<ListPage<ContactSuggestion[]>>(
      "/relationship/suggestions/page?limit=1&offset=1",
    );
    expect(second.items).toEqual(groups.slice(1, 2));

    const reason = all[0]!.reason;
    const byReason = await get<ListPage<ContactSuggestion[]>>(
      `/relationship/suggestions/page?reason=${reason}&limit=100`,
    );
    expect(byReason.items.flat().every((item) => item.reason === reason)).toBe(
      true,
    );
    expect(byReason.items.flat()).toHaveLength(
      all.filter((item) => item.reason === reason).length,
    );
    const patientId = all[0]!.patientId;
    const ofPatient = await get<ListPage<ContactSuggestion[]>>(
      `/relationship/suggestions/page?patientId=${patientId}`,
    );
    expect(ofPatient.total).toBe(1);
    expect(
      ofPatient.items[0]!.every((item) => item.patientId === patientId),
    ).toBe(true);

    const counts = await get<ContactSuggestionCounts>(
      "/relationship/suggestions/counts",
    );
    expect(counts).toEqual(countContactSuggestions(all, {}));
    expect(counts.clients).toBe(groups.length);
  });

  it("pagina os eventos e a lista mínima de clientes com busca no servidor", async () => {
    const { repository, get } = await setup();
    for (let index = 0; index < 30; index += 1)
      await repository.createEvent(clinicId, actorId, {
        name: `Evento PG9 ${index}`,
        startsAt: new Date(Date.UTC(2031, 0, 1 + index, 12)).toISOString(),
      });
    const events = await get<CommercialEvent[]>("/events");
    const first = await get<ListPage<CommercialEvent>>("/events/page");
    expect([first.total, first.items.length]).toEqual([events.length, 25]);
    const last = await get<ListPage<CommercialEvent>>(`/events/page?offset=25`);
    expect(last.items).toEqual(events.slice(25, 50));

    for (let index = 0; index < 30; index += 1)
      await repository.createPatient(clinicId, {
        cpf: nextTestCpf(),
        fullName: `Prontuário Paginado ${String(index).padStart(2, "0")}`,
        phone: "11977776666",
        tags: [],
      });
    const options = await get<ListPage<PatientOption>>(
      "/patients/options/page?search=prontuario%20paginado&limit=25",
    );
    expect([options.total, options.items.length]).toEqual([30, 25]);
    expect(options.items[0]).toMatchObject({
      fullName: "Prontuário Paginado 00",
      tags: expect.any(Array),
    });
    const rest = await get<ListPage<PatientOption>>(
      "/patients/options/page?search=prontuario%20paginado&offset=25",
    );
    expect(rest.items.map((item) => item.fullName)).toEqual(
      [25, 26, 27, 28, 29].map((index) => `Prontuário Paginado ${index}`),
    );
  });
});

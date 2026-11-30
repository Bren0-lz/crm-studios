import { afterEach, describe, expect, it } from "vitest";
import type { ProfessionalAvailability } from "@crm/contracts";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222",
  ana = "33333333-3333-4333-8333-333333333333",
  paulo = "44444444-4444-4444-8444-444444444444",
  apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const repository = new MemoryClinicRepository(),
    app = await buildApp({ repository, logger: false });
  apps.push(app);
  const token = (sub: string, role: "admin" | "user") => ({
    authorization: `Bearer ${app.jwt.sign({ sub, clinicId, role })}`,
  });
  const user = async (email: string, permissions: string[]) =>
    token(
      (
        await repository.createAdminUser(
          clinicId,
          actorId,
          {
            fullName: "Recepção",
            email,
            password: "Password123",
            role: "user",
            permissions: permissions as never,
          },
          "unused",
        )
      ).id,
      "user",
    );
  const admin = token(actorId, "admin");
  const save = (id: string, intervals: unknown[], headers = admin) =>
    app.inject({
      method: "PUT",
      url: `/professionals/${id}/availability`,
      headers,
      payload: { intervals },
    });
  const read = (url: string, headers = admin) =>
    app.inject({ method: "GET", url, headers });
  return { repository, admin, user, save, read };
}

describe("expediente das profissionais", () => {
  it("começa vazio: sem expediente não há horário inventado", async () => {
    const { read } = await setup();
    const all = await read("/professionals/availability");
    expect(all.statusCode).toBe(200);
    expect(all.json<ProfessionalAvailability[]>()).toEqual([
      // Em ordem de nome: "Dr. Paulo Nunes" antes de "Dra. Ana Martins".
      { professionalId: paulo, intervals: [] },
      { professionalId: ana, intervals: [] },
    ]);
    expect((await read(`/professionals/${ana}/availability`)).json()).toEqual({
      professionalId: ana,
      intervals: [],
    });
  });

  it("salva vários intervalos por dia, em ordem, e substitui o expediente anterior", async () => {
    const { save, read } = await setup();
    const first = await save(ana, [
      { weekday: 1, start: "14:00", end: "18:00" },
      { weekday: 1, start: "08:00", end: "12:00" },
      { weekday: 3, start: "08:00", end: "12:00" },
    ]);
    expect(first.statusCode).toBe(200);
    expect(first.json<ProfessionalAvailability>().intervals).toEqual([
      { weekday: 1, start: "08:00", end: "12:00" },
      { weekday: 1, start: "14:00", end: "18:00" },
      { weekday: 3, start: "08:00", end: "12:00" },
    ]);
    await save(paulo, [{ weekday: 5, start: "09:00", end: "13:00" }]);
    await save(ana, [{ weekday: 2, start: "10:00", end: "11:30" }]);
    expect(
      (await read("/professionals/availability")).json<
        ProfessionalAvailability[]
      >(),
    ).toEqual([
      {
        professionalId: paulo,
        intervals: [{ weekday: 5, start: "09:00", end: "13:00" }],
      },
      {
        professionalId: ana,
        intervals: [{ weekday: 2, start: "10:00", end: "11:30" }],
      },
    ]);
    expect((await save(ana, [])).json()).toEqual({
      professionalId: ana,
      intervals: [],
    });
  });

  it("recusa sobreposição e início depois do fim sem gravar nada", async () => {
    const { save, read } = await setup();
    await save(ana, [{ weekday: 1, start: "08:00", end: "12:00" }]);
    const overlap = await save(ana, [
      { weekday: 1, start: "08:00", end: "12:00" },
      { weekday: 1, start: "11:00", end: "13:00" },
    ]);
    expect(overlap.statusCode).toBe(400);
    expect(overlap.json().message).toContain(
      "Segunda: os intervalos se sobrepõem.",
    );
    expect(
      (await save(ana, [{ weekday: 2, start: "12:00", end: "08:00" }]))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await read(`/professionals/${ana}/availability`)
      ).json<ProfessionalAvailability>().intervals,
    ).toEqual([{ weekday: 1, start: "08:00", end: "12:00" }]);
  });

  it("profissional inexistente ou de outra clínica devolve 404", async () => {
    const { save, read } = await setup();
    const unknown = "99999999-9999-4999-8999-999999999999";
    expect(
      (await read(`/professionals/${unknown}/availability`)).statusCode,
    ).toBe(404);
    expect((await read("/professionals/x/availability")).statusCode).toBe(404);
    const response = await save(unknown, []);
    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("PROFESSIONAL_NOT_FOUND");
  });

  it("salvar é só do admin; ler pede acesso à agenda, turmas ou configurações", async () => {
    const { save, read, user } = await setup();
    const agenda = await user("agenda-expediente@example.com", ["agenda.view"]);
    const finance = await user("financeiro-expediente@example.com", [
      "finance.view",
    ]);
    expect(
      (await save(ana, [{ weekday: 1, start: "08:00", end: "12:00" }], agenda))
        .statusCode,
    ).toBe(403);
    expect((await read("/professionals/availability", agenda)).statusCode).toBe(
      200,
    );
    expect(
      (await read(`/professionals/${ana}/availability`, agenda)).statusCode,
    ).toBe(200);
    expect(
      (await read("/professionals/availability", finance)).statusCode,
    ).toBe(403);
  });
});

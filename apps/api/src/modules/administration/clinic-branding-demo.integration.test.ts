import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222",
  apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function branding(demoMode?: boolean) {
  const app = await buildApp({
    repository: new MemoryClinicRepository(),
    logger: false,
    ...(demoMode === undefined ? {} : { demoMode }),
  });
  apps.push(app);
  const authorization = `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`;
  const headers = { authorization };
  const save = await app.inject({
    method: "PUT",
    url: "/admin/clinic-settings",
    headers,
    payload: { name: "Estúdio Bem-Estar", timezone: "America/Sao_Paulo" },
  });
  expect(save.statusCode).toBe(200);
  return (
    await app.inject({ method: "GET", url: "/clinic/branding", headers })
  ).json<{ name: string; demoMode?: boolean }>();
}

// EN7: o nome do estúdio vem do cadastro; o selo "Demonstração" só no ambiente demo.
describe("marca do estúdio", () => {
  it("devolve o nome do estúdio cadastrado e marca o ambiente de demonstração", async () => {
    expect(await branding(true)).toMatchObject({
      name: "Estúdio Bem-Estar",
      demoMode: true,
    });
  });

  it("fora da demonstração não marca o ambiente", async () => {
    expect(await branding(false)).toMatchObject({
      name: "Estúdio Bem-Estar",
      demoMode: false,
    });
  });
});

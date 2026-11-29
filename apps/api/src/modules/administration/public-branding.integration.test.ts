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

const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const dataUrl = (type: string, content: string | Buffer) =>
  `data:image/${type};base64,${Buffer.from(content).toString("base64")}`;
const svg = (body: string) =>
  dataUrl(
    "svg+xml",
    `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${body}</svg>`,
  );
const webp = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x1a, 0, 0, 0]),
  Buffer.from("WEBPVP8L"),
  Buffer.alloc(18),
]);

async function setup() {
  const app = await buildApp({
    repository: new MemoryClinicRepository(),
    logger: false,
  });
  apps.push(app);
  const headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: actorId, clinicId, role: "admin" })}`,
  };
  const save = (logoDataUrl: string) =>
    app.inject({
      method: "PUT",
      url: "/admin/clinic-settings",
      headers,
      payload: {
        name: "Estúdio Bem-Estar",
        timezone: "America/Sao_Paulo",
        logoDataUrl,
      },
    });
  const publicBranding = () =>
    app.inject({ method: "GET", url: "/public/branding" });
  return { save, publicBranding };
}

// EN8: o login mostra o logotipo do estúdio sem sessão.
describe("marca pública do estúdio (login)", () => {
  it("responde sem login com o nome e o logotipo cadastrados", async () => {
    const { save, publicBranding } = await setup();
    expect((await save("")).statusCode).toBe(200);
    const empty = await publicBranding();
    expect(empty.statusCode).toBe(200);
    expect(empty.json()).toEqual({
      name: "Estúdio Bem-Estar",
      logoDataUrl: "",
    });
    expect((await save(png)).statusCode).toBe(200);
    expect((await publicBranding()).json()).toEqual({
      name: "Estúdio Bem-Estar",
      logoDataUrl: png,
    });
  });

  it("devolve só o nome e o logotipo, sem dados da empresa", async () => {
    const { publicBranding } = await setup();
    expect(Object.keys((await publicBranding()).json()).sort()).toEqual([
      "logoDataUrl",
      "name",
    ]);
  });

  it("aceita SVG e WebP válidos no logotipo", async () => {
    const { save, publicBranding } = await setup();
    const logo = svg(
      '<defs><linearGradient id="g"/></defs><rect width="10" height="10" fill="url(#g)"/>',
    );
    expect((await save(logo)).statusCode).toBe(200);
    expect((await publicBranding()).json()).toMatchObject({
      logoDataUrl: logo,
    });
    expect((await save(dataUrl("webp", webp))).statusCode).toBe(200);
  });

  it.each([
    ["SVG com script", svg("<script>alert(1)</script>")],
    ["SVG com evento", svg('<rect width="1" height="1" onload="alert(1)"/>')],
    ["SVG com link externo", svg('<image href="https://example.com/x.png"/>')],
    ["SVG com HTML embutido", svg("<foreignObject><p>x</p></foreignObject>")],
    ["SVG que não é SVG", dataUrl("svg+xml", "<html><body>x</body></html>")],
    ["WebP com conteúdo de PNG", dataUrl("webp", Buffer.from(png.split(",")[1]!, "base64"))],
    ["PNG com conteúdo de SVG", dataUrl("png", "<svg></svg>")],
  ])("recusa %s", async (_label, logo) => {
    const { save } = await setup();
    const response = await save(logo);
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toBeTruthy();
  });

  it("recusa logotipo acima de 2 MB", async () => {
    const { save } = await setup();
    const big = Buffer.concat([webp, Buffer.alloc(2 * 1024 * 1024)]);
    expect((await save(dataUrl("webp", big))).statusCode).toBe(413);
  });
});

import { nextTestCpf } from "../../test-support/cpf.js";
import { describe, expect, it } from "vitest";
import { authenticatedApp } from "../../test-support/legacy-fixtures.js";
import "../../test-support/legacy-setup.js";

// PG2: lista de clientes paginada no servidor, contagem das etiquetas e opções de perfil.
describe("GET /patients/page", () => {
  it("pages 30 clients, counts with the same filters and keeps /patients complete", async () => {
    const { app, token } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    for (let index = 1; index <= 30; index += 1) {
      const created = await app.inject({
        method: "POST",
        url: "/patients",
        headers,
        payload: {
          cpf: nextTestCpf(),
          fullName: `Paginada ${String(index).padStart(2, "0")}`,
          phone: "11955550000",
          whatsapp: "11955550000",
          emergencyContactName: "Contato",
          emergencyContactPhone: "11955550000",
          emergencyContactWhatsapp: "11955550000",
          city: index <= 3 ? "Contagem" : "Belo Horizonte",
          tags: [],
        },
      });
      expect(created.statusCode).toBe(201);
    }
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };

    const first = await get("/patients/page?search=Paginada&limit=25");
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    expect(first.items[0].fullName).toBe("Paginada 01");
    // Etiquetas automáticas aplicadas na rota, como em `GET /patients`.
    expect(first.items[0].tags).toEqual([]);
    const second = await get(
      "/patients/page?search=Paginada&limit=25&offset=25",
    );
    expect(second.items).toHaveLength(5);
    expect(second.total).toBe(30);

    const filtered = await get(
      "/patients/page?search=Paginada&city=Contagem&sort=name_desc",
    );
    expect(filtered.total).toBe(3);
    expect(
      filtered.items.map((item: { fullName: string }) => item.fullName),
    ).toEqual(["Paginada 03", "Paginada 02", "Paginada 01"]);

    expect(
      await get("/patients/tag-counts?search=Paginada&city=Contagem"),
    ).toEqual({ total: 3, tags: {} });
    const options = await get("/patients/filter-options");
    expect(options.city).toEqual(
      expect.arrayContaining(["Belo Horizonte", "Contagem"]),
    );

    // A lista completa continua igual.
    expect(await get("/patients?search=Paginada")).toHaveLength(30);

    const invalid = await app.inject({
      method: "GET",
      url: "/patients/page?limit=101",
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });
});

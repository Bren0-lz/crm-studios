import { nextTestCpf } from "../../test-support/cpf.js";
import { describe, expect, it } from "vitest";
import {
  authenticatedApp,
  roleSub,
  seedRoleUsers,
  tokenRole,
} from "../../test-support/legacy-fixtures.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

// PG3: contas a receber paginadas no servidor e contagens dos chips com os mesmos filtros.
describe("GET /finance/receivables/page", () => {
  it("pages 30 receivables, filters and counts on the server and keeps the workspace list", async () => {
    const { app, token } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const patient = async (fullName: string) => {
      const created = await app.inject({
        method: "POST",
        url: "/patients",
        headers,
        payload: {
          cpf: nextTestCpf(),
          fullName,
          phone: "11955550000",
          whatsapp: "11955550000",
          emergencyContactName: "Contato",
          emergencyContactPhone: "11955550000",
          emergencyContactWhatsapp: "11955550000",
          tags: [],
        },
      });
      expect(created.statusCode).toBe(201);
      return created.json().id as string;
    };
    const ana = await patient("Ânia Paginada");
    const bia = await patient("Bia Outra");
    const receivable = async (
      patientId: string,
      description: string,
      dueDate: string,
    ) => {
      const created = await app.inject({
        method: "POST",
        url: "/finance/receivables",
        headers,
        payload: { patientId, description, amountInCents: 1000, dueDate },
      });
      expect(created.statusCode).toBe(201);
      return created.json().id as string;
    };
    const ids: string[] = [];
    for (let index = 1; index <= 30; index += 1)
      ids.push(
        await receivable(
          ana,
          `Parcela ${String(index).padStart(2, "0")}`,
          `2041-01-${String(index).padStart(2, "0")}`,
        ),
      );
    // Uma vencida (no passado) e outra cliente, para os filtros.
    await receivable(ana, "Parcela antiga", "2020-01-10");
    await receivable(bia, "Parcela da Bia", "2041-02-01");
    for (const id of ids.slice(0, 2)) {
      const paid = await app.inject({
        method: "POST",
        url: `/finance/receivables/${id}/pay`,
        headers,
        payload: { paymentMethod: "pix" },
      });
      expect(paid.statusCode).toBe(200);
    }
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const period = "dateField=dueDate&from=2041-01-01&to=2041-01-31";

    const first = await get(
      `/finance/receivables/page?patientId=${ana}&${period}&limit=25`,
    );
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    // Ordem por vencimento; itens como no resumo (cliente, origem e situação).
    expect(first.items[0]).toMatchObject({
      description: "Parcela 01",
      patientName: "Ânia Paginada",
      source: "manual",
      status: "paid",
    });
    const second = await get(
      `/finance/receivables/page?patientId=${ana}&${period}&limit=25&offset=25`,
    );
    expect(second.items).toHaveLength(5);
    expect(second.total).toBe(30);
    expect(second.items.at(-1).description).toBe("Parcela 30");

    // Situação, busca (sem acento) e cliente mudam o total.
    const paid = await get(
      `/finance/receivables/page?patientId=${ana}&situation=paid`,
    );
    expect(paid.total).toBe(2);
    const overdue = await get(
      `/finance/receivables/page?patientId=${ana}&situation=overdue`,
    );
    expect(
      overdue.items.map((item: { description: string }) => item.description),
    ).toEqual(["Parcela antiga"]);
    expect(
      (await get("/finance/receivables/page?search=ania%20pag&limit=100"))
        .total,
    ).toBe(31);
    expect(
      (await get(`/finance/receivables/page?patientId=${bia}`)).items,
    ).toMatchObject([{ description: "Parcela da Bia", status: "open" }]);

    // Contagens dos chips: a situação não filtra; a soma das situações é "Todas".
    expect(
      await get(`/finance/receivables/counts?patientId=${ana}&situation=paid`),
    ).toEqual({
      total: 31,
      unsigned: 2,
      situations: { all: 31, open: 28, overdue: 1, paid: 2, cancelled: 0 },
    });
    expect(
      await get(
        `/finance/receivables/counts?patientId=${ana}&unsignedOnly=true`,
      ),
    ).toMatchObject({
      unsigned: 2,
      situations: { all: 2, paid: 2, open: 0 },
    });
    expect(
      await get(`/finance/receivables/counts?patientId=${ana}&search=ninguem`),
    ).toMatchObject({ total: 31, unsigned: 0, situations: { all: 0 } });

    // O workspace continua com a lista completa.
    const workspace = await get("/finance/workspace");
    expect(
      workspace.summary.receivables.filter(
        (item: { patientId: string }) => item.patientId === ana,
      ),
    ).toHaveLength(31);

    const invalid = await app.inject({
      method: "GET",
      url: "/finance/receivables/page?limit=101",
      headers,
    });
    expect(invalid.statusCode).toBe(400);

    // Mesma permissão do Financeiro: a recepção não vê.
    await seedRoleUsers(app);
    const reception = {
      authorization: `Bearer ${app.jwt.sign({ sub: roleSub(app, "reception"), clinicId, role: tokenRole("reception") })}`,
    };
    for (const url of [
      "/finance/receivables/page",
      "/finance/receivables/counts",
    ]) {
      const denied = await app.inject({
        method: "GET",
        url,
        headers: reception,
      });
      expect(denied.statusCode).toBe(403);
    }
    await app.close();
  });
});

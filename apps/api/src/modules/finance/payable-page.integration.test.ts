import { saoPauloToday } from "@crm/contracts";
import { describe, expect, it } from "vitest";
import { seedCommissions } from "../../test-support/commission-seed.js";
import {
  authenticatedApp,
  OWNER_ID,
  roleSub,
  seedRoleUsers,
  tokenRole,
} from "../../test-support/legacy-fixtures.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111";

function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// PG4: contas a pagar e comissões paginadas no servidor, com o resumo agregado.
describe("GET /finance/payables/page e /finance/commissions/page", () => {
  it("pages 30 payables, filters and summarizes on the server and keeps the workspace list", async () => {
    const { app, token } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const category = await app.inject({
      method: "POST",
      url: "/finance/categories",
      headers,
      payload: { name: "Pg4 Operacional", kind: "expense" },
    });
    expect(category.statusCode).toBe(201);
    const categoryId = category.json().id as string;
    const payable = async (description: string, dueDate: string) => {
      const created = await app.inject({
        method: "POST",
        url: "/finance/payables",
        headers,
        payload: {
          description,
          supplier: "Fornecedor Pg4",
          categoryId,
          dueDate,
          amountInCents: 1000,
        },
      });
      expect(created.statusCode).toBe(201);
      return created.json().id as string;
    };
    const today = saoPauloToday();
    const ids: string[] = [];
    for (let index = 1; index <= 30; index += 1)
      ids.push(
        await payable(
          `Pg4 conta ${String(index).padStart(2, "0")}`,
          `2041-01-${String(index).padStart(2, "0")}`,
        ),
      );
    // Duas pagas hoje (no mês), uma vencida e uma paga num mês antigo.
    for (const id of ids.slice(0, 2)) {
      const paid = await app.inject({
        method: "POST",
        url: `/finance/payables/${id}/pay`,
        headers,
        payload: { paymentMethod: "pix" },
      });
      expect(paid.statusCode).toBe(200);
    }
    await payable("Pg4 vencida água", shiftDate(today, -2));
    const old = await payable("Pg4 antiga", "2020-01-05");
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/finance/payables/${old}/pay`,
          headers,
          payload: {
            paymentMethod: "cash",
            paidAt: "2020-01-10T13:00:00.000Z",
          },
        })
      ).statusCode,
    ).toBe(200);

    const period = "search=Pg4%20conta&allPaid=true";
    const first = await get(`/finance/payables/page?${period}&limit=25`);
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    // Grupos da tela: a vencer pelo vencimento, depois as pagas.
    expect(first.items[0]).toMatchObject({
      description: "Pg4 conta 03",
      categoryName: "Pg4 Operacional",
      status: "open",
      overdue: false,
    });
    const second = await get(
      `/finance/payables/page?${period}&limit=25&offset=25`,
    );
    expect(second.total).toBe(30);
    const secondNames = second.items.map(
      (item: { description: string }) => item.description,
    );
    expect(second.items).toHaveLength(5);
    expect(secondNames.slice(0, 3)).toEqual([
      "Pg4 conta 28",
      "Pg4 conta 29",
      "Pg4 conta 30",
    ]);
    expect([...secondNames.slice(3)].sort()).toEqual([
      "Pg4 conta 01",
      "Pg4 conta 02",
    ]);
    expect(second.items.at(-1).status).toBe("paid");

    // Situação, busca sem acento, período e as pagas antigas mudam o total.
    expect(
      (await get(`/finance/payables/page?${period}&status=paid`)).total,
    ).toBe(2);
    expect(
      (await get("/finance/payables/page?search=PG4%20VENCIDA%20AGUA")).items,
    ).toMatchObject([{ description: "Pg4 vencida água", overdue: true }]);
    expect(
      (await get("/finance/payables/page?search=Pg4&status=overdue")).total,
    ).toBe(1);
    expect(
      (
        await get(
          "/finance/payables/page?search=Pg4&from=2041-01-01&to=2041-01-10",
        )
      ).total,
    ).toBe(10);
    expect((await get("/finance/payables/page?search=Pg4")).total).toBe(31);
    expect(
      (await get("/finance/payables/page?search=Pg4&allPaid=true")).total,
    ).toBe(32);
    expect(
      (await get("/finance/payables/page?search=Pg4&paymentMethod=cash")).total,
    ).toBe(0);
    expect(
      (
        await get(
          "/finance/payables/page?search=Pg4&paymentMethod=cash&allPaid=true",
        )
      ).total,
    ).toBe(1);

    // Resumo: grupos e pagas escondidas com os filtros; o topo sem filtro.
    const summary = await get("/finance/payables/summary?search=Pg4");
    expect(summary).toMatchObject({
      groups: {
        overdue: { count: 1, totalInCents: 1000 },
        upcoming: { count: 28, totalInCents: 28_000 },
        paid: { count: 2, totalInCents: 2000 },
        cancelled: { count: 0, totalInCents: 0 },
      },
      hiddenPaid: 1,
    });
    const workspace = await get("/finance/workspace");
    const all = workspace.payables as Array<{
      status: string;
      overdue: boolean;
      amountInCents: number;
    }>;
    expect(summary.total).toBe(all.length);
    const open = all.filter((item) => item.status === "open");
    expect(summary.summary.open).toEqual({
      count: open.length,
      totalInCents: open.reduce((sum, item) => sum + item.amountInCents, 0),
    });
    expect(summary.summary.overdue.count).toBe(
      open.filter((item) => item.overdue).length,
    );
    expect(
      (await get("/finance/payables/summary?search=Pg4&allPaid=true"))
        .hiddenPaid,
    ).toBe(0);

    const invalid = await app.inject({
      method: "GET",
      url: "/finance/payables/page?limit=101",
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    await app.close();
  });

  it("pages 30 commissions with filters and the linked data of the page", async () => {
    const { app, token, repository } = await authenticatedApp();
    const headers = { authorization: `Bearer ${token}` };
    const get = async (url: string) => {
      const response = await app.inject({ method: "GET", url, headers });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    const { professionals } = await seedCommissions(
      repository,
      clinicId,
      OWNER_ID,
      "2019-05",
      [20, 10],
    );
    const first = await get(
      "/finance/commissions/page?competence=2019-05&limit=25",
    );
    expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
    expect(first.items).toHaveLength(25);
    expect(first.items[0]).toMatchObject({
      professionalName: "Pg4 Profissional A",
      competence: "2019-05",
      amountInCents: 1000,
      status: "open",
    });
    const second = await get(
      "/finance/commissions/page?competence=2019-05&offset=25",
    );
    expect(second.items).toHaveLength(5);
    expect(second.total).toBe(30);
    expect(
      (
        await get(
          `/finance/commissions/page?competence=2019-05&professionalId=${professionals[1]!.id}`,
        )
      ).total,
    ).toBe(10);
    expect(
      (await get("/finance/commissions/page?competence=2019-05&status=paid"))
        .total,
    ).toBe(0);

    // Mesma permissão do Financeiro: a recepção não vê.
    await seedRoleUsers(app);
    const reception = {
      authorization: `Bearer ${app.jwt.sign({ sub: roleSub(app, "reception"), clinicId, role: tokenRole("reception") })}`,
    };
    for (const url of [
      "/finance/payables/page",
      "/finance/payables/summary",
      "/finance/commissions/page",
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

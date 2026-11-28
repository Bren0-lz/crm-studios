import {
  commissionPageQuerySchema,
  payablePageFilterSchema,
  payablePageQuerySchema,
  type Payable,
} from "@crm/contracts";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { seedCommissions } from "../../../test-support/commission-seed.js";
import { clinicDateOf } from "../../../modules/finance/daily-cash.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";

function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Contas a pagar e comissões paginadas (PG4): página, total, filtros e resumo calculados no
// banco e iguais na memória. As contas do teste começam com "Pg4" (a busca isola da demo).
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: contas a pagar e comissões paginadas no servidor`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      const ids: Record<string, string> = {};
      const professionalIds: string[] = [];
      const today = clinicDateOf(new Date(), "America/Sao_Paulo");

      const page = (query: Record<string, unknown>) =>
        repository.listPayablePage(
          clinicId,
          payablePageQuerySchema.parse({ search: "Pg4", ...query }),
        );
      const total = async (query: Record<string, unknown>) =>
        (await page(query)).total;
      const descriptions = (items: Payable[]) =>
        items.map((item) => item.description);

      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("payablepage");
          repository = new MysqlClinicRepository(database.pool);
        } else repository = new MemoryClinicRepository();

        const category = await repository.createFinancialCategory(clinicId, {
          name: "Pg4 Aluguel",
          kind: "expense",
        });
        const other = await repository.createFinancialCategory(clinicId, {
          name: "Pg4 Material",
          kind: "expense",
        });
        const center = await repository.createCostCenter(clinicId, {
          name: "Pg4 Centro Sul",
        });
        ids.category = category.id;
        ids.other = other.id;
        ids.center = center.id;
        const create = (
          description: string,
          dueDate: string,
          extra: Record<string, unknown> = {},
        ) =>
          repository.createPayable(clinicId, actorId, {
            description,
            supplier: "Fornecedor Pg4",
            categoryId: category.id,
            dueDate,
            amountInCents: 1_000,
            notes: "",
            ...extra,
          });
        const created: Payable[] = [];
        for (let index = 1; index <= 30; index += 1)
          created.push(
            await create(
              `Pg4 ${String(index).padStart(2, "0")}`,
              `2041-01-${String(index).padStart(2, "0")}`,
            ),
          );
        for (const item of created.slice(0, 2))
          await repository.settlePayable(clinicId, actorId, item.id, "pix");
        await create("Pg4 vencida água", shiftDate(today, -2), {
          categoryId: other.id,
          costCenterId: center.id,
          supplier: "Companhia Pg4",
        });
        await create("Pg4 próxima", shiftDate(today, 3));
        const old = await create("Pg4 antiga", "2020-01-05");
        await repository.settlePayable(clinicId, actorId, old.id, "cash", {
          paidAt: "2020-01-10T13:00:00.000Z",
        });

        const { professionals } = await seedCommissions(
          repository,
          clinicId,
          actorId,
          "2019-05",
          [20, 10],
        );
        professionalIds.push(...professionals.map((item) => item.id));
      }, 120_000);

      afterAll(async () => {
        await database?.drop();
      });

      it("pages 30 payables in the group order with the total of the same filters", async () => {
        const first = await page({
          search: "Pg4 ",
          from: "2041-01-01",
          to: "2041-01-31",
          allPaid: "true",
          limit: 25,
        });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        expect(first.items[0]).toMatchObject({
          description: "Pg4 03",
          categoryName: "Pg4 Aluguel",
          status: "open",
          overdue: false,
        });
        const second = await page({
          from: "2041-01-01",
          to: "2041-01-31",
          allPaid: "true",
          offset: 25,
        });
        expect(second.total).toBe(30);
        expect(descriptions(second.items).slice(0, 3)).toEqual([
          "Pg4 28",
          "Pg4 29",
          "Pg4 30",
        ]);
        expect(descriptions(second.items).slice(3).sort()).toEqual([
          "Pg4 01",
          "Pg4 02",
        ]);
        // Sem `allPaid`, a paga de um mês antigo fica fora; em atraso vem primeiro.
        const visible = await page({});
        expect(visible.total).toBe(32);
        expect(visible.items[0]).toMatchObject({
          description: "Pg4 vencida água",
          overdue: true,
        });
        expect(await total({ allPaid: "true" })).toBe(33);
        expect(
          descriptions((await page({ allPaid: "true", offset: 25 })).items).at(
            -1,
          ),
        ).toBe("Pg4 antiga");
      });

      it("filters by search, situation, period, category, center and method", async () => {
        // Busca sem acento nem maiúsculas, também pela categoria e pelo centro de custo.
        expect(await total({ search: "PG4 VENCIDA AGUA" })).toBe(1);
        expect(await total({ search: "pg4 material" })).toBe(1);
        expect(await total({ search: "centro sul" })).toBe(1);
        expect(await total({ entrySearch: "companhia" })).toBe(1);
        expect(await total({ status: "overdue" })).toBe(1);
        expect(await total({ status: "open" })).toBe(30);
        expect(await total({ status: "paid" })).toBe(2);
        expect(await total({ status: "paid", allPaid: "true" })).toBe(3);
        expect(await total({ status: "cancelled" })).toBe(0);
        expect(await total({ categoryId: ids.other })).toBe(1);
        expect(await total({ costCenterId: ids.center })).toBe(1);
        expect(await total({ paymentMethod: "pix" })).toBe(2);
        expect(await total({ paymentMethod: "cash", allPaid: "true" })).toBe(1);
        expect(await total({ paymentMethod: "unspecified" })).toBe(30);
        expect(
          await total({ dateField: "paidAt", from: today, to: today }),
        ).toBe(2);
        expect(await total({ from: "2041-01-01", to: "2041-01-10" })).toBe(10);
      });

      it("summarizes the top cards and the groups in the database", async () => {
        const summary = await repository.summarizePayables(
          clinicId,
          payablePageFilterSchema.parse({ search: "Pg4" }),
        );
        expect(summary.groups).toEqual({
          overdue: { count: 1, totalInCents: 1_000 },
          upcoming: { count: 29, totalInCents: 29_000 },
          paid: { count: 2, totalInCents: 2_000 },
          cancelled: { count: 0, totalInCents: 0 },
        });
        expect(summary.hiddenPaid).toBe(1);
        // O topo ignora os filtros: confere com a lista completa do workspace.
        const all = (await repository.getFinancialWorkspace(clinicId)).payables;
        expect(summary.total).toBe(all.length);
        const open = all.filter((item) => item.status === "open");
        const sum = (items: Payable[]) => ({
          count: items.length,
          totalInCents: items.reduce(
            (acc, item) => acc + item.amountInCents,
            0,
          ),
        });
        const limit = shiftDate(today, 7);
        expect(summary.summary).toEqual({
          overdue: sum(open.filter((item) => item.overdue)),
          dueSoon: sum(
            open.filter((item) => !item.overdue && item.dueDate <= limit),
          ),
          open: sum(open),
          paidThisMonth: sum(
            all.filter(
              (item) =>
                item.status === "paid" &&
                item.paidAt &&
                clinicDateOf(new Date(item.paidAt), "America/Sao_Paulo").slice(
                  0,
                  7,
                ) === today.slice(0, 7),
            ),
          ),
        });
        expect(
          (
            await repository.summarizePayables(
              clinicId,
              payablePageFilterSchema.parse({ search: "Pg4", allPaid: "true" }),
            )
          ).hiddenPaid,
        ).toBe(0);
      });

      it("pages 30 commissions by competence and professional", async () => {
        const commissions = (query: Record<string, unknown>) =>
          repository.listCommissionPage(
            clinicId,
            commissionPageQuerySchema.parse({
              competence: "2019-05",
              ...query,
            }),
          );
        const first = await commissions({ limit: 25 });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        expect(first.items[0]).toMatchObject({
          professionalName: "Pg4 Profissional A",
          amountInCents: 1_000,
          status: "open",
        });
        expect(first.items[0]?.linkedExpense).toBeUndefined();
        const second = await commissions({ offset: 25 });
        expect(second.total).toBe(30);
        expect(second.items.map((item) => item.professionalName)).toEqual(
          Array(5).fill("Pg4 Profissional B"),
        );
        expect(
          (await commissions({ professionalId: professionalIds[1] })).total,
        ).toBe(10);
        expect((await commissions({ status: "paid" })).total).toBe(0);
        expect((await commissions({ competence: "2019-06" })).total).toBe(0);
      });
    },
  );
}

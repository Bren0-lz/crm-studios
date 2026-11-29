import {
  patientInputSchema,
  productInputSchema,
  salesHistoryFilterSchema,
  salesHistoryQuerySchema,
  saoPauloToday,
  type PatientTab,
  type ProductSalesSummary,
} from "@crm/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryClinicRepository } from "../../../memory-repository.js";
import { MysqlClinicRepository } from "../../../mysql-repository.js";
import type { ClinicRepository } from "../../../repository.js";
import { nextTestCpf } from "../../../test-support/cpf.js";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../test-support/mysql-database.js";

const clinicId = "11111111-1111-4111-8111-111111111111";
const actorId = "22222222-2222-4222-8222-222222222222";

function shiftDate(iso: string, days: number) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// Vendas de produtos paginadas e resumo de vendas (PG7): página, total, filtros e somas
// calculados no banco e iguais na memória. Os clientes do teste começam com "Pg7".
for (const storage of ["memory", "mysql"] as const) {
  describe.skipIf(storage === "mysql" && !process.env.TEST_DATABASE_URL)(
    `${storage}: vendas de produtos paginadas no servidor`,
    () => {
      let repository: ClinicRepository;
      let database: TestDatabase | undefined;
      const ids: Record<string, string> = {};
      const today = saoPauloToday();
      let before: ProductSalesSummary;

      const page = (query: Record<string, unknown>) =>
        repository.listSalesHistoryPage(
          clinicId,
          salesHistoryQuerySchema.parse({ search: "Pg7", ...query }),
        );
      const total = async (query: Record<string, unknown>) =>
        (await page(query)).total;
      const summary = (query: Record<string, unknown>) =>
        repository.summarizeSalesHistory(
          clinicId,
          salesHistoryFilterSchema.parse({ search: "Pg7", ...query }),
        );

      beforeAll(async () => {
        if (storage === "mysql") {
          database = await createTestDatabase("salespage");
          repository = new MysqlClinicRepository(database.pool);
        } else repository = new MemoryClinicRepository();
        before = await repository.summarizeProductSales(clinicId, {
          from: today,
          to: today,
        });
        const patient = (fullName: string) =>
          repository.createPatient(
            clinicId,
            patientInputSchema.parse({
              cpf: nextTestCpf(),
              fullName,
              phone: "11988887777",
              whatsapp: "11988887777",
              emergencyContactName: "Contato Pg7",
              emergencyContactPhone: "11988887777",
              emergencyContactWhatsapp: "11988887777",
            }),
          );
        const ana = await patient("Pg7 Ana Vendas");
        const bruno = await patient("Pg7 Bruno Vendas");
        const product = (
          name: string,
          sku: string,
          price: number,
          stock: number,
        ) =>
          repository.createProduct(
            clinicId,
            actorId,
            productInputSchema.parse({
              name,
              sku,
              costInCents: 1_000,
              salePriceInCents: price,
              initialStock: stock,
            }),
          );
        const cream = await product("Pg7 Creme", "PG7-CREME", 4_000, 20);
        const oil = await product("Pg7 Óleo", "PG7-OLEO", 3_000, 20);
        ids.cream = cream.id;
        ids.oil = oil.id;
        // 20 vendas de creme a receber para a Ana; 10 de óleo pagas para o Bruno.
        for (let index = 0; index < 20; index += 1)
          await repository.createProductSale(clinicId, actorId, {
            patientId: ana.id,
            items: [{ productId: cream.id, quantity: 1 }],
            settlement: "receivable",
            dueDate: shiftDate(today, 30),
          });
        const sales: PatientTab[] = [];
        for (let index = 0; index < 10; index += 1)
          sales.push(
            await repository.createProductSale(clinicId, actorId, {
              patientId: bruno.id,
              items: [{ productId: oil.id, quantity: 2 }],
              settlement: "paid",
              paymentMethod: "pix",
              dueDate: today,
            }),
          );
        ids.cancelled = sales[0]!.id;
        await repository.cancelPatientTab(clinicId, actorId, sales[0]!.id, {
          refundPayment: true,
          reason: "Teste",
        });
      }, 120_000);

      afterAll(async () => {
        await database?.drop();
      });

      it("pages 30 sales from the most recent with the total of the same filters", async () => {
        const first = await page({ limit: 25 });
        expect(first).toMatchObject({ total: 30, offset: 0, limit: 25 });
        expect(first.items).toHaveLength(25);
        const second = await page({ offset: 25, limit: 25 });
        expect(second.items).toHaveLength(5);
        const all = [...first.items, ...second.items];
        expect(new Set(all.map((item) => item.id)).size).toBe(30);
        const instants = all.map((item) => item.closedAt ?? item.openedAt);
        expect(instants).toEqual([...instants].sort().reverse());
        expect(first.items[0]?.items[0]).toMatchObject({
          productId: expect.any(String),
          quantity: expect.any(Number),
        });
      });

      it("filters period, search, seller, product, status and value range in the query", async () => {
        expect(await total({ from: today, to: today })).toBe(30);
        expect(await total({ from: shiftDate(today, 1) })).toBe(0);
        expect(await total({ to: shiftDate(today, -1) })).toBe(0);
        expect(await total({ search: "pg7 BRUNO" })).toBe(10);
        expect(await total({ search: "Pg7 Ána" })).toBe(20);
        expect(await total({ sellerId: actorId })).toBe(30);
        expect(await total({ sellerId: "none" })).toBe(0);
        expect(await total({ productId: ids.oil })).toBe(10);
        expect(await total({ productId: ids.oil, size: "none" })).toBe(10);
        expect(await total({ productId: ids.oil, size: "m" })).toBe(0);
        expect(await total({ status: "receivable" })).toBe(20);
        expect(await total({ status: "paid" })).toBe(9);
        expect(await total({ status: "cancelled" })).toBe(1);
        expect(await total({ minInCents: 5_000 })).toBe(10);
        expect(await total({ maxInCents: 4_000 })).toBe(20);
        const cancelled = await page({ status: "cancelled" });
        expect(cancelled.items.map((item) => item.id)).toEqual([ids.cancelled]);
      });

      it("summarizes the filtered sales and the filter options", async () => {
        expect(await summary({ productId: ids.oil })).toMatchObject({
          count: 10,
          totalInCents: 60_000,
          periodCount: 30,
          sellers: [{ value: actorId, label: expect.any(String) }],
          products: [
            { value: ids.cream, label: "Pg7 Creme" },
            { value: ids.oil, label: "Pg7 Óleo" },
          ],
          sizes: [{ value: "none", label: "Sem tamanho" }],
        });
        expect(await summary({ search: "Pg7 Ana" })).toMatchObject({
          count: 20,
          totalInCents: 80_000,
          periodCount: 20,
          products: [{ value: ids.cream, label: "Pg7 Creme" }],
          sizes: [],
        });
      });

      it("aggregates the period summary of closed sales", async () => {
        const after = await repository.summarizeProductSales(clinicId, {
          from: today,
          to: today,
        });
        // 20 cremes (R$ 40) e 9 vendas de 2 óleos (R$ 30); a cancelada fica de fora.
        expect(after.salesCount - before.salesCount).toBe(29);
        expect(after.totalInCents - before.totalInCents).toBe(134_000);
        expect(after.itemsCount - before.itemsCount).toBe(38);
        const cream = after.soldItems.find(
          (item) => item.productId === ids.cream,
        );
        expect(cream).toMatchObject({
          productName: "Pg7 Creme",
          size: null,
          categoryId: null,
          quantity: 20,
          revenueInCents: 80_000,
        });
        expect(
          after.topProducts.find((item) => item.productId === ids.oil),
        ).toMatchObject({ quantity: 18, revenueInCents: 54_000 });
        const empty = await repository.summarizeProductSales(clinicId, {
          from: shiftDate(today, 1),
          to: shiftDate(today, 1),
        });
        expect(empty).toMatchObject({
          salesCount: 0,
          totalInCents: 0,
          averageTicketInCents: 0,
          topProducts: [],
          soldItems: [],
        });
      });

      it("lists only the products without movements or sales", async () => {
        const products = await repository.listInventoryProducts(clinicId);
        expect(
          products
            .filter((item) => item.name.startsWith("Pg7"))
            .map((item) => [item.name, item.currentStock]),
        ).toEqual([
          ["Pg7 Creme", 0],
          ["Pg7 Óleo", 2],
        ]);
      });
    },
  );
}

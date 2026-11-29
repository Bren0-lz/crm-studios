import {
  filterSalesHistory,
  paginateArray,
  summarizeProductSales,
  type SalesHistoryFilter,
  type SalesHistoryQuery,
  type SalesSummaryQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Vendas de produtos paginadas e resumo de vendas (PG7), versão em memória: as comandas e os
 * produtos de `getInventoryWorkspace` (filiais da leitura, sem a lixeira) com os mesmos
 * filtros e a mesma ordem do SQL de `storage/mysql/sales-page.ts`, via `filter/sort/slice`.
 */
export function createSalesPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  const workspace = (clinicId: string) =>
    repositoryContext.operations.getInventoryWorkspace(clinicId);
  async function history(clinicId: string, filter: SalesHistoryFilter) {
    const { tabs, products } = await workspace(clinicId);
    return filterSalesHistory(
      tabs,
      products,
      filter,
      repositoryContext.clinicSettings.timezone,
    );
  }
  return {
    async listInventoryProducts(clinicId: string) {
      return (await workspace(clinicId)).products.sort((left, right) =>
        left.name.localeCompare(right.name, "pt-BR"),
      );
    },
    async listSalesHistoryPage(clinicId: string, query: SalesHistoryQuery) {
      const { offset, limit, ...filter } = query;
      return paginateArray((await history(clinicId, filter)).items, {
        offset,
        limit,
      });
    },
    async summarizeSalesHistory(clinicId: string, filter: SalesHistoryFilter) {
      return (await history(clinicId, filter)).summary;
    },
    async summarizeProductSales(clinicId: string, period: SalesSummaryQuery) {
      const { tabs, products } = await workspace(clinicId);
      return summarizeProductSales(
        tabs,
        products,
        period,
        repositoryContext.clinicSettings.timezone,
      );
    },
  };
}

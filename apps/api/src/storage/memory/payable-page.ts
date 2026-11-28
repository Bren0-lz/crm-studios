import {
  filterCommissionPage,
  filterPayablePage,
  paginateArray,
  withCommissionLinks,
  type CommissionPageQuery,
  type PayablePageFilter,
  type PayablePageQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Contas a pagar e comissões paginadas (PG4), versão em memória: as listas de
 * `getFinancialWorkspace` (filiais da leitura, `overdue` no dia da clínica) com os mesmos
 * filtros e a mesma ordem do SQL de `storage/mysql/payable-page.ts`, via `filter/sort/slice`.
 */
export function createPayablePageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  async function payables(clinicId: string, filter: PayablePageFilter) {
    const workspace =
      await repositoryContext.operations.getFinancialWorkspace(clinicId);
    return filterPayablePage(
      workspace.payables,
      filter,
      repositoryContext.clinicSettings.timezone,
    );
  }
  return {
    async listPayablePage(clinicId: string, query: PayablePageQuery) {
      const { offset, limit, ...filter } = query;
      const { items } = await payables(clinicId, filter);
      return paginateArray(items, { offset, limit });
    },
    async summarizePayables(clinicId: string, filter: PayablePageFilter) {
      return (await payables(clinicId, filter)).summary;
    },
    async listCommissionPage(clinicId: string, query: CommissionPageQuery) {
      const { offset, limit, ...filter } = query;
      const workspace =
        await repositoryContext.operations.getFinancialWorkspace(clinicId);
      const page = paginateArray(
        filterCommissionPage(workspace.commissions, filter),
        { offset, limit },
      );
      return {
        ...page,
        items: withCommissionLinks(
          page.items,
          workspace.payables,
          workspace.commissionAdjustments ?? [],
        ),
      };
    },
  };
}

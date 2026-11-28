import {
  filterReceivablePage,
  paginateArray,
  withPlanInstallments,
  type ReceivablePageFilter,
  type ReceivablePageQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Contas a receber paginadas (PG3), versão em memória: as parcelas de `getFinancialSummary`
 * (filiais da leitura, sem a lixeira, com origem e recibo) com os mesmos filtros do SQL de
 * `storage/mysql/receivable-page.ts`, via `filter/sort/slice`.
 */
export function createReceivablePageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  async function filtered(clinicId: string, filter: ReceivablePageFilter) {
    const { receivables } =
      await repositoryContext.operations.getFinancialSummary(clinicId);
    return {
      receivables,
      ...filterReceivablePage(
        receivables,
        filter,
        repositoryContext.clinicSettings.timezone,
      ),
    };
  }
  return {
    async listReceivablePage(clinicId: string, query: ReceivablePageQuery) {
      const { offset, limit, ...filter } = query;
      const { items, receivables } = await filtered(clinicId, filter);
      const page = paginateArray(items, { offset, limit });
      return {
        ...page,
        items: withPlanInstallments(page.items, receivables),
      };
    },
    async countReceivables(clinicId: string, filter: ReceivablePageFilter) {
      return (await filtered(clinicId, filter)).counts;
    },
  };
}

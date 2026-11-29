import {
  filterWaitlistPage,
  groupWaitlistItems,
  paginateArray,
  waitlistSummary,
  type WaitlistPageQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Lista de espera paginada (PG8), versão em memória: entradas de `listWaitlist` e a espera
 * das turmas de `getGroupWorkspace`, com os filtros do SQL de `storage/mysql/waitlist-page.ts`.
 */
export function createWaitlistPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  async function load(clinicId: string) {
    const operations = repositoryContext.operations;
    const now = new Date().toISOString();
    const [entries, workspace] = await Promise.all([
      operations.listWaitlist(clinicId),
      operations.getGroupWorkspace(clinicId, now, now),
    ]);
    return { entries, groupItems: groupWaitlistItems(workspace) };
  }
  return {
    async listWaitlistPage(clinicId: string, query: WaitlistPageQuery) {
      const { offset, limit, ...filter } = query;
      const { entries, groupItems } = await load(clinicId);
      return paginateArray(filterWaitlistPage(entries, groupItems, filter), {
        offset,
        limit,
      });
    },
    async getWaitlistSummary(clinicId: string) {
      const { entries, groupItems } = await load(clinicId);
      return waitlistSummary(entries, groupItems);
    },
  };
}

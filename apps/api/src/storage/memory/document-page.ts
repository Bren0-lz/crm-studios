import {
  buildDocumentFilterOptions,
  filterDocumentPage,
  issuedDocumentSummary,
  paginateArray,
  type DocumentPageFilter,
  type DocumentPageQuery,
} from "@crm/contracts";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Documentos paginados (PG6), versão em memória: os mesmos filtros do SQL de
 * `storage/mysql/document-page.ts` com `filter/sort/slice`.
 */
export function createDocumentPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  const documents = (clinicId: string, patientId?: string) =>
    repositoryContext.operations.listIssuedDocuments(clinicId, patientId);

  return {
    async getIssuedDocument(clinicId: string, documentId: string) {
      return (
        (await documents(clinicId)).find((item) => item.id === documentId) ??
        null
      );
    },

    async listIssuedDocumentPage(clinicId: string, query: DocumentPageQuery) {
      const page = paginateArray(
        filterDocumentPage(await documents(clinicId, query.patientId), query),
        query,
      );
      return { ...page, items: page.items.map(issuedDocumentSummary) };
    },

    async getDocumentFilterOptions(
      clinicId: string,
      filter: Pick<DocumentPageFilter, "patientId">,
    ) {
      return buildDocumentFilterOptions(
        await documents(clinicId, filter.patientId),
      );
    },
  };
}

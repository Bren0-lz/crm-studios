import {
  buildDocumentFilterOptions,
  documentPageQuerySchema,
  filterDocumentPage,
  issuedDocumentSummary,
  paginateArray,
  type IssuedDocument,
} from "@crm/contracts";

const urlOf = (input: RequestInfo | URL) =>
  new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );

const listPath = /\/documents(\/(page|filter-options|[^/]+))?$/;

/** URL de leitura da lista de documentos (PG6): `/documents`, página, opções ou um documento. */
export function isDocumentListUrl(
  input: RequestInfo | URL,
  init?: RequestInit,
) {
  const method = (init?.method ?? "GET").toUpperCase();
  return (
    method === "GET" &&
    listPath.test(urlOf(input).pathname) &&
    !urlOf(input).pathname.endsWith("/documents/preview")
  );
}

/**
 * Respostas de leitura dos documentos calculadas a partir de uma lista (como a API em
 * memória): `GET /documents` (com `patientId`), `GET /documents/page` (filtros, sem o texto),
 * `GET /documents/filter-options` e `GET /documents/:id`. `undefined` para as demais URLs.
 * Passe a lista atual a cada chamada para o mock refletir mutações do "servidor".
 */
export function documentListResponse(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  fixtures: readonly unknown[],
) {
  if (!isDocumentListUrl(input, init)) return undefined;
  const documents = fixtures as IssuedDocument[];
  const url = urlOf(input);
  const query = documentPageQuerySchema.parse(
    Object.fromEntries(url.searchParams),
  );
  const scoped = query.patientId
    ? documents.filter((item) => item.patientId === query.patientId)
    : documents;
  const path = url.pathname;
  if (path.endsWith("/documents")) return scoped;
  if (path.endsWith("/documents/filter-options"))
    return buildDocumentFilterOptions(scoped);
  if (path.endsWith("/documents/page")) {
    const page = paginateArray(filterDocumentPage(scoped, query), query);
    return { ...page, items: page.items.map(issuedDocumentSummary) };
  }
  const id = decodeURIComponent(path.split("/").pop() ?? "");
  return documents.find((item) => item.id === id);
}

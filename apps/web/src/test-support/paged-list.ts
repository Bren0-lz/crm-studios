import { listPageSchema, paginateArray, type ListPage } from "@crm/contracts";

/**
 * Resposta de uma rota paginada (`GET /<recurso>/page?offset=&limit=`) para os mocks de
 * `fetch`: lê `offset`/`limit` da URL (com os mesmos padrões e limites da API) e devolve a
 * fatia de `items` com o `total`. Filtros ficam a cargo do teste (passe `items` já filtrados).
 */
export function pagedResponse<T>(
  input: RequestInfo | URL,
  items: readonly T[],
): ListPage<T> {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );
  const page = listPageSchema.parse(Object.fromEntries(url.searchParams));
  return paginateArray(items, page);
}

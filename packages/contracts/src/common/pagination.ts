import { z } from "zod";

/** Itens por página das listas paginadas no servidor (Rodada 12). */
export const LIST_PAGE_SIZE = 25;
export const LIST_MAX_PAGE_SIZE = 100;
export const LIST_MAX_OFFSET = 100_000;

/** Tamanho da página como chega na query string (sem padrão: cada lista define o seu). */
export const listPageLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(LIST_MAX_PAGE_SIZE);

/** Paginação por deslocamento (`?offset=&limit=`), como chega na query string. */
export const listPageSchema = z.object({
  offset: z.coerce.number().int().min(0).max(LIST_MAX_OFFSET).default(0),
  limit: listPageLimitSchema.default(LIST_PAGE_SIZE),
});
export type ListPageQuery = z.infer<typeof listPageSchema>;

/** Uma página de uma lista; `total` conta todos os itens com os filtros, não só os da página. */
export interface ListPage<T> {
  items: T[];
  total: number;
  offset: number;
  limit: number;
}

/**
 * Fatia de uma lista já filtrada e ordenada (versão em memória; o MySQL usa `LIMIT/OFFSET`
 * com `COUNT(*)` dos mesmos filtros).
 */
export function paginateArray<T>(
  items: readonly T[],
  page: ListPageQuery,
): ListPage<T> {
  return {
    items: items.slice(page.offset, page.offset + page.limit),
    total: items.length,
    offset: page.offset,
    limit: page.limit,
  };
}

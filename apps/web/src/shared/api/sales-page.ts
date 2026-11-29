import type { SalesHistoryFilter } from "@crm/contracts";

/** Filtros de "Vendas realizadas"; vazios ficam fora da URL. */
export type SalesHistoryParams = Partial<SalesHistoryFilter>;

const textKeys = [
  "from",
  "to",
  "search",
  "sellerId",
  "productId",
  "size",
  "status",
] as const;

/** Query de `GET /sales/history/page` e `GET /sales/history/summary`. */
export function salesHistoryQuery(
  params: SalesHistoryParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  for (const key of textKeys) {
    const value = params[key]?.trim();
    if (value) query.set(key, value);
  }
  for (const key of ["minInCents", "maxInCents"] as const) {
    const value = params[key];
    if (value !== undefined) query.set(key, String(value));
  }
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

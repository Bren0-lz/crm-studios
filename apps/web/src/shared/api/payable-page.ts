import type { CommissionPageFilter, PayablePageFilter } from "@crm/contracts";

/** Filtros da lista paginada de contas a pagar; vazios e padrões ficam fora da URL. */
export type PayablePageParams = Partial<PayablePageFilter>;

/** Filtros da lista paginada de comissões. */
export type CommissionPageParams = Partial<CommissionPageFilter>;

const payableKeys = [
  "search",
  "entrySearch",
  "from",
  "to",
  "status",
  "categoryId",
  "costCenterId",
  "supplierId",
  "paymentMethod",
] as const;

function withPage(
  query: URLSearchParams,
  page?: { offset: number; limit: number },
) {
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

/** Query de `GET /finance/payables/page` e `GET /finance/payables/summary`. */
export function payablePageQuery(
  params: PayablePageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  if (params.dateField && params.dateField !== "dueDate")
    query.set("dateField", params.dateField);
  for (const key of payableKeys) {
    const value = params[key]?.trim();
    if (value) query.set(key, value);
  }
  if (params.allPaid) query.set("allPaid", "true");
  return withPage(query, page);
}

/** Query de `GET /finance/commissions/page`. */
export function commissionPageQuery(
  params: CommissionPageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  for (const key of ["status", "professionalId", "competence"] as const) {
    const value = params[key]?.trim();
    if (value) query.set(key, value);
  }
  return withPage(query, page);
}

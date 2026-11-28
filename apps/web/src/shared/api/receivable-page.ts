import type { ReceivablePageFilter } from "@crm/contracts";

/** Filtros da lista paginada de contas a receber; vazios e padrões ficam fora da URL. */
export type ReceivablePageParams = Partial<ReceivablePageFilter>;

const keys = [
  "search",
  "patientId",
  "planId",
  "from",
  "to",
  "source",
  "planName",
  "serviceId",
  "costCenterId",
  "paymentMethod",
  "installments",
] as const;

/** Query de `GET /finance/receivables/page` e `GET /finance/receivables/counts`. */
export function receivablePageQuery(
  params: ReceivablePageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  if (params.situation && params.situation !== "all")
    query.set("situation", params.situation);
  if (params.unsignedOnly) query.set("unsignedOnly", "true");
  if (params.dateField && params.dateField !== "dueDate")
    query.set("dateField", params.dateField);
  for (const key of keys) {
    const value = params[key]?.trim();
    if (value) query.set(key, value);
  }
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

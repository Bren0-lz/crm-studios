import {
  commissionPageQuerySchema,
  filterCommissionPage,
  filterPayablePage,
  paginateArray,
  payablePageQuerySchema,
  withCommissionLinks,
  type CommissionEntry,
  type Payable,
} from "@crm/contracts";

const urlOf = (input: RequestInfo | URL) =>
  new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );

/** URL de uma das rotas paginadas de contas a pagar ou comissões (PG4). */
export function isPayableListUrl(input: RequestInfo | URL) {
  return /\/finance\/(payables\/(page|summary)|commissions\/page)$/.test(
    urlOf(input).pathname,
  );
}

/**
 * Resposta de `/finance/payables/page`, `/finance/payables/summary` e
 * `/finance/commissions/page` calculada a partir das listas do mock (com os mesmos filtros da
 * API em memória). `undefined` nas demais rotas.
 */
export function payableListResponse(
  input: RequestInfo | URL,
  lists: {
    payables?: readonly unknown[] | undefined;
    commissions?: readonly unknown[] | undefined;
    commissionAdjustments?: readonly unknown[] | undefined;
  },
) {
  if (!isPayableListUrl(input)) return undefined;
  const url = urlOf(input);
  const query = Object.fromEntries(url.searchParams);
  const payables = (lists.payables ?? []).map((item, index) => ({
    id: `payable-${index}`,
    description: "",
    categoryName: "",
    status: "open",
    overdue: false,
    dueDate: "2026-01-01",
    amountInCents: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...(item as Partial<Payable>),
  })) as Payable[];
  if (url.pathname.endsWith("/commissions/page")) {
    const parsed = commissionPageQuerySchema.parse(query);
    const commissions = (lists.commissions ?? []) as CommissionEntry[];
    const page = paginateArray(
      filterCommissionPage(commissions, parsed),
      parsed,
    );
    return {
      ...page,
      items: withCommissionLinks(
        page.items,
        payables,
        (lists.commissionAdjustments ?? []) as { commissionId: string }[],
      ),
    };
  }
  const parsed = payablePageQuerySchema.parse(query);
  const result = filterPayablePage(payables, parsed);
  if (url.pathname.endsWith("/summary")) return result.summary;
  return paginateArray(result.items, parsed);
}

import {
  filterReceivablePage,
  paginateArray,
  receivablePageQuerySchema,
  withPlanInstallments,
  type Receivable,
} from "@crm/contracts";
import { isPayableListUrl, payableListResponse } from "./payable-list";

const urlOf = (input: RequestInfo | URL) =>
  new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );

/** URL de uma das rotas da lista paginada de contas a receber (PG3). */
export function isReceivableListUrl(input: RequestInfo | URL) {
  return /\/finance\/receivables\/(page|counts)$/.test(urlOf(input).pathname);
}

/**
 * Resposta de `/finance/receivables/page` e `/finance/receivables/counts` calculada a partir
 * das parcelas do mock (com os mesmos filtros da API em memória). `undefined` nas demais.
 */
export function receivableListResponse(
  input: RequestInfo | URL,
  receivables: readonly unknown[],
) {
  if (!isReceivableListUrl(input)) return undefined;
  const url = urlOf(input);
  const items = receivables.map((item, index) => ({
    createdAt: "2026-01-01T00:00:00.000Z",
    id: `receivable-${index}`,
    patientId: "",
    patientName: "",
    overdue: false,
    ...(item as Partial<Receivable>),
  })) as Receivable[];
  const query = receivablePageQuerySchema.parse(
    Object.fromEntries(url.searchParams),
  );
  const result = filterReceivablePage(items, query);
  if (url.pathname.endsWith("/counts")) return result.counts;
  const page = paginateArray(result.items, query);
  return { ...page, items: withPlanInstallments(page.items, items) };
}

/**
 * Corpo para mocks de `fetch`: a página/contagem das contas a receber (a partir de
 * `summary.receivables` do workspace) nas rotas da lista e `fallback` nas demais.
 */
export function receivableListOr(
  input: RequestInfo | URL,
  receivables: readonly unknown[],
  fallback: unknown,
) {
  return isReceivableListUrl(input)
    ? receivableListResponse(input, receivables)
    : fallback;
}

/**
 * Para mocks de `fetch` que servem um workspace do financeiro: nas rotas paginadas do
 * financeiro, a resposta calculada do próprio workspace (`summary.receivables` para as contas
 * a receber; `payables`, `commissions` e `commissionAdjustments` para as contas a pagar e as
 * comissões, PG4); nas demais, `undefined` (o mock segue com as próprias respostas).
 */
export function receivableListFromWorkspace(
  input: RequestInfo | URL,
  workspace: unknown,
): Response | undefined {
  if (isPayableListUrl(input)) {
    const body = payableListResponse(
      input,
      (workspace ?? {}) as Parameters<typeof payableListResponse>[1],
    );
    return { ok: true, status: 200, json: async () => body } as Response;
  }
  if (!isReceivableListUrl(input)) return undefined;
  const receivables =
    (workspace as { summary?: { receivables?: unknown[] } } | undefined)
      ?.summary?.receivables ?? [];
  const body = receivableListResponse(input, receivables);
  return { ok: true, status: 200, json: async () => body } as Response;
}

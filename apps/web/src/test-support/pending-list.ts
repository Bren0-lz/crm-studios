import {
  filterPendingFinalization,
  filterWaitlistPage,
  paginateArray,
  pendingFinalizationOptions,
  pendingFinalizationPageQuerySchema,
  waitlistPageQuerySchema,
  waitlistSummary,
  type Appointment,
  type GroupWaitlistItem,
  type WaitlistEntry,
} from "@crm/contracts";

const urlOf = (input: RequestInfo | URL) =>
  new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );

/**
 * Resposta de `/appointments/pending-finalization/page` e `/options` (PG8) calculada a partir
 * da lista do mock, com os mesmos filtros da API em memória. `undefined` nas demais rotas.
 * Passe a lista atual a cada chamada: depois de uma ação a tela pede a página de novo.
 */
export function pendingFinalizationResponse(
  input: RequestInfo | URL,
  pending: readonly Appointment[],
) {
  const url = urlOf(input);
  const sorted = [...pending].sort(
    (left, right) =>
      left.startsAt.localeCompare(right.startsAt) ||
      left.id.localeCompare(right.id),
  );
  if (url.pathname.endsWith("/appointments/pending-finalization/options"))
    return pendingFinalizationOptions(sorted);
  if (!url.pathname.endsWith("/appointments/pending-finalization/page"))
    return undefined;
  const { offset, limit, ...filter } = pendingFinalizationPageQuerySchema.parse(
    Object.fromEntries(url.searchParams),
  );
  return paginateArray(filterPendingFinalization(sorted, filter), {
    offset,
    limit,
  });
}

/**
 * Resposta de `/waitlist/page` e `/waitlist/summary` (PG8) a partir das listas do mock
 * (entradas e espera das turmas), com os mesmos filtros da API em memória. `undefined` nas
 * demais rotas.
 */
export function waitlistListResponse(
  input: RequestInfo | URL,
  entries: readonly WaitlistEntry[],
  groupItems: readonly GroupWaitlistItem[] = [],
) {
  const url = urlOf(input);
  if (url.pathname.endsWith("/waitlist/summary"))
    return waitlistSummary(entries, groupItems);
  if (!url.pathname.endsWith("/waitlist/page")) return undefined;
  const { offset, limit, ...filter } = waitlistPageQuerySchema.parse(
    Object.fromEntries(url.searchParams),
  );
  return paginateArray(filterWaitlistPage(entries, groupItems, filter), {
    offset,
    limit,
  });
}

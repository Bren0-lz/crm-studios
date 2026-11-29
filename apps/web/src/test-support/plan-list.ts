import {
  buildPlanMetrics,
  paginateArray,
  planMatchesFilter,
  planMatchesSearch,
  planPageQuerySchema,
  planRenewalInfo,
  type PatientPlan,
} from "@crm/contracts";
import { clinicIsoDate } from "../shared/lib/formatting";

const urlOf = (input: RequestInfo | URL) =>
  new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );

/** URL de uma das rotas da lista paginada de planos (PG5). */
export function isPlanListUrl(input: RequestInfo | URL) {
  return /\/plans\/(page|metrics)$/.test(urlOf(input).pathname);
}

/**
 * Resposta de `GET /plans/page` e `GET /plans/metrics` calculada a partir de uma lista de
 * planos, com as mesmas regras da API em memória (busca, situação, cliente e renovação). A
 * ordem é a da lista recebida (como `GET /plans`, já do mais recente). `undefined` para as
 * demais URLs.
 */
export function planListResponse(
  input: RequestInfo | URL,
  fixtures: readonly unknown[],
) {
  if (!isPlanListUrl(input)) return undefined;
  const plans = fixtures as PatientPlan[];
  const url = urlOf(input);
  const query = planPageQuerySchema.parse(Object.fromEntries(url.searchParams));
  const today = clinicIsoDate(new Date());
  const scoped = query.patientId
    ? plans.filter((plan) => plan.patientId === query.patientId)
    : plans;
  if (url.pathname.endsWith("/plans/metrics"))
    return buildPlanMetrics(plans, scoped, query.search, today);
  const filtered = scoped.filter(
    (plan) =>
      planMatchesSearch(plan, query.search) &&
      planMatchesFilter(plan, query.status, today),
  );
  const page = paginateArray(filtered, query);
  return {
    ...page,
    items: page.items.map((plan) => ({
      ...plan,
      renewal: planRenewalInfo(
        plan,
        plans.find((item) => item.id === plan.renewedByPlanId)?.validFrom,
      ),
    })),
  };
}

/**
 * Corpo para mocks que devolvem a mesma lista de planos: página/métricas nas rotas paginadas
 * de planos e `fallback` (padrão: a própria lista) nas demais.
 */
export function planListOr(
  input: RequestInfo | URL,
  plans: readonly unknown[],
  fallback: unknown = plans,
) {
  return isPlanListUrl(input) ? planListResponse(input, plans) : fallback;
}

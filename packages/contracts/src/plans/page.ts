import { z } from "zod";
import { addDaysToIsoDate, emptyQueryToUndefined } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import { patientTagKey } from "../patients/model.js";
import { isTabCreditPlan, nextPlanPeriod, planDisplayStatus } from "./model.js";
import type { PatientPlan } from "./types.js";

/** Situações da lista de planos (chips "Situação" da página Planos). */
export const planListFilterSchema = z.enum([
  "all",
  "active",
  "paused",
  "exhausted",
  "expired",
  "cancelled",
  "tab_credit",
  "expiring",
]);
export type PlanListFilter = z.infer<typeof planListFilterSchema>;

/**
 * Filtros que dividem a lista: cada plano entra em exatamente um, e a soma dá "Todos".
 * Crédito pago na comanda não é plano contratado: fica só em "Pago na comanda" (como no card
 * "planos ativos"). "Vencendo" fica de fora: é um recorte de "Ativo".
 */
export const planPartitionFilters = [
  "active",
  "paused",
  "exhausted",
  "expired",
  "cancelled",
  "tab_credit",
] as const satisfies readonly PlanListFilter[];

/** "Vencendo" = plano ativo com validade de hoje até daqui a 15 dias. */
export const PLAN_EXPIRING_DAYS = 15;

export function planMatchesFilter(
  plan: Pick<
    PatientPlan,
    "status" | "remainingSessions" | "kind" | "validUntil" | "sourceTabId"
  >,
  filter: PlanListFilter,
  today: string,
): boolean {
  const status = planDisplayStatus(plan);
  if (filter === "all") return true;
  if (filter === "tab_credit") return isTabCreditPlan(plan);
  if (isTabCreditPlan(plan)) return false;
  if (filter === "expiring")
    return (
      status === "active" &&
      !!plan.validUntil &&
      plan.validUntil >= today &&
      plan.validUntil <= addDaysToIsoDate(today, PLAN_EXPIRING_DAYS)
    );
  return status === filter;
}

/** Busca pelo nome do cliente, sem diferenciar acentos nem maiúsculas. */
export function planMatchesSearch(
  plan: Pick<PatientPlan, "patientName">,
  search: string | undefined,
): boolean {
  const term = patientTagKey(search ?? "");
  return !term || patientTagKey(plan.patientName).includes(term);
}

/**
 * Filtros da lista paginada de planos (`GET /plans/page`; `GET /plans/metrics` usa `search`
 * e `patientId` nas contagens dos chips). Parâmetros vazios são ignorados.
 * - `search`: nome do cliente, sem acentos nem maiúsculas;
 * - `status`: chip de situação (padrão `all`);
 * - `patientId`: só os planos do cliente (inclusive de outras filiais, como `GET /plans`).
 */
export const planPageFilterSchema = z.object({
  search: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(160).optional(),
  ),
  status: z.preprocess(
    emptyQueryToUndefined,
    planListFilterSchema.default("all"),
  ),
  patientId: z.preprocess(emptyQueryToUndefined, z.uuid().optional()),
});
export type PlanPageFilter = z.infer<typeof planPageFilterSchema>;

/** Query de `GET /plans/page`: filtros + `offset`/`limit` (padrão 25). */
export const planPageQuerySchema = planPageFilterSchema.extend(
  listPageSchema.shape,
);
export type PlanPageQuery = z.infer<typeof planPageQuerySchema>;

/**
 * Renovação do plano, montada no servidor para cada linha: plano seguinte já criado (com a
 * data de início dele, se ainda estiver na lista), automática (com a data do próximo período)
 * ou manual.
 */
export type PlanRenewalInfo =
  | { kind: "renewed"; validFrom?: string }
  | { kind: "automatic"; validFrom: string }
  | { kind: "manual" };

export function planRenewalInfo(
  plan: Pick<
    PatientPlan,
    | "renewedByPlanId"
    | "autoRenew"
    | "validFrom"
    | "validUntil"
    | "firstDueDate"
  >,
  /** Início do plano seguinte (`renewedByPlanId`), quando ele ainda existe. */
  renewedByValidFrom?: string | null,
): PlanRenewalInfo {
  if (plan.renewedByPlanId)
    return renewedByValidFrom
      ? { kind: "renewed", validFrom: renewedByValidFrom }
      : { kind: "renewed" };
  const next = plan.autoRenew ? nextPlanPeriod(plan) : null;
  return next
    ? { kind: "automatic", validFrom: next.validFrom }
    : { kind: "manual" };
}

/** Linha de `GET /plans/page`: o plano e a renovação já resolvida. */
export type PatientPlanPageItem = PatientPlan & { renewal: PlanRenewalInfo };

/**
 * `GET /plans/metrics`: cartões do topo para a clínica inteira (sem busca nem cliente, como
 * antes) e `counts` de cada chip de situação com a busca e o cliente informados.
 * - `total`: planos da clínica (para "Nenhum plano cadastrado");
 * - `activePlans`: mesmo critério do chip "Ativo";
 * - `availableSessions`: saldo dos planos contratados com saldo de sessões;
 * - `lowBalance`: planos ativos contratados com até 2 sessões.
 */
export interface PlanMetrics {
  total: number;
  activePlans: number;
  availableSessions: number;
  lowBalance: number;
  counts: Record<PlanListFilter, number>;
}

/** Saldo baixo: até 2 sessões restantes. */
export const PLAN_LOW_BALANCE_SESSIONS = 2;

/**
 * Lista de planos filtrada e ordenada como `GET /plans/page` (versão em memória; o MySQL faz
 * o mesmo no SQL). `plans` já vem no escopo (clínica, filial, lixeira, cliente).
 */
export function filterPlanPage<T extends PatientPlan>(
  plans: readonly T[],
  filter: Pick<PlanPageFilter, "search" | "status">,
  today: string,
): T[] {
  return plans
    .filter(
      (plan) =>
        planMatchesSearch(plan, filter.search) &&
        planMatchesFilter(plan, filter.status, today),
    )
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
}

/** Métricas de `GET /plans/metrics` (versão em memória). */
export function buildPlanMetrics(
  clinicPlans: readonly PatientPlan[],
  filteredPlans: readonly PatientPlan[],
  search: string | undefined,
  today: string,
): PlanMetrics {
  const contracted = clinicPlans.filter(
    (plan) => !isTabCreditPlan(plan) && plan.kind !== "recurring",
  );
  const searched = filteredPlans.filter((plan) =>
    planMatchesSearch(plan, search),
  );
  return {
    total: clinicPlans.length,
    activePlans: clinicPlans.filter((plan) =>
      planMatchesFilter(plan, "active", today),
    ).length,
    availableSessions: contracted.reduce(
      (sum, plan) => sum + plan.remainingSessions,
      0,
    ),
    lowBalance: contracted.filter(
      (plan) =>
        plan.remainingSessions <= PLAN_LOW_BALANCE_SESSIONS &&
        plan.status === "active",
    ).length,
    counts: Object.fromEntries(
      planListFilterSchema.options.map((filter) => [
        filter,
        searched.filter((plan) => planMatchesFilter(plan, filter, today))
          .length,
      ]),
    ) as Record<PlanListFilter, number>,
  };
}

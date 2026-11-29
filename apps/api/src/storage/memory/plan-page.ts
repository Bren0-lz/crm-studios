import {
  buildPlanMetrics,
  filterPlanPage,
  paginateArray,
  planRenewalInfo,
  type PlanPageFilter,
  type PlanPageQuery,
} from "@crm/contracts";
import { clinicDateOf } from "../../modules/finance/daily-cash.js";
import type { MemoryRepositoryContext } from "./context.js";

/**
 * Planos paginados (PG5), versão em memória: os mesmos filtros do SQL de
 * `storage/mysql/plan-page.ts` com `filter/sort/slice`.
 */
export function createPlanPageRepository(
  repositoryContext: MemoryRepositoryContext,
) {
  const today = () =>
    clinicDateOf(new Date(), repositoryContext.clinicSettings.timezone);

  return {
    async listPatientPlanPage(clinicId: string, query: PlanPageQuery) {
      // `listPatientPlans` também expira os planos vencidos, como no MySQL.
      const plans = await repositoryContext.operations.listPatientPlans(
        clinicId,
        query.patientId,
      );
      const page = paginateArray(filterPlanPage(plans, query, today()), query);
      return {
        ...page,
        items: page.items.map((plan) => {
          const next = plan.renewedByPlanId
            ? repositoryContext.patientPlans.find(
                (item) =>
                  item.id === plan.renewedByPlanId &&
                  !repositoryContext.isTrashed("patient-plans", item.id),
              )
            : undefined;
          return { ...plan, renewal: planRenewalInfo(plan, next?.validFrom) };
        }),
      };
    },

    async getPlanMetrics(
      clinicId: string,
      filter: Pick<PlanPageFilter, "search" | "patientId">,
    ) {
      const operations = repositoryContext.operations;
      const clinicPlans = await operations.listPatientPlans(clinicId);
      const filtered = filter.patientId
        ? await operations.listPatientPlans(clinicId, filter.patientId)
        : clinicPlans;
      return buildPlanMetrics(clinicPlans, filtered, filter.search, today());
    },
  };
}

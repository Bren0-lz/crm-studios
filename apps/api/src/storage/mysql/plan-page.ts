import {
  PLAN_EXPIRING_DAYS,
  PLAN_LOW_BALANCE_SESSIONS,
  planListFilterSchema,
  planRenewalInfo,
  type PatientPlanPageItem,
  type PlanListFilter,
  type PlanMetrics,
  type PlanPageFilter,
  type PlanPageQuery,
  type PlanPaymentSummary,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import {
  branchClause,
  json,
  mapPatientPlan,
  patientPlanColumns,
  type PatientPlanRow,
} from "./helpers.js";
import { planPaymentSummaryColumn } from "./plans.js";
import { localToday, readPage } from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const withoutAccents = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Nome do cliente numa colação que ignora maiúsculas e acentos. */
const patientName =
  "CONVERT(p.full_name USING utf8mb4) COLLATE utf8mb4_unicode_ci";

const from = `FROM patient_plans pp
  JOIN patients p ON p.id = pp.patient_id
  JOIN services s ON s.id = pp.service_id`;

// Situação exibida (`planDisplayStatus`): ativo sem saldo de sessões aparece como esgotado.
const tabCredit = "pp.source_tab_id IS NOT NULL";
const exhausted = `(pp.status = 'active' AND pp.kind <> 'recurring' AND pp.remaining_sessions <= 0)`;
const activeShown = `(NOT ${tabCredit} AND pp.status = 'active' AND NOT ${exhausted})`;

/** Condição SQL de cada chip de situação (mesma regra de `planMatchesFilter`). */
const filterCondition: Record<PlanListFilter, string> = {
  all: "TRUE",
  tab_credit: tabCredit,
  active: activeShown,
  exhausted: `(NOT ${tabCredit} AND ${exhausted})`,
  paused: `(NOT ${tabCredit} AND pp.status = 'paused')`,
  expired: `(NOT ${tabCredit} AND pp.status = 'expired')`,
  cancelled: `(NOT ${tabCredit} AND pp.status = 'cancelled')`,
  expiring: `(${activeShown} AND pp.valid_until IS NOT NULL
    AND pp.valid_until >= ${localToday()}
    AND pp.valid_until <= DATE_ADD(${localToday()}, INTERVAL ${PLAN_EXPIRING_DAYS} DAY))`,
};

/** Planos contratados com saldo de sessões (crédito da comanda e recorrente ficam fora). */
const contractedWithBalance = `(NOT ${tabCredit} AND pp.kind <> 'recurring')`;

/**
 * Escopo e busca da lista (como `listPatientPlans`): clínica, lixeira, filiais e cliente.
 * Sem cliente, cliente na lixeira fica de fora e vale o filtro de filial; com cliente, valem
 * os planos dele em todas as filiais.
 */
function planWhere(
  clinicId: string,
  filter: Pick<PlanPageFilter, "search" | "patientId">,
  branchIds: unknown,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const conditions = ["pp.clinic_id = $1", "pp.deleted_at IS NULL"];
  if (filter.patientId)
    conditions.push(`pp.patient_id = ${param(filter.patientId)}`);
  else conditions.push("p.deleted_at IS NULL", branchClause("pp.branch_id", 2));
  const term = (filter.search ?? "").trim().replace(/\s+/g, " ");
  if (term)
    conditions.push(
      `(${patientName} LIKE ${param(likeTerm(term))} OR ${patientName} LIKE ${param(
        likeTerm(withoutAccents(term)),
      )})`,
    );
  return { params, where: conditions.join(" AND ") };
}

/** Planos paginados (PG5): filtros, contagem, página e métricas no banco. */
export function createPlanPageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  /** Plano ativo com validade vencida vira expirado (como `listPatientPlans`). */
  const expireDuePlans = (clinicId: string) =>
    repositoryContext.pool.query(
      `UPDATE patient_plans SET status = 'expired', updated_at = NOW(6)
       WHERE clinic_id = $1 AND status = 'active' AND valid_until < ${localToday()}`,
      [clinicId],
    );

  return {
    async listPatientPlanPage(
      clinicId: string,
      query: PlanPageQuery,
    ): Promise<{
      items: PatientPlanPageItem[];
      total: number;
      offset: number;
      limit: number;
    }> {
      await expireDuePlans(clinicId);
      const { params, where } = planWhere(
        clinicId,
        query,
        repositoryContext.branchReadIds(),
      );
      const condition = `${where} AND ${filterCondition[query.status]}`;
      const page = await readPage<
        PatientPlanRow & {
          paymentSummary: unknown;
          renewedByValidFrom: string | null;
        }
      >(repositoryContext.pool, {
        countSql: `SELECT COUNT(*) AS total ${from} WHERE ${condition}`,
        rowsSql: `SELECT ${patientPlanColumns},
           ${planPaymentSummaryColumn} AS "paymentSummary",
           (SELECT n.valid_from FROM patient_plans n
             WHERE n.renewed_from_plan_id = pp.id AND n.deleted_at IS NULL) AS "renewedByValidFrom"
         ${from}
         WHERE ${condition}
         ORDER BY pp.created_at DESC, pp.id DESC`,
        params,
        page: query,
      });
      return {
        ...page,
        items: page.items.map(
          ({ paymentSummary, renewedByValidFrom, ...row }) => {
            const plan = mapPatientPlan(row);
            return {
              ...plan,
              ...(paymentSummary
                ? { paymentSummary: json<PlanPaymentSummary>(paymentSummary) }
                : {}),
              renewal: planRenewalInfo(plan, renewedByValidFrom),
            };
          },
        ),
      };
    },

    async getPlanMetrics(
      clinicId: string,
      filter: Pick<PlanPageFilter, "search" | "patientId">,
    ): Promise<PlanMetrics> {
      await expireDuePlans(clinicId);
      const branchIds = repositoryContext.branchReadIds();
      const sum = (condition: string, value = "1") =>
        `CAST(coalesce(SUM(CASE WHEN ${condition} THEN ${value} ELSE 0 END), 0) AS SIGNED)`;
      // Cartões do topo: a clínica inteira, sem busca nem cliente (como antes).
      const clinic = planWhere(clinicId, {}, branchIds);
      const cards = await repositoryContext.pool.query<{
        total: unknown;
        activePlans: unknown;
        availableSessions: unknown;
        lowBalance: unknown;
      }>(
        `SELECT COUNT(*) AS total,
           ${sum(activeShown)} AS "activePlans",
           ${sum(contractedWithBalance, "pp.remaining_sessions")} AS "availableSessions",
           ${sum(
             `${contractedWithBalance} AND pp.status = 'active'
               AND pp.remaining_sessions <= ${PLAN_LOW_BALANCE_SESSIONS}`,
           )} AS "lowBalance"
         ${from} WHERE ${clinic.where}`,
        clinic.params,
      );
      // Chips de situação: com a busca e o cliente da tela.
      const searched = planWhere(clinicId, filter, branchIds);
      const filters = planListFilterSchema.options;
      const counts = await repositoryContext.pool.query<
        Record<string, unknown>
      >(
        `SELECT ${filters
          .map((item) => `${sum(filterCondition[item])} AS "${item}"`)
          .join(", ")}
         ${from} WHERE ${searched.where}`,
        searched.params,
      );
      const row = cards.rows[0];
      const countRow = counts.rows[0] ?? {};
      return {
        total: Number(row?.total ?? 0),
        activePlans: Number(row?.activePlans ?? 0),
        availableSessions: Number(row?.availableSessions ?? 0),
        lowBalance: Number(row?.lowBalance ?? 0),
        counts: Object.fromEntries(
          filters.map((item) => [item, Number(countRow[item] ?? 0)]),
        ) as Record<PlanListFilter, number>,
      };
    },
  };
}

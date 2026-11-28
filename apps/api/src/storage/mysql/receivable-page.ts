import {
  withPlanInstallments,
  type Receivable,
  type ReceivableCounts,
  type ReceivablePageFilter,
  type ReceivablePageQuery,
  type ReceivableSituationFilter,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import { loadReceivableOrigins } from "./financial-month.js";
import {
  branchClause,
  mapReceivable,
  receivableColumns,
  type ReceivableRow,
} from "./helpers.js";
import { loadReceiptSignatureSummaries } from "./receipt-signatures.js";
import { inJsonArray, localDate, localToday, readPage } from "./sql.js";

/** Parcela de um plano da página (resumo de parcelas pagas do plano). */
interface PlanReceivableRow {
  planId: string;
  status: Receivable["status"];
  amountInCents: number | string;
  overdue: unknown;
  installmentNumber: number | string;
  balanceOfInstallment: number | string | null;
  renegotiationId: string | null;
}

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const from = `FROM receivables r
  JOIN patients p ON p.id = r.patient_id AND p.clinic_id = r.clinic_id`;

/** Data considerada no período (como `matchesFinancialEntry`), no dia da clínica. */
const periodColumn: Record<ReceivablePageFilter["dateField"], string> = {
  dueDate: "r.due_date",
  postedOn: `coalesce(r.posted_on, ${localDate("r.created_at")})`,
  paidAt: localDate("r.paid_at"),
  cashAvailableAt: localDate("r.cash_available_at"),
};

const fromTab = `EXISTS (SELECT 1 FROM patient_tabs t
  WHERE t.clinic_id = r.clinic_id AND t.receivable_id = r.id)`;

/** Situação dos chips; vencida = aberta com vencimento antes de hoje (dia da clínica). */
const situationCondition: Record<
  Exclude<ReceivableSituationFilter, "all">,
  string
> = {
  open: `(r.status = 'open' AND r.due_date >= ${localToday()})`,
  overdue: `(r.status = 'open' AND r.due_date < ${localToday()})`,
  paid: "r.status = 'paid'",
  cancelled: "r.status = 'cancelled'",
};

/**
 * Paga com recibo em vigor (o mais recente não cancelado, como
 * `currentReceiptSignatureSummary`) ainda não assinado.
 */
const unsignedCondition = `(r.status = 'paid' AND EXISTS (
  SELECT 1 FROM receipt_signatures rs
  WHERE rs.clinic_id = r.clinic_id AND rs.receivable_id = r.id
    AND rs.cancelled_at IS NULL AND rs.signed_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM receipt_signatures newer
      WHERE newer.clinic_id = rs.clinic_id AND newer.receivable_id = rs.receivable_id
        AND newer.cancelled_at IS NULL
        AND (newer.created_at > rs.created_at
          OR (newer.created_at = rs.created_at AND newer.id > rs.id)))))`;

/**
 * Filtros da lista de contas a receber em SQL (`receivables r` + `patients p`): `$1` é a
 * clínica e `$2` as filiais da leitura. `base` vale para tudo (período, origem, cliente,
 * plano, filiais, lixeira); `search` e `unsigned` ficam à parte para as contagens.
 */
function receivableFilterSql(
  clinicId: string,
  branchIds: string[] | null,
  filter: ReceivablePageFilter,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const base = [
    "r.clinic_id = $1",
    "p.deleted_at IS NULL",
    branchClause("r.branch_id", 2),
  ];
  if (filter.patientId) base.push(`r.patient_id = ${param(filter.patientId)}`);
  if (filter.planId) base.push(`r.plan_id = ${param(filter.planId)}`);
  const period = periodColumn[filter.dateField];
  if (filter.from || filter.to) base.push(`${period} IS NOT NULL`);
  if (filter.from) base.push(`${period} >= ${param(filter.from)}`);
  if (filter.to) base.push(`${period} <= ${param(filter.to)}`);
  if (filter.source === "plan") base.push("r.plan_id IS NOT NULL");
  if (filter.source === "tab") base.push(`(r.plan_id IS NULL AND ${fromTab})`);
  if (filter.source === "manual")
    base.push(`(r.plan_id IS NULL AND NOT ${fromTab})`);
  if (filter.planName)
    base.push(`EXISTS (SELECT 1 FROM patient_plans pn
      WHERE pn.clinic_id = r.clinic_id AND pn.id = r.plan_id
        AND pn.name = ${param(filter.planName)})`);
  if (filter.serviceId) {
    // Serviços do plano vendido (ou o serviço do plano sem lista) ou da comanda.
    const service = param(filter.serviceId);
    base.push(`(EXISTS (SELECT 1 FROM patient_plans ps
        LEFT JOIN patient_plan_services pps ON pps.clinic_id = ps.clinic_id AND pps.plan_id = ps.id
        WHERE ps.clinic_id = r.clinic_id AND ps.id = r.plan_id
          AND coalesce(pps.service_id, ps.service_id) = ${service})
      OR (r.plan_id IS NULL AND EXISTS (SELECT 1 FROM patient_tabs st
        JOIN patient_tab_services ts ON ts.clinic_id = st.clinic_id AND ts.tab_id = st.id
        WHERE st.clinic_id = r.clinic_id AND st.receivable_id = r.id
          AND ts.service_id = ${service})))`);
  }
  if (filter.costCenterId)
    base.push(`r.cost_center_id = ${param(filter.costCenterId)}`);
  if (filter.paymentMethod)
    base.push(
      `coalesce(r.payment_method, 'unspecified') = ${param(filter.paymentMethod)}`,
    );
  const installments =
    "(r.installment_count > 1 OR coalesce(r.payment_installments, 1) > 1)";
  if (filter.installments === "installments") base.push(installments);
  if (filter.installments === "single") base.push(`NOT ${installments}`);
  const term = filter.search?.trim() ?? "";
  // Colação que ignora maiúsculas e acentos; o termo sem acentos cobre nomes gravados sem eles.
  const name = "CONVERT(p.full_name USING utf8mb4) COLLATE utf8mb4_unicode_ci";
  const search = term
    ? `(${name} LIKE ${param(likeTerm(term))} OR ${name} LIKE ${param(
        likeTerm(term.normalize("NFD").replace(/[̀-ͯ]/g, "")),
      )})`
    : "TRUE";
  return {
    params,
    base: base.join(" AND "),
    search,
    /** Busca e recorte "Recibo não assinado" (antes dos chips de situação). */
    sliced: filter.unsignedOnly ? `${search} AND ${unsignedCondition}` : search,
  };
}

/** Contas a receber paginadas (PG3): filtros, contagem e página no banco. */
export function createReceivablePageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  return {
    async listReceivablePage(clinicId: string, query: ReceivablePageQuery) {
      const { offset, limit, ...filter } = query;
      const branchIds = repositoryContext.branchReadIds();
      const sql = receivableFilterSql(clinicId, branchIds, filter);
      const where = [
        sql.base,
        sql.sliced,
        ...(filter.situation === "all"
          ? []
          : [situationCondition[filter.situation]]),
      ].join(" AND ");
      const pool = repositoryContext.pool;
      const page = await readPage<ReceivableRow>(pool, {
        countSql: `SELECT COUNT(*) AS total ${from} WHERE ${where}`,
        rowsSql: `SELECT ${receivableColumns} ${from} WHERE ${where}
          ORDER BY r.due_date, r.created_at, r.id`,
        params: sql.params,
        page: { offset, limit },
      });
      const ids = page.items.map((row) => row.id);
      if (!ids.length) return { ...page, items: [] };
      // Origem, recibo em vigor e parcelas do plano só das parcelas da página.
      const planIds = [
        ...new Set(
          page.items.flatMap((row) => (row.planId ? [row.planId] : [])),
        ),
      ];
      const [origins, receipts, planRows] = await Promise.all([
        loadReceivableOrigins(pool, clinicId, branchIds, ids),
        loadReceiptSignatureSummaries(pool, clinicId, branchIds, ids),
        planIds.length
          ? pool.query<PlanReceivableRow>(
              `SELECT r.plan_id AS "planId", r.status, r.amount_in_cents AS "amountInCents",
                 (r.status = 'open' AND r.due_date < ${localToday()}) AS overdue,
                 r.installment_number AS "installmentNumber",
                 r.balance_of_installment AS "balanceOfInstallment",
                 r.renegotiation_id AS "renegotiationId"
               ${from}
               WHERE r.clinic_id = $1 AND p.deleted_at IS NULL
                 AND ${branchClause("r.branch_id", 2)} AND ${inJsonArray("r.plan_id", "$3")}`,
              [clinicId, branchIds, planIds],
            )
          : Promise.resolve({ rows: [] as PlanReceivableRow[] }),
      ]);
      const items = page.items.map(mapReceivable).map((item) => ({
        ...item,
        ...origins.get(item.id),
        ...(receipts.has(item.id)
          ? { receiptSignature: receipts.get(item.id)! }
          : {}),
      }));
      return {
        ...page,
        items: withPlanInstallments(
          items,
          planRows.rows.map((row) => ({
            planId: row.planId,
            status: row.status,
            amountInCents: Number(row.amountInCents),
            overdue: Boolean(Number(row.overdue)),
            installmentNumber: Number(row.installmentNumber),
            ...(row.balanceOfInstallment
              ? { balanceOfInstallment: Number(row.balanceOfInstallment) }
              : {}),
            ...(row.renegotiationId
              ? { renegotiationId: row.renegotiationId }
              : {}),
          })),
        ),
      };
    },

    async countReceivables(
      clinicId: string,
      filter: ReceivablePageFilter,
    ): Promise<ReceivableCounts> {
      const sql = receivableFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
      );
      const sum = (condition: string) =>
        `coalesce(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;
      const result = await repositoryContext.pool.query<
        Record<string, unknown>
      >(
        `SELECT COUNT(*) AS total,
           ${sum(`${sql.search} AND ${unsignedCondition}`)} AS "unsigned",
           ${sum(sql.sliced)} AS "all",
           ${sum(`${sql.sliced} AND ${situationCondition.open}`)} AS "open",
           ${sum(`${sql.sliced} AND ${situationCondition.overdue}`)} AS "overdue",
           ${sum(`${sql.sliced} AND ${situationCondition.paid}`)} AS "paid",
           ${sum(`${sql.sliced} AND ${situationCondition.cancelled}`)} AS "cancelled"
         ${from} WHERE ${sql.base}`,
        sql.params,
      );
      const row = result.rows[0] ?? {};
      const count = (key: string) => Number(row[key] ?? 0);
      return {
        total: count("total"),
        unsigned: count("unsigned"),
        situations: {
          all: count("all"),
          open: count("open"),
          overdue: count("overdue"),
          paid: count("paid"),
          cancelled: count("cancelled"),
        },
      };
    },
  };
}

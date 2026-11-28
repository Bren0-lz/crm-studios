import type {
  CommissionListItem,
  CommissionPageQuery,
  ListPage,
  PayableListSummary,
  PayablePageFilter,
  PayablePageQuery,
  PayableTotal,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import {
  branchClause,
  mapCommissionEntry,
  mapPayable,
  payableColumns,
  type CommissionEntryRow,
  type PayableRow,
} from "./helpers.js";
import {
  inJsonArray,
  localDate,
  localMonth,
  localToday,
  readPage,
} from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const withoutAccents = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Colação que ignora maiúsculas e acentos. */
const folded = (expression: string) =>
  `CONVERT(${expression} USING utf8mb4) COLLATE utf8mb4_unicode_ci`;

const payableFrom = `FROM payables py
  JOIN financial_categories fc ON fc.id = py.category_id
  LEFT JOIN cost_centers cc ON cc.id = py.cost_center_id`;

/** Data considerada no período (como `matchesFinancialEntry`), no dia da clínica. */
const periodColumn: Record<PayablePageFilter["dateField"], string> = {
  dueDate: "py.due_date",
  postedOn: `coalesce(py.posted_on, ${localDate("py.created_at")})`,
  paidAt: localDate("py.paid_at"),
  cashAvailableAt: localDate("py.cash_available_at"),
};

const overdue = `(py.status = 'open' AND py.due_date < ${localToday()})`;
const upcoming = `(py.status = 'open' AND py.due_date >= ${localToday()})`;
/** Mês da baixa no fuso da clínica; sem data de baixa, o do vencimento. */
const paidMonth = `CASE WHEN py.paid_at IS NULL THEN DATE_FORMAT(py.due_date, '%Y-%m')
  ELSE ${localMonth("py.paid_at")} END`;
const paidThisMonth = `(py.status = 'paid' AND ${paidMonth} = DATE_FORMAT(${localToday()}, '%Y-%m'))`;
const paidBefore = `(py.status = 'paid' AND ${paidMonth} <> DATE_FORMAT(${localToday()}, '%Y-%m'))`;

/** Grupo da tela: em atraso (0), a vencer (1), pagas (2), canceladas (3). */
const groupRank = `CASE WHEN py.status = 'paid' THEN 2 WHEN py.status = 'cancelled' THEN 3
  WHEN py.due_date < ${localToday()} THEN 0 ELSE 1 END`;

/**
 * Filtros da lista de contas a pagar em SQL: `$1` é a clínica e `$2` as filiais da leitura.
 * `scope` é clínica + filiais (o resumo do topo); `filtered` acrescenta busca e modal; as
 * pagas de meses anteriores ficam de fora sem `allPaid` (`visible`).
 */
function payableFilterSql(
  clinicId: string,
  branchIds: string[] | null,
  filter: PayablePageFilter,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const scope = `py.clinic_id = $1 AND ${branchClause("py.branch_id", 2)}`;
  const conditions = [scope];
  const contains = (columns: string[], text: string) => {
    const raw = param(likeTerm(text));
    const plain = param(likeTerm(withoutAccents(text)));
    return `(${columns
      .flatMap((column) => [
        `${folded(column)} LIKE ${raw}`,
        `${folded(column)} LIKE ${plain}`,
      ])
      .join(" OR ")})`;
  };
  const search = filter.search?.trim();
  if (search)
    conditions.push(
      contains(["py.description", "py.supplier", "fc.name", "cc.name"], search),
    );
  const entrySearch = filter.entrySearch?.trim();
  // "Pesquisar lançamento" procura no texto de descrição + fornecedor, como no modal.
  if (entrySearch)
    conditions.push(
      contains(["CONCAT_WS(' ', py.description, py.supplier)"], entrySearch),
    );
  const period = periodColumn[filter.dateField];
  if (filter.from || filter.to) conditions.push(`${period} IS NOT NULL`);
  if (filter.from) conditions.push(`${period} >= ${param(filter.from)}`);
  if (filter.to) conditions.push(`${period} <= ${param(filter.to)}`);
  if (filter.status === "overdue") conditions.push(overdue);
  else if (filter.status)
    conditions.push(`py.status = ${param(filter.status)}`);
  if (filter.categoryId)
    conditions.push(`py.category_id = ${param(filter.categoryId)}`);
  if (filter.costCenterId)
    conditions.push(`py.cost_center_id = ${param(filter.costCenterId)}`);
  if (filter.supplierId)
    conditions.push(`py.supplier_id = ${param(filter.supplierId)}`);
  if (filter.paymentMethod)
    conditions.push(
      `coalesce(py.payment_method, 'unspecified') = ${param(filter.paymentMethod)}`,
    );
  const filtered = conditions.join(" AND ");
  return {
    params,
    scope,
    filtered,
    visible: filter.allPaid ? filtered : `${filtered} AND NOT ${paidBefore}`,
  };
}

/** Contas a pagar e comissões paginadas (PG4): filtros, resumo e página no banco. */
export function createPayablePageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  return {
    async listPayablePage(clinicId: string, query: PayablePageQuery) {
      const { offset, limit, ...filter } = query;
      const sql = payableFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
      );
      const page = await readPage<PayableRow>(repositoryContext.pool, {
        countSql: `SELECT COUNT(*) AS total ${payableFrom} WHERE ${sql.visible}`,
        rowsSql: `SELECT ${payableColumns} ${payableFrom} WHERE ${sql.visible}
          ORDER BY ${groupRank},
            CASE WHEN py.status = 'open' THEN py.due_date END,
            CASE WHEN py.status <> 'open'
              THEN coalesce(py.paid_at, CAST(py.due_date AS DATETIME(6))) END DESC,
            py.description, py.id`,
        params: sql.params,
        page: { offset, limit },
      });
      return { ...page, items: page.items.map(mapPayable) };
    },

    async summarizePayables(
      clinicId: string,
      filter: PayablePageFilter,
    ): Promise<PayableListSummary> {
      const sql = payableFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
      );
      const count = (condition: string) =>
        `coalesce(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;
      const amount = (condition: string) =>
        `coalesce(SUM(CASE WHEN ${condition} THEN py.amount_in_cents ELSE 0 END), 0)`;
      const both = (name: string, condition: string) =>
        `${count(condition)} AS "${name}Count", ${amount(condition)} AS "${name}Cents"`;
      const dueSoon = `(${upcoming} AND py.due_date <= DATE_ADD(${localToday()}, INTERVAL 7 DAY))`;
      // Resumo do topo sem filtros; grupos e pagas escondidas com os filtros da lista.
      const result = await repositoryContext.pool.query<
        Record<string, unknown>
      >(
        `SELECT COUNT(*) AS total,
           ${both("overdue", overdue)},
           ${both("dueSoon", dueSoon)},
           ${both("open", "py.status = 'open'")},
           ${both("paidThisMonth", paidThisMonth)},
           ${both("groupOverdue", `${sql.visible} AND ${overdue}`)},
           ${both("groupUpcoming", `${sql.visible} AND ${upcoming}`)},
           ${both("groupPaid", `${sql.visible} AND py.status = 'paid'`)},
           ${both("groupCancelled", `${sql.visible} AND py.status = 'cancelled'`)},
           ${count(filter.allPaid ? "FALSE" : `${sql.filtered} AND ${paidBefore}`)} AS "hiddenPaid"
         ${payableFrom} WHERE ${sql.scope}`,
        sql.params,
      );
      const row = result.rows[0] ?? {};
      const number = (key: string) => Number(row[key] ?? 0);
      const total = (name: string): PayableTotal => ({
        count: number(`${name}Count`),
        totalInCents: number(`${name}Cents`),
      });
      return {
        total: number("total"),
        summary: {
          overdue: total("overdue"),
          dueSoon: total("dueSoon"),
          open: total("open"),
          paidThisMonth: total("paidThisMonth"),
        },
        groups: {
          overdue: total("groupOverdue"),
          upcoming: total("groupUpcoming"),
          paid: total("groupPaid"),
          cancelled: total("groupCancelled"),
        },
        hiddenPaid: number("hiddenPaid"),
      };
    },

    async listCommissionPage(
      clinicId: string,
      query: CommissionPageQuery,
    ): Promise<ListPage<CommissionListItem>> {
      const { offset, limit, status, professionalId, competence } = query;
      const branchIds = repositoryContext.branchReadIds();
      const params: unknown[] = [clinicId, branchIds];
      const conditions = ["ce.clinic_id = $1", branchClause("p.branch_id", 2)];
      const param = (value: unknown) => {
        params.push(value);
        return `$${params.length}`;
      };
      if (status) conditions.push(`ce.status = ${param(status)}`);
      if (professionalId)
        conditions.push(`ce.professional_id = ${param(professionalId)}`);
      if (competence) conditions.push(`ce.competence = ${param(competence)}`);
      const where = conditions.join(" AND ");
      const from = `FROM commission_entries ce
        JOIN professionals p ON p.id = ce.professional_id`;
      const pool = repositoryContext.pool;
      const page = await readPage<CommissionEntryRow>(pool, {
        countSql: `SELECT COUNT(*) AS total ${from} WHERE ${where}`,
        rowsSql: `SELECT ce.id, ce.clinic_id AS "clinicId", ce.professional_id AS "professionalId",
            p.full_name AS "professionalName", ce.appointment_id AS "appointmentId",
            ce.group_attendance_id AS "groupAttendanceId", ce.service_id AS "serviceId",
            ce.rule_id AS "ruleId", ce.rule_snapshot AS "ruleSnapshot",
            ce.competence, ce.base_amount_in_cents AS "baseAmountInCents",
            ce.percentage, ce.amount_in_cents AS "amountInCents", ce.status,
            ce.paid_at AS "paidAt", ce.created_at AS "createdAt",
            ce.payroll_payable_id AS "payrollPayableId"
          ${from} WHERE ${where}
          ORDER BY ce.competence DESC, p.full_name, ce.id`,
        params,
        page: { offset, limit },
      });
      const ids = page.items.map((row) => row.id);
      if (!ids.length) return { ...page, items: [] };
      // Despesa vinculada e acertos só das comissões da página.
      const [linked, adjusted] = await Promise.all([
        pool.query<{ commissionId: string }>(
          `SELECT DISTINCT py.commission_id AS "commissionId" FROM payables py
           WHERE py.clinic_id = $1 AND ${branchClause("py.branch_id", 2)}
             AND py.status <> 'cancelled' AND ${inJsonArray("py.commission_id", "$3")}`,
          [clinicId, branchIds, ids],
        ),
        pool.query<{ commissionId: string }>(
          `SELECT DISTINCT ca.commission_id AS "commissionId" FROM commission_adjustments ca
           WHERE ca.clinic_id = $1 AND ${inJsonArray("ca.commission_id", "$2")}`,
          [clinicId, ids],
        ),
      ]);
      const linkedIds = new Set(linked.rows.map((row) => row.commissionId));
      const adjustedIds = new Set(adjusted.rows.map((row) => row.commissionId));
      return {
        ...page,
        items: page.items.map((row) => ({
          ...mapCommissionEntry(row),
          ...(linkedIds.has(row.id) ? { linkedExpense: true } : {}),
          ...(adjustedIds.has(row.id) ? { hasAdjustments: true } : {}),
        })),
      };
    },
  };
}

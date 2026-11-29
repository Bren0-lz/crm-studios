import {
  productSalesSummaryOf,
  productSizeLabel,
  saleSizeKey,
  salesHistoryOptions,
  type PatientTabServiceItem,
  type ProductSalesSummary,
  type SalesHistoryFilter,
  type SalesHistoryQuery,
  type SalesHistorySummary,
  type SalesSummaryQuery,
  type SoldProductTotal,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import {
  branchClause,
  json,
  mapPatientTab,
  mapPatientTabItem,
  mapProduct,
  productStockRowsColumn,
  type PatientTabItemRow,
  type PatientTabRow,
  type ProductRow,
} from "./helpers.js";
import { inJsonArray, localDate, readPage } from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const withoutAccents = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Colação que ignora maiúsculas e acentos. */
const folded = (expression: string) =>
  `CONVERT(${expression} USING utf8mb4) COLLATE utf8mb4_unicode_ci`;

const salesFrom = `FROM patient_tabs t
  JOIN patients p ON p.id = t.patient_id
  LEFT JOIN users u ON u.id = t.opened_by_user_id AND u.clinic_id = t.clinic_id`;

/** Total só dos produtos da venda (como `productsTotalInCents`). */
const productsTotal = `(SELECT coalesce(SUM(st.quantity * st.unit_price_in_cents), 0)
  FROM patient_tab_items st WHERE st.tab_id = t.id)`;

/** Data e hora da venda: fechamento ou, sem ele, abertura. */
const saleInstant = "coalesce(t.closed_at, t.opened_at)";

/**
 * Filtros de "Vendas realizadas" em SQL: `$1` é a clínica e `$2` as filiais da leitura.
 * `period` é escopo + vendas de produto + período + busca (base das opções e do
 * `periodCount`); `filtered` acrescenta vendedor, produto, situação e faixa de valor.
 */
function salesFilterSql(
  clinicId: string,
  branchIds: string[] | null,
  filter: SalesHistoryFilter,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const conditions = [
    "t.clinic_id = $1",
    "p.deleted_at IS NULL",
    branchClause("t.branch_id", 2),
    "t.status <> 'open'",
    "EXISTS (SELECT 1 FROM patient_tab_items ei WHERE ei.tab_id = t.id)",
  ];
  if (filter.from)
    conditions.push(`${localDate(saleInstant)} >= ${param(filter.from)}`);
  if (filter.to)
    conditions.push(`${localDate(saleInstant)} <= ${param(filter.to)}`);
  const search = filter.search?.trim();
  if (search) {
    const raw = param(likeTerm(search));
    const plain = param(likeTerm(withoutAccents(search)));
    conditions.push(
      `(${folded("p.full_name")} LIKE ${raw} OR ${folded("p.full_name")} LIKE ${plain})`,
    );
  }
  const period = conditions.join(" AND ");
  const extra: string[] = [];
  if (filter.sellerId === "none") extra.push("u.id IS NULL");
  else if (filter.sellerId) extra.push(`u.id = ${param(filter.sellerId)}`);
  if (filter.status === "cancelled") extra.push("t.status = 'cancelled'");
  else if (filter.status === "paid")
    extra.push("t.status <> 'cancelled' AND t.payment_status = 'paid'");
  else if (filter.status === "receivable")
    extra.push("t.status <> 'cancelled' AND t.payment_status <> 'paid'");
  if (filter.productId) {
    const size =
      filter.size === "none"
        ? " AND coalesce(fi.size, '') = ''"
        : filter.size
          ? ` AND fi.size = ${param(filter.size)}`
          : "";
    extra.push(
      `EXISTS (SELECT 1 FROM patient_tab_items fi WHERE fi.tab_id = t.id AND fi.product_id = ${param(filter.productId)}${size})`,
    );
  }
  if (filter.minInCents !== undefined)
    extra.push(`${productsTotal} >= ${param(filter.minInCents)}`);
  if (filter.maxInCents !== undefined)
    extra.push(`${productsTotal} <= ${param(filter.maxInCents)}`);
  return {
    params,
    period,
    filtered: [period, ...extra].join(" AND "),
    /** Condição só dos filtros extras (para o `CASE` do resumo). */
    extra: extra.length ? extra.join(" AND ") : "TRUE",
  };
}

const tabColumns = `t.id, t.clinic_id AS "clinicId", t.branch_id AS "branchId",
  t.patient_id AS "patientId", p.full_name AS "patientName", u.id AS "soldByUserId",
  u.full_name AS "soldByName", t.notes, t.status, t.payment_status AS "paymentStatus",
  t.total_in_cents AS "totalInCents", t.receivable_id AS "receivableId",
  t.opened_at AS "openedAt", t.closed_at AS "closedAt", t.cancelled_at AS "cancelledAt",
  t.cancellation_reason AS "cancellationReason"`;

/**
 * Vendas de produtos paginadas e resumo de vendas (PG7): filtros, ordem, contagens e somas no
 * banco; itens e serviços carregados só para as vendas da página.
 */
export function createSalesPageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  const pool = () => repositoryContext.pool;
  return {
    async listInventoryProducts(clinicId: string) {
      const result = await pool().query<ProductRow>(
        `SELECT id,clinic_id AS "clinicId",branch_id AS "branchId",name,sku,unit,category_id AS "categoryId",brand_id AS "brandId",cost_in_cents AS "costInCents",sale_price_in_cents AS "salePriceInCents",current_stock AS "currentStock",restock_alert_at AS "restockAlertAt",business_line AS "businessLine",sizes,${productStockRowsColumn},active,created_at AS "createdAt",updated_at AS "updatedAt" FROM products WHERE clinic_id=$1 AND ${branchClause("branch_id", 2)} ORDER BY name, id`,
        [clinicId, repositoryContext.branchReadIds()],
      );
      return result.rows.map(mapProduct);
    },

    async listSalesHistoryPage(clinicId: string, query: SalesHistoryQuery) {
      const { offset, limit, ...filter } = query;
      const sql = salesFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
      );
      const page = await readPage<PatientTabRow>(pool(), {
        countSql: `SELECT COUNT(*) AS total ${salesFrom} WHERE ${sql.filtered}`,
        rowsSql: `SELECT ${tabColumns} ${salesFrom} WHERE ${sql.filtered}
          ORDER BY ${saleInstant} DESC, t.id`,
        params: sql.params,
        page: { offset, limit },
      });
      const ids = page.items.map((row) => row.id);
      if (!ids.length) return { ...page, items: [] };
      const [items, services] = await Promise.all([
        pool().query<PatientTabItemRow>(
          `SELECT i.id, i.tab_id AS "tabId", i.product_id AS "productId", pr.name AS "productName",
             i.size, i.quantity, i.unit_price_in_cents AS "unitPriceInCents",
             i.unit_cost_in_cents AS "unitCostInCents"
           FROM patient_tab_items i JOIN products pr ON pr.id = i.product_id
           WHERE i.clinic_id = $1 AND ${inJsonArray("i.tab_id", "$2")}
           ORDER BY i.created_at, i.id`,
          [clinicId, ids],
        ),
        pool().query<PatientTabServiceItem & { tabId: string }>(
          `SELECT id, tab_id AS "tabId", appointment_id AS "appointmentId", service_id AS "serviceId",
             service_name AS "serviceName", professional_id AS "professionalId",
             professional_name AS "professionalName", amount_in_cents AS "amountInCents"
           FROM patient_tab_services
           WHERE clinic_id = $1 AND ${inJsonArray("tab_id", "$2")}`,
          [clinicId, ids],
        ),
      ]);
      return {
        ...page,
        items: page.items.map((row) => {
          const tab = mapPatientTab(
            row,
            items.rows
              .filter((item) => item.tabId === row.id)
              .map(mapPatientTabItem),
          );
          tab.services = services.rows.filter((item) => item.tabId === row.id);
          return tab;
        }),
      };
    },

    async summarizeSalesHistory(
      clinicId: string,
      filter: SalesHistoryFilter,
    ): Promise<SalesHistorySummary> {
      const sql = salesFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
      );
      const periodTabs = `SELECT t.id ${salesFrom} WHERE ${sql.period}`;
      const productParam = `$${sql.params.length + 1}`;
      const [totals, sellers, products, sizes, configured] = await Promise.all([
        pool().query<Record<string, unknown>>(
          `SELECT COUNT(*) AS "periodCount",
             coalesce(SUM(CASE WHEN ${sql.extra} THEN 1 ELSE 0 END), 0) AS "count",
             coalesce(SUM(CASE WHEN ${sql.extra} THEN ${productsTotal} ELSE 0 END), 0) AS "totalInCents"
           ${salesFrom} WHERE ${sql.period}`,
          sql.params,
        ),
        pool().query<{ value: string | null; label: string | null }>(
          `SELECT DISTINCT u.id AS value, u.full_name AS label ${salesFrom} WHERE ${sql.period}`,
          sql.params,
        ),
        pool().query<{ value: string; label: string }>(
          `SELECT DISTINCT i.product_id AS value, pr.name AS label
           FROM patient_tab_items i JOIN products pr ON pr.id = i.product_id
           WHERE i.tab_id IN (${periodTabs})`,
          sql.params,
        ),
        filter.productId
          ? pool().query<{ size: string | null }>(
              `SELECT DISTINCT i.size FROM patient_tab_items i
               WHERE i.product_id = ${productParam} AND i.tab_id IN (${periodTabs})`,
              [...sql.params, filter.productId],
            )
          : Promise.resolve({ rows: [] as { size: string | null }[] }),
        filter.productId
          ? pool().query<{ sizes: unknown }>(
              `SELECT sizes FROM products WHERE clinic_id = $1 AND id = $2`,
              [clinicId, filter.productId],
            )
          : Promise.resolve({ rows: [] as { sizes: unknown }[] }),
      ]);
      const row = totals.rows[0] ?? {};
      const sizeOptions = new Map<string, string>();
      for (const { size } of sizes.rows)
        sizeOptions.set(saleSizeKey(size), productSizeLabel(size));
      // Tamanhos configurados no produto também aparecem, mesmo sem venda no período.
      for (const size of json<string[] | null>(configured.rows[0]?.sizes) ?? [])
        sizeOptions.set(saleSizeKey(size), productSizeLabel(size));
      return {
        count: Number(row.count ?? 0),
        totalInCents: Number(row.totalInCents ?? 0),
        periodCount: Number(row.periodCount ?? 0),
        ...salesHistoryOptions({
          sellers: new Map(
            sellers.rows.map((seller) =>
              seller.value && seller.label
                ? [seller.value, seller.label]
                : ["none", "Sem registro"],
            ),
          ),
          products: new Map(
            products.rows.map((product) => [product.value, product.label]),
          ),
          sizes: sizeOptions,
        }),
      };
    },

    async summarizeProductSales(
      clinicId: string,
      period: SalesSummaryQuery,
    ): Promise<ProductSalesSummary> {
      const sql = salesFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        period,
      );
      const closed = `${sql.period} AND t.status = 'closed'`;
      const [count, groups] = await Promise.all([
        pool().query<{ total: unknown }>(
          `SELECT COUNT(*) AS total ${salesFrom} WHERE ${closed}`,
          sql.params,
        ),
        pool().query<{
          productId: string;
          productName: string;
          categoryId: string | null;
          size: string | null;
          quantity: unknown;
          revenueInCents: unknown;
        }>(
          `SELECT i.product_id AS "productId", pr.name AS "productName",
             pr.category_id AS "categoryId", NULLIF(i.size, '') AS size,
             SUM(i.quantity) AS quantity,
             SUM(i.quantity * i.unit_price_in_cents) AS "revenueInCents"
           FROM patient_tab_items i JOIN products pr ON pr.id = i.product_id
           WHERE i.tab_id IN (SELECT t.id ${salesFrom} WHERE ${closed})
           GROUP BY i.product_id, pr.name, pr.category_id, NULLIF(i.size, '')`,
          sql.params,
        ),
      ]);
      const soldItems: SoldProductTotal[] = groups.rows.map((row) => ({
        productId: row.productId,
        productName: row.productName,
        categoryId: row.categoryId || null,
        size: row.size || null,
        quantity: Number(row.quantity ?? 0),
        revenueInCents: Number(row.revenueInCents ?? 0),
      }));
      return productSalesSummaryOf(
        Number(count.rows[0]?.total ?? 0),
        soldItems,
      );
    },
  };
}

import { z } from "zod";
import { emptyQueryToUndefined } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import {
  legacyProductSizeLabels,
  productSizeLabel,
  type ProductSize,
} from "./model.js";
import type { PatientTab, Product } from "./types.js";

/** Identificador (uuid na API; texto curto para não recusar ids de dados antigos). */
const id = z.string().trim().min(1).max(64);

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(emptyQueryToUndefined, schema.optional());

const cents = z.coerce.number().int().min(0).max(1_000_000_000);

const validPeriod = {
  check: (filter: { from?: string | undefined; to?: string | undefined }) =>
    !filter.from || !filter.to || filter.to >= filter.from,
  issue: {
    path: ["to"],
    message: "A data final deve ser posterior à inicial.",
  },
};

/** Situação da venda nos filtros: cancelada, paga ou a receber. */
export type SaleStatusKey = "paid" | "receivable" | "cancelled";

/**
 * Filtros de "Vendas realizadas" (`GET /sales/history/page` e `GET /sales/history/summary`).
 * Parâmetros vazios são ignorados.
 * - `from`/`to`: dia da venda (fechamento ou, sem ele, abertura) no fuso da clínica;
 * - `search`: nome do cliente, sem diferenciar maiúsculas nem acentos;
 * - `sellerId`: usuário que registrou a venda (`none` = venda sem usuário registrado);
 * - `productId` (e `size`, só com produto; `none` = sem tamanho): vendas com o item;
 * - `status`: `paid`, `receivable` ou `cancelled`;
 * - `minInCents`/`maxInCents`: faixa do total dos produtos da venda.
 */
const salesHistoryFields = z.object({
  from: optional(z.iso.date()),
  to: optional(z.iso.date()),
  search: optional(z.string().trim().max(200)),
  sellerId: optional(id),
  productId: optional(id),
  size: optional(z.string().trim().min(1).max(40)),
  status: optional(z.enum(["paid", "receivable", "cancelled"])),
  minInCents: optional(cents),
  maxInCents: optional(cents),
});

export const salesHistoryFilterSchema = salesHistoryFields.refine(
  validPeriod.check,
  validPeriod.issue,
);
export type SalesHistoryFilter = z.infer<typeof salesHistoryFilterSchema>;

/** Query de `GET /sales/history/page`: filtros + `offset`/`limit` (padrão 25). */
export const salesHistoryQuerySchema = salesHistoryFields
  .extend(listPageSchema.shape)
  .refine(validPeriod.check, validPeriod.issue);
export type SalesHistoryQuery = z.infer<typeof salesHistoryQuerySchema>;

/** Período obrigatório do resumo de vendas (`GET /sales/summary`). */
export const salesSummaryQuerySchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine(validPeriod.check, validPeriod.issue);
export type SalesSummaryQuery = z.infer<typeof salesSummaryQuerySchema>;

export interface SalesHistoryOption {
  value: string;
  label: string;
}

/**
 * `GET /sales/history/summary`: `count` e `totalInCents` (total dos produtos) com todos os
 * filtros; `periodCount` só com período e busca; opções dos filtros (vendedores e produtos das
 * vendas do período e da busca; tamanhos do produto escolhido, vendidos ou configurados).
 */
export interface SalesHistorySummary {
  count: number;
  totalInCents: number;
  periodCount: number;
  sellers: SalesHistoryOption[];
  products: SalesHistoryOption[];
  sizes: SalesHistoryOption[];
}

/** Itens vendidos de um produto num tamanho (comandas fechadas do período). */
export interface SoldProductTotal {
  productId: string;
  productName: string;
  /** Categoria atual do produto; `null` = não classificado. */
  categoryId: string | null;
  /** `null` = sem tamanho. */
  size: ProductSize | null;
  quantity: number;
  revenueInCents: number;
}

/**
 * `GET /sales/summary`: indicadores do período (só produtos de comandas fechadas; canceladas
 * ficam de fora), produtos por receita e os itens agrupados por produto e tamanho.
 */
export interface ProductSalesSummary {
  totalInCents: number;
  salesCount: number;
  itemsCount: number;
  averageTicketInCents: number;
  topProducts: {
    productId: string;
    productName: string;
    quantity: number;
    revenueInCents: number;
  }[];
  soldItems: SoldProductTotal[];
}

/** Chave do tamanho nos filtros e no ranking ("none" = sem tamanho). */
export const saleSizeKey = (size: ProductSize | null | undefined) =>
  size || "none";

/** Chave do vendedor no filtro ("none" = venda sem usuário registrado). */
export const saleSellerKey = (tab: Pick<PatientTab, "soldByUserId">) =>
  tab.soldByUserId ?? "none";

export function saleStatusKey(
  tab: Pick<PatientTab, "status" | "paymentStatus">,
): SaleStatusKey {
  if (tab.status === "cancelled") return "cancelled";
  return tab.paymentStatus === "paid" ? "paid" : "receivable";
}

/** Total só dos produtos da venda (serviços de comanda antiga ficam de fora). */
export function productsTotalInCents(tab: Pick<PatientTab, "items">) {
  return tab.items.reduce((sum, item) => sum + item.totalInCents, 0);
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

const dayIn = (timezone: string, value: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(value));

const saleInstant = (tab: PatientTab) => tab.closedAt ?? tab.openedAt;

/** Comparação binária (como a colação `ascii_bin` dos ids no MySQL). */
const binary = (left: string, right: string) =>
  left < right ? -1 : left > right ? 1 : 0;

/**
 * Vendas de produto (comandas fechadas ou canceladas com produto) do período e da busca, da
 * mais recente para a mais antiga (empate pelo id). Versão em memória do SQL.
 */
export function productSales(
  tabs: readonly PatientTab[],
  filter: Pick<SalesHistoryFilter, "from" | "to" | "search">,
  timezone = "America/Sao_Paulo",
) {
  const term = fold(filter.search ?? "");
  return tabs
    .filter((tab) => {
      if (tab.status === "open" || !tab.items.length) return false;
      const day = dayIn(timezone, saleInstant(tab));
      return (
        (!filter.from || day >= filter.from) &&
        (!filter.to || day <= filter.to) &&
        (!term || fold(tab.patientName).includes(term))
      );
    })
    .sort(
      (left, right) =>
        binary(
          new Date(saleInstant(right)).toISOString(),
          new Date(saleInstant(left)).toISOString(),
        ) || binary(left.id, right.id),
    );
}

/** Vendedor, produto (e tamanho), situação e faixa de valor sobre as vendas do período. */
export function matchesSalesHistoryFilter(
  tab: PatientTab,
  filter: SalesHistoryFilter,
) {
  if (filter.sellerId && saleSellerKey(tab) !== filter.sellerId) return false;
  if (filter.status && saleStatusKey(tab) !== filter.status) return false;
  if (
    filter.productId &&
    !tab.items.some(
      (item) =>
        item.productId === filter.productId &&
        (!filter.size || saleSizeKey(item.size) === filter.size),
    )
  )
    return false;
  const total = productsTotalInCents(tab);
  if (filter.minInCents !== undefined && total < filter.minInCents)
    return false;
  if (filter.maxInCents !== undefined && total > filter.maxInCents)
    return false;
  return true;
}

/** Códigos antigos na ordem da escala; os demais tamanhos vêm depois, em ordem natural. */
const legacySizeOrder = Object.keys(legacyProductSizeLabels);
export const saleSizeOrder = (key: string) => {
  const index = legacySizeOrder.indexOf(key);
  return index < 0 ? legacySizeOrder.length : index;
};

/** Ordena as opções dos filtros (rótulo; tamanhos na ordem da escala). */
export function salesHistoryOptions(options: {
  sellers: ReadonlyMap<string, string>;
  products: ReadonlyMap<string, string>;
  sizes: ReadonlyMap<string, string>;
}) {
  const toOptions = (map: ReadonlyMap<string, string>) =>
    [...map].map(([value, label]) => ({ value, label }));
  const byLabel = (left: SalesHistoryOption, right: SalesHistoryOption) =>
    left.label.localeCompare(right.label, "pt-BR");
  return {
    sellers: toOptions(options.sellers).sort(byLabel),
    products: toOptions(options.products).sort(byLabel),
    sizes: toOptions(options.sizes).sort(
      (left, right) =>
        saleSizeOrder(left.value) - saleSizeOrder(right.value) ||
        left.label.localeCompare(right.label, "pt-BR", { numeric: true }),
    ),
  };
}

/**
 * Versão em memória de "Vendas realizadas": a lista filtrada (para paginar) e o resumo
 * (contagens, total e opções dos filtros), como o SQL de `storage/mysql/sales-page.ts`.
 */
export function filterSalesHistory(
  tabs: readonly PatientTab[],
  products: readonly Pick<Product, "id" | "sizes">[],
  filter: SalesHistoryFilter,
  timezone = "America/Sao_Paulo",
): { items: PatientTab[]; summary: SalesHistorySummary } {
  const period = productSales(tabs, filter, timezone);
  const items = period.filter((tab) => matchesSalesHistoryFilter(tab, filter));
  const sellers = new Map<string, string>();
  const sold = new Map<string, string>();
  const sizes = new Map<string, string>();
  for (const tab of period) {
    sellers.set(saleSellerKey(tab), tab.soldByName ?? "Sem registro");
    for (const item of tab.items) {
      sold.set(item.productId, item.productName);
      if (item.productId === filter.productId)
        sizes.set(saleSizeKey(item.size), productSizeLabel(item.size));
    }
  }
  // Tamanhos configurados no produto também aparecem, mesmo sem venda no período.
  if (filter.productId)
    for (const size of products.find((item) => item.id === filter.productId)
      ?.sizes ?? [])
      sizes.set(saleSizeKey(size), productSizeLabel(size));
  return {
    items,
    summary: {
      count: items.length,
      totalInCents: items.reduce(
        (sum, tab) => sum + productsTotalInCents(tab),
        0,
      ),
      periodCount: period.length,
      ...salesHistoryOptions({ sellers, products: sold, sizes }),
    },
  };
}

/** Indicadores do período a partir do número de vendas e dos itens agrupados. */
export function productSalesSummaryOf(
  salesCount: number,
  soldItems: readonly SoldProductTotal[],
): ProductSalesSummary {
  const products = new Map<string, ProductSalesSummary["topProducts"][0]>();
  let totalInCents = 0,
    itemsCount = 0;
  for (const item of soldItems) {
    totalInCents += item.revenueInCents;
    itemsCount += item.quantity;
    const entry = products.get(item.productId) ?? {
      productId: item.productId,
      productName: item.productName,
      quantity: 0,
      revenueInCents: 0,
    };
    entry.quantity += item.quantity;
    entry.revenueInCents += item.revenueInCents;
    products.set(item.productId, entry);
  }
  return {
    totalInCents,
    salesCount,
    itemsCount,
    averageTicketInCents: salesCount
      ? Math.round(totalInCents / salesCount)
      : 0,
    topProducts: [...products.values()].sort(
      (left, right) =>
        right.revenueInCents - left.revenueInCents ||
        right.quantity - left.quantity ||
        left.productName.localeCompare(right.productName, "pt-BR"),
    ),
    soldItems: [...soldItems].sort(
      (left, right) =>
        binary(left.productId, right.productId) ||
        binary(saleSizeKey(left.size), saleSizeKey(right.size)),
    ),
  };
}

/** Versão em memória do resumo do período: só comandas fechadas com produto. */
export function summarizeProductSales(
  tabs: readonly PatientTab[],
  products: readonly Pick<Product, "id" | "categoryId">[],
  period: SalesSummaryQuery,
  timezone = "America/Sao_Paulo",
): ProductSalesSummary {
  const sales = productSales(tabs, period, timezone).filter(
    (tab) => tab.status === "closed",
  );
  const groups = new Map<string, SoldProductTotal>();
  for (const tab of sales)
    for (const item of tab.items) {
      const key = `${item.productId}:${saleSizeKey(item.size)}`;
      const entry = groups.get(key) ?? {
        productId: item.productId,
        productName: item.productName,
        categoryId:
          products.find((product) => product.id === item.productId)
            ?.categoryId || null,
        size: item.size || null,
        quantity: 0,
        revenueInCents: 0,
      };
      entry.quantity += item.quantity;
      entry.revenueInCents += item.totalInCents;
      groups.set(key, entry);
    }
  return productSalesSummaryOf(sales.length, [...groups.values()]);
}

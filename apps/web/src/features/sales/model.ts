import type {
  ClinicCatalogEntry,
  PatientTab,
  Product,
  ProductSize,
  SalesHistoryFilter,
  SoldProductTotal,
} from "@crm/contracts";
import {
  productItemName,
  productRestockSizes,
  productSizeLabel,
  saleSizeOrder,
} from "@crm/contracts";
import { localIsoDate } from "../../shared/lib/formatting";

export type SalesTab =
  "new" | "history" | "summary" | "inventory" | "catalogs" | "suppliers";

export const salesTabLabels: Record<SalesTab, string> = {
  new: "Nova venda",
  history: "Vendas realizadas",
  summary: "Resumo",
  inventory: "Estoque",
  catalogs: "Categorias e marcas",
  suppliers: "Fornecedores",
};

const tabKeys: Record<string, SalesTab> = {
  "nova-venda": "new",
  vendas: "history",
  resumo: "summary",
  estoque: "inventory",
  categorias: "catalogs",
  fornecedores: "suppliers",
};

/** Sub-aba pedida por `?aba=` (links diretos); desconhecida cai no padrão. */
export function salesTabFromParam(value: string | null): SalesTab | null {
  return (value && tabKeys[value]) || null;
}

export type SalesPeriod = { from: string; to: string };

/** Mês da data informada, do dia 1º ao último dia. */
export function monthPeriod(date = new Date(), offset = 0): SalesPeriod {
  const first = new Date(date.getFullYear(), date.getMonth() + offset, 1);
  const last = new Date(date.getFullYear(), date.getMonth() + offset + 1, 0);
  return { from: localIsoDate(first), to: localIsoDate(last) };
}

/** Dia (local) em que a venda foi registrada: fechamento ou, sem ele, abertura. */
export function saleDate(tab: PatientTab) {
  return localIsoDate(new Date(tab.closedAt ?? tab.openedAt));
}

export type SaleStatusFilter = "" | "paid" | "receivable" | "cancelled";

export const saleStatusFilterLabels: Record<
  Exclude<SaleStatusFilter, "">,
  string
> = {
  paid: "Paga",
  receivable: "A receber",
  cancelled: "Cancelada",
};

/** Filtros da lista de vendas realizadas; vazio/null = sem filtro. */
export type SalesHistoryFilters = {
  seller: string;
  product: string;
  /** Chave de tamanho (`sizeChoiceValue`); só vale com um produto escolhido. */
  size: string;
  status: SaleStatusFilter;
  minInCents: number | null;
  maxInCents: number | null;
};

export const emptySalesHistoryFilters: SalesHistoryFilters = {
  seller: "",
  product: "",
  size: "",
  status: "",
  minInCents: null,
  maxInCents: null,
};

export function hasSalesHistoryFilters(filters: SalesHistoryFilters) {
  return (Object.keys(filters) as (keyof SalesHistoryFilters)[]).some(
    (key) => filters[key] !== emptySalesHistoryFilters[key],
  );
}

/** Período, busca e filtros da tela na query de `GET /sales/history/page` (e do resumo). */
export function salesHistoryParams(
  period: SalesPeriod,
  search: string,
  filters: SalesHistoryFilters,
): Partial<SalesHistoryFilter> {
  return {
    from: period.from,
    to: period.to,
    search,
    sellerId: filters.seller,
    productId: filters.product,
    size: filters.product ? filters.size : "",
    status: filters.status || undefined,
    minInCents: filters.minInCents ?? undefined,
    maxInCents: filters.maxInCents ?? undefined,
  };
}

export { productsTotalInCents } from "@crm/contracts";

export function saleItemsLabel(tab: PatientTab) {
  return tab.items
    .map((item) => `${item.quantity}× ${productItemName(item)}`)
    .join(", ");
}

export function saleStatusLabel(tab: PatientTab) {
  if (tab.status === "cancelled") return "Cancelada";
  return tab.paymentStatus === "paid" ? "Paga" : "A receber";
}

/** Chave de estoque que pode ser escolhida num ajuste ou numa venda. */
export type StockChoice = {
  size: ProductSize | null;
  currentStock: number;
  /** Faz parte da configuração atual (vende e recebe entrada); senão, é sobra a baixar. */
  configured: boolean;
};

/**
 * Chaves de estoque do produto: com tamanhos, os saldos por tamanho (inclui sobras); sem
 * tamanhos, o estoque sem tamanho seguido das sobras de tamanhos antigos. Uma chave só = sem escolha.
 */
export function stockChoices(product: Product): StockChoice[] {
  if (product.sizes.length)
    return product.sizeStock.map((entry) => ({
      ...entry,
      configured: entry.size !== null && product.sizes.includes(entry.size),
    }));
  const leftovers = product.sizeStock.reduce(
    (sum, entry) => sum + entry.currentStock,
    0,
  );
  return [
    {
      size: null,
      currentStock: product.currentStock - leftovers,
      configured: true,
    },
    ...product.sizeStock.map((entry) => ({ ...entry, configured: false })),
  ];
}

/** Saldo vendável: só os tamanhos configurados (ou o estoque sem tamanho, se o produto não tem). */
export function sellableTotal(product: Product): number {
  return stockChoices(product)
    .filter((choice) => choice.configured)
    .reduce((sum, choice) => sum + choice.currentStock, 0);
}

/**
 * Unidades fora dos tamanhos do produto ("Sem tamanho" num produto com tamanhos, ou sobras de
 * tamanhos removidos): contam no estoque, mas não aparecem para vender.
 */
export function outsideSizesStock(product: Product): number {
  return Math.max(0, product.currentStock - sellableTotal(product));
}

/**
 * Tamanhos configurados com saldo zerado ("Esgotado: P, GG"), na ordem da escala. Fica vazio
 * quando o produto todo está sem estoque: aí a situação "Sem estoque" já avisa.
 */
export function soldOutSizes(product: Product): string[] {
  if (product.currentStock <= 0) return [];
  return product.sizes
    .filter(
      (size) =>
        (product.sizeStock.find((entry) => entry.size === size)?.currentStock ??
          0) <= 0,
    )
    .map((size) => productSizeLabel(size));
}

/**
 * Tamanhos no aviso de reposição que ainda têm saldo ("Repor: M"); os zerados já aparecem em
 * "Esgotado". Vazio sem aviso de reposição ou com o produto todo sem estoque.
 */
export function restockSizes(product: Product): string[] {
  if (product.currentStock <= 0) return [];
  const soldOut = new Set(soldOutSizes(product));
  return productRestockSizes(product)
    .map((size) => productSizeLabel(size))
    .filter((label) => !soldOut.has(label));
}

export type SizeStockState = "ok" | "restock" | "sold_out";

/**
 * Saldo de cada tamanho para a lista de estoque, com a situação do tamanho: esgotado (tamanho
 * configurado zerado com o produto ainda com saldo) ou no aviso de reposição.
 */
export function sizeStockSummary(product: Product): {
  key: string;
  label: string;
  stock: number;
  state: SizeStockState;
}[] {
  const hasStock = product.currentStock > 0;
  const restock = new Set<ProductSize>(
    hasStock ? productRestockSizes(product) : [],
  );
  return product.sizeStock.map((entry) => {
    const configured =
      entry.size !== null && product.sizes.includes(entry.size);
    const state: SizeStockState =
      hasStock && configured && entry.currentStock <= 0
        ? "sold_out"
        : entry.size !== null && restock.has(entry.size)
          ? "restock"
          : "ok";
    return {
      key: sizeChoiceValue(entry.size),
      label: productSizeLabel(entry.size),
      stock: entry.currentStock,
      state,
    };
  });
}

/** Texto do saldo por tamanho ("P: 4 · M: 10"), usado como nome acessível da lista. */
export const sizeStockText = (product: Product) =>
  sizeStockSummary(product)
    .map((entry) => `${entry.label}: ${entry.stock}`)
    .join(" · ");

/** Saldo que pode ser vendido no tamanho (ou sem tamanho, para produto sem tamanhos). */
export function sellableStock(product: Product, size: ProductSize | undefined) {
  return (
    stockChoices(product).find(
      (choice) => choice.configured && choice.size === (size ?? null),
    )?.currentStock ?? 0
  );
}

/** Valor de `<select>` para uma chave de estoque ("none" = sem tamanho). */
export const sizeChoiceValue = (size: ProductSize | null | undefined) =>
  size ?? "none";

export type SoldItemsView = "item" | "type" | "size";

export const soldItemsViewLabels: Record<SoldItemsView, string> = {
  item: "Produto e tamanho",
  type: "Tipo de item",
  size: "Tamanho",
};

/** Item vendido (comanda fechada) com o tipo (categoria do produto) e o tamanho. */
export type SoldItemLine = {
  typeKey: string;
  typeName: string;
  productId: string;
  productName: string;
  sizeKey: string;
  sizeLabel: string;
  quantity: number;
  revenueInCents: number;
};

export type SoldItemsFilter = { type: string; size: string };

export type SoldItemRow = Omit<SoldItemLine, "productId"> & { key: string };

function categoryName(
  categories: readonly ClinicCatalogEntry[],
  id: string | null | undefined,
) {
  const category = categories.find((item) => item.id === id);
  if (!category) return "Não classificado";
  const parent = categories.find((item) => item.id === category.parentId);
  return parent ? `${parent.name} › ${category.name}` : category.name;
}

/** Itens vendidos do período (agrupados no servidor), com o nome do tipo para o ranking. */
export function soldItemLines(
  soldItems: readonly SoldProductTotal[],
  categories: readonly ClinicCatalogEntry[],
): SoldItemLine[] {
  return soldItems.map((item) => ({
    typeKey: item.categoryId || "none",
    typeName: categoryName(categories, item.categoryId),
    productId: item.productId,
    productName: item.productName,
    sizeKey: sizeChoiceValue(item.size),
    sizeLabel: productSizeLabel(item.size),
    quantity: item.quantity,
    revenueInCents: item.revenueInCents,
  }));
}

/** Ranking dos mais vendidos (quantidade, depois receita) agrupado pela visão escolhida. */
export function rankSoldItems(
  lines: readonly SoldItemLine[],
  view: SoldItemsView,
  filter: SoldItemsFilter,
): SoldItemRow[] {
  const rows = new Map<string, SoldItemRow>();
  for (const line of lines) {
    if (filter.type && line.typeKey !== filter.type) continue;
    if (filter.size && line.sizeKey !== filter.size) continue;
    const key =
      view === "type"
        ? line.typeKey
        : view === "size"
          ? line.sizeKey
          : `${line.productId}:${line.sizeKey}`;
    const row = rows.get(key) ?? {
      key,
      typeKey: line.typeKey,
      typeName: line.typeName,
      productName: line.productName,
      sizeKey: line.sizeKey,
      sizeLabel: line.sizeLabel,
      quantity: 0,
      revenueInCents: 0,
    };
    row.quantity += line.quantity;
    row.revenueInCents += line.revenueInCents;
    rows.set(key, row);
  }
  return [...rows.values()].sort(
    (left, right) =>
      right.quantity - left.quantity ||
      right.revenueInCents - left.revenueInCents ||
      left.typeName.localeCompare(right.typeName, "pt-BR") ||
      left.productName.localeCompare(right.productName, "pt-BR") ||
      left.sizeLabel.localeCompare(right.sizeLabel, "pt-BR"),
  );
}

/** Códigos antigos na ordem da escala; os demais tamanhos vêm depois, em ordem natural. */
const sizeOrder = saleSizeOrder;

/** Opções distintas (valor e rótulo) de tipo ou tamanho presentes nas vendas. */
export function soldItemOptions(
  lines: readonly SoldItemLine[],
  field: "type" | "size",
) {
  const options = new Map<string, string>();
  for (const line of lines)
    if (field === "type") options.set(line.typeKey, line.typeName);
    else options.set(line.sizeKey, line.sizeLabel);
  return [...options].sort(([leftKey, left], [rightKey, right]) =>
    field === "size"
      ? sizeOrder(leftKey) - sizeOrder(rightKey) ||
        left.localeCompare(right, "pt-BR", { numeric: true })
      : left.localeCompare(right, "pt-BR"),
  );
}

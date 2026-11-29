import { LIST_MAX_PAGE_SIZE, type Receivable } from "@crm/contracts";
import { api } from "../../api";
import type { ReceivablePageParams } from "../../shared/api/receivable-page";

/**
 * Todas as parcelas com os filtros (ex.: de um cliente ou de um plano), em ordem de
 * vencimento: pede as páginas de `GET /finance/receivables/page` (100 por vez) até chegar ao
 * total, em vez de baixar o Financeiro inteiro e filtrar no navegador (PG10).
 */
export async function loadReceivables(
  filter: ReceivablePageParams,
  options?: RequestInit,
) {
  const items: Receivable[] = [];
  for (;;) {
    const page = await api.receivablePage(
      filter,
      { offset: items.length, limit: LIST_MAX_PAGE_SIZE },
      options,
    );
    items.push(...page.items);
    if (!page.items.length || items.length >= page.total) return items;
  }
}

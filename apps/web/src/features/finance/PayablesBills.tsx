import type {
  FinancialEntryFilter,
  FinancialWorkspace,
  Payable,
  PayableListSummary,
} from "@crm/contracts";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../../api";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { usePagedList } from "../../shared/hooks/usePagedList";
import type { PayablePageParams } from "../../shared/api/payable-page";
import { FinanceEntryFilters } from "./FinanceEntryFilters";
import { PayablesList } from "./PayablesList";
import { PayablesSummary } from "./PayablesSummary";
import { hasEntryFilter } from "./model";

/**
 * Visão "Contas" das contas a pagar (PG4): resumo do topo, busca, filtros e a lista, tudo do
 * servidor (`/finance/payables/page` e `/finance/payables/summary`). `version` refaz as
 * consultas depois de uma ação (pagar, estornar, informar valor, nova despesa).
 */
export function PayablesBills({
  workspace,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  version,
  canManage,
  onCreate,
  onSettle,
  onReverse,
  onProofs,
  onSetAmount,
  proofIds,
}: {
  workspace: FinancialWorkspace;
  search: string;
  onSearchChange: (value: string) => void;
  filters: FinancialEntryFilter;
  onFiltersChange: (filter: FinancialEntryFilter) => void;
  version: unknown;
  canManage: boolean;
  onCreate: () => void;
  onSettle: (item: Payable) => void;
  onReverse: (item: Payable) => void;
  onProofs: (item: Payable) => void;
  onSetAmount: (item: Payable) => void;
  proofIds?: ReadonlySet<string> | undefined;
}) {
  const [showAllPaid, setShowAllPaid] = useState(false);
  const filtered = search.trim() !== "" || hasEntryFilter(filters);
  // Filtro ou busca ativos mostram as pagas de qualquer mês (como antes, no navegador).
  const params: PayablePageParams = {
    entrySearch: filters.search,
    dateField: filters.dateField,
    from: filters.from,
    to: filters.to,
    status: filters.status,
    categoryId: filters.categoryId,
    costCenterId: filters.costCenterId,
    supplierId: filters.supplierId,
    paymentMethod: filters.paymentMethod,
    allPaid: filtered || showAllPaid,
  };
  const list = usePagedList<Payable, PayablePageParams>({
    fetchPage: ({ filter, search: term, offset, limit }) =>
      api.payablePage({ ...filter, search: term }, { offset, limit }),
    filter: params,
    search,
    version,
  });
  const [summary, setSummary] = useState<PayableListSummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  // Mesmos filtros da página, com a busca já aplicada (depois da digitação).
  const summaryQuery = JSON.stringify({
    ...params,
    search: list.search.trim(),
  });
  // `version` costuma chegar como array novo a cada render do pai: compara pelo conteúdo.
  const versionKey = JSON.stringify(version);
  useEffect(() => {
    let active = true;
    api
      .payableSummary(JSON.parse(summaryQuery) as PayablePageParams)
      .then((result) => {
        if (!active) return;
        setSummary(result);
        setSummaryError("");
      })
      .catch((cause: Error) => {
        if (active) setSummaryError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [summaryQuery, versionKey]);
  const error = list.error || summaryError;
  return (
    <>
      {error && <ErrorBanner error={error} />}
      {summary && summary.total > 0 && (
        <>
          <PayablesSummary summary={summary.summary} />
          <div className="payables-toolbar">
            <div className="search-box">
              <Search size={18} />
              <input
                type="search"
                aria-label="Buscar conta a pagar"
                placeholder="Buscar por descrição ou fornecedor"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
              />
            </div>
            <FinanceEntryFilters
              workspace={workspace}
              value={filters}
              onChange={onFiltersChange}
              payables
            />
          </div>
        </>
      )}
      {!error && (
        <PayablesList
          items={list.items}
          summary={summary}
          loading={list.loading}
          total={list.total}
          page={list.page}
          pageSize={list.pageSize}
          onPageChange={list.setPage}
          filtered={filtered}
          onShowAllPaid={() => setShowAllPaid(true)}
          canManage={canManage}
          onCreate={onCreate}
          onReverse={onReverse}
          onProofs={onProofs}
          proofIds={proofIds}
          onSetAmount={onSetAmount}
          onSettle={onSettle}
        />
      )}
    </>
  );
}

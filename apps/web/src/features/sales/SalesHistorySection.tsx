import type { PatientTab, SalesHistorySummary } from "@crm/contracts";
import { Eye, ReceiptText, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { allBranches, api } from "../../api";
import { EmptyState } from "../../shared/components/EmptyState";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { ListPagination } from "../../shared/components/ListPagination";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { MoneyInput } from "../../shared/components/MoneyInput";
import { usePagedList } from "../../shared/hooks/usePagedList";
import { currency, shortDate } from "../../shared/lib/formatting";
import { SaleDetailsModal } from "./SaleDetailsModal";
import {
  emptySalesHistoryFilters,
  hasSalesHistoryFilters,
  monthPeriod,
  productsTotalInCents,
  saleItemsLabel,
  saleStatusFilterLabels,
  saleStatusLabel,
  salesHistoryParams,
  type SaleStatusFilter,
  type SalesHistoryFilters,
  type SalesPeriod,
} from "./model";

const statusClass = (tab: PatientTab) =>
  tab.status === "cancelled"
    ? "cancelled"
    : tab.paymentStatus === "paid"
      ? "completed"
      : "scheduled";

type SalesHistoryCriteria = {
  period: SalesPeriod;
  filters: SalesHistoryFilters;
};

/**
 * Sub-aba "Vendas realizadas": vendas de produtos do período, com filtros por cliente,
 * vendedor, produto (e tamanho do produto escolhido), situação e faixa de valor. Período,
 * busca, filtros, página, contagens e total vêm do servidor (`GET /sales/history/*`).
 */
export function SalesHistorySection({
  onChanged,
  version,
}: {
  /** Venda cancelada: a página recarrega o estoque. */
  onChanged: () => Promise<void>;
  /** Muda quando vendas ou estoque mudam (`useDataVersion`): refaz a consulta. */
  version?: unknown;
}) {
  const [period, setPeriod] = useState<SalesPeriod>(() => monthPeriod());
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<SalesHistoryFilters>(
    emptySalesHistoryFilters,
  );
  const [selected, setSelected] = useState<PatientTab | null>(null);
  const [reloads, setReloads] = useState(0);
  const list = usePagedList<PatientTab, SalesHistoryCriteria>({
    fetchPage: ({ filter, search: term, offset, limit }) =>
      api.salesHistoryPage(
        salesHistoryParams(filter.period, term, filter.filters),
        { offset, limit },
        allBranches,
      ),
    filter: { period, filters },
    search,
    version,
  });
  // Mesmos filtros da página, com a busca já aplicada (depois da digitação).
  const summaryQuery = JSON.stringify(
    salesHistoryParams(period, list.search.trim(), filters),
  );
  const versionKey = JSON.stringify([version ?? null, reloads]);
  const [summary, setSummary] = useState<SalesHistorySummary | null>(null);
  const [summaryError, setSummaryError] = useState("");
  useEffect(() => {
    let active = true;
    api
      .salesHistorySummary(
        JSON.parse(summaryQuery) as Parameters<
          typeof api.salesHistorySummary
        >[0],
        allBranches,
      )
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
  const options = summary ?? { sellers: [], products: [], sizes: [] };
  const hasSizes = options.sizes.some((option) => option.value !== "none");
  const filtered = hasSalesHistoryFilters(filters);
  const rangeInvalid =
    filters.minInCents !== null &&
    filters.maxInCents !== null &&
    filters.minInCents > filters.maxInCents;
  const update = (patch: Partial<SalesHistoryFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));
  const error = list.error || summaryError;
  async function changed(sale: PatientTab) {
    // A venda aberta mostra o cancelamento na hora; lista e resumo recarregam do servidor.
    setSelected((current) => (current ? { ...current, ...sale } : current));
    list.reload();
    setReloads((value) => value + 1);
    await onChanged();
  }
  return (
    <section className="panel" aria-label="Vendas realizadas">
      <div className="panel-head">
        <div>
          <h2>Vendas realizadas</h2>
          {summary && (
            <p className="panel-context">
              {summary.count === 1 ? "1 venda" : `${summary.count} vendas`}
              {filtered ? ` de ${summary.periodCount}` : ""} no período
            </p>
          )}
        </div>
        {summary && summary.count > 0 && (
          <p className="sales-history-total">
            <span>Total no período</span>
            <strong>{currency.format(summary.totalInCents / 100)}</strong>
          </p>
        )}
      </div>
      <div className="list-toolbar sales-toolbar">
        <label className="sales-date-field">
          De
          <input
            type="date"
            value={period.from}
            onChange={(event) =>
              setPeriod({ ...period, from: event.target.value })
            }
          />
        </label>
        <label className="sales-date-field">
          Até
          <input
            type="date"
            value={period.to}
            onChange={(event) =>
              setPeriod({ ...period, to: event.target.value })
            }
          />
        </label>
        <label className="sales-search-field">
          Cliente
          <span className="sales-search-input">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              placeholder="Buscar pelo nome"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </span>
        </label>
      </div>
      <fieldset className="sales-filters">
        <legend className="sr-only">Filtros das vendas</legend>
        <label>
          Vendedor
          <select
            value={filters.seller}
            onChange={(event) => update({ seller: event.target.value })}
          >
            <option value="">Todos</option>
            {options.sellers.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Produto
          <select
            value={filters.product}
            onChange={(event) =>
              update({ product: event.target.value, size: "" })
            }
          >
            <option value="">Todos</option>
            {options.products.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {filters.product && hasSizes && (
          <label>
            Tamanho
            <select
              value={filters.size}
              onChange={(event) => update({ size: event.target.value })}
            >
              <option value="">Todos</option>
              {options.sizes.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Situação
          <select
            value={filters.status}
            onChange={(event) =>
              update({ status: event.target.value as SaleStatusFilter })
            }
          >
            <option value="">Todas</option>
            {Object.entries(saleStatusFilterLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Valor mínimo (R$)
          <MoneyInput
            valueInCents={filters.minInCents}
            onChange={(minInCents) => update({ minInCents })}
            aria-invalid={rangeInvalid || undefined}
          />
        </label>
        <label>
          Valor máximo (R$)
          <MoneyInput
            valueInCents={filters.maxInCents}
            onChange={(maxInCents) => update({ maxInCents })}
            aria-invalid={rangeInvalid || undefined}
          />
        </label>
        {filtered && (
          <button
            type="button"
            className="secondary-button sales-filters-clear"
            onClick={() => setFilters(emptySalesHistoryFilters)}
          >
            <X size={15} aria-hidden="true" />
            Limpar filtros
          </button>
        )}
      </fieldset>
      {rangeInvalid && (
        <p className="form-error sales-filters-error" role="alert">
          O valor mínimo é maior que o máximo.
        </p>
      )}
      {error && (
        <div className="sales-ranking-body">
          <ErrorBanner error={error} />
        </div>
      )}
      {list.loading && !list.items.length ? (
        <div className="sales-ranking-body">
          <LoadingBlock />
        </div>
      ) : error ? null : list.empty ? (
        filtered ? (
          <EmptyState
            icon={ReceiptText}
            title="Nenhuma venda com esses filtros"
            copy="Ajuste ou limpe os filtros para ver as vendas do período."
          />
        ) : (
          <EmptyState
            icon={ReceiptText}
            title="Nenhuma venda no período"
            copy="As vendas de produtos registradas aparecem aqui."
          />
        )
      ) : (
        <div className="table-scroll">
          {/* RE5: no celular cada venda vira um cartão (rótulo + valor), sem rolagem lateral. */}
          <table className="dre-table sales-history-table">
            <caption className="sr-only">Vendas de produtos no período</caption>
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Cliente</th>
                <th scope="col">Vendedor</th>
                <th scope="col">Produtos</th>
                <th scope="col">Situação</th>
                <th scope="col" className="numeric-value">
                  Total
                </th>
                <th scope="col" className="table-actions-head">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((tab) => (
                <tr key={tab.id}>
                  <td className="sales-date-cell" data-label="Data">
                    {shortDate.format(new Date(tab.closedAt ?? tab.openedAt))}
                  </td>
                  <th scope="row">{tab.patientName}</th>
                  <td data-label="Vendedor">{tab.soldByName ?? "—"}</td>
                  <td className="sales-items-cell" data-label="Produtos">
                    {saleItemsLabel(tab)}
                  </td>
                  <td data-label="Situação">
                    <span className={`status-pill ${statusClass(tab)}`}>
                      {saleStatusLabel(tab)}
                    </span>
                  </td>
                  <td className="numeric-value" data-label="Total">
                    {currency.format(productsTotalInCents(tab) / 100)}
                  </td>
                  <td className="table-actions-cell">
                    <button
                      type="button"
                      className="secondary-button button-sm"
                      aria-label={`Ver venda de ${tab.patientName}`}
                      onClick={() => setSelected(tab)}
                    >
                      <Eye size={15} aria-hidden="true" />
                      Ver
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ListPagination
        page={list.page}
        pageSize={list.pageSize}
        total={list.total}
        onPageChange={list.setPage}
        label="Paginação das vendas"
        itemLabel={["venda", "vendas"]}
      />
      {selected && (
        <SaleDetailsModal
          sale={selected}
          onClose={() => setSelected(null)}
          onChanged={changed}
        />
      )}
    </section>
  );
}

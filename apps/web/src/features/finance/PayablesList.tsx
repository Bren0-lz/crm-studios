import {
  type Payable,
  type PayableListSummary,
  paymentMethodWithInstallments,
  paymentPartsLabel,
  saoPauloToday,
} from "@crm/contracts";
import { Plus } from "lucide-react";
import { useAuthorization } from "../../authorization-context";
import { EmptyState } from "../../shared/components/EmptyState";
import { ListPagination } from "../../shared/components/ListPagination";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { currency, shortDate } from "../../shared/lib/formatting";
import {
  formatCompetence,
  payableGroups,
  receivableSituation,
  signedCurrency,
} from "./model";

/**
 * Contas a pagar por grupo (PG4): a página, o total e os totais de cada grupo vêm do servidor
 * (`/finance/payables/page` e `/summary`); a tela agrupa só as contas da página.
 */
export function PayablesList({
  items,
  summary,
  loading,
  total,
  page,
  pageSize,
  onPageChange,
  canManage,
  onCreate,
  onSettle,
  onReverse,
  onProofs,
  onSetAmount,
  filtered = false,
  onShowAllPaid,
  proofIds,
}: {
  /** Contas da página atual, já filtradas e ordenadas por grupo no servidor. */
  items: Payable[];
  /** Totais dos grupos e pagas escondidas com os mesmos filtros (`null` enquanto carrega). */
  summary: PayableListSummary | null;
  loading: boolean;
  /** Total de contas com os filtros (paginação). */
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number, pageSize?: number) => void;
  canManage: boolean;
  onCreate: () => void;
  onSettle: (item: Payable) => void;
  onReverse: (item: Payable) => void;
  onProofs: (item: Payable) => void;
  /** Despesa fixa variável: informar o valor do mês antes de pagar. */
  onSetAmount: (item: Payable) => void;
  /** Filtro ou busca ativos: mostra todas as pagas que batem, de qualquer mês. */
  filtered?: boolean;
  /** "Ver pagas de meses anteriores": a lista passa a trazer todas as pagas. */
  onShowAllPaid: () => void;
  /** Despesas com comprovante: os da baixa estornada seguem acessíveis. */
  proofIds?: ReadonlySet<string> | undefined;
}) {
  const { can } = useAuthorization();
  if (!summary || (loading && items.length === 0 && total === 0))
    return <LoadingBlock />;
  if (total === 0 && filtered) {
    return (
      <EmptyState
        title="Nenhuma conta encontrada"
        copy="Nenhuma conta a pagar bate com a busca ou os filtros aplicados."
      />
    );
  }
  if (summary.total === 0) {
    return (
      <div className="finance-filter-empty">
        <EmptyState
          title="Nenhuma conta a pagar"
          copy="Lance a primeira despesa em “Nova despesa”: pontual ou fixa (todo mês)."
        />
        {canManage &&
          (can("finance.payables_create") ||
            can("finance.recurring_create")) && (
            <button
              type="button"
              className="secondary-button"
              onClick={onCreate}
            >
              <Plus size={18} /> Nova despesa
            </button>
          )}
      </div>
    );
  }
  const today = saoPauloToday();
  // A página já vem sem as pagas escondidas e na ordem dos grupos; os totais são do servidor.
  const { groups } = payableGroups(items, today, true);
  const hiddenPaid = summary.hiddenPaid;
  return (
    <div className="payables-groups">
      {total === 0 && (
        <EmptyState
          title="Tudo em dia"
          copy="Nenhuma conta em aberto e nada pago neste mês."
        />
      )}
      {groups.map((group) => (
        <section
          key={group.key}
          className={`payables-group ${group.key}`}
          aria-labelledby={`payables-group-${group.key}`}
        >
          <header className="payables-group-head">
            <h3 id={`payables-group-${group.key}`}>
              {group.label}
              <span className="tab-count">
                {summary.groups[group.key].count}
              </span>
            </h3>
            <span className="payables-group-total">
              {currency.format(summary.groups[group.key].totalInCents / 100)}
            </span>
          </header>
          <PayablesTable
            payables={group.items}
            today={today}
            canManage={canManage}
            onSettle={onSettle}
            onReverse={onReverse}
            onProofs={onProofs}
            onSetAmount={onSetAmount}
            proofIds={proofIds}
          />
        </section>
      ))}
      <ListPagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        label="Paginação das contas a pagar"
        itemLabel={["conta", "contas"]}
      />
      {hiddenPaid > 0 && (
        <div className="payables-more">
          <button
            type="button"
            className="secondary-button button-sm"
            onClick={onShowAllPaid}
          >
            Ver pagas de meses anteriores ({hiddenPaid})
          </button>
        </div>
      )}
    </div>
  );
}

function PayablesTable({
  payables,
  today,
  canManage,
  onSettle,
  onReverse,
  onProofs,
  onSetAmount,
  proofIds,
}: {
  payables: Payable[];
  today: string;
  canManage: boolean;
  onSettle: (item: Payable) => void;
  onReverse: (item: Payable) => void;
  onProofs: (item: Payable) => void;
  onSetAmount: (item: Payable) => void;
  proofIds?: ReadonlySet<string> | undefined;
}) {
  const { can } = useAuthorization();
  return (
    <div className="finance-table finance-list payables-table">
      <div className="finance-row finance-head" aria-hidden="true">
        <span>Descrição e fornecedor</span>
        <span>Vencimento</span>
        <span>Situação</span>
        <span className="finance-amount">Valor</span>
        <span className="finance-actions">Ações</span>
      </div>
      {payables.map((item) => {
        const situation = receivableSituation(item, today);
        const advance = item.payrollAdvance;
        const detail = [
          item.supplier || item.categoryName,
          item.costCenterName,
          advance &&
            `Vale descontado na folha de ${formatCompetence(advance.competence)}`,
          item.amountPending &&
            (item.amountInCents > 0
              ? "Valor estimado: informe o valor do mês"
              : "Sem estimativa: informe o valor do mês"),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <div className="finance-row" key={item.id}>
            <div className="finance-item">
              <strong title={item.description}>{item.description}</strong>
              <span title={detail}>{detail}</span>
              {item.status === "paid" && item.paymentMethod && (
                <span className="finance-installment">
                  Pago:{" "}
                  {item.paymentParts
                    ? paymentPartsLabel(item.paymentParts, (cents) =>
                        currency.format(cents / 100),
                      )
                    : paymentMethodWithInstallments(item.paymentMethod)}
                </span>
              )}
            </div>
            <span className="finance-due">
              <span className="finance-label">Vencimento </span>
              {shortDate.format(new Date(`${item.dueDate}T12:00:00`))}
            </span>
            <span>
              <span className={`status-pill ${situation.pill}`}>
                {situation.label}
              </span>
            </span>
            <strong className="finance-amount cash-out">
              {item.amountPending && item.amountInCents === 0
                ? "A informar"
                : signedCurrency(-item.amountInCents)}
            </strong>
            <div className="finance-actions">
              {(item.status === "paid" || proofIds?.has(item.id)) && (
                <button
                  className="secondary-button button-sm"
                  aria-label={`Comprovantes de ${item.description}`}
                  onClick={() => onProofs(item)}
                >
                  Comprovantes
                </button>
              )}
              {canManage &&
                item.status === "open" &&
                item.amountPending &&
                can("finance.recurring_update") && (
                  <button
                    className="primary-button button-sm"
                    aria-label={`Informar valor de ${item.description}`}
                    onClick={() => onSetAmount(item)}
                  >
                    Informar valor
                  </button>
                )}
              {canManage &&
                item.status === "open" &&
                !item.amountPending &&
                can("finance.payables_pay") && (
                  <button
                    className="primary-button button-sm"
                    aria-label={`Pagar ${item.description}`}
                    onClick={() => onSettle(item)}
                  >
                    Pagar
                  </button>
                )}
              {/* O vale só é desfeito pela Folha (remover o vale estorna e cancela). */}
              {canManage &&
                item.status === "paid" &&
                !advance &&
                can("finance.payables_reverse") && (
                  <button
                    className="danger-button button-sm"
                    aria-label={`Estornar ${item.description}`}
                    onClick={() => onReverse(item)}
                  >
                    Estornar
                  </button>
                )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

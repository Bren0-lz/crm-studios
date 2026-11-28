import { CommissionReconciliationModal } from "./CommissionReconciliationModal";
import {
  matchesFinancialEntry,
  saoPauloToday,
  type SettlementAdjustments,
  type FinancialEntryFilter,
} from "@crm/contracts";
import { FinanceEntryFilters } from "./FinanceEntryFilters";
import { usePatientContext } from "../../shared/hooks/usePatientContext";
import { PatientContextNotice } from "../../shared/components/PatientContextNotice";
import { ExternalOperationsPanel } from "./ExternalOperationsPanel";
import { FinanceClassificationPanel } from "./FinanceClassificationPanel";
import type {
  FinancialWorkspace,
  Payable,
  ReceivableCounts,
  PaymentTiming,
  PaymentMethod,
  PaymentPart,
  PaymentReceipt,
  Professional,
  ReceiptSignatureShare,
  Receivable,
} from "@crm/contracts";
import { Building2, Plus, Search, Tags } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { api } from "../../api";
import { useAuthorization } from "../../authorization-context";
import { ErrorBanner } from "../../shared/components/ErrorBanner";
import { LoadingBlock } from "../../shared/components/LoadingBlock";
import { PageHeader } from "../../shared/components/PageHeader";
import { ReadOnlyNotice } from "../../shared/components/ReadOnlyNotice";
import { currency, localIsoDate } from "../../shared/lib/formatting";
import {
  type CommissionRuleDraft,
  CommissionRuleModal,
} from "./CommissionRuleModal";
import { CommissionsList } from "./CommissionsList";
import { DailyCashSection } from "./DailyCashSection";
import { PayrollSection } from "./PayrollSection";
import { FinanceForecastSection } from "./FinanceForecastSection";
import { FinanceRegistryModal } from "./FinanceRegistryModal";
import { PayableAmountModal } from "./PayableAmountModal";
import { NewExpenseModal } from "./NewExpenseModal";
import type { ExpenseKind } from "./expense-kind";
import { PayablesList } from "./PayablesList";
import { PayablesSummary } from "./PayablesSummary";
import {
  hasEntryFilter,
  isReceiptSignatureShare,
  matchesPayableSearch,
} from "./model";
import { ReceiptModal } from "./ReceiptModal";
import { ReceiptSignatureWhatsapp } from "./ReceiptSignatureWhatsapp";
import { ReceivableAdjustModal } from "./ReceivableAdjustModal";
import { ReceivableContactModal } from "./ReceivableContactModal";
import { ReceivablesList } from "./ReceivablesList";
import {
  ReversePaymentModal,
  type ReversePaymentTarget,
} from "./ReversePaymentModal";
import { RecurringPayablesSection } from "./RecurringPayablesSection";
import { RenegotiateModal } from "./RenegotiateModal";
import { SettleModal } from "./SettleModal";
import { PaymentProofsModal } from "./PaymentProofs";
import { proofFailureMessage, uploadPaymentProofs } from "./payment-proofs";
import { useToast } from "../../shared/feedback/toast-context";
import { useDataVersion } from "../../shared/hooks/useDataVersion";
import { usePagedList } from "../../shared/hooks/usePagedList";
import type { ReceivablePageParams } from "../../shared/api/receivable-page";
import {
  receivableSettledMessage,
  receivableSettleTarget,
} from "./settle-target";
import type { ReceivableFilter, SettleTarget } from "./types";

export function FinancePage() {
  const { can, canEdit } = useAuthorization();
  const contextPatientId = usePatientContext();
  const [entryFilters, setEntryFilters] = useState<FinancialEntryFilter>({
    dateField: "dueDate",
  });
  const [expenseFilters, setExpenseFilters] = useState<FinancialEntryFilter>({
    dateField: "dueDate",
  });
  const [timezone, setTimezone] = useState("America/Sao_Paulo");
  useEffect(() => {
    let active = true;
    api
      .clinicBranding()
      .then((branding) => {
        if (active && branding.timezone) setTimezone(branding.timezone);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const [data, setData] = useState<FinancialWorkspace | null>(null);
  // O sino abre direto as contas a pagar (`?aba=contas-a-pagar`).
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<
    | "receivables"
    | "payables"
    | "commissions"
    | "payroll"
    | "dailyCash"
    | "forecast"
    | "entries"
    | "externalOperations"
  >(() =>
    searchParams.get("aba") === "contas-a-pagar" ? "payables" : "receivables",
  );
  // Já na página, cada clique no sino é uma navegação nova: volta à aba pedida.
  const location = useLocation();
  const [seenLocation, setSeenLocation] = useState(location.key);
  // `&visao=fixas` abre direto as despesas fixas (aviso de vencimento no sino).
  const requestedPayablesView = () =>
    searchParams.get("visao") === "fixas" ? "recurring" : "bills";
  const [payablesView, setPayablesView] = useState<"bills" | "recurring">(
    requestedPayablesView,
  );
  const [payableSearch, setPayableSearch] = useState("");
  // `?recibo=nao-assinado` (aviso de recibos no sino, RC5) liga o recorte "Recibo não assinado".
  const unsignedRequested = () => searchParams.get("recibo") === "nao-assinado";
  const [unsignedReceiptsOnly, setUnsignedReceiptsOnly] =
    useState(unsignedRequested);
  // `?parcelas=vencidas` (aviso de parcelas vencidas no sino) abre direto o filtro "Vencidas".
  const overdueRequested = () =>
    searchParams.get("parcelas") === "vencidas" ||
    searchParams.get("situacao") === "vencidas";
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  // Parcelas marcadas para renegociar (objetos: a seleção pode juntar páginas diferentes).
  const [selectedReceivables, setSelectedReceivables] = useState<Receivable[]>(
    [],
  );
  const [receivableFilter, setReceivableFilter] = useState<ReceivableFilter>(
    () => (overdueRequested() ? "overdue" : "all"),
  );
  if (location.key !== seenLocation) {
    setSeenLocation(location.key);
    if (searchParams.get("aba") === "contas-a-pagar") {
      setTab("payables");
      setPayablesView(requestedPayablesView());
    }
    if (overdueRequested()) {
      setTab("receivables");
      setReceivableFilter("overdue");
      setUnsignedReceiptsOnly(false);
      setSelectedReceivables([]);
    }
    if (unsignedRequested()) {
      setTab("receivables");
      setUnsignedReceiptsOnly(true);
      setReceivableFilter("all");
      setSelectedReceivables([]);
    }
  }
  const [receivableSearch, setReceivableSearch] = useState("");
  const [settling, setSettling] = useState<SettleTarget | null>(null);
  const [viewingProofs, setViewingProofs] = useState<{
    entity: "receivable" | "payable";
    id: string;
    subtitle: string;
    settled: boolean;
  } | null>(null);
  const [payableModal, setPayableModal] = useState(false);
  // Despesa fixa criada pelo "Nova despesa": a lista de despesas fixas recarrega.
  const [recurringVersion, setRecurringVersion] = useState(0);
  const [informingPayable, setInformingPayable] = useState<Payable | null>(
    null,
  );
  const [adjusting, setAdjusting] = useState<Receivable | null>(null);
  const [contacting, setContacting] = useState<{
    receivable: Receivable;
    overdue: boolean;
  } | null>(null);
  const [registry, setRegistry] = useState<"category" | "costCenter" | null>(
    null,
  );
  const [renegotiating, setRenegotiating] = useState(false);
  const [reconcilingCommission, setReconcilingCommission] = useState<
    string | null
  >(null);
  const [commissionRuleOpen, setCommissionRuleOpen] = useState(false);
  const [receipt, setReceipt] = useState<{
    receivableId: string;
    receipt: PaymentReceipt;
    share: ReceiptSignatureShare | null;
  } | null>(null);
  // Recibo da baixa recém-feita, pronto para o "Enviar recibo pelo WhatsApp" (RC3).
  const [receiptToSend, setReceiptToSend] =
    useState<ReceiptSignatureShare | null>(null);
  // Parcela dona da faixa (já exibida ou ainda carregando): o estorno dela a tira (RE4).
  const receiptToSendId = useRef<string | null>(null);
  function clearReceiptToSend() {
    receiptToSendId.current = null;
    setReceiptToSend(null);
  }
  const [error, setError] = useState("");
  const canManage = canEdit("finance");
  const canSendReceipt = canManage && can("finance.receive");
  /** Recibo para assinatura da parcela; sem recibo (ou sem permissão) = `null`. */
  async function loadReceiptShare(receivableId: string) {
    if (!canSendReceipt) return null;
    try {
      const share: unknown = await api.receiptSignatureShare(receivableId);
      return isReceiptSignatureShare(share) ? share : null;
    } catch {
      return null;
    }
  }
  // Tipos do "Nova despesa" que o perfil pode cadastrar (pontual e/ou fixa).
  const expenseKinds: ExpenseKind[] = canManage
    ? [
        ...(can("finance.payables_create") ? (["single"] as const) : []),
        ...(can("finance.recurring_create") ? (["recurring"] as const) : []),
      ]
    : [];
  // Recarrega a página e as contagens das contas a receber junto com o workspace.
  const [receivablesVersion, setReceivablesVersion] = useState(0);
  async function reload() {
    setReceivablesVersion((value) => value + 1);
    setData(await api.financialWorkspace());
  }
  useEffect(() => {
    let active = true;
    api
      .professionals()
      .then((professionalData) => active && setProfessionals(professionalData))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, []);
  // Lista e contadores das abas vêm da mesma consulta, refeita em silêncio quando uma
  // mutação muda o financeiro (QC6).
  const financeVersion = useDataVersion("finance");
  useEffect(() => {
    let active = true;
    api
      .financialWorkspace()
      .then((workspace) => active && setData(workspace))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
  }, [financeVersion]);
  // Contas a receber paginadas no servidor (PG3): filtros do modal, situação, recorte de
  // recibo e cliente do contexto vão na consulta; a busca vai com o atraso de digitação.
  const receivableFilterParams: ReceivablePageParams = {
    dateField: entryFilters.dateField,
    from: entryFilters.from,
    to: entryFilters.to,
    source: entryFilters.source,
    planName: entryFilters.planName,
    serviceId: entryFilters.serviceId,
    costCenterId: entryFilters.costCenterId,
    paymentMethod: entryFilters.paymentMethod,
    installments: entryFilters.installments,
    unsignedOnly: unsignedReceiptsOnly,
    patientId: contextPatientId || undefined,
  };
  const receivableList = usePagedList<Receivable, ReceivablePageParams>({
    fetchPage: ({ filter, search, offset, limit }) =>
      api.receivablePage({ ...filter, search }, { offset, limit }),
    filter: { ...receivableFilterParams, situation: receivableFilter },
    search: receivableSearch,
    version: [financeVersion, receivablesVersion],
  });
  // Contagens dos chips (a situação não muda as contagens), também do servidor.
  const [receivableCounts, setReceivableCounts] =
    useState<ReceivableCounts | null>(null);
  const [receivableCountsError, setReceivableCountsError] = useState("");
  const countsQuery = JSON.stringify({
    ...receivableFilterParams,
    search: receivableList.search.trim(),
  });
  useEffect(() => {
    let active = true;
    api
      .receivableCounts(JSON.parse(countsQuery) as ReceivablePageParams)
      .then((counts) => {
        if (!active) return;
        setReceivableCounts(counts);
        setReceivableCountsError("");
      })
      .catch((cause: Error) => {
        if (active) setReceivableCountsError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [countsQuery, financeVersion, receivablesVersion]);
  const receivablesError = receivableList.error || receivableCountsError;
  const toast = useToast();
  // Estorno só depois da confirmação (valor, forma e "não pode ser desfeita").
  const [reversing, setReversing] = useState<ReversePaymentTarget | null>(null);
  function askReverse(
    kind: ReversePaymentTarget["kind"],
    item: Receivable | Payable | undefined,
  ) {
    if (!item) return;
    const id = item.id;
    setReversing({
      kind,
      id,
      description: item.description,
      amountInCents: item.amountInCents,
      paymentMethod: item.paymentMethod,
      paymentInstallments:
        "paymentInstallments" in item ? item.paymentInstallments : undefined,
      paymentParts: item.paymentParts,
    });
  }
  async function reverse(target: ReversePaymentTarget, reason: string) {
    setError("");
    if (target.kind === "receivable") {
      await api.reverseReceivable(target.id, reason);
      toast.success("Pagamento estornado.");
      if (receiptToSendId.current === target.id) clearReceiptToSend();
      // A parcela mudou de situação: a seleção antiga não vale mais para renegociar.
      setSelectedReceivables([]);
    } else {
      await api.reversePayable(target.id, reason);
      toast.success("Pagamento da conta estornado.");
    }
    setReversing(null);
    await reload();
  }
  async function settle(
    target: SettleTarget,
    method: PaymentMethod,
    timing?: PaymentTiming,
    adjustments?: SettlementAdjustments,
    proofs: File[] = [],
    payments?: PaymentPart[],
  ) {
    if (target.kind === "receivable")
      await api.settleReceivable(target.id, method, timing, adjustments);
    else await api.settlePayable(target.id, method, timing, payments);
    // A baixa já está registrada: falha de envio só avisa (dá para anexar depois).
    const failedProofs = proofs.length
      ? await uploadPaymentProofs(target.kind, target.id, proofs)
      : [];
    toast.success(
      target.kind === "receivable"
        ? receivableSettledMessage(target.amountInCents, adjustments)
        : "Conta paga.",
    );
    if (failedProofs.length) toast.error(proofFailureMessage(failedProofs));
    // A baixa foi feita: fecha o modal e, se o recarregamento falhar, avisa na página.
    setSettling(null);
    clearReceiptToSend();
    if (target.kind === "receivable") {
      receiptToSendId.current = target.id;
      // Só mostra se a parcela ainda é a dona da faixa (sem estorno nem outra baixa no meio).
      void loadReceiptShare(target.id).then((share) => {
        if (receiptToSendId.current === target.id) setReceiptToSend(share);
      });
    }
    if (target.kind === "receivable") setSelectedReceivables([]);
    setError("");
    try {
      await reload();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  function changeReceivableFilter(filter: ReceivableFilter) {
    setReceivableFilter(filter);
    setSelectedReceivables([]);
  }
  function changeReceivableSearch(value: string) {
    setReceivableSearch(value);
    setSelectedReceivables([]);
  }
  // Ações em modal: o erro da API fica no modal; feito o pedido, o modal fecha e, se o
  // recarregamento falhar, o aviso vai para a página (como na baixa).
  async function reloadAfterAction() {
    setError("");
    try {
      await reload();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function adjustReceivable(
    id: string,
    amountInCents: number,
    reason: string,
  ) {
    await api.adjustReceivable(id, amountInCents, reason);
    toast.success("Valor da parcela ajustado.");
    setAdjusting(null);
    setSelectedReceivables([]);
    await reloadAfterAction();
  }
  async function createRegistry(kind: "category" | "costCenter", name: string) {
    if (kind === "category")
      await api.createFinancialCategory({ name, kind: "expense" });
    else await api.createCostCenter({ name });
    toast.success(
      kind === "category"
        ? "Categoria cadastrada."
        : "Centro de custo cadastrado.",
    );
    setRegistry(null);
    await reloadAfterAction();
  }
  async function renegotiate(input: {
    totalAmountInCents: number;
    installments: number;
    firstDueDate: string;
    reason: string;
  }) {
    await api.renegotiateReceivables({
      receivableIds: selectedReceivables.map((item) => item.id),
      ...input,
    });
    toast.success("Parcelas renegociadas.");
    setRenegotiating(false);
    setSelectedReceivables([]);
    await reloadAfterAction();
  }
  async function generateCommissions() {
    setError("");
    try {
      await api.generateCommissions(localIsoDate().slice(0, 7));
      toast.success("Comissões do mês geradas.");
      await reload();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function createCommissionRule(input: CommissionRuleDraft) {
    if ("userId" in input) await api.setUserCommission(input.userId, input);
    else await api.createCommissionRule(input);
    toast.success("Regra de comissão salva.");
    setCommissionRuleOpen(false);
    await reloadAfterAction();
  }
  // Descontos dados na baixa das parcelas pagas neste mês (fuso da clínica).
  const thisMonth = saoPauloToday().slice(0, 7);
  const settlementDiscountThisMonth = (data?.summary.receivables ?? [])
    .filter(
      (item) =>
        item.status === "paid" &&
        item.paidAt &&
        saoPauloToday(new Date(item.paidAt)).startsWith(thisMonth),
    )
    .reduce((sum, item) => sum + (item.settlementDiscountInCents ?? 0), 0);
  return (
    <>
      <PatientContextNotice
        patientId={contextPatientId}
        patients={
          data?.summary.receivables.map((item) => ({
            id: item.patientId,
            fullName: item.patientName,
            tags: [],
          })) ?? []
        }
      />
      <PageHeader
        title="Financeiro"
        description="Controle entradas, despesas, pagamentos e fluxo de caixa."
        action={
          canManage && (
            <div className="page-actions">
              {can("finance.categories_create") && (
                <button
                  className="secondary-button"
                  onClick={() => setRegistry("category")}
                >
                  <Tags size={18} /> Nova categoria
                </button>
              )}
              {can("finance.cost_centers_create") && (
                <button
                  className="secondary-button"
                  onClick={() => setRegistry("costCenter")}
                >
                  <Building2 size={18} /> Novo centro de custo
                </button>
              )}
              {expenseKinds.length > 0 && (
                <button
                  className="primary-button"
                  onClick={() => setPayableModal(true)}
                >
                  <Plus size={18} /> Nova despesa
                </button>
              )}
            </div>
          )
        }
      />
      {!canManage && <ReadOnlyNotice module="finance" />}
      {error && <ErrorBanner error={error} />}
      {!error && tab === "receivables" && receivablesError && (
        <ErrorBanner error={receivablesError} />
      )}
      {receiptToSend && (
        <section
          className="success-banner receipt-send-notice"
          aria-label="Recibo da baixa"
        >
          <span>{`Recibo de ${currency.format(receiptToSend.amountInCents / 100)} pronto para o cliente assinar.`}</span>
          <div className="receipt-send-actions">
            <ReceiptSignatureWhatsapp
              share={receiptToSend}
              onSent={() => void reloadAfterAction()}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={clearReceiptToSend}
            >
              Dispensar
            </button>
          </div>
        </section>
      )}
      {!data ? (
        <LoadingBlock />
      ) : (
        <>
          <section className="metric-grid finance-metrics">
            <article className="metric-card accent">
              <span>Saldo do mês</span>
              <strong>
                {currency.format(data.cashBalanceThisMonthInCents / 100)}
              </strong>
              <small className="metric-note">
                Entradas e saídas disponíveis no caixa neste mês.
              </small>
            </article>
            <article className="metric-card">
              <span>Recebido no mês</span>
              <strong>
                {currency.format(data.summary.paidThisMonthInCents / 100)}
              </strong>
              <small className="metric-note">
                Parcelas de clientes com baixa neste mês, descontados os
                estornos.
                {settlementDiscountThisMonth > 0 &&
                  ` Descontos na baixa: ${currency.format(settlementDiscountThisMonth / 100)}.`}
              </small>
            </article>
            <article className="metric-card">
              <span>Despesas pagas</span>
              <strong>
                {currency.format(
                  (data.paidExpensesThisMonthInCents +
                    data.paidCommissionsThisMonthInCents) /
                    100,
                )}
              </strong>
              <small className="metric-note">
                Contas e comissões quitadas neste mês, descontados os estornos.
              </small>
            </article>
            <article className="metric-card">
              <span>Compromissos em aberto</span>
              <strong>{currency.format(data.payableOpenInCents / 100)}</strong>
              <small className="metric-note">
                Contas a pagar que ainda não foram quitadas.
              </small>
            </article>
          </section>
          <section className="finance-controls">
            <div className="activity-tabs finance-tabs">
              <button
                className={`tab-button ${tab === "receivables" ? "active" : ""}`}
                aria-label={`Contas a receber (${data.summary.receivables.length})`}
                onClick={() => setTab("receivables")}
              >
                Contas a receber
                <span className="tab-count">
                  {data.summary.receivables.length}
                </span>
              </button>
              <button
                className={`tab-button ${tab === "payables" ? "active" : ""}`}
                aria-label={`Contas a pagar (${data.payables.length})`}
                onClick={() => setTab("payables")}
              >
                Contas a pagar
                <span className="tab-count">{data.payables.length}</span>
              </button>
              <button
                className={`tab-button ${tab === "commissions" ? "active" : ""}`}
                aria-label={`Comissões (${data.commissions.length})`}
                onClick={() => setTab("commissions")}
              >
                Comissões
                <span className="tab-count">{data.commissions.length}</span>
              </button>
              {can("finance.payroll_view") && (
                <button
                  className={`tab-button ${tab === "payroll" ? "active" : ""}`}
                  onClick={() => setTab("payroll")}
                >
                  Folha
                </button>
              )}
              <button
                className={`tab-button ${tab === "dailyCash" ? "active" : ""}`}
                onClick={() => setTab("dailyCash")}
              >
                Caixa do dia
              </button>
              <button
                className={`tab-button ${tab === "forecast" ? "active" : ""}`}
                onClick={() => setTab("forecast")}
              >
                Previsão
              </button>
              <button
                className={`tab-button ${tab === "entries" ? "active" : ""}`}
                onClick={() => setTab("entries")}
              >
                Lançamentos
              </button>
              {can("finance.external_records_view") && (
                <button
                  className={`tab-button ${tab === "externalOperations" ? "active" : ""}`}
                  onClick={() => setTab("externalOperations")}
                >
                  Documentos fiscais
                </button>
              )}
            </div>
          </section>
          {tab === "payroll" ? (
            <PayrollSection />
          ) : tab === "dailyCash" ? (
            <DailyCashSection />
          ) : tab === "forecast" ? (
            <FinanceForecastSection />
          ) : tab === "entries" ? (
            <FinanceClassificationPanel workspace={data} onChanged={reload} />
          ) : tab === "externalOperations" ? (
            <ExternalOperationsPanel workspace={data} />
          ) : tab === "receivables" ? (
            <section className="panel finance-panel">
              <div className="panel-head">
                <div>
                  <h2>Parcelas</h2>
                </div>
              </div>
              <FinanceEntryFilters
                workspace={data}
                value={entryFilters}
                onChange={(filter) => {
                  setEntryFilters(filter);
                  setSelectedReceivables([]);
                }}
              />
              <ReceivablesList
                items={receivableList.items}
                counts={receivableCounts}
                loading={receivableList.loading}
                total={receivableList.total}
                page={receivableList.page}
                pageSize={receivableList.pageSize}
                onPageChange={receivableList.setPage}
                canManage={canManage}
                filter={receivableFilter}
                search={receivableSearch}
                selected={selectedReceivables}
                onFilterChange={changeReceivableFilter}
                unsignedOnly={unsignedReceiptsOnly}
                onUnsignedOnlyChange={setUnsignedReceiptsOnly}
                onSearchChange={changeReceivableSearch}
                onSelectedChange={setSelectedReceivables}
                onRenegotiate={() => setRenegotiating(true)}
                onSettle={(item) => setSettling(receivableSettleTarget(item))}
                onReverse={(item) => askReverse("receivable", item)}
                onAdjust={(item) => setAdjusting(item)}
                onContact={(item, overdue) =>
                  setContacting({ receivable: item, overdue })
                }
                proofIds={
                  new Set(data.paymentProofEntityIds?.receivables ?? [])
                }
                onProofs={(item) =>
                  setViewingProofs({
                    entity: "receivable",
                    id: item.id,
                    subtitle: `${item.patientName} · ${item.description}`,
                    settled: item.status === "paid",
                  })
                }
                onReceipt={({ id }) =>
                  void Promise.all([
                    api.paymentReceipt(id),
                    loadReceiptShare(id),
                  ])
                    .then(([receipt, share]) =>
                      setReceipt({ receivableId: id, receipt, share }),
                    )
                    .catch((cause: Error) => setError(cause.message))
                }
              />
            </section>
          ) : tab === "payables" ? (
            <section
              className={`panel finance-panel payables-panel ${payablesView === "recurring" ? "recurring-view" : ""}`}
            >
              <div className="panel-head">
                <div>
                  <h2>Contas a pagar</h2>
                  <p className="panel-context">
                    Despesas da clínica por situação e vencimento.
                  </p>
                </div>
                <div
                  className="segmented"
                  role="group"
                  aria-label="Visão das contas a pagar"
                >
                  <button
                    type="button"
                    className="segment-button"
                    aria-pressed={payablesView === "bills"}
                    onClick={() => setPayablesView("bills")}
                  >
                    Contas
                  </button>
                  <button
                    type="button"
                    className="segment-button"
                    aria-pressed={payablesView === "recurring"}
                    onClick={() => setPayablesView("recurring")}
                  >
                    Despesas fixas
                  </button>
                </div>
              </div>
              {payablesView === "recurring" ? (
                <RecurringPayablesSection
                  refreshKey={recurringVersion}
                  editable={canManage}
                  workspace={data}
                  onGenerated={reload}
                />
              ) : (
                <>
                  {data.payables.length > 0 && (
                    <>
                      <PayablesSummary
                        payables={data.payables}
                        today={saoPauloToday()}
                      />
                      <div className="payables-toolbar">
                        <div className="search-box">
                          <Search size={18} />
                          <input
                            type="search"
                            aria-label="Buscar conta a pagar"
                            placeholder="Buscar por descrição ou fornecedor"
                            value={payableSearch}
                            onChange={(event) =>
                              setPayableSearch(event.target.value)
                            }
                          />
                        </div>
                        <FinanceEntryFilters
                          workspace={data}
                          value={expenseFilters}
                          onChange={setExpenseFilters}
                          payables
                        />
                      </div>
                    </>
                  )}
                  <PayablesList
                    payables={data.payables.filter(
                      (item) =>
                        matchesFinancialEntry(item, expenseFilters, timezone) &&
                        matchesPayableSearch(item, payableSearch),
                    )}
                    filtered={
                      payableSearch.trim() !== "" ||
                      hasEntryFilter(expenseFilters)
                    }
                    canManage={canManage}
                    onCreate={() => setPayableModal(true)}
                    onReverse={(id) =>
                      askReverse(
                        "payable",
                        data.payables.find((entry) => entry.id === id),
                      )
                    }
                    onProofs={(item) =>
                      setViewingProofs({
                        entity: "payable",
                        id: item.id,
                        subtitle: [
                          item.description,
                          item.supplier || item.categoryName,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                        settled: item.status === "paid",
                      })
                    }
                    proofIds={
                      new Set(data.paymentProofEntityIds?.payables ?? [])
                    }
                    onSetAmount={setInformingPayable}
                    onSettle={(item) =>
                      setSettling({
                        kind: "payable",
                        id: item.id,
                        title: item.description,
                        description: item.supplier || item.categoryName,
                        amountInCents: item.amountInCents,
                      })
                    }
                  />
                </>
              )}
            </section>
          ) : (
            <section className="panel finance-panel">
              <div className="panel-head">
                <div>
                  <h2>Comissões</h2>
                  <p className="panel-help">
                    Quanto cada profissional tem a receber pelos atendimentos
                    concluídos: o percentual da regra sobre a base de cálculo de
                    cada atendimento.
                  </p>
                  <p className="panel-help">
                    Para quem tem usuário ligado, vale a comissão definida no
                    usuário (Configurações › Usuários); a regra daqui só conta
                    enquanto o usuário não tiver uma.
                  </p>
                  <p className="panel-help">
                    O pagamento das comissões é feito pela folha de pagamento
                    (aba Folha), junto com o salário de cada colaborador.
                  </p>
                </div>
                {canManage && (
                  <div className="page-actions">
                    {can("finance.commission_rules") && (
                      <button
                        className="secondary-button"
                        onClick={() => setCommissionRuleOpen(true)}
                      >
                        <Plus size={18} /> Nova regra
                      </button>
                    )}
                    {can("finance.commissions_generate") && (
                      <button
                        className="primary-button"
                        onClick={() => void generateCommissions()}
                      >
                        Gerar comissões do mês
                      </button>
                    )}
                  </div>
                )}
              </div>
              <CommissionsList
                payables={data.payables}
                adjustments={data.commissionAdjustments ?? []}
                onReconcile={setReconcilingCommission}
                onCreateRule={
                  canManage && can("finance.commission_rules")
                    ? () => setCommissionRuleOpen(true)
                    : undefined
                }
                commissions={data.commissions}
              />
            </section>
          )}
        </>
      )}
      {reconcilingCommission && (
        <CommissionReconciliationModal
          id={reconcilingCommission}
          onClose={() => setReconcilingCommission(null)}
          onChanged={reload}
        />
      )}
      {payableModal && data && (
        <NewExpenseModal
          workspace={data}
          currentMonth={saoPauloToday().slice(0, 7)}
          kinds={expenseKinds}
          onClose={() => setPayableModal(false)}
          onCreated={(kind) => {
            toast.success(
              kind === "single"
                ? "Despesa registrada."
                : "Despesa fixa criada.",
            );
            setPayableModal(false);
            // O workspace gera as contas do mês da despesa fixa; a lista vem depois.
            void reload()
              .then(() => {
                if (kind === "recurring") setRecurringVersion((v) => v + 1);
              })
              .catch((cause: Error) => setError(cause.message));
          }}
        />
      )}
      {informingPayable && (
        <PayableAmountModal
          payable={informingPayable}
          onClose={() => setInformingPayable(null)}
          onSaved={() => {
            toast.success("Valor do mês informado.");
            setInformingPayable(null);
            void reload().catch((cause: Error) => setError(cause.message));
          }}
        />
      )}
      {receipt && (
        <ReceiptModal
          receipt={receipt.receipt}
          share={receipt.share}
          tracking={
            receivableList.items.find(
              (item) => item.id === receipt.receivableId,
            )?.receiptSignature
          }
          onSent={() => void reloadAfterAction()}
          onClose={() => setReceipt(null)}
        />
      )}
      {contacting && (
        <ReceivableContactModal
          receivable={contacting.receivable}
          overdue={contacting.overdue}
          onClose={() => setContacting(null)}
        />
      )}
      {reversing && (
        <ReversePaymentModal
          target={reversing}
          onConfirm={(reason) => reverse(reversing, reason)}
          onClose={() => setReversing(null)}
        />
      )}
      {adjusting && (
        <ReceivableAdjustModal
          receivable={adjusting}
          onClose={() => setAdjusting(null)}
          onConfirm={(amountInCents, reason) =>
            adjustReceivable(adjusting.id, amountInCents, reason)
          }
        />
      )}
      {registry && (
        <FinanceRegistryModal
          kind={registry}
          onClose={() => setRegistry(null)}
          onConfirm={(name) => createRegistry(registry, name)}
        />
      )}
      {renegotiating && data && (
        <RenegotiateModal
          receivables={selectedReceivables}
          onClose={() => setRenegotiating(false)}
          onConfirm={renegotiate}
        />
      )}
      {commissionRuleOpen && (
        <CommissionRuleModal
          professionals={professionals}
          onClose={() => setCommissionRuleOpen(false)}
          onConfirm={createCommissionRule}
        />
      )}
      {viewingProofs && (
        <PaymentProofsModal
          entity={viewingProofs.entity}
          entityId={viewingProofs.id}
          subtitle={viewingProofs.subtitle}
          settled={viewingProofs.settled}
          canAttach={
            canManage &&
            can(
              viewingProofs.entity === "receivable"
                ? "finance.receive"
                : "finance.payables_pay",
            )
          }
          onClose={() => setViewingProofs(null)}
        />
      )}
      {settling && (
        <SettleModal
          target={settling}
          onClose={() => setSettling(null)}
          onConfirm={(method, timing, adjustments, proofs) =>
            settle(settling, method, timing, adjustments, proofs)
          }
        />
      )}
    </>
  );
}

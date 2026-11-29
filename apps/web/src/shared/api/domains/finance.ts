import type {
  PayrollAdvanceInput,
  PayrollEmployee,
  PayrollEntry,
  PayrollEntryInput,
  PayrollLaunchInput,
  PayrollLaunchResult,
  PayrollSummary,
} from "@crm/contracts";
import type {
  CommissionRecalculationPreview,
  CommissionRecalculationPreviewInput,
  CommissionReconciliationPreview,
  CommissionReconciliationInput,
  CommissionReconciliation,
  CommissionAccountPayment,
} from "@crm/contracts";
import type {
  ExternalOperation,
  ExternalOperationInput,
  ExternalOperationContent,
} from "@crm/contracts";
import type {
  PublicSignatureInput,
  PublicReceiptSignature,
  ReceiptSignatureShare,
} from "@crm/contracts";
import type {
  ReceivableContact,
  PaymentTiming,
  FinancialDatesInput,
  SettlementAdjustments,
} from "@crm/contracts";
import type {
  InventoryWorkspace,
  Product,
  ProductInput,
  ProductUpdateInput,
  StockMovement,
  StockMovementInput,
  PatientTab,
  PatientTabInput,
  PatientTabItemInput,
  PatientTabItemUpdate,
  PatientTabCloseInput,
  PatientTabCancelInput,
  PatientTabPayment,
  ProductSaleInput,
  Supplier,
  SupplierInput,
  SupplierOrder,
  SupplierOrderInput,
  ManualReceivableInput,
  Receivable,
  FinancialClassification,
  DreGroup,
  DreReport,
} from "@crm/contracts";
import type {
  AdminUser,
  AdminUserCommissionInput,
  CommissionEntry,
  CommissionRule,
  CommissionRuleInput,
  CostCenter,
  CostCenterInput,
  DailyCash,
  FinanceForecast,
  FinancialCategory,
  FinancialCategoryInput,
  FinancialSummary,
  FinancialWorkspace,
  Payable,
  PayableInput,
  PaymentMethod,
  PaymentPart,
  PaymentReceipt,
  ReceivableRenegotiation,
  ReceivableRenegotiationInput,
  RecurringPayable,
  RecurringPayableInput,
  PaymentProof,
  PaymentProofContent,
  PaymentProofEntity,
  PaymentProofInput,
} from "@crm/contracts";
import type {
  CommissionListItem,
  ListPage,
  ProductSalesSummary,
  SalesHistorySummary,
  SalesSummaryQuery,
  PayableListSummary,
  ReceivableCounts,
} from "@crm/contracts";
import {
  commissionPageQuery,
  payablePageQuery,
  type CommissionPageParams,
  type PayablePageParams,
} from "../payable-page";
import {
  receivablePageQuery,
  type ReceivablePageParams,
} from "../receivable-page";
import { salesHistoryQuery, type SalesHistoryParams } from "../sales-page";
import { request, requestBlob } from "../transport";

const proofPath: Record<PaymentProofEntity, string> = {
  receivable: "receivables",
  payable: "payables",
  commission_account_payment: "commission-account-payments",
};

export const financeApi = {
  commissionReconciliation: (id: string) =>
    request<CommissionReconciliationPreview>(
      `/finance/commissions/${id}/reconciliation`,
    ),
  reconcileCommission: (id: string, input: CommissionReconciliationInput) =>
    request<CommissionReconciliation>(
      `/finance/commissions/${id}/reconciliation`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  reverseCommissionAccountPayment: (id: string, reason: string) =>
    request<CommissionAccountPayment>(
      `/finance/commission-account-payments/${id}/reverse`,
      { method: "POST", body: JSON.stringify({ reason }) },
    ),
  externalOperations: (patientId?: string) =>
    request<ExternalOperation[]>(
      `/finance/external-operations${patientId ? `?patientId=${encodeURIComponent(patientId)}` : ""}`,
    ),
  createExternalOperation: (input: ExternalOperationInput) =>
    request<ExternalOperation>("/finance/external-operations", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  paymentProofs: (entity: PaymentProofEntity, id: string) =>
    request<PaymentProof[]>(`/finance/${proofPath[entity]}/${id}/proofs`),
  createPaymentProof: (
    entity: PaymentProofEntity,
    id: string,
    input: PaymentProofInput,
  ) =>
    request<PaymentProof>(`/finance/${proofPath[entity]}/${id}/proofs`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  paymentProofContent: (id: string) =>
    request<PaymentProofContent>(`/finance/payment-proofs/${id}/content`),
  /** Comprovante enviado por engano: sai da lista; o motivo fica no histórico. */
  deletePaymentProof: (id: string, reason: string) =>
    request<PaymentProof>(`/finance/payment-proofs/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ reason }),
    }),
  externalOperationContent: (id: string) =>
    request<ExternalOperationContent>(
      `/finance/external-operations/${id}/content`,
    ),
  setFinancialDates: (
    kind: "receivable" | "payable",
    id: string,
    input: FinancialDatesInput,
  ) =>
    request<Receivable | Payable>(`/finance/entries/${kind}/${id}/dates`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  /** `options`: `allBranches` na ficha do cliente (comandas de todas as filiais). */
  inventoryWorkspace: (options?: RequestInit) =>
    request<InventoryWorkspace>("/inventory/workspace", options),
  /** Só os produtos (sem movimentos nem comandas): cadastro guiado e pedido ao fornecedor. */
  inventoryProducts: (options?: RequestInit) =>
    request<Product[]>("/inventory/products", options),
  /** Uma página de "Vendas realizadas" (período, busca e filtros no servidor). */
  salesHistoryPage: (
    filter: SalesHistoryParams,
    page: { offset: number; limit: number },
    options?: RequestInit,
  ) =>
    request<ListPage<PatientTab>>(
      `/sales/history/page${salesHistoryQuery(filter, page)}`,
      options,
    ),
  /** Contagens, total e opções dos filtros de "Vendas realizadas". */
  salesHistorySummary: (filter: SalesHistoryParams, options?: RequestInit) =>
    request<SalesHistorySummary>(
      `/sales/history/summary${salesHistoryQuery(filter)}`,
      options,
    ),
  /** Resumo de vendas do período (aba "Resumo"). */
  productSalesSummary: (period: SalesSummaryQuery, options?: RequestInit) =>
    request<ProductSalesSummary>(
      `/sales/summary${salesHistoryQuery(period)}`,
      options,
    ),
  createProduct: (input: ProductInput) =>
    request<Product>("/inventory/products", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateProduct: (id: string, input: ProductUpdateInput) =>
    request<Product>(`/inventory/products/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  createStockMovement: (input: StockMovementInput) =>
    request<StockMovement>("/inventory/movements", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  openPatientTab: (input: PatientTabInput) =>
    request<PatientTab>("/patient-tabs", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  addPatientTabItem: (id: string, input: PatientTabItemInput) =>
    request<PatientTab>(`/patient-tabs/${id}/items`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePatientTabItem: (
    id: string,
    itemId: string,
    input: PatientTabItemUpdate,
  ) =>
    request<PatientTab>(`/patient-tabs/${id}/items/${itemId}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  removePatientTabItem: (id: string, itemId: string) =>
    request<PatientTab>(`/patient-tabs/${id}/items/${itemId}`, {
      method: "DELETE",
    }),
  removePatientTabService: (id: string, itemId: string) =>
    request<PatientTab>(`/patient-tabs/${id}/services/${itemId}`, {
      method: "DELETE",
    }),
  closePatientTab: (id: string, input: PatientTabCloseInput) =>
    request<PatientTab>(`/patient-tabs/${id}/close`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** `refundPayment`: estorna o pagamento recebido no mesmo cancelamento. */
  cancelPatientTab: (id: string, input?: PatientTabCancelInput) =>
    request<PatientTab>(`/patient-tabs/${id}/cancel`, {
      method: "POST",
      ...(input ? { body: JSON.stringify(input) } : {}),
    }),
  /** Pagamento da venda (cobrança do fechamento), sem exigir acesso ao Financeiro. */
  patientTabPayment: (id: string) =>
    request<{ payment: PatientTabPayment | null }>(
      `/patient-tabs/${id}/payment`,
    ),
  /** Venda de produtos em uma etapa (abre, preenche e fecha a comanda). */
  createProductSale: (input: ProductSaleInput) =>
    request<PatientTab>("/product-sales", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  suppliers: () => request<Supplier[]>("/finance/suppliers"),
  /** Lista da aba Fornecedores de Vendas de produtos (permissão própria). */
  salesSuppliers: () => request<Supplier[]>("/inventory/suppliers"),
  saveSupplier: (input: SupplierInput, id?: string) =>
    request<Supplier>(id ? `/finance/suppliers/${id}` : "/finance/suppliers", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(input),
    }),
  supplierOrders: (supplierId: string) =>
    request<SupplierOrder[]>(`/finance/suppliers/${supplierId}/orders`),
  createSupplierOrder: (supplierId: string, input: SupplierOrderInput) =>
    request<SupplierOrder>(`/finance/suppliers/${supplierId}/orders`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createManualReceivable: (input: ManualReceivableInput) =>
    request<Receivable>("/finance/receivables", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  classifyFinancialEntry: (
    kind: "receivable" | "payable",
    id: string,
    input: FinancialClassification,
  ) =>
    request<Receivable | Payable>(`/finance/classifications/${kind}/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  setCategoryDreGroup: (id: string, dreGroup: DreGroup) =>
    request<FinancialCategory>(`/finance/categories/${id}/dre`, {
      method: "PUT",
      body: JSON.stringify({ dreGroup }),
    }),
  dreReport: (
    from: string,
    to: string,
    costCenterId?: string,
    exporting = false,
  ) =>
    request<DreReport>(
      `/reports/dre${exporting ? "/export" : ""}?from=${from}&to=${to}${costCenterId ? `&costCenterId=${costCenterId}` : ""}`,
    ),
  dreCategoryEntries: (from: string, to: string, categoryId: string) =>
    request<DreReport>(
      `/finance/dre?${new URLSearchParams({ from, to, categoryId })}`,
    ),
  /** Planilha Excel da DRE por competência. */
  dreReportXlsx: (from: string, to: string) =>
    requestBlob(
      `/reports/dre/export.xlsx?${new URLSearchParams({ from, to })}`,
    ),
  setUserCommission: (
    id: string,
    input: AdminUserCommissionInput & { recalculationDigest?: string },
  ) =>
    request<AdminUser>(`/admin/users/${id}/commission`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  /** `options`: `allBranches` na ficha do cliente (cobranças de todas as filiais). */
  financialSummary: (options?: RequestInit) =>
    request<FinancialSummary>("/finance/summary", options),
  /**
   * Uma página das contas a receber (filtros, situação e ordem no servidor). `options`:
   * `allBranches` na ficha do cliente (cobranças de todas as filiais).
   */
  receivablePage: (
    filter: ReceivablePageParams,
    page: { offset: number; limit: number },
    options?: RequestInit,
  ) =>
    request<ListPage<Receivable>>(
      `/finance/receivables/page${receivablePageQuery(filter, page)}`,
      options,
    ),
  /** Contagens dos chips das contas a receber, com os mesmos filtros da lista. */
  receivableCounts: (filter: ReceivablePageParams) =>
    request<ReceivableCounts>(
      `/finance/receivables/counts${receivablePageQuery(filter)}`,
    ),
  /** Uma página das contas a pagar (filtros, grupos e ordem no servidor). */
  payablePage: (
    filter: PayablePageParams,
    page: { offset: number; limit: number },
  ) =>
    request<ListPage<Payable>>(
      `/finance/payables/page${payablePageQuery(filter, page)}`,
    ),
  /** Resumo do topo e totais dos grupos das contas a pagar, com os filtros da lista. */
  payableSummary: (filter: PayablePageParams) =>
    request<PayableListSummary>(
      `/finance/payables/summary${payablePageQuery(filter)}`,
    ),
  /** Uma página das comissões (com despesa vinculada e acertos de cada uma). */
  commissionPage: (
    filter: CommissionPageParams,
    page: { offset: number; limit: number },
  ) =>
    request<ListPage<CommissionListItem>>(
      `/finance/commissions/page${commissionPageQuery(filter, page)}`,
    ),
  settleReceivable: (
    id: string,
    paymentMethod: PaymentMethod = "pix",
    timing?: PaymentTiming,
    adjustments?: SettlementAdjustments,
  ) =>
    request<FinancialSummary["receivables"][number]>(
      `/finance/receivables/${id}/pay`,
      {
        method: "POST",
        body: JSON.stringify({ paymentMethod, ...timing, ...adjustments }),
      },
    ),
  reverseReceivable: (id: string, reason: string) =>
    request<FinancialSummary["receivables"][number]>(
      `/finance/receivables/${id}/reverse`,
      { method: "POST", body: JSON.stringify({ reason }) },
    ),
  adjustReceivable: (id: string, amountInCents: number, reason: string) =>
    request<FinancialSummary["receivables"][number]>(
      `/finance/receivables/${id}/adjust`,
      {
        method: "PATCH",
        body: JSON.stringify({ amountInCents, reason }),
      },
    ),
  receivableContact: (id: string) =>
    request<ReceivableContact>(`/finance/receivables/${id}/contact`),
  paymentReceipt: (id: string) =>
    request<PaymentReceipt>(`/finance/receivables/${id}/receipt`),
  /** Recibo para assinatura em vigor da parcela: link e contato (não marca o envio). */
  receiptSignatureShare: (receivableId: string) =>
    request<ReceiptSignatureShare>(
      `/finance/receivables/${receivableId}/receipt-signature`,
    ),
  /** Registra o clique em "Enviar recibo pelo WhatsApp" (o primeiro envio fica). */
  markReceiptSignatureSent: (receivableId: string) =>
    request<ReceiptSignatureShare>(
      `/finance/receivables/${receivableId}/receipt-signature/sent`,
      { method: "POST" },
    ),
  /** Link público: o cliente abre o recibo sem login (registra a visualização). */
  publicReceiptSignature: (token: string) =>
    request<PublicReceiptSignature>(
      `/public/receipt-signatures/${encodeURIComponent(token)}`,
    ),
  signPublicReceipt: (token: string, input: PublicSignatureInput) =>
    request<PublicReceiptSignature>(
      `/public/receipt-signatures/${encodeURIComponent(token)}`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  financialWorkspace: () => request<FinancialWorkspace>("/finance/workspace"),
  renegotiateReceivables: (input: ReceivableRenegotiationInput) =>
    request<ReceivableRenegotiation>("/finance/renegotiations", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** `recalculationDigest`: prévia confirmada; as comissões alcançadas são recalculadas. */
  createCommissionRule: (
    input: CommissionRuleInput & { recalculationDigest?: string },
  ) =>
    request<CommissionRule>("/finance/commission-rules", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  commissionRecalculationPreview: (
    input: CommissionRecalculationPreviewInput,
  ) =>
    request<CommissionRecalculationPreview>(
      "/finance/commission-rules/recalculation/preview",
      { method: "POST", body: JSON.stringify(input) },
    ),
  generateCommissions: (competence: string) =>
    request<CommissionEntry[]>("/finance/commissions/generate", {
      method: "POST",
      body: JSON.stringify({ competence }),
    }),
  /** Folha da competência; `branchIds` vazio = todas as filiais acessíveis. */
  payroll: (competence: string, branchIds: string[], options?: RequestInit) =>
    request<PayrollSummary>(
      `/finance/payroll?competence=${competence}${branchIds.length ? `&branchIds=${branchIds.join(",")}` : ""}`,
      options,
    ),
  payrollEmployees: (options?: RequestInit) =>
    request<PayrollEmployee[]>("/finance/payroll/employees", options),
  /** Desconto ou recompensa do mês; o salário fixo não muda pela folha. */
  createPayrollEntry: (input: PayrollEntryInput, options?: RequestInit) =>
    request<PayrollEntry>("/finance/payroll/entries", {
      ...options,
      method: "POST",
      body: JSON.stringify(input),
    }),
  deletePayrollEntry: (id: string, options?: RequestInit) =>
    request<void>(`/finance/payroll/entries/${id}`, {
      ...options,
      method: "DELETE",
    }),
  createPayrollAdvance: (input: PayrollAdvanceInput, options?: RequestInit) =>
    request<PayrollEntry>("/finance/payroll/advances", {
      ...options,
      method: "POST",
      body: JSON.stringify(input),
    }),
  deletePayrollAdvance: (id: string, options?: RequestInit) =>
    request<void>(`/finance/payroll/advances/${id}`, {
      ...options,
      method: "DELETE",
    }),
  launchPayroll: (input: PayrollLaunchInput, options?: RequestInit) =>
    request<PayrollLaunchResult>("/finance/payroll/launch", {
      ...options,
      method: "POST",
      body: JSON.stringify(input),
    }),
  cancelPayrollLaunch: (payableId: string, options?: RequestInit) =>
    request<Payable>(`/finance/payroll/payables/${payableId}/cancel`, {
      ...options,
      method: "POST",
    }),
  createFinancialCategory: (input: FinancialCategoryInput) =>
    request<FinancialCategory>("/finance/categories", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createCostCenter: (input: CostCenterInput) =>
    request<CostCenter>("/finance/cost-centers", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createPayable: (input: PayableInput) =>
    request<Payable>("/finance/payables", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  settlePayable: (
    id: string,
    paymentMethod: PaymentMethod = "pix",
    timing?: PaymentTiming,
    /** Pagamento picado: as formas somam o valor da conta. */
    payments?: PaymentPart[],
  ) =>
    request<Payable>(`/finance/payables/${id}/pay`, {
      method: "POST",
      body: JSON.stringify({
        paymentMethod,
        ...timing,
        ...(payments?.length ? { payments } : {}),
      }),
    }),
  setPayableAmount: (id: string, amountInCents: number) =>
    request<Payable>(`/finance/payables/${id}/amount`, {
      method: "PUT",
      body: JSON.stringify({ amountInCents }),
    }),
  reversePayable: (id: string, reason: string) =>
    request<Payable>(`/finance/payables/${id}/reverse`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  dailyCash: (date: string) =>
    request<DailyCash>(`/finance/daily-cash?date=${encodeURIComponent(date)}`),
  financeForecast: (months: number) =>
    request<FinanceForecast>(`/finance/forecast?months=${months}`),
  recurringPayables: () =>
    request<RecurringPayable[]>("/finance/recurring-payables"),
  createRecurringPayable: (input: RecurringPayableInput) =>
    request<RecurringPayable>("/finance/recurring-payables", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateRecurringPayable: (id: string, input: RecurringPayableInput) =>
    request<RecurringPayable>(`/finance/recurring-payables/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
};

import {
  commissionGenerationInputSchema,
  commissionRecalculationConfirmationSchema,
  commissionRecalculationPreviewInputSchema,
  commissionRuleInputSchema,
  costCenterInputSchema,
  dailyCashFilterSchema,
  financeForecastFilterSchema,
  financialCategoryInputSchema,
  patientTabCancelInputSchema,
  patientTabCloseInputSchema,
  patientTabInputSchema,
  patientTabItemInputSchema,
  payableAmountInputSchema,
  payableInputSchema,
  payableSettlementSchema,
  paymentReversalInputSchema,
  receivableSettlementSchema,
  productInputSchema,
  productSaleInputSchema,
  receivableAdjustmentInputSchema,
  receivablePageFilterSchema,
  receivablePageQuerySchema,
  payablePageFilterSchema,
  payablePageQuerySchema,
  commissionPageQuerySchema,
  receivableRenegotiationInputSchema,
  recurringPayableInputSchema,
  salesHistoryFilterSchema,
  salesHistoryQuerySchema,
  salesSummaryQuerySchema,
  saoPauloToday,
  stockMovementInputSchema,
  type PaymentMethod,
  type PaymentPart,
  type ReceivableContact,
} from "@crm/contracts";
import type { RouteContext } from "../../infrastructure/route-context.js";
import { DomainError } from "../../repository.js";
import { buildFinanceForecast } from "./finance-forecast.js";
import { payrollAdvanceOnlyError, payrollOnlyError } from "./payroll.js";
import { receiptSignatureShare } from "./receipt-signature-share.js";

export function registerFinanceRoutes(context: RouteContext) {
  const {
    app,
    authenticate,
    repository,
    assertPermissions,
    assertInstallmentsAllowed,
    recordReason,
  } = context;

  /** Pago na hora com parcelas na forma (ex.: cartão 3x): respeita a configuração da forma. */
  const assertPaymentInstallments = (
    clinicId: string,
    input: {
      settlement: "paid" | "receivable";
      paymentMethod?: PaymentMethod | undefined;
      paymentInstallments?: number | undefined;
      payments?: PaymentPart[] | undefined;
    },
  ) =>
    input.settlement === "paid"
      ? assertInstallmentsAllowed(clinicId, {
          installments: input.paymentInstallments,
          paymentMethod: input.paymentMethod,
          payments: input.payments,
        })
      : Promise.resolve();

  app.get(
    "/inventory/workspace",
    { preHandler: authenticate },
    async (request) => repository.getInventoryWorkspace(request.user.clinicId),
  );

  // Só os produtos (PG7): cadastro guiado do cliente e pedido ao fornecedor.
  app.get(
    "/inventory/products",
    { preHandler: authenticate },
    async (request) => repository.listInventoryProducts(request.user.clinicId),
  );

  // "Vendas realizadas" paginadas (PG7): período, busca e filtros no banco.
  app.get(
    "/sales/history/page",
    { preHandler: authenticate },
    async (request) =>
      repository.listSalesHistoryPage(
        request.user.clinicId,
        salesHistoryQuerySchema.parse(request.query),
      ),
  );

  // Contagens, total e opções dos filtros de "Vendas realizadas", com os mesmos filtros.
  app.get(
    "/sales/history/summary",
    { preHandler: authenticate },
    async (request) =>
      repository.summarizeSalesHistory(
        request.user.clinicId,
        salesHistoryFilterSchema.parse(request.query),
      ),
  );

  // Resumo de vendas do período (aba "Resumo"), agregado no banco.
  app.get("/sales/summary", { preHandler: authenticate }, async (request) =>
    repository.summarizeProductSales(
      request.user.clinicId,
      salesSummaryQuerySchema.parse(request.query),
    ),
  );

  app.post(
    "/inventory/products",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createProduct(
            request.user.clinicId,
            request.user.sub,
            productInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/inventory/movements",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createStockMovement(
            request.user.clinicId,
            request.user.sub,
            stockMovementInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/patient-tabs",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.openPatientTab(
            request.user.clinicId,
            request.user.sub,
            patientTabInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/patient-tabs/:id/items",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const tab = await repository.addPatientTabItem(
        request.user.clinicId,
        request.user.sub,
        id,
        patientTabItemInputSchema.parse(request.body),
      );
      if (!tab)
        return reply.status(404).send({
          code: "PATIENT_TAB_NOT_FOUND",
          message: "Comanda não encontrada.",
        });
      return tab;
    },
  );

  app.post(
    "/patient-tabs/:id/close",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = patientTabCloseInputSchema.parse(request.body);
      await assertPaymentInstallments(request.user.clinicId, input);
      const tab = await repository.closePatientTab(
        request.user.clinicId,
        request.user.sub,
        id,
        input,
      );
      if (!tab)
        return reply.status(404).send({
          code: "PATIENT_TAB_NOT_FOUND",
          message: "Comanda não encontrada.",
        });
      return tab;
    },
  );

  app.post(
    "/product-sales",
    { preHandler: authenticate },
    async (request, reply) => {
      const input = productSaleInputSchema.parse(request.body);
      await assertPaymentInstallments(request.user.clinicId, input);
      return reply
        .status(201)
        .send(
          await repository.createProductSale(
            request.user.clinicId,
            request.user.sub,
            input,
          ),
        );
    },
  );

  app.get(
    "/patient-tabs/:id/payment",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const payment = await repository.patientTabPayment(
        request.user.clinicId,
        id,
      );
      if (payment === undefined)
        return reply.status(404).send({
          code: "PATIENT_TAB_NOT_FOUND",
          message: "Comanda não encontrada.",
        });
      return { payment };
    },
  );

  app.post(
    "/patient-tabs/:id/cancel",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = patientTabCancelInputSchema.parse(
        request.body ?? undefined,
      );
      // Estornar pelo cancelamento da venda dispensa as permissões do Financeiro.
      if (input.refundPayment)
        assertPermissions(request, "patients.tabs_refund");
      const tab = await repository.cancelPatientTab(
        request.user.clinicId,
        request.user.sub,
        id,
        input,
      );
      if (!tab)
        return reply.status(404).send({
          code: "PATIENT_TAB_NOT_FOUND",
          message: "Comanda não encontrada.",
        });
      return tab;
    },
  );

  app.get("/finance/summary", { preHandler: authenticate }, async (request) => {
    await repository.renewDuePatientPlans(
      request.user.clinicId,
      request.user.sub,
    );
    return repository.getFinancialSummary(request.user.clinicId);
  });

  // Contas a receber paginadas (PG3): filtros, ordenação e página no banco.
  app.get(
    "/finance/receivables/page",
    { preHandler: authenticate },
    async (request) =>
      repository.listReceivablePage(
        request.user.clinicId,
        receivablePageQuerySchema.parse(request.query),
      ),
  );

  // Contagens dos chips (situação e "Recibo não assinado") com os mesmos filtros da lista.
  app.get(
    "/finance/receivables/counts",
    { preHandler: authenticate },
    async (request) =>
      repository.countReceivables(
        request.user.clinicId,
        receivablePageFilterSchema.parse(request.query),
      ),
  );

  // Contas a pagar paginadas (PG4): filtros, grupos e página no banco.
  app.get(
    "/finance/payables/page",
    { preHandler: authenticate },
    async (request) =>
      repository.listPayablePage(
        request.user.clinicId,
        payablePageQuerySchema.parse(request.query),
      ),
  );

  // Resumo do topo e totais dos grupos das contas a pagar, com os filtros da lista.
  app.get(
    "/finance/payables/summary",
    { preHandler: authenticate },
    async (request) =>
      repository.summarizePayables(
        request.user.clinicId,
        payablePageFilterSchema.parse(request.query),
      ),
  );

  // Comissões paginadas (PG4), com a despesa vinculada e os acertos de cada uma.
  app.get(
    "/finance/commissions/page",
    { preHandler: authenticate },
    async (request) =>
      repository.listCommissionPage(
        request.user.clinicId,
        commissionPageQuerySchema.parse(request.query),
      ),
  );

  app.post(
    "/finance/receivables/:id/pay",
    { preHandler: authenticate },
    async (request, reply) => {
      const {
        discountInCents,
        interestInCents,
        receivedInCents,
        balanceDueDate,
        paymentInstallments,
        payments,
        ...timing
      } = receivableSettlementSchema.parse(request.body ?? {});
      const { id } = request.params as { id: string };
      await assertInstallmentsAllowed(request.user.clinicId, {
        installments: paymentInstallments,
        paymentMethod: timing.paymentMethod,
        payments,
      });
      const receivable = await repository.settleReceivable(
        request.user.clinicId,
        request.user.sub,
        id,
        payments?.[0]?.paymentMethod ?? timing.paymentMethod,
        timing,
        {
          discountInCents,
          interestInCents,
          ...(receivedInCents === undefined ? {} : { receivedInCents }),
          ...(balanceDueDate === undefined ? {} : { balanceDueDate }),
          ...(paymentInstallments === undefined ? {} : { paymentInstallments }),
          ...(payments?.length ? { payments } : {}),
        },
      );
      if (!receivable)
        return reply.status(404).send({
          code: "RECEIVABLE_NOT_FOUND",
          message: "Conta a receber não encontrada.",
        });
      return receivable;
    },
  );

  app.patch(
    "/finance/receivables/:id/adjust",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const input = receivableAdjustmentInputSchema.parse(request.body);
      const receivable = await repository.adjustReceivable(
        request.user.clinicId,
        request.user.sub,
        id,
        input.amountInCents,
        input.reason,
      );
      if (!receivable)
        return reply.status(404).send({
          code: "RECEIVABLE_NOT_FOUND",
          message: "Conta a receber não encontrada.",
        });
      return receivable;
    },
  );

  app.get(
    "/finance/receivables/:id/receipt",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const receipt = await repository.getPaymentReceipt(
        request.user.clinicId,
        id,
      );
      if (!receipt)
        return reply.status(404).send({
          code: "RECEIVABLE_NOT_FOUND",
          message: "Conta a receber não encontrada.",
        });
      return receipt;
    },
  );

  // Recibo para assinatura da baixa (RC3): link e contato para o "Enviar recibo pelo
  // WhatsApp"; o POST registra o clique (o sistema não sabe se a mensagem saiu).
  app.get(
    "/finance/receivables/:id/receipt-signature",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      return receiptSignatureShare(repository, request.user.clinicId, id);
    },
  );

  app.post(
    "/finance/receivables/:id/receipt-signature/sent",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      return receiptSignatureShare(repository, request.user.clinicId, id, {
        markSent: true,
      });
    },
  );

  app.get(
    "/finance/receivables/:id/contact",
    { preHandler: authenticate },
    async (request, reply): Promise<ReceivableContact | undefined> => {
      const { id } = request.params as { id: string };
      const { clinicId } = request.user;
      const receivable = (
        await repository.getFinancialSummary(clinicId)
      ).receivables.find((item) => item.id === id);
      const patient =
        receivable &&
        (await repository.getPatient(clinicId, receivable.patientId));
      if (!receivable || !patient)
        return reply.status(404).send({
          code: "RECEIVABLE_NOT_FOUND",
          message: "Conta a receber não encontrada.",
        });
      return {
        receivableId: receivable.id,
        patientId: patient.id,
        patientName: patient.fullName,
        phone: patient.phone,
        whatsapp: patient.whatsapp || undefined,
      };
    },
  );

  app.get(
    "/finance/workspace",
    { preHandler: authenticate },
    async (request) => {
      // Abrir o financeiro gera as competências pendentes das despesas fixas.
      await repository.generateDueRecurringPayables(
        request.user.clinicId,
        request.user.sub,
      );
      const clinicId = request.user.clinicId;
      const [workspace, receivables, payables] = await Promise.all([
        repository.getFinancialWorkspace(clinicId),
        repository.listPaymentProofEntityIds(clinicId, "receivable"),
        repository.listPaymentProofEntityIds(clinicId, "payable"),
      ]);
      // Comprovantes de baixa estornada continuam acessíveis na parcela/despesa reaberta.
      return {
        ...workspace,
        paymentProofEntityIds: { receivables, payables },
      };
    },
  );

  app.get(
    "/finance/daily-cash",
    { preHandler: authenticate },
    async (request) => {
      const { date } = dailyCashFilterSchema.parse(request.query);
      return repository.getDailyCash(
        request.user.clinicId,
        date ?? saoPauloToday(),
      );
    },
  );

  app.get(
    "/finance/forecast",
    { preHandler: authenticate },
    async (request) => {
      const { months } = financeForecastFilterSchema.parse(request.query);
      const { clinicId, sub } = request.user;
      // Lança o que já é devido para que só o futuro fique como projetado.
      await repository.renewDuePatientPlans(clinicId, sub);
      await repository.generateDueRecurringPayables(clinicId, sub);
      const [workspace, plans, recurringPayables] = await Promise.all([
        repository.getFinancialWorkspace(clinicId),
        repository.listPatientPlans(clinicId),
        repository.listRecurringPayables(clinicId),
      ]);
      return buildFinanceForecast(saoPauloToday().slice(0, 7), months, {
        receivables: workspace.summary.receivables,
        payables: workspace.payables,
        plans,
        recurringPayables,
      });
    },
  );

  app.get(
    "/finance/recurring-payables",
    { preHandler: authenticate },
    async (request) => {
      await repository.generateDueRecurringPayables(
        request.user.clinicId,
        request.user.sub,
      );
      return repository.listRecurringPayables(request.user.clinicId);
    },
  );

  app.post(
    "/finance/recurring-payables",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createRecurringPayable(
            request.user.clinicId,
            request.user.sub,
            recurringPayableInputSchema.parse(request.body),
          ),
        ),
  );

  app.put(
    "/finance/recurring-payables/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const recurring = await repository.updateRecurringPayable(
        request.user.clinicId,
        request.user.sub,
        id,
        recurringPayableInputSchema.parse(request.body),
      );
      if (!recurring)
        return reply.status(404).send({
          code: "RECURRING_PAYABLE_NOT_FOUND",
          message: "Despesa fixa não encontrada.",
        });
      return recurring;
    },
  );

  app.delete(
    "/finance/recurring-payables/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const deleted = await repository.deleteRecurringPayable(
        request.user.clinicId,
        id,
      );
      if (!deleted)
        return reply.status(404).send({
          code: "RECURRING_PAYABLE_NOT_FOUND",
          message: "Despesa fixa não encontrada.",
        });
      return reply.status(204).send();
    },
  );

  app.post(
    "/finance/renegotiations",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.renegotiateReceivables(
            request.user.clinicId,
            request.user.sub,
            receivableRenegotiationInputSchema.parse(request.body),
          ),
        ),
  );

  // Regra com início no passado recalcula as comissões já lançadas (mesma transação).
  app.post(
    "/finance/commission-rules",
    { preHandler: authenticate },
    async (request, reply) => {
      const { recalculationDigest } =
        commissionRecalculationConfirmationSchema.parse(request.body);
      return reply.status(201).send(
        await repository.createCommissionRule(
          request.user.clinicId,
          commissionRuleInputSchema.parse(request.body),
          {
            actorId: request.user.sub,
            ...(recalculationDigest
              ? { expectedDigest: recalculationDigest }
              : {}),
          },
        ),
      );
    },
  );

  // Prévia do recálculo antes de salvar (regra do profissional ou, só admin, do usuário).
  app.post(
    "/finance/commission-rules/recalculation/preview",
    { preHandler: authenticate },
    async (request) => {
      const input = commissionRecalculationPreviewInputSchema.parse(
        request.body,
      );
      if (input.userId && request.user.role !== "admin")
        throw new DomainError(
          "ADMIN_ACCESS_REQUIRED",
          "Esta operação é restrita a usuários admin.",
          403,
        );
      return repository.previewCommissionRecalculation(
        request.user.clinicId,
        input,
      );
    },
  );

  app.post(
    "/finance/commissions/generate",
    { preHandler: authenticate },
    async (request) =>
      repository.generateCommissions(
        request.user.clinicId,
        commissionGenerationInputSchema.parse(request.body).competence,
        request.user.sub,
      ),
  );

  app.post(
    "/finance/commissions/:id/pay",
    { preHandler: authenticate },
    // Comissão é paga pela folha de pagamento (Financeiro › Folha).
    async () => {
      throw payrollOnlyError();
    },
  );

  app.post(
    "/finance/commissions/:id/reverse",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { reason } = paymentReversalInputSchema.parse(request.body ?? {});
      const commission = await repository.reverseCommission(
        request.user.clinicId,
        id,
        request.user.sub,
        reason,
      );
      if (!commission)
        return reply.status(404).send({
          code: "COMMISSION_NOT_FOUND",
          message: "Comissão não encontrada ou ainda aberta.",
        });
      // Motivo no registro da operação e no evento do estorno, quando o repositório o grava
      // (`commission.payment_reversed` na memória; o MySQL não tem esse evento).
      recordReason(request, reason);
      return commission;
    },
  );

  app.post(
    "/finance/categories",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createFinancialCategory(
            request.user.clinicId,
            financialCategoryInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/finance/cost-centers",
    { preHandler: authenticate },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await repository.createCostCenter(
            request.user.clinicId,
            costCenterInputSchema.parse(request.body),
          ),
        ),
  );

  app.post(
    "/finance/payables",
    { preHandler: authenticate },
    async (request, reply) => {
      const input = payableInputSchema.parse(request.body);
      // Comissão é paga pela folha de pagamento, não por despesa avulsa.
      if (input.commissionId) throw payrollOnlyError();
      return reply
        .status(201)
        .send(
          await repository.createPayable(
            request.user.clinicId,
            request.user.sub,
            input,
          ),
        );
    },
  );

  app.post(
    "/finance/payables/:id/pay",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { payments, ...input } = payableSettlementSchema.parse(
        request.body ?? {},
      );
      const current = (
        await repository.getFinancialWorkspace(request.user.clinicId)
      ).payables.find((item) => item.id === id);
      if (current?.commissionId)
        assertPermissions(request, "finance.commissions_pay");
      const payable = await repository.settlePayable(
        request.user.clinicId,
        request.user.sub,
        id,
        payments?.[0]?.paymentMethod ?? input.paymentMethod,
        input,
        payments,
      );
      if (!payable)
        return reply.status(404).send({
          code: "PAYABLE_NOT_FOUND",
          message: "Conta a pagar não encontrada.",
        });
      return payable;
    },
  );

  app.put(
    "/finance/payables/:id/amount",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { amountInCents } = payableAmountInputSchema.parse(
        request.body ?? {},
      );
      const payable = await repository.setPayableAmount(
        request.user.clinicId,
        request.user.sub,
        id,
        amountInCents,
      );
      if (!payable)
        return reply.status(404).send({
          code: "PAYABLE_NOT_FOUND",
          message: "Conta a pagar não encontrada.",
        });
      return payable;
    },
  );

  app.post(
    "/finance/payables/:id/reverse",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const current = (
        await repository.getFinancialWorkspace(request.user.clinicId)
      ).payables.find((item) => item.id === id);
      if (current?.payrollAdvance) throw payrollAdvanceOnlyError();
      if (current?.commissionId)
        assertPermissions(request, "finance.commissions_reverse");
      const { reason } = paymentReversalInputSchema.parse(request.body ?? {});
      const payable = await repository.reversePayablePayment(
        request.user.clinicId,
        request.user.sub,
        id,
        reason,
      );
      if (!payable)
        return reply.status(404).send({
          code: "PAYABLE_NOT_FOUND",
          message: "Conta a pagar não encontrada.",
        });
      recordReason(request, reason);
      return payable;
    },
  );

  app.post(
    "/finance/receivables/:id/reverse",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const { reason } = paymentReversalInputSchema.parse(request.body ?? {});
      const receivable = await repository.reverseReceivablePayment(
        request.user.clinicId,
        request.user.sub,
        id,
        reason,
      );
      if (!receivable)
        return reply.status(404).send({
          code: "RECEIVABLE_NOT_FOUND",
          message: "Conta a receber não encontrada.",
        });
      recordReason(request, reason);
      return receivable;
    },
  );
}

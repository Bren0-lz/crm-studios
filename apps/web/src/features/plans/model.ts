import {
  patientTagKey,
  paymentMethodLabels,
  planDisplayStatus,
  planDisplayStatusLabels,
  planTypeKind,
  planTypeLabels,
  tabCreditAwaitingLabel,
  type PatientPlan,
  type PlanListFilter,
  type PlanRenewalInfo,
  type PlanTemplate,
  type PlanType,
} from "@crm/contracts";
import { currency, shortDate } from "../../shared/lib/formatting";

export const planKindLabels: Record<PatientPlan["kind"], string> = {
  single: "Avulso",
  fixed_package: "Pacote fixo",
  recurring: "Recorrente",
  custom: "Personalizado",
};

/** Tipo do plano no cartão: o do catálogo ("Plano trimestral"), ou o rótulo do `kind` sem ele. */
export function planCardKindLabel(
  plan: Pick<PatientPlan, "kind">,
  planType?: PlanType | null,
): string {
  return planType ? planTypeLabels[planType] : planKindLabels[plan.kind];
}

/** Atalho da ficha do cliente: avulso (sessões soltas) ou recorrente (pacotes e períodos). */
export type PlanCatalogKind = "single" | "recurring";

export function planTemplateCatalogKind(
  template: PlanTemplate,
): PlanCatalogKind {
  const kind = template.planType
    ? planTypeKind(template.planType)
    : template.kind;
  return kind === "single" ? "single" : "recurring";
}

export const planListFilterLabels: Record<PlanListFilter, string> = {
  all: "Todos",
  active: "Ativo",
  paused: "Pausado",
  exhausted: "Esgotado",
  expired: "Expirado",
  cancelled: "Cancelado",
  tab_credit: "Pago na comanda",
  expiring: "Vencendo",
};

/** Texto do selo: o crédito da comanda aguarda o atendimento até ser consumido. */
export function planBadgeLabel(
  plan: Pick<PatientPlan, "sourceTabId" | "status" | "remainingSessions"> &
    Partial<Pick<PatientPlan, "kind">>,
): string {
  if (
    plan.sourceTabId &&
    plan.status === "active" &&
    plan.remainingSessions > 0
  )
    return tabCreditAwaitingLabel;
  if (
    plan.sourceTabId &&
    plan.status === "expired" &&
    plan.remainingSessions === 0
  )
    return "Utilizado";
  return planDisplayStatusLabels[planDisplayStatus(plan)];
}

/**
 * Subtítulo do cartão sem repetir o serviço: "Dançaterapia 2x" quando o nome já cita o
 * serviço; com vários serviços, o nome seguido da lista.
 */
export function planSubtitle(plan: PatientPlan): string {
  const names =
    plan.services.length > 1
      ? plan.services.map((entry) => entry.serviceName ?? "").filter(Boolean)
      : [plan.serviceName].filter(Boolean);
  const planKey = patientTagKey(plan.name);
  const missing = names.filter(
    (name) => !planKey.includes(patientTagKey(name)),
  );
  return missing.length ? `${plan.name} · ${missing.join(", ")}` : plan.name;
}

/** Texto da renovação (`renewal` montado no servidor ou por `planRenewalInfo`). */
export function planRenewalLabel(renewal: PlanRenewalInfo): string {
  const day = (value: string) =>
    shortDate.format(new Date(`${value}T12:00:00`));
  if (renewal.kind === "renewed")
    return renewal.validFrom
      ? `Renovado a partir de ${day(renewal.validFrom)}`
      : "Renovado";
  if (renewal.kind === "automatic")
    return `Automática em ${day(renewal.validFrom)}`;
  return "Manual";
}

/** Como o plano é pago: forma combinada e quantidade de parcelas ("Cartão · 3 parcelas"). */
export function planPaymentTerms(
  plan: Pick<PatientPlan, "paymentMethod" | "installments" | "kind">,
) {
  const method = plan.paymentMethod
    ? paymentMethodLabels[plan.paymentMethod]
    : "A combinar";
  if (plan.kind === "recurring") return `${method} · 1 cobrança por ciclo`;
  return `${method} · ${plan.installments === 1 ? "à vista" : `${plan.installments} parcelas`}`;
}

/** Situação das parcelas: "1 de 3 pagas · R$ 200,00 em aberto (1 vencida)". */
export function planPaymentProgress(plan: Pick<PatientPlan, "paymentSummary">) {
  const summary = plan.paymentSummary;
  if (!summary) return "";
  const paid = `${summary.paidCount} de ${summary.installmentCount} ${summary.installmentCount === 1 ? "paga" : "pagas"}`;
  if (!summary.openCount) return `${paid} · quitado`;
  const overdue = summary.overdueCount
    ? ` (${summary.overdueCount} ${summary.overdueCount === 1 ? "vencida" : "vencidas"})`
    : "";
  return `${paid} · ${currency.format(summary.openInCents / 100)} em aberto${overdue}`;
}

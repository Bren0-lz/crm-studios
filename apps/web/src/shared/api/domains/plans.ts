import type {
  ListPage,
  PatientPlanPageItem,
  PlanListFilter,
  PlanMetrics,
  PlanPurchaseInput,
  PlanPurchaseResult,
  PatientPlan,
  PatientPlanInput,
  PlanCatalogEntry,
  PlanCatalogInput,
  PlanRenewalInput,
  PlanCancellationDetails,
  PlanPauseDetails,
  PlanStatus,
  PlanTemplate,
  PlanTemplateInput,
  PlanTemplateUpdate,
  SessionMovement,
} from "@crm/contracts";
import { request } from "../transport";

/** Filtros da lista paginada de planos (PG5). */
export interface PlanPageParams {
  search?: string;
  status?: PlanListFilter;
  patientId?: string;
}

/** Query de `GET /plans/page` e `GET /plans/metrics` (sem parâmetros vazios). */
export function planPageQuery(
  params: PlanPageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.status && params.status !== "all")
    query.set("status", params.status);
  if (params.patientId) query.set("patientId", params.patientId);
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const plansApi = {
  purchasePlan: (input: PlanPurchaseInput) =>
    request<PlanPurchaseResult>("/plans/purchases", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  planCatalog: () => request<PlanCatalogEntry[]>("/plan-catalog"),
  createPlanCatalogEntry: (input: PlanCatalogInput) =>
    request<PlanCatalogEntry>("/plan-catalog", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePlanCatalogEntry: (id: string, input: PlanCatalogInput) =>
    request<PlanCatalogEntry>(`/plan-catalog/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  deletePlanCatalogEntry: (id: string) =>
    request<void>(`/plan-catalog/${id}`, { method: "DELETE" }),
  planTemplates: () => request<PlanTemplate[]>("/plan-templates"),
  createPlanTemplate: (input: PlanTemplateInput) =>
    request<PlanTemplate>("/plan-templates", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePlanTemplate: (id: string, input: PlanTemplateUpdate) =>
    request<PlanTemplate>(`/plan-templates/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  plans: (patientId = "") =>
    request<PatientPlan[]>(`/plans?patientId=${encodeURIComponent(patientId)}`),
  planPage: (params: PlanPageParams, page: { offset: number; limit: number }) =>
    request<ListPage<PatientPlanPageItem>>(
      `/plans/page${planPageQuery(params, page)}`,
    ),
  planMetrics: (params: Pick<PlanPageParams, "search" | "patientId">) =>
    request<PlanMetrics>(`/plans/metrics${planPageQuery(params)}`),
  createPlan: (input: PatientPlanInput) =>
    request<PatientPlan>("/plans", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updatePlanStatus: (
    id: string,
    status: PlanStatus,
    pause?: PlanPauseDetails,
    cancellation?: PlanCancellationDetails,
  ) =>
    request<PatientPlan>(`/plans/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({
        status,
        ...(pause ? { pause } : {}),
        ...(cancellation?.refundedInCents ? { cancellation } : {}),
      }),
    }),
  renewPlan: (id: string, input: PlanRenewalInput) =>
    request<PatientPlan>(`/plans/${id}/renew`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  setPlanAutoRenew: (id: string, autoRenew: boolean) =>
    request<PatientPlan>(`/plans/${id}/auto-renew`, {
      method: "PATCH",
      body: JSON.stringify({ autoRenew }),
    }),
  sessionMovements: (id: string) =>
    request<SessionMovement[]>(`/plans/${id}/movements`),
};

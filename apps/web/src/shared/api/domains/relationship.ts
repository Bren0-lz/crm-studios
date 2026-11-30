import type { ContactSuggestionCounts, ListPage } from "@crm/contracts";
import { pageQuery } from "../page-query";
import type {
  BirthdayEntry,
  ContactActivity,
  ContactActivityInput,
  ContactSuggestion,
  RelationshipSettings,
  SatisfactionReport,
  SatisfactionSurvey,
  SatisfactionSurveyInput,
  UpcomingBirthdayEntry,
} from "@crm/contracts";
import { request } from "../transport";

export const relationshipApi = {
  relationshipSettings: () =>
    request<RelationshipSettings>("/relationship/settings"),
  updateRelationshipSettings: (input: RelationshipSettings) =>
    request<RelationshipSettings>("/relationship/settings", {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  contactSuggestions: () =>
    request<ContactSuggestion[]>("/relationship/suggestions"),
  /** Contatos sugeridos agrupados por cliente, paginados e filtrados no servidor (PG9). */
  contactSuggestionPage: (
    filter: { reason?: string; patientId?: string },
    page: { offset: number; limit: number },
  ) =>
    request<ListPage<ContactSuggestion[]>>(
      `/relationship/suggestions/page${pageQuery(filter, page)}`,
    ),
  /** Chips de "Situação" (clientes e sugestões por motivo). */
  contactSuggestionCounts: (filter: { patientId?: string }) =>
    request<ContactSuggestionCounts>(
      `/relationship/suggestions/counts${pageQuery(filter)}`,
    ),
  birthdays: (month: string) =>
    request<BirthdayEntry[]>(
      `/relationship/birthdays?month=${encodeURIComponent(month)}`,
    ),
  upcomingBirthdays: () =>
    request<UpcomingBirthdayEntry[]>("/relationship/birthdays/upcoming"),
  createContactActivity: (input: ContactActivityInput) =>
    request<ContactActivity>("/relationship/activities", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  satisfaction: (from: string, to: string) =>
    request<SatisfactionReport>(
      `/satisfaction?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  createSatisfactionSurvey: (input: SatisfactionSurveyInput) =>
    request<SatisfactionSurvey>("/satisfaction", {
      method: "POST",
      body: JSON.stringify(input),
    }),
};

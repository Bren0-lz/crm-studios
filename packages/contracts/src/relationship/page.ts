import { z } from "zod";
import { emptyQueryToUndefined } from "../common/model.js";
import {
  listPageSchema,
  paginateArray,
  type ListPage,
} from "../common/pagination.js";
import { contactReasonSchema } from "./model.js";
import type { ContactReason, ContactSuggestion } from "./types.js";

/**
 * Filtro dos contatos sugeridos (`GET /relationship/suggestions/page` e `/counts`):
 * `reason` (um motivo; vazio = todos) e `patientId` (só um cliente). A contagem ignora `reason`.
 */
export const contactSuggestionFilterSchema = z.object({
  reason: z.preprocess(emptyQueryToUndefined, contactReasonSchema.optional()),
  patientId: z.preprocess(emptyQueryToUndefined, z.uuid().optional()),
});
export type ContactSuggestionFilter = z.infer<
  typeof contactSuggestionFilterSchema
>;

/** Query da página: filtro + `offset`/`limit` (padrão 25), contados em clientes. */
export const contactSuggestionPageQuerySchema =
  contactSuggestionFilterSchema.extend(listPageSchema.shape);
export type ContactSuggestionPageQuery = z.infer<
  typeof contactSuggestionPageQuerySchema
>;

/**
 * Chips de "Situação": `clients` = clientes com alguma sugestão (chip "Todas") e quantas
 * sugestões há de cada motivo (só os motivos presentes).
 */
export interface ContactSuggestionCounts {
  clients: number;
  reasons: Partial<Record<ContactReason, number>>;
}

/**
 * Um grupo por cliente, na ordem de prioridade da lista (o mais urgente primeiro). Cliente em
 * várias categorias aparece uma vez, com todos os motivos.
 */
export function groupSuggestionsByPatient(
  suggestions: readonly ContactSuggestion[],
) {
  const groups = new Map<string, ContactSuggestion[]>();
  for (const suggestion of suggestions) {
    const group = groups.get(suggestion.patientId);
    if (group) group.push(suggestion);
    else groups.set(suggestion.patientId, [suggestion]);
  }
  return [...groups.values()];
}

const ofPatient = (
  suggestions: readonly ContactSuggestion[],
  patientId: string | undefined,
) =>
  patientId
    ? suggestions.filter((item) => item.patientId === patientId)
    : suggestions;

/** Página de grupos (um por cliente) com o motivo e o cliente filtrados no servidor. */
export function pageContactSuggestions(
  suggestions: readonly ContactSuggestion[],
  query: ContactSuggestionPageQuery,
): ListPage<ContactSuggestion[]> {
  const { offset, limit, reason, patientId } = query;
  const visible = ofPatient(suggestions, patientId).filter(
    (item) => !reason || item.reason === reason,
  );
  return paginateArray(groupSuggestionsByPatient(visible), { offset, limit });
}

/** Contagens dos chips (sem o filtro de motivo). */
export function countContactSuggestions(
  suggestions: readonly ContactSuggestion[],
  filter: Pick<ContactSuggestionFilter, "patientId">,
): ContactSuggestionCounts {
  const visible = ofPatient(suggestions, filter.patientId);
  const reasons: ContactSuggestionCounts["reasons"] = {};
  for (const item of visible)
    reasons[item.reason] = (reasons[item.reason] ?? 0) + 1;
  return {
    clients: new Set(visible.map((item) => item.patientId)).size,
    reasons,
  };
}

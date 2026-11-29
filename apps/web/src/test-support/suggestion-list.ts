import {
  contactSuggestionFilterSchema,
  contactSuggestionPageQuerySchema,
  countContactSuggestions,
  pageContactSuggestions,
  type ContactSuggestion,
} from "@crm/contracts";

/**
 * Resposta de `/relationship/suggestions/page` e `/counts` (PG9) calculada a partir das
 * sugestões do mock, com os mesmos filtros da API. `undefined` nas demais rotas. Passe a lista
 * atual a cada chamada: depois de registrar um contato a tela pede a página de novo.
 */
export function suggestionListResponse(
  input: RequestInfo | URL,
  suggestions: readonly ContactSuggestion[],
) {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );
  const query = Object.fromEntries(url.searchParams);
  if (url.pathname.endsWith("/relationship/suggestions/counts"))
    return countContactSuggestions(
      suggestions,
      contactSuggestionFilterSchema.parse(query),
    );
  if (url.pathname.endsWith("/relationship/suggestions/page"))
    return pageContactSuggestions(
      suggestions,
      contactSuggestionPageQuerySchema.parse(query),
    );
  return undefined;
}

/**
 * Registra o contato no "servidor" do mock: tira a sugestão da lista (no próprio array), como a
 * API faz; "Não atendeu" só entra no histórico e a sugestão continua.
 */
export function recordSuggestionContact(
  suggestions: ContactSuggestion[],
  body: unknown,
) {
  const input = JSON.parse(String(body)) as Pick<
    ContactSuggestion,
    "patientId" | "reason" | "referenceKey"
  > & { outcome: string };
  if (input.outcome === "no_answer") return;
  const index = suggestions.findIndex(
    (item) =>
      item.patientId === input.patientId &&
      item.reason === input.reason &&
      item.referenceKey === input.referenceKey,
  );
  if (index >= 0) suggestions.splice(index, 1);
}

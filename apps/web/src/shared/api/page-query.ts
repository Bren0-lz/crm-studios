/**
 * Query string de uma rota paginada (`GET /<recurso>/page`): filtros de texto (vazios ficam
 * fora da URL) e a fatia `offset`/`limit`.
 */
export function pageQuery(
  filter: Readonly<Record<string, string | undefined>>,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    const text = value?.trim();
    if (text) query.set(key, text);
  }
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

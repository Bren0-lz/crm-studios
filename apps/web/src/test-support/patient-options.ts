import { listPageSchema, paginateArray } from "@crm/contracts";

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();

/**
 * Resposta de `GET /patients/options/page` (PG9) a partir dos clientes do mock: busca pelo
 * nome sem acento, ordem alfabética e a fatia pedida. `undefined` nas demais rotas.
 */
export function patientOptionsPageResponse<T extends { fullName: string }>(
  input: RequestInfo | URL,
  patients: readonly T[],
) {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );
  if (!url.pathname.endsWith("/patients/options/page")) return undefined;
  const search = fold(url.searchParams.get("search") ?? "");
  const page = listPageSchema.parse(Object.fromEntries(url.searchParams));
  return paginateArray(
    patients
      .filter((item) => !search || fold(item.fullName).includes(search))
      .sort((left, right) =>
        left.fullName.localeCompare(right.fullName, "pt-BR"),
      )
      .map((item) => ({ tags: [], ...item })),
    page,
  );
}

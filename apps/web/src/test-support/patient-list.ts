import {
  buildPatientFilterOptions,
  matchesPatientProfile,
  paginateArray,
  patientPageQuerySchema,
  patientTagKey,
  type Patient,
} from "@crm/contracts";

/** URL de uma das rotas da lista paginada de clientes (PG2). */
export function isPatientListUrl(input: RequestInfo | URL) {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );
  return /\/patients\/(page|tag-counts|filter-options)$/.test(url.pathname);
}

const fold = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/**
 * Resposta das rotas da lista de clientes (`/patients/page`, `/patients/tag-counts`,
 * `/patients/filter-options`) calculada a partir de uma lista de clientes, com os filtros
 * usados pela tela (busca, situação, cadastro, etiquetas, perfil e ordenação). Segmento e
 * "sem turma" dependem de dados da API: passe a lista já filtrada. `undefined` para as demais.
 */
export function patientListResponse(
  input: RequestInfo | URL,
  fixtures: readonly unknown[],
) {
  const patients = fixtures.map((item) => ({
    tags: [],
    status: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...(item as Partial<Patient>),
  })) as Patient[];
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    "http://localhost",
  );
  if (url.pathname.endsWith("/patients/filter-options"))
    return buildPatientFilterOptions(patients);
  if (!isPatientListUrl(input)) return undefined;
  const query = patientPageQuerySchema.parse(
    Object.fromEntries(url.searchParams),
  );
  const term = fold(query.search ?? "");
  const month = new Date().getMonth() + 1;
  const { record, ...profile } = query;
  const filtered = patients
    .filter(
      (patient) =>
        !term ||
        [
          patient.fullName,
          patient.nickname,
          patient.cpf,
          patient.email,
          patient.phone,
        ]
          .filter(Boolean)
          .some((value) => fold(value!).includes(term)),
    )
    .filter((patient) => matchesPatientProfile(patient, profile))
    .filter((patient) => !query.status || patient.status === query.status)
    .filter((patient) => {
      if (record === "with_email") return Boolean(patient.email);
      if (record === "without_email") return !patient.email;
      if (record === "birthday_month")
        return Number(patient.birthDate?.slice(5, 7)) === month;
      return true;
    })
    .filter(
      (patient) =>
        !query.tags?.length ||
        query.tags.some((tag) => patient.tags.includes(tag)),
    )
    .sort((a, b) => {
      if (query.sort === "name_desc")
        return b.fullName.localeCompare(a.fullName, "pt-BR");
      if (query.sort === "newest")
        return b.createdAt.localeCompare(a.createdAt);
      if (query.sort === "oldest")
        return a.createdAt.localeCompare(b.createdAt);
      return a.fullName.localeCompare(b.fullName, "pt-BR");
    });
  if (url.pathname.endsWith("/patients/tag-counts")) {
    const tags: Record<string, number> = {};
    const names = new Map<string, string>();
    for (const patient of filtered)
      for (const tag of new Set(patient.tags)) {
        const name = names.get(patientTagKey(tag)) ?? tag;
        names.set(patientTagKey(tag), name);
        tags[name] = (tags[name] ?? 0) + 1;
      }
    return { total: filtered.length, tags };
  }
  return paginateArray(filtered, query);
}

/**
 * Corpo para mocks que devolvem a mesma lista em toda URL: a página/contagem/opções nas rotas
 * da lista paginada de clientes e `fallback` (padrão: a própria lista) nas demais.
 */
export function patientListOr(
  input: RequestInfo | URL,
  patients: readonly unknown[],
  fallback: unknown = patients,
) {
  return isPatientListUrl(input)
    ? patientListResponse(input, patients)
    : fallback;
}

import type { PatientExportColumn, PatientProfileFilter } from "@crm/contracts";

/** Filtros e opções da exportação de clientes (`GET /patients/export`). */
export interface PatientExportParams extends PatientProfileFilter {
  format: "csv" | "xlsx";
  columns: PatientExportColumn[];
  search?: string;
  status?: "active" | "inactive";
  tags?: string[];
  birthdayMonth?: boolean;
  /** Assinantes sem turma vinculada. */
  withoutGroup?: boolean;
}

export function patientExportQuery(params: PatientExportParams) {
  const query = new URLSearchParams({
    format: params.format,
    columns: params.columns.join(","),
  });
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.status) query.set("status", params.status);
  if (params.tags?.length) query.set("tags", params.tags.join(","));
  if (params.birthdayMonth) query.set("birthdayMonth", "true");
  for (const key of [
    "city",
    "neighborhood",
    "occupation",
    "level",
    "source",
    "interest",
    "gender",
    "segment",
    "record",
  ] as const)
    if (params[key]) query.set(key, params[key]!);
  if (params.withoutGroup) query.set("withoutGroup", "true");
  return query.toString();
}

/**
 * Filtros da lista paginada de clientes (`GET /patients/page` e `GET /patients/tag-counts`).
 * Vazios ficam fora da URL.
 */
export interface PatientPageParams extends Omit<
  PatientProfileFilter,
  "record"
> {
  search?: string | undefined;
  status?: "active" | "inactive" | undefined;
  record?: "with_email" | "without_email" | "birthday_month" | undefined;
  tags?: string[] | undefined;
  withoutGroup?: boolean | undefined;
  sort?: "name_asc" | "name_desc" | "newest" | "oldest" | undefined;
}

export function patientPageQuery(
  params: PatientPageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.status) query.set("status", params.status);
  if (params.record) query.set("record", params.record);
  if (params.tags?.length) query.set("tags", params.tags.join(","));
  for (const key of [
    "city",
    "neighborhood",
    "occupation",
    "level",
    "source",
    "interest",
    "gender",
    "segment",
  ] as const)
    if (params[key]) query.set(key, params[key]!);
  if (params.withoutGroup) query.set("withoutGroup", "true");
  if (params.sort && params.sort !== "name_asc") query.set("sort", params.sort);
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

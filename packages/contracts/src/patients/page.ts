import { z } from "zod";
import {
  emptyQueryToUndefined,
  queryBoolean,
  queryList,
} from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import { patientStatusSchema } from "./model.js";
import { patientProfileFilterSchema } from "./segments.js";

/** Ordenações da lista de clientes (PG2). */
export const patientSortSchema = z.enum([
  "name_asc",
  "name_desc",
  "newest",
  "oldest",
]);
export type PatientPageSort = z.infer<typeof patientSortSchema>;

/**
 * Filtros da lista paginada de clientes (`GET /patients/page` e `GET /patients/tag-counts`).
 * Parâmetros vazios são ignorados.
 * - `search`: mesma busca de `GET /patients` (nome, apelido, CPF, e-mail, telefone, prontuário);
 * - `status`: `active` | `inactive` (ausente = todas as situações);
 * - `record`: `with_email` | `without_email` | `birthday_month` (mês atual da clínica);
 * - `tags=a,b`: cliente com **qualquer uma** das etiquetas (inclusive as automáticas);
 * - campos de perfil (`city`, `neighborhood`… como `GET /patients`) e `segment` (resolvido
 *   no servidor);
 * - `withoutGroup=true`: assinantes sem turma vinculada;
 * - `sort`: `name_asc` (padrão), `name_desc`, `newest`, `oldest`.
 */
export const patientPageFilterSchema = z.object({
  ...patientProfileFilterSchema.omit({ record: true }).shape,
  search: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(160).optional(),
  ),
  status: z.preprocess(emptyQueryToUndefined, patientStatusSchema.optional()),
  record: z.preprocess(
    emptyQueryToUndefined,
    z.enum(["with_email", "without_email", "birthday_month"]).optional(),
  ),
  tags: z.preprocess(queryList, z.array(z.string().max(40)).max(50).optional()),
  withoutGroup: queryBoolean,
  sort: z.preprocess(
    emptyQueryToUndefined,
    patientSortSchema.default("name_asc"),
  ),
});
export type PatientPageFilter = z.infer<typeof patientPageFilterSchema>;

/** Query de `GET /patients/page`: filtros + `offset`/`limit` (padrão 25). */
export const patientPageQuerySchema = patientPageFilterSchema.extend(
  listPageSchema.shape,
);
export type PatientPageQuery = z.infer<typeof patientPageQuerySchema>;

/**
 * Dados do momento da consulta, calculados na rota: dia da clínica (segmentos), horizonte de
 * renovação, mês dos aniversariantes e o dia de corte de "Pagamento atrasado" (`null` = quem
 * consulta não vê o Financeiro e a etiqueta não se aplica).
 */
export interface PatientListContext {
  today: string;
  renewalHorizon: string;
  birthMonth: number;
  overdueToday: string | null;
}

/**
 * `GET /patients/tag-counts`: quantos clientes têm cada etiqueta (chave = nome da etiqueta,
 * inclusive as automáticas) e `total` de clientes com os mesmos filtros.
 */
export interface PatientTagCounts {
  total: number;
  tags: Record<string, number>;
}

/** `GET /patients/filter-options`: valores distintos dos campos de perfil dos clientes. */
export interface PatientFilterOptions {
  city: string[];
  neighborhood: string[];
  occupation: string[];
  source: string[];
  level: string[];
  interest: string[];
}

const sorted = (values: Iterable<string | undefined>) =>
  [
    ...new Set([...values].filter((value): value is string => Boolean(value))),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

/** Valores distintos para os selects de perfil (versão em memória; o SQL usa DISTINCT). */
export function buildPatientFilterOptions(
  patients: ReadonlyArray<{
    city?: string | undefined;
    neighborhood?: string | undefined;
    occupation?: string | undefined;
    source?: string | undefined;
    level?: string | undefined;
    interests?: string[] | undefined;
  }>,
): PatientFilterOptions {
  return {
    city: sorted(patients.map((item) => item.city)),
    neighborhood: sorted(patients.map((item) => item.neighborhood)),
    occupation: sorted(patients.map((item) => item.occupation)),
    source: sorted(patients.map((item) => item.source)),
    level: sorted(patients.map((item) => item.level)),
    interest: sorted(patients.flatMap((item) => item.interests ?? [])),
  };
}

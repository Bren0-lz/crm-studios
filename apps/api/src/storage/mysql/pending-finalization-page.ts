import type {
  PendingFinalizationFilter,
  PendingFinalizationOptions,
  PendingFinalizationPageQuery,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import { branchClause } from "./helpers.js";
import {
  appointmentColumns,
  appointmentJoins,
  mapAppointment,
  type AppointmentRow,
} from "./mappers/agenda.js";
import { inJsonArray, localDate, readPage } from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/**
 * Condições dos pendentes de finalização (`appointments a` + `appointmentJoins`), como
 * `listPendingFinalizationAppointments`: `$1` clínica, `$2` agora, `$3` filiais da leitura.
 * `professionalIds` limita aos profissionais visíveis; `filter` acrescenta busca e filtros.
 */
function pendingFilterSql(
  clinicId: string,
  now: string,
  branchIds: string[] | null,
  professionalIds: readonly string[] | undefined,
  filter: PendingFinalizationFilter = {},
) {
  const params: unknown[] = [clinicId, now, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const where = [
    "a.clinic_id = $1",
    "a.deleted_at IS NULL",
    "a.status IN ('scheduled', 'confirmed')",
    "a.ends_at < $2",
    branchClause("a.branch_id", 3),
  ];
  if (professionalIds)
    where.push(
      `(a.professional_id IS NULL OR ${inJsonArray("a.professional_id", param([...professionalIds]))})`,
    );
  if (filter.search?.trim())
    where.push(
      `coalesce(p.full_name, l.full_name) COLLATE utf8mb4_unicode_ci LIKE ${param(likeTerm(filter.search.trim()))}`,
    );
  if (filter.professionalId)
    where.push(`a.professional_id = ${param(filter.professionalId)}`);
  if (filter.serviceId) where.push(`a.service_id = ${param(filter.serviceId)}`);
  if (filter.status) where.push(`a.status = ${param(filter.status)}`);
  if (filter.from)
    where.push(`${localDate("a.starts_at")} >= ${param(filter.from)}`);
  if (filter.to)
    where.push(`${localDate("a.starts_at")} <= ${param(filter.to)}`);
  return { where: where.join(" AND "), params };
}

const byName = (
  left: { id: string; name: string },
  right: { id: string; name: string },
) =>
  left.name.localeCompare(right.name, "pt-BR") ||
  left.id.localeCompare(right.id);

/** Atendimentos a finalizar paginados (PG8): busca, filtros, contagem e página no SQL. */
export function createPendingFinalizationPageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  return {
    async listPendingFinalizationPage(
      clinicId: string,
      now: string,
      query: PendingFinalizationPageQuery,
      professionalIds?: readonly string[],
    ) {
      const { offset, limit, ...filter } = query;
      const { where, params } = pendingFilterSql(
        clinicId,
        now,
        repositoryContext.branchReadIds(),
        professionalIds,
        filter,
      );
      const page = await readPage<AppointmentRow>(repositoryContext.pool, {
        countSql: `SELECT COUNT(*) AS total FROM appointments a ${appointmentJoins} WHERE ${where}`,
        rowsSql: `SELECT ${appointmentColumns} FROM appointments a ${appointmentJoins}
          WHERE ${where} ORDER BY a.starts_at, a.id`,
        params,
        page: { offset, limit },
      });
      return { ...page, items: page.items.map(mapAppointment) };
    },

    async getPendingFinalizationOptions(
      clinicId: string,
      now: string,
      professionalIds?: readonly string[],
    ): Promise<PendingFinalizationOptions> {
      const { where, params } = pendingFilterSql(
        clinicId,
        now,
        repositoryContext.branchReadIds(),
        professionalIds,
      );
      const [count, professionals, services] = await Promise.all([
        repositoryContext.pool.query<{ total: unknown }>(
          `SELECT COUNT(*) AS total FROM appointments a ${appointmentJoins} WHERE ${where}`,
          params,
        ),
        repositoryContext.pool.query<{ id: string; name: string }>(
          `SELECT DISTINCT pr.id, pr.full_name AS name FROM appointments a ${appointmentJoins}
           WHERE ${where}`,
          params,
        ),
        repositoryContext.pool.query<{ id: string; name: string }>(
          `SELECT DISTINCT s.id, s.name FROM appointments a ${appointmentJoins}
           WHERE ${where}`,
          params,
        ),
      ]);
      return {
        total: Number(count.rows[0]?.total ?? 0),
        professionals: professionals.rows
          .map(({ id, name }) => ({ id, name }))
          .sort(byName),
        services: services.rows
          .map(({ id, name }) => ({ id, name }))
          .sort(byName),
      };
    },
  };
}

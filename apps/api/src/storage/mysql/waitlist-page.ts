import {
  waitlistKindLabels,
  type WaitlistDemand,
  type WaitlistKind,
  type WaitlistPageFilter,
  type WaitlistPageQuery,
  type WaitlistPageRow,
  type WaitlistSummary,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import { branchClause } from "./helpers.js";
import {
  groupEnrollmentColumns,
  mapGroupClass,
  mapGroupEnrollment,
  type GroupClassRow,
  type GroupEnrollmentRow,
} from "./mappers/agenda.js";
import { inJsonArray, readPage } from "./sql.js";
import {
  mapWaitlistEntry,
  waitlistColumns,
  waitlistFrom,
  type EntryRow,
} from "./waitlist.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

const active = "('waiting', 'contacted')";

/** Turmas com as contagens de matrículas (como `getGroupWorkspace`). */
const groupColumns = `g.id,g.clinic_id AS "clinicId",g.name,g.sequence,g.service_id AS "serviceId",
  g.professional_id AS "professionalId",g.room_id AS "roomId",g.capacity,g.weekly_slots AS "weeklySlots",
  s.name AS "serviceName",p.full_name AS "professionalName",r.name AS "roomName",g.active,
  g.created_at AS "createdAt",COUNT(CASE WHEN e.status='active' THEN e.id END) AS "activeEnrollments",
  COUNT(CASE WHEN e.status='waitlisted' THEN e.id END) AS "waitlistCount"`;
const groupFrom = `group_classes g JOIN services s ON s.id=g.service_id
  JOIN professionals p ON p.id=g.professional_id JOIN rooms r ON r.id=g.room_id
  LEFT JOIN group_enrollments e ON e.group_id=g.id`;

/**
 * As duas partes da lista em SQL: entradas (`waitlist_entries w` + `patients p`) e espera
 * das turmas (`group_enrollments e` + `group_classes g` + `patients p`). `$1` clínica, `$2`
 * filiais da leitura. Cada parte devolve as chaves de ordenação; `null` = parte vazia.
 */
function waitlistFilterSql(
  clinicId: string,
  branchIds: string[] | null,
  filter: WaitlistPageFilter,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const status = filter.status ?? "queue";
  const entries = ["w.clinic_id = $1", branchClause("w.branch_id", 2)];
  const groups = [
    "e.clinic_id = $1",
    branchClause("g.branch_id", 2),
    "e.status = 'waitlisted'",
  ];
  if (status === "queue") entries.push(`w.status IN ${active}`);
  else if (status !== "all") entries.push(`w.status = ${param(status)}`);
  let withGroups = ["all", "queue", "waiting"].includes(status);
  if (filter.item) {
    const [kind, itemId] = filter.item.split(":") as [WaitlistKind, string];
    const item = param(itemId);
    if (kind === "service") {
      entries.push(`w.kind = 'service' AND w.service_id = ${item}`);
      groups.push(`g.service_id = ${item}`);
    } else {
      entries.push(`w.kind = 'product' AND w.product_id = ${item}`);
      withGroups = false;
    }
  }
  if (filter.search?.trim()) {
    const term = param(likeTerm(filter.search.trim()));
    entries.push(`p.full_name COLLATE utf8mb4_unicode_ci LIKE ${term}`);
    groups.push(`p.full_name COLLATE utf8mb4_unicode_ci LIKE ${term}`);
  }
  const entryPart = `SELECT 'entry' AS type, w.id, 0 AS part,
      CAST('' AS CHAR(191)) COLLATE utf8mb4_unicode_ci AS sortName, 0 AS sortPosition,
      w.created_at AS sortTime
    FROM waitlist_entries w JOIN patients p ON p.id = w.patient_id
    WHERE ${entries.join(" AND ")}`;
  const groupPart = `SELECT 'group' AS type, e.id, 1 AS part,
      CAST(g.name AS CHAR(191)) COLLATE utf8mb4_unicode_ci AS sortName,
      coalesce(e.queue_position, 0) AS sortPosition, e.enrolled_at AS sortTime
    FROM group_enrollments e JOIN group_classes g ON g.id = e.group_id
      JOIN patients p ON p.id = e.patient_id
    WHERE ${groups.join(" AND ")}`;
  return {
    union: withGroups ? `${entryPart} UNION ALL ${groupPart}` : entryPart,
    params,
  };
}

/** Posição na fila do item (como `waitlistPosition`), só para quem está na fila. */
const positionColumn = `CASE WHEN w.status IN ${active} THEN 1 + (
  SELECT COUNT(*) FROM waitlist_entries o
  WHERE o.clinic_id = w.clinic_id AND ${branchClause("o.branch_id", 2)}
    AND o.status IN ${active} AND o.kind = w.kind
    AND o.service_id <=> w.service_id AND o.product_id <=> w.product_id
    AND (o.created_at < w.created_at OR (o.created_at = w.created_at AND o.id < w.id))
) END AS "position"`;

interface DemandRow {
  kind: WaitlistKind;
  itemId: string;
  itemName: string;
  total: number | string;
  waiting: number | string;
  contacted: number | string;
  oldestSince: Date;
}

/** Lista de espera paginada e resumo (PG8): filtros, ordem, contagens e procura no SQL. */
export function createWaitlistPageRepository(context: MysqlRepositoryContext) {
  async function loadRows(
    clinicId: string,
    branchIds: string[] | null,
    keys: { type: "entry" | "group"; id: string }[],
  ): Promise<WaitlistPageRow[]> {
    const entryIds = keys
      .filter((key) => key.type === "entry")
      .map((key) => key.id);
    const enrollmentIds = keys
      .filter((key) => key.type === "group")
      .map((key) => key.id);
    const [entries, enrollments] = await Promise.all([
      entryIds.length
        ? context.pool.query<EntryRow & { position: number | string | null }>(
            `SELECT ${waitlistColumns}, ${positionColumn} FROM ${waitlistFrom}
             WHERE w.clinic_id = $1 AND ${inJsonArray("w.id", "$3")}`,
            [clinicId, branchIds, entryIds],
          )
        : null,
      enrollmentIds.length
        ? context.pool.query<GroupEnrollmentRow>(
            `SELECT ${groupEnrollmentColumns} FROM group_enrollments e
             JOIN patients p ON p.id = e.patient_id
             WHERE e.clinic_id = $1 AND ${inJsonArray("e.id", "$2")}`,
            [clinicId, enrollmentIds],
          )
        : null,
    ]);
    const groupIds = [
      ...new Set(enrollments?.rows.map((row) => row.groupId) ?? []),
    ];
    const groups = groupIds.length
      ? await context.pool.query<GroupClassRow>(
          `SELECT ${groupColumns} FROM ${groupFrom}
           WHERE g.clinic_id = $1 AND ${inJsonArray("g.id", "$2")}
           GROUP BY g.id, s.name, p.full_name, r.name`,
          [clinicId, groupIds],
        )
      : null;
    const entryById = new Map(
      entries?.rows.map(({ position, ...row }) => [
        row.id,
        {
          // A posição vem numa coluna à parte e não faz parte da entrada.
          entry: mapWaitlistEntry(row),
          position: position === null ? null : Number(position),
        },
      ]) ?? [],
    );
    const groupById = new Map(
      groups?.rows.map((row) => [row.id, mapGroupClass(row)]) ?? [],
    );
    const enrollmentById = new Map(
      enrollments?.rows.map((row) => [row.id, mapGroupEnrollment(row)]) ?? [],
    );
    return keys.flatMap((key): WaitlistPageRow[] => {
      if (key.type === "entry") {
        const found = entryById.get(key.id);
        return found ? [{ type: "entry", ...found }] : [];
      }
      const enrollment = enrollmentById.get(key.id);
      const group = enrollment && groupById.get(enrollment.groupId);
      return enrollment && group
        ? [{ type: "group", item: { enrollment, group } }]
        : [];
    });
  }

  return {
    async listWaitlistPage(clinicId: string, query: WaitlistPageQuery) {
      const { offset, limit, ...filter } = query;
      const branchIds = context.branchReadIds();
      const { union, params } = waitlistFilterSql(clinicId, branchIds, filter);
      const page = await readPage<{ type: "entry" | "group"; id: string }>(
        context.pool,
        {
          countSql: `SELECT COUNT(*) AS total FROM (${union}) rows_`,
          rowsSql: `SELECT type, id FROM (${union}) rows_
            ORDER BY part, sortName, sortPosition, sortTime, id`,
          params,
          page: { offset, limit },
        },
      );
      return {
        ...page,
        items: await loadRows(clinicId, branchIds, page.items),
      };
    },

    async getWaitlistSummary(clinicId: string): Promise<WaitlistSummary> {
      const branchIds = context.branchReadIds();
      const params = [clinicId, branchIds];
      const entryWhere = `w.clinic_id = $1 AND ${branchClause("w.branch_id", 2)}`;
      const groupWhere = `e.clinic_id = $1 AND ${branchClause("g.branch_id", 2)} AND e.status = 'waitlisted'`;
      const [entryDemand, groupDemand, entryItems, groupItems, totals] =
        await Promise.all([
          context.pool.query<DemandRow>(
            `SELECT w.kind, coalesce(w.service_id, w.product_id) AS "itemId",
               COALESCE(s.name, pr.name) AS "itemName", COUNT(*) AS total,
               SUM(CASE WHEN w.status = 'waiting' THEN 1 ELSE 0 END) AS waiting,
               SUM(CASE WHEN w.status = 'contacted' THEN 1 ELSE 0 END) AS contacted,
               MIN(w.created_at) AS "oldestSince"
             FROM ${waitlistFrom}
             WHERE ${entryWhere} AND w.status IN ${active}
             GROUP BY w.kind, coalesce(w.service_id, w.product_id), COALESCE(s.name, pr.name)`,
            params,
          ),
          // Espera das turmas: uma vez por cliente e serviço (a primeira na ordem da lista),
          // e só se o cliente ainda não está na fila do serviço pela lista.
          context.pool.query<DemandRow>(
            `SELECT 'service' AS kind, ranked.serviceId AS "itemId",
               ranked.serviceName AS "itemName", COUNT(*) AS total, COUNT(*) AS waiting,
               0 AS contacted, MIN(ranked.enrolledAt) AS "oldestSince"
             FROM (
               SELECT g.service_id AS serviceId, s.name AS serviceName,
                 e.enrolled_at AS enrolledAt,
                 ROW_NUMBER() OVER (PARTITION BY g.service_id, e.patient_id
                   ORDER BY g.name, coalesce(e.queue_position, 0), e.enrolled_at, e.id) AS rn
               FROM group_enrollments e JOIN group_classes g ON g.id = e.group_id
                 JOIN services s ON s.id = g.service_id
               WHERE ${groupWhere}
                 AND NOT EXISTS (SELECT 1 FROM waitlist_entries w
                   WHERE w.clinic_id = e.clinic_id AND ${branchClause("w.branch_id", 2)}
                     AND w.status IN ${active} AND w.kind = 'service'
                     AND w.service_id = g.service_id AND w.patient_id = e.patient_id)
             ) ranked
             WHERE ranked.rn = 1
             GROUP BY ranked.serviceId, ranked.serviceName`,
            params,
          ),
          context.pool.query<{
            kind: WaitlistKind;
            itemId: string;
            itemName: string;
          }>(
            `SELECT DISTINCT w.kind, coalesce(w.service_id, w.product_id) AS "itemId",
               COALESCE(s.name, pr.name) AS "itemName"
             FROM ${waitlistFrom} WHERE ${entryWhere}`,
            params,
          ),
          context.pool.query<{ itemId: string; itemName: string }>(
            `SELECT DISTINCT g.service_id AS "itemId", s.name AS "itemName"
             FROM group_enrollments e JOIN group_classes g ON g.id = e.group_id
               JOIN services s ON s.id = g.service_id
             WHERE ${groupWhere}`,
            params,
          ),
          context.pool.query<{ entries: unknown; waitlisted: unknown }>(
            `SELECT
               (SELECT COUNT(*) FROM waitlist_entries w WHERE ${entryWhere}) AS entries,
               (SELECT COUNT(*) FROM group_enrollments e
                  JOIN group_classes g ON g.id = e.group_id WHERE ${groupWhere}) AS waitlisted`,
            params,
          ),
        ]);
      const demand = new Map<string, WaitlistDemand>();
      for (const row of [...entryDemand.rows, ...groupDemand.rows]) {
        const key = `${row.kind}:${row.itemId}`;
        const since = new Date(row.oldestSince).toISOString();
        const current = demand.get(key);
        if (current) {
          current.total += Number(row.total);
          current.waiting += Number(row.waiting);
          current.contacted += Number(row.contacted);
          if (since < current.oldestSince) current.oldestSince = since;
        } else
          demand.set(key, {
            key,
            kind: row.kind,
            itemId: row.itemId,
            itemName: row.itemName,
            total: Number(row.total),
            waiting: Number(row.waiting),
            contacted: Number(row.contacted),
            oldestSince: since,
          });
      }
      const items = new Map<string, string>();
      for (const row of entryItems.rows)
        items.set(
          `${row.kind}:${row.itemId}`,
          `${row.itemName} (${waitlistKindLabels[row.kind].toLowerCase()})`,
        );
      for (const row of groupItems.rows)
        items.set(
          `service:${row.itemId}`,
          `${row.itemName} (${waitlistKindLabels.service.toLowerCase()})`,
        );
      return {
        demand: [...demand.values()].sort(
          (left, right) =>
            right.total - left.total ||
            left.oldestSince.localeCompare(right.oldestSince) ||
            left.itemName.localeCompare(right.itemName, "pt-BR"),
        ),
        items: [...items.entries()]
          .map(([key, label]) => ({ key, label }))
          .sort(
            (left, right) =>
              left.label.localeCompare(right.label, "pt-BR") ||
              left.key.localeCompare(right.key),
          ),
        total:
          Number(totals.rows[0]?.entries ?? 0) +
          Number(totals.rows[0]?.waitlisted ?? 0),
      };
    },
  };
}

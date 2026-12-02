import {
  INCOMPLETE_REGISTRATION_TAG,
  INVALID_CPF_TAG,
  isAutomaticPatientTag,
  MISSING_CPF_TAG,
  MISSING_EMAIL_TAG,
  MISSING_PHONE_TAG,
  OVERDUE_PAYMENT_TAG,
  patientTagKey,
  type PatientFilterOptions,
  type PatientListContext,
  type PatientPageFilter,
  type PatientPageQuery,
  type PatientTagCounts,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import {
  branchClause,
  mapPatient,
  patientColumns,
  phoneSearchDigits,
  type PatientRow,
} from "./helpers.js";
import { localToday, readPage } from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/** Texto vazio (nulo ou só espaços). */
const blank = (column: string) => `TRIM(coalesce(${column}, '')) = ''`;

/** Campo do perfil (JSON) comparado sem maiúsculas nem acentos. */
const profileText = (key: string) =>
  `CONVERT(coalesce(JSON_VALUE(p.profile, '$.${key}'), '') USING utf8mb4) COLLATE utf8mb4_unicode_ci`;

/**
 * Etiquetas automáticas em SQL (mesmas regras de `withAutomaticPatientTags`): a lista já
 * exclui clientes mesclados. "Pagamento atrasado" usa a regra de `listOverduePatientIds`.
 */
const automaticTagConditions = (overdueParameter: string | null) => ({
  [OVERDUE_PAYMENT_TAG]: overdueParameter
    ? `EXISTS (SELECT 1 FROM receivables r WHERE r.clinic_id = p.clinic_id
         AND r.patient_id = p.id AND r.status = 'open' AND r.due_date < ${overdueParameter})`
    : "FALSE",
  [INVALID_CPF_TAG]: `(${blank("p.cpf")} AND NOT ${blank("p.imported_invalid_cpf")})`,
  [MISSING_CPF_TAG]: `(${blank("p.cpf")} AND ${blank("p.imported_invalid_cpf")})`,
  [MISSING_PHONE_TAG]: blank("p.phone"),
  [INCOMPLETE_REGISTRATION_TAG]: `(p.imported_at IS NOT NULL AND (${blank("p.whatsapp")}
      OR ${blank("p.emergency_contact_name")}
      OR (${blank("p.emergency_contact_phone")} AND ${blank("p.emergency_contact_whatsapp")})))`,
  [MISSING_EMAIL_TAG]: `(p.imported_at IS NOT NULL AND ${blank("p.email")})`,
});

/**
 * Versão SQL dos filtros da lista de clientes (`patients p`). `$1` é a clínica e `$2` as
 * filiais da leitura (planos, turmas e financeiro dos segmentos); os demais parâmetros entram
 * na ordem dos filtros usados.
 */
function patientFilterSql(
  clinicId: string,
  branchIds: string[] | null,
  filter: PatientPageFilter,
  context: PatientListContext,
) {
  const params: unknown[] = [clinicId, branchIds];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const conditions = [
    "p.clinic_id = $1",
    "p.merged_into_patient_id IS NULL",
    "p.deleted_at IS NULL",
  ];
  const term = filter.search?.trim() ?? "";
  if (term) {
    // Mesma busca de `listPatients`: a colação ignora maiúsculas e acentos.
    const text = param(term),
      folded = param(term.normalize("NFD").replace(/[̀-ͯ]/g, "")),
      phone = param(phoneSearchDigits(term)),
      cpf = param(/^[\d\s.-]+$/.test(term) ? term.replace(/\D/g, "") : "");
    conditions.push(`(
      p.full_name LIKE '%' || ${text} || '%' OR coalesce(p.cpf, '') LIKE '%' || ${text} || '%'
      OR p.full_name LIKE '%' || ${folded} || '%'
      OR CONVERT(coalesce(JSON_VALUE(p.profile, '$.nickname'), '') USING utf8mb4) COLLATE utf8mb4_unicode_ci LIKE '%' || ${folded} || '%'
      OR coalesce(p.email, '') LIKE '%' || ${text} || '%' OR p.phone LIKE '%' || ${text} || '%'
      OR (${phone} <> '' AND (p.phone LIKE '%' || ${phone} || '%' OR coalesce(p.whatsapp, '') LIKE '%' || ${phone} || '%'))
      OR (${cpf} <> '' AND REGEXP_REPLACE(coalesce(p.cpf, ''), '[^0-9]', '') LIKE '%' || ${cpf} || '%')
      OR p.record_number LIKE '%' || ${text} || '%'
    )`);
  }
  if (filter.status) conditions.push(`p.status = ${param(filter.status)}`);
  if (filter.record === "with_email")
    conditions.push(`NOT ${blank("p.email")}`);
  if (filter.record === "without_email") conditions.push(blank("p.email"));
  if (filter.record === "birthday_month")
    conditions.push(`MONTH(p.birth_date) = ${param(context.birthMonth)}`);
  for (const key of [
    "city",
    "neighborhood",
    "occupation",
    "level",
    "source",
  ] as const) {
    const value = filter[key];
    if (value)
      conditions.push(`${profileText(key)} LIKE ${param(likeTerm(value))}`);
  }
  if (filter.interest)
    conditions.push(
      `JSON_CONTAINS(coalesce(JSON_EXTRACT(p.profile, '$.interests'), '[]'), JSON_QUOTE(${param(filter.interest)}))`,
    );
  if (filter.gender)
    conditions.push(
      `JSON_VALUE(p.profile, '$.gender') = ${param(filter.gender)}`,
    );
  const overdue = context.overdueToday ? param(context.overdueToday) : null;
  const automatic = automaticTagConditions(overdue);
  if (filter.tags?.length)
    conditions.push(
      `(${filter.tags
        .map((tag) => {
          const name = Object.keys(automatic).find(
            (item) => patientTagKey(item) === patientTagKey(tag),
          ) as keyof typeof automatic | undefined;
          return name
            ? automatic[name]
            : `JSON_CONTAINS(p.tags, JSON_QUOTE(${param(tag)}))`;
        })
        .join(" OR ")})`,
    );
  if (filter.withoutGroup)
    // Mesma regra de `listSubscriberIdsWithoutGroup`.
    conditions.push(`EXISTS (
      SELECT 1 FROM patient_plans pp
      WHERE pp.clinic_id = p.clinic_id AND pp.patient_id = p.id AND pp.deleted_at IS NULL
        AND pp.status = 'active' AND pp.kind <> 'single'
        AND (pp.valid_until IS NULL OR pp.valid_until >= ${localToday()})
        AND NOT EXISTS (
          SELECT 1 FROM group_enrollments e
          JOIN group_classes g ON g.id = e.group_id AND g.clinic_id = e.clinic_id
          WHERE e.clinic_id = p.clinic_id AND e.patient_id = p.id
            AND e.status = 'active' AND g.active
            AND EXISTS (SELECT 1 FROM patient_plan_services x WHERE x.plan_id = pp.id AND x.service_id = g.service_id)
        )
    )`);
  if (filter.segment) {
    // Mesmas regras de `clientSegments`, nas filiais da leitura.
    const today = param(context.today);
    const currentPlan = (extra = "") => `EXISTS (
      SELECT 1 FROM patient_plans sp
      WHERE sp.clinic_id = p.clinic_id AND sp.patient_id = p.id AND sp.deleted_at IS NULL
        AND sp.status = 'active' AND sp.valid_from <= ${today}
        AND (sp.valid_until IS NULL OR sp.valid_until >= ${today})
        AND ${branchClause("sp.branch_id", 2)} ${extra})`;
    const openReceivable = (extra = "") => `EXISTS (
      SELECT 1 FROM receivables sr
      WHERE sr.clinic_id = p.clinic_id AND sr.patient_id = p.id AND sr.status = 'open'
        AND ${branchClause("sr.branch_id", 2)} ${extra})`;
    const segments: Record<
      NonNullable<PatientPageFilter["segment"]>,
      () => string
    > = {
      active_plan: () => currentPlan(),
      no_plan: () => `NOT ${currentPlan()}`,
      renewal: () =>
        currentPlan(
          `AND sp.valid_until IS NOT NULL AND sp.valid_until <= ${param(context.renewalHorizon)}`,
        ),
      replacement: () => `EXISTS (
        SELECT 1 FROM replacement_credits rc
        JOIN group_sessions gs ON gs.id = rc.source_session_id AND gs.clinic_id = rc.clinic_id
        JOIN group_classes g ON g.id = gs.group_id
        WHERE rc.clinic_id = p.clinic_id AND rc.patient_id = p.id AND rc.status = 'available'
          AND ${branchClause("g.branch_id", 2)})`,
      waiting: () => `EXISTS (
        SELECT 1 FROM group_enrollments e
        JOIN group_classes g ON g.id = e.group_id
        WHERE e.clinic_id = p.clinic_id AND e.patient_id = p.id AND e.status = 'waitlisted'
          AND ${branchClause("g.branch_id", 2)})`,
      pending: () => openReceivable(),
      overdue: () => openReceivable(`AND sr.due_date < ${today}`),
    };
    conditions.push(segments[filter.segment]());
  }
  return { where: conditions.join(" AND "), params, param, automatic };
}

const orderBy: Record<PatientPageFilter["sort"], string> = {
  name_asc: "p.full_name, p.id",
  name_desc: "p.full_name DESC, p.id DESC",
  newest: "p.created_at DESC, p.id DESC",
  oldest: "p.created_at, p.id",
};

/** Lista paginada de clientes (PG2): filtros, contagem e página no banco. */
export function createPatientPageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  return {
    async listPatientPage(
      clinicId: string,
      query: PatientPageQuery,
      context: PatientListContext,
    ) {
      const { offset, limit, ...filter } = query;
      const sql = patientFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
        context,
      );
      const page = await readPage<PatientRow>(repositoryContext.pool, {
        countSql: `SELECT COUNT(*) AS total FROM patients p WHERE ${sql.where}`,
        rowsSql: `SELECT ${patientColumns} FROM patients p WHERE ${sql.where} ORDER BY ${orderBy[filter.sort]}`,
        params: sql.params,
        page: { offset, limit },
      });
      return { ...page, items: page.items.map(mapPatient) };
    },

    async countPatientTags(
      clinicId: string,
      filter: PatientPageFilter,
      context: PatientListContext,
    ): Promise<PatientTagCounts> {
      const sql = patientFilterSql(
        clinicId,
        repositoryContext.branchReadIds(),
        filter,
        context,
      );
      const automatic = Object.entries(sql.automatic);
      const [totals, manual] = await Promise.all([
        repositoryContext.pool.query<Record<string, unknown>>(
          `SELECT COUNT(*) AS total${automatic
            .map(
              ([, condition], index) =>
                `, SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END) AS "tag${index}"`,
            )
            .join("")}
           FROM patients p WHERE ${sql.where}`,
          sql.params,
        ),
        repositoryContext.pool.query<{ name: string; total: unknown }>(
          `SELECT jt.name AS name, COUNT(DISTINCT p.id) AS total
           FROM patients p
           CROSS JOIN JSON_TABLE(p.tags, '$[*]' COLUMNS (name VARCHAR(191) PATH '$')) AS jt
           WHERE ${sql.where}
           GROUP BY jt.name`,
          sql.params,
        ),
      ]);
      const row = totals.rows[0] ?? {};
      const tags: Record<string, number> = {};
      // Cópias gravadas das automáticas não contam: valem só as calculadas.
      for (const item of manual.rows)
        if (!isAutomaticPatientTag(item.name)) {
          const name =
            Object.keys(tags).find(
              (other) => patientTagKey(other) === patientTagKey(item.name),
            ) ?? item.name;
          tags[name] = (tags[name] ?? 0) + Number(item.total);
        }
      automatic.forEach(([name], index) => {
        const count = Number(row[`tag${index}`] ?? 0);
        if (count) tags[name] = count;
      });
      return { total: Number(row.total ?? 0), tags };
    },

    async listPatientFilterOptions(
      clinicId: string,
    ): Promise<PatientFilterOptions> {
      const scope = `p.clinic_id = $1 AND p.merged_into_patient_id IS NULL AND p.deleted_at IS NULL`;
      const distinct = async (expression: string, from = "patients p") =>
        (
          await repositoryContext.pool.query<{ value: string }>(
            `SELECT DISTINCT ${expression} AS value FROM ${from}
             WHERE ${scope} AND coalesce(${expression}, '') <> ''`,
            [clinicId],
          )
        ).rows
          .map((row) => row.value)
          .sort((a, b) => a.localeCompare(b, "pt-BR"));
      const profile = (key: string) =>
        distinct(`JSON_VALUE(p.profile, '$.${key}')`);
      const [city, neighborhood, occupation, source, level, interest] =
        await Promise.all([
          profile("city"),
          profile("neighborhood"),
          profile("occupation"),
          profile("source"),
          profile("level"),
          distinct(
            "interests.item",
            "patients p CROSS JOIN JSON_TABLE(CASE WHEN JSON_TYPE(JSON_EXTRACT(p.profile, '$.interests')) = 'ARRAY' THEN JSON_EXTRACT(p.profile, '$.interests') ELSE '[]' END, '$[*]' COLUMNS (item VARCHAR(255) PATH '$')) AS interests",
          ),
        ]);
      return { city, neighborhood, occupation, source, level, interest };
    },
  };
}

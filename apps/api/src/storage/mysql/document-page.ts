import {
  documentSearchTerms,
  type DocumentFilterOptions,
  type DocumentPageFilter,
  type DocumentPageQuery,
  type DocumentSituation,
  type IssuedDocumentSummary,
  type ListPage,
} from "@crm/contracts";
import type { MysqlRepositoryContext } from "./context.js";
import {
  issuedDocumentColumns,
  issuedDocumentJoins,
  mapIssuedDocument,
  type IssuedDocumentRow,
} from "./helpers.js";
import { issuedDocumentSignatureLinkColumn } from "./mappers/contracts.js";
import { readPage } from "./sql.js";

/** Termo para `LIKE` sem curingas do usuário. */
const likeTerm = (value: string) =>
  `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/** Título, quem assina e modelo numa colação que ignora maiúsculas e acentos. */
const searchText = `CONVERT(CONCAT_WS(' ', d.title, COALESCE(p.full_name, s.name), d.template_name)
  USING utf8mb4) COLLATE utf8mb4_unicode_ci`;

/**
 * Colunas da linha da lista: as de `issuedDocumentColumns` sem o texto preservado, o conteúdo
 * e a identidade visual. O corpo do modelo só vem para documento antigo sem
 * `requires_patient_cpf` gravado (como em `mapIssuedDocument`).
 */
const summaryColumns = `
  d.requires_patient_cpf AS "requiresPatientCpf", p.cpf AS "patientCpf",
  CASE WHEN d.requires_patient_cpf IS NULL THEN dt.body END AS "templateBody",
  CASE WHEN d.requires_patient_cpf IS NULL THEN dt.content END AS "templateContent",
  d.id, d.clinic_id AS "clinicId", d.template_id AS "templateId",
  d.patient_id AS "patientId", d.supplier_id AS "supplierId", d.plan_id AS "planId",
  d.professional_id AS "professionalId", d.title,
  d.template_name AS "templateName", d.template_version AS "templateVersion",
  COALESCE(p.full_name, s.name) AS "patientName", pp.name AS "planName",
  d.manual_signature AS "manualSignature", d.status,
  d.issued_at AS "issuedAt", d.cancelled_at AS "cancelledAt",
  d.cancellation_reason AS "cancellationReason",
  d.created_at AS "createdAt", d.updated_at AS "updatedAt",
  ${issuedDocumentSignatureLinkColumn}
`;

// Situação da lista (`documentSituation`): `sl` é o link de assinatura do documento.
const open = "d.status NOT IN ('draft', 'cancelled')";
const linkPending = `(${open} AND d.manual_signature IS NULL
  AND sl.id IS NOT NULL AND sl.signed_at IS NULL)`;
const situationCondition: Record<DocumentSituation, string> = {
  draft: "d.status = 'draft'",
  cancelled: "d.status = 'cancelled'",
  signed: `(${open} AND (d.manual_signature IS NOT NULL OR sl.signed_at IS NOT NULL))`,
  link_active: `(${linkPending} AND sl.expires_at > NOW(6))`,
  link_expired: `(${linkPending} AND sl.expires_at <= NOW(6))`,
  issued: `(${open} AND d.manual_signature IS NULL AND sl.id IS NULL)`,
};

const from = `FROM issued_documents d
  ${issuedDocumentJoins}
  LEFT JOIN document_signature_links sl
    ON sl.clinic_id = d.clinic_id AND sl.document_id = d.id`;

function documentWhere(clinicId: string, filter: DocumentPageFilter) {
  const params: unknown[] = [clinicId];
  const param = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const conditions = ["d.clinic_id = $1"];
  if (filter.patientId)
    conditions.push(`d.patient_id = ${param(filter.patientId)}`);
  if (filter.situation) conditions.push(situationCondition[filter.situation]);
  if (filter.template)
    conditions.push(`d.template_name = ${param(filter.template)}`);
  // Os termos já vêm sem acento: a colação compara também o texto acentuado do banco.
  for (const term of documentSearchTerms(filter.search).slice(0, 20))
    conditions.push(`${searchText} LIKE ${param(likeTerm(term))}`);
  return { params, where: conditions.join(" AND ") };
}

/** Documentos paginados (PG6): filtros, contagem e página no banco, sem o texto. */
export function createDocumentPageRepository(
  repositoryContext: MysqlRepositoryContext,
) {
  return {
    async getIssuedDocument(clinicId: string, documentId: string) {
      const result = await repositoryContext.pool.query<IssuedDocumentRow>(
        `SELECT ${issuedDocumentColumns}
         FROM issued_documents d
         ${issuedDocumentJoins}
         WHERE d.clinic_id = $1 AND d.id = $2`,
        [clinicId, documentId],
      );
      const row = result.rows[0];
      return row ? mapIssuedDocument(row) : null;
    },

    async listIssuedDocumentPage(
      clinicId: string,
      query: DocumentPageQuery,
    ): Promise<ListPage<IssuedDocumentSummary>> {
      const { params, where } = documentWhere(clinicId, query);
      const page = await readPage<IssuedDocumentRow>(repositoryContext.pool, {
        countSql: `SELECT COUNT(*) AS total ${from} WHERE ${where}`,
        rowsSql: `SELECT ${summaryColumns} ${from} WHERE ${where}
          ORDER BY d.created_at DESC, d.id DESC`,
        params,
        page: query,
      });
      return {
        ...page,
        items: page.items.map((row) => {
          const document: Partial<ReturnType<typeof mapIssuedDocument>> =
            mapIssuedDocument({
              ...row,
              snapshotBody: "",
              snapshotContent: null,
              branding: null,
            });
          delete document.snapshotBody;
          return document as IssuedDocumentSummary;
        }),
      };
    },

    async getDocumentFilterOptions(
      clinicId: string,
      filter: Pick<DocumentPageFilter, "patientId">,
    ): Promise<DocumentFilterOptions> {
      const { params, where } = documentWhere(clinicId, {
        patientId: filter.patientId,
      });
      const [count, names] = await Promise.all([
        repositoryContext.pool.query<{ total: unknown }>(
          `SELECT COUNT(*) AS total FROM issued_documents d WHERE ${where}`,
          params,
        ),
        repositoryContext.pool.query<{ name: string }>(
          `SELECT DISTINCT d.template_name AS name
           FROM issued_documents d WHERE ${where}`,
          params,
        ),
      ]);
      return {
        total: Number(count.rows[0]?.total ?? 0),
        templateNames: names.rows
          .map((row) => row.name)
          .sort((a, b) => a.localeCompare(b, "pt-BR")),
      };
    },
  };
}

import { z } from "zod";
import { emptyQueryToUndefined } from "../common/model.js";
import { listPageSchema } from "../common/pagination.js";
import { signatureLinkExpired } from "./model.js";
import type { IssuedDocument } from "./types.js";

/** Situação do documento na lista: junta a situação da emissão e a da assinatura. */
export const documentSituationSchema = z.enum([
  "draft",
  "issued",
  "link_active",
  "link_expired",
  "signed",
  "cancelled",
]);
export type DocumentSituation = z.infer<typeof documentSituationSchema>;

export function documentSituation(
  document: Pick<
    IssuedDocument,
    "status" | "manualSignature" | "signatureLink"
  >,
  at: Date = new Date(),
): DocumentSituation {
  if (document.status === "cancelled") return "cancelled";
  if (document.status === "draft") return "draft";
  if (document.manualSignature || document.signatureLink?.signedAt)
    return "signed";
  if (document.signatureLink)
    return signatureLinkExpired(document.signatureLink, at)
      ? "link_expired"
      : "link_active";
  return "issued";
}

/**
 * Filtros da lista paginada de documentos (`GET /documents/page`). Parâmetros vazios são
 * ignorados.
 * - `search`: título, cliente/fornecedor ou modelo, sem acentos nem maiúsculas; cada palavra
 *   precisa aparecer;
 * - `situation`: situação da lista (`documentSituation`);
 * - `template`: nome do modelo gravado no documento;
 * - `patientId`: só os documentos do cliente.
 */
export const documentPageFilterSchema = z.object({
  search: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(160).optional(),
  ),
  situation: z.preprocess(
    emptyQueryToUndefined,
    documentSituationSchema.optional(),
  ),
  template: z.preprocess(
    emptyQueryToUndefined,
    z.string().trim().max(191).optional(),
  ),
  patientId: z.preprocess(emptyQueryToUndefined, z.uuid().optional()),
});
export type DocumentPageFilter = z.infer<typeof documentPageFilterSchema>;

/** Query de `GET /documents/page`: filtros + `offset`/`limit` (padrão 25). */
export const documentPageQuerySchema = documentPageFilterSchema.extend(
  listPageSchema.shape,
);
export type DocumentPageQuery = z.infer<typeof documentPageQuerySchema>;

/**
 * Linha de `GET /documents/page`: o documento sem o texto preservado, o conteúdo estruturado
 * e a identidade visual. O corpo vem de `GET /documents/:id`, ao abrir o documento.
 */
export type IssuedDocumentSummary = Omit<
  IssuedDocument,
  "snapshotBody" | "snapshotContent" | "branding"
>;

export function issuedDocumentSummary(
  document: IssuedDocument,
): IssuedDocumentSummary {
  const summary: Partial<IssuedDocument> = { ...document };
  delete summary.snapshotBody;
  delete summary.snapshotContent;
  delete summary.branding;
  return summary as IssuedDocumentSummary;
}

/** `GET /documents/filter-options`: total sem filtros (com o cliente) e modelos usados. */
export interface DocumentFilterOptions {
  total: number;
  templateNames: string[];
}

function normalized(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

/** Palavras da busca (sem acentos nem maiúsculas). */
export function documentSearchTerms(search: string | undefined) {
  return normalized(search ?? "")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Documentos filtrados e ordenados como `GET /documents/page` (versão em memória; o MySQL faz
 * o mesmo no SQL): mais recentes primeiro, desempate pelo id. `documents` já vem no escopo
 * (clínica e cliente).
 */
export function filterDocumentPage<
  T extends Pick<
    IssuedDocument,
    | "id"
    | "createdAt"
    | "title"
    | "patientName"
    | "templateName"
    | "status"
    | "manualSignature"
    | "signatureLink"
  >,
>(
  documents: readonly T[],
  filter: Pick<DocumentPageFilter, "search" | "situation" | "template">,
  at: Date = new Date(),
): T[] {
  const terms = documentSearchTerms(filter.search);
  return documents
    .filter((document) => {
      if (
        filter.situation &&
        documentSituation(document, at) !== filter.situation
      )
        return false;
      if (filter.template && document.templateName !== filter.template)
        return false;
      if (!terms.length) return true;
      const text = normalized(
        [document.title, document.patientName, document.templateName].join(" "),
      );
      return terms.every((term) => text.includes(term));
    })
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
    );
}

/** Opções do filtro "Modelo" e total da lista (versão em memória). */
export function buildDocumentFilterOptions(
  documents: readonly Pick<IssuedDocument, "templateName">[],
): DocumentFilterOptions {
  return {
    total: documents.length,
    templateNames: [
      ...new Set(documents.map((item) => item.templateName)),
    ].sort((a, b) => a.localeCompare(b, "pt-BR")),
  };
}

import type {
  DocumentFilterOptions,
  DocumentSignatureInput,
  DocumentSituation,
  IssuedDocumentSummary,
  ListPage,
  DocumentContent,
  DocumentPreview,
  DocumentDraftInput,
  DocumentSignatureContent,
  DocumentSignatureLinkDetails,
  DocumentSignatureLinkShare,
  PublicDocumentSignInput,
  PublicSignatureDocument,
  DocumentStatus,
  DocumentTemplate,
  DocumentTemplateInput,
  IssuedDocument,
  IssuedDocumentInput,
} from "@crm/contracts";
import { request } from "../transport";

/** Filtros da lista paginada de documentos (PG6). */
export interface DocumentPageParams {
  search?: string;
  situation?: DocumentSituation | "";
  template?: string;
  patientId?: string;
}

/** Query de `GET /documents/page` e `GET /documents/filter-options` (sem parâmetros vazios). */
export function documentPageQuery(
  params: DocumentPageParams,
  page?: { offset: number; limit: number },
) {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set("search", params.search.trim());
  if (params.situation) query.set("situation", params.situation);
  if (params.template) query.set("template", params.template);
  if (params.patientId) query.set("patientId", params.patientId);
  if (page) {
    query.set("offset", String(page.offset));
    query.set("limit", String(page.limit));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const contractsApi = {
  recordDocumentSignature: (id: string, input: DocumentSignatureInput) =>
    request<IssuedDocument>(`/documents/${id}/signature`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createDocumentSignatureLink: (id: string) =>
    request<DocumentSignatureLinkShare>(`/documents/${id}/signature-link`, {
      method: "POST",
    }),
  documentSignatureLink: (id: string) =>
    request<DocumentSignatureLinkDetails>(`/documents/${id}/signature-link`),
  /** Link público: o cliente lê o documento sem login (registra a visualização). */
  publicSignatureDocument: (token: string) =>
    request<PublicSignatureDocument>(
      `/public/document-signatures/${encodeURIComponent(token)}`,
    ),
  signPublicDocument: (token: string, input: PublicDocumentSignInput) =>
    request<PublicSignatureDocument>(
      `/public/document-signatures/${encodeURIComponent(token)}`,
      { method: "POST", body: JSON.stringify(input) },
    ),
  documentSignatureContent: (id: string) =>
    request<DocumentSignatureContent>(`/documents/${id}/signature/content`),
  documentTemplates: () => request<DocumentTemplate[]>("/document-templates"),
  createDocumentTemplate: (input: DocumentTemplateInput) =>
    request<DocumentTemplate>("/document-templates", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  createDocumentTemplateVersion: (
    id: string,
    body: string,
    content?: DocumentContent,
  ) =>
    request<DocumentTemplate>(`/document-templates/${id}/versions`, {
      method: "POST",
      body: JSON.stringify({ body, ...(content ? { content } : {}) }),
    }),
  /** Restaura uma versão antiga do modelo como nova versão ativa. */
  restoreDocumentTemplateVersion: (id: string) =>
    request<DocumentTemplate>(`/document-templates/${id}/restore`, {
      method: "POST",
    }),
  deleteDocumentTemplate: (id: string) =>
    request<void>(`/document-templates/${id}`, { method: "DELETE" }),
  previewDocument: (input: IssuedDocumentInput) =>
    request<DocumentPreview>("/documents/preview", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  updateDocumentDraft: (id: string, input: DocumentDraftInput) =>
    request<IssuedDocument>(`/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(input),
    }),
  /** Com `patientId`, só os documentos do cliente (ficha, pendências). */
  documents: (patientId = "") =>
    request<IssuedDocument[]>(
      patientId
        ? `/documents?patientId=${encodeURIComponent(patientId)}`
        : "/documents",
    ),
  /** Documento completo (texto e identidade visual), ao abrir na lista. */
  document: (id: string) => request<IssuedDocument>(`/documents/${id}`),
  documentPage: (
    params: DocumentPageParams,
    page: { offset: number; limit: number },
  ) =>
    request<ListPage<IssuedDocumentSummary>>(
      `/documents/page${documentPageQuery(params, page)}`,
    ),
  documentFilterOptions: (patientId = "") =>
    request<DocumentFilterOptions>(
      `/documents/filter-options${documentPageQuery({ patientId })}`,
    ),
  createDocument: (input: IssuedDocumentInput) =>
    request<IssuedDocument>("/documents", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** Cancelar exige `reason` (motivo, até 500 caracteres). */
  updateDocumentStatus: (
    id: string,
    status: Exclude<DocumentStatus, "draft">,
    reason?: string,
  ) =>
    request<IssuedDocument>(`/documents/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(reason ? { status, reason } : { status }),
    }),
};

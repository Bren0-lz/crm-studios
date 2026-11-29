import {
  documentSignatureMessage,
  formatPhone,
  whatsappLink,
  type DocumentSignatureLinkShare,
  type ClinicBranding,
  type DocumentKind,
  type DocumentSituation,
} from "@crm/contracts";
import { api } from "../../api";
import { shortDate, timeLabel } from "../../shared/lib/formatting";

/**
 * Data e hora da assinatura no link público ("01 de out., 14:30"). Com `timeZone` (fuso da
 * clínica), sai nele e não no do aparelho de quem abre o link.
 */
export function signatureMoment(iso: string, timeZone?: string) {
  const date = new Date(iso);
  if (!timeZone) return `${shortDate.format(date)}, ${timeLabel.format(date)}`;
  const day = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    timeZone,
  });
  const time = new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  return `${day.format(date)}, ${time.format(date)}`;
}

export const documentKindLabels: Record<DocumentKind, string> = {
  contract: "Contrato",
  attendance_declaration: "Declaração de comparecimento",
  consent: "Termo de consentimento",
  other: "Outro",
};

/** Situação do documento na lista (regra no contrato, a mesma do filtro no servidor). */
export { documentSituation, type DocumentSituation } from "@crm/contracts";

export const documentSituationLabels: Record<DocumentSituation, string> = {
  draft: "Rascunho",
  issued: "Emitido",
  link_active: "Link ativo",
  link_expired: "Link expirado",
  signed: "Assinado",
  cancelled: "Cancelado",
};

/** Classe de `status-pill` de cada situação. */
export const documentSituationPills: Record<DocumentSituation, string> = {
  draft: "open",
  issued: "issued",
  link_active: "draft",
  link_expired: "expired",
  signed: "active",
  cancelled: "cancelled",
};

export interface DocumentFilters {
  search: string;
  situation: DocumentSituation | "";
  template: string;
}

export const emptyDocumentFilters: DocumentFilters = {
  search: "",
  situation: "",
  template: "",
};

export function fetchContractsPageData(canSeePlans: boolean) {
  return Promise.all([
    api.documentTemplates(),
    api.patientOptions(),
    // Planos são opcionais no documento: quem não vê Planos emite sem vincular plano.
    canSeePlans ? api.plans() : Promise.resolve([]),
    api.professionals(),
  ]);
}

export function professionalWithCrefito(name: string, crefito?: string) {
  if (!crefito) return name;
  return `${name} · ${/crefito/i.test(crefito) ? crefito : `CREFITO ${crefito}`}`;
}

/** Endereço público onde o cliente lê e assina o documento. */
export function signatureLinkUrl(token: string) {
  return `${window.location.origin}/assinar-contrato/${token}`;
}

/** Link do WhatsApp com a mensagem e o link de assinatura; sem telefone, o WhatsApp pede o contato. */
export function signatureWhatsappLink(share: DocumentSignatureLinkShare) {
  const message = documentSignatureMessage({
    patientName: share.document.patientName,
    clinicName: share.clinicName,
    link: signatureLinkUrl(share.token),
    supplier: Boolean(share.document.supplierId),
  });
  return share.patientPhone
    ? whatsappLink(share.patientPhone, message)
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** Identificação da empresa no cabeçalho, uma linha por dado: razão social, CNPJ, endereço e contato. */
export function companyIdentification(
  branding?: ClinicBranding | null | undefined,
) {
  if (!branding?.name) return [];
  const legalName = branding.legalName?.trim() || branding.name;
  return [
    legalName,
    branding.taxId?.trim() ? `CNPJ ${branding.taxId.trim()}` : "",
    branding.address?.trim() ?? "",
    [formatPhone(branding.phone ?? ""), branding.email?.trim()]
      .filter(Boolean)
      .join(" · "),
  ].filter(Boolean);
}

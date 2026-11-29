import {
  broadcastSkipReasonLabels,
  messageVariables,
  type BroadcastSkipReason,
  type CampaignAudienceKind,
  type WhatsappCampaignSegment,
  type MessageTemplate,
  type WhatsappCampaign,
  type WhatsappCampaignPromotion,
  type WhatsappCampaignRecipient,
} from "@crm/contracts";
import { shortDate } from "../../../shared/lib/formatting";

/** Pedaço do texto: normal, código `{{nome}}` ou trecho com a formatação do WhatsApp. */
export type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string; label: string }
  | { kind: "bold" | "italic" | "strike"; text: string };

const variableLabels = new Map<string, string>(
  messageVariables.map((item) => [
    item.code.replace(/[{}\s]/g, ""),
    item.label,
  ]),
);

/**
 * Divide a mensagem para exibir como no WhatsApp: *negrito*, _itálico_,
 * ~riscado~ e, se `codes`, os `{{nome}}` como etiquetas.
 */
export function messageParts(text: string, codes = false): MessagePart[] {
  const pattern = codes
    ? /(\{\{\s*[\w.]+\s*\}\}|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g
    : /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  return text
    .split(pattern)
    .filter((piece) => piece !== "")
    .map((piece): MessagePart => {
      if (piece.startsWith("{{")) {
        const key = piece.replace(/[{}\s]/g, "");
        return {
          kind: "code",
          text: piece,
          label: variableLabels.get(key) ?? key,
        };
      }
      const inner = piece.slice(1, -1);
      if (piece.length > 2 && piece.startsWith("*") && piece.endsWith("*"))
        return { kind: "bold", text: inner };
      if (piece.length > 2 && piece.startsWith("_") && piece.endsWith("_"))
        return { kind: "italic", text: inner };
      if (piece.length > 2 && piece.startsWith("~") && piece.endsWith("~"))
        return { kind: "strike", text: inner };
      return { kind: "text", text: piece };
    });
}

/** O texto usa algum código de personalização (`{{nome}}`, `{{nome_completo}}`). */
export function usesVariables(text: string) {
  return messageParts(text, true).some((part) => part.kind === "code");
}

export function campaignHandled(campaign: WhatsappCampaign) {
  return campaign.sent + campaign.skipped;
}

/** Próximo pendente depois de `afterIndex` (dá a volta na lista); -1 se não houver. */
export function nextPendingIndex(
  recipients: WhatsappCampaignRecipient[],
  afterIndex = -1,
) {
  for (let step = 1; step <= recipients.length; step++) {
    const index = (afterIndex + step) % recipients.length;
    if (recipients[index]?.status === "pending") return index;
  }
  return -1;
}

export const campaignDateTime = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function campaignPath(campaignId: string) {
  return `/comunicacoes/campanhas/${campaignId}`;
}

/** Imagem no editor: já salva (`id`) ou nova, lida do computador (`dataUrl`). */
export type EditorImage =
  | { key: string; id: string; fileName: string; sizeBytes: number }
  | { key: string; fileName: string; sizeBytes: number; dataUrl: string };

export interface TemplateDraft {
  title: string;
  body: string;
  images: EditorImage[];
}

export function templateDraft(template?: MessageTemplate): TemplateDraft {
  return {
    title: template?.title ?? "",
    body: template?.body ?? "",
    images:
      template?.images.map((image) => ({
        key: image.id,
        id: image.id,
        fileName: image.fileName,
        sizeBytes: image.sizeBytes,
      })) ?? [],
  };
}

/** Palavras do público da campanha por filtros (clientes, leads ou os dois = "pessoas"). */
export interface CampaignAudienceWords {
  one: string;
  many: string;
  /** "Clientes encontrados", com maiúscula (rótulo da seção). */
  foundTitle: string;
  found: (count: number) => string;
  /** "vai receber esta campanha" / "vão receber esta campanha", com o substantivo. */
  receive: (count: number) => string;
  /** "os clientes", "as pessoas". */
  theMany: string;
  /** "Nenhum cliente", "Nenhuma pessoa". */
  none: string;
  /** "Nenhum dos clientes encontrados", "Nenhuma das pessoas encontradas". */
  noneOfFound: string;
}

export function campaignAudienceWords(
  audience: CampaignAudienceKind,
): CampaignAudienceWords {
  const people = audience === "patients_and_leads";
  const [one, many] =
    audience === "leads"
      ? ["lead", "leads"]
      : audience === "event_participants"
        ? ["participante", "participantes"]
        : people
          ? ["pessoa", "pessoas"]
          : ["cliente", "clientes"];
  const found = people ? "encontrada" : "encontrado";
  return {
    one,
    many,
    foundTitle: `${many.charAt(0).toUpperCase()}${many.slice(1)} ${found}s`,
    found: (count) => (count === 1 ? `${one} ${found}` : `${many} ${found}s`),
    receive: (count) =>
      count === 1
        ? `${one} vai receber esta campanha`
        : `${many} vão receber esta campanha`,
    theMany: `${people ? "as" : "os"} ${many}`,
    none: `${people ? "Nenhuma" : "Nenhum"} ${one}`,
    noneOfFound: `${people ? "Nenhuma das" : "Nenhum dos"} ${many} ${found}s`,
  };
}

/**
 * Motivo comum de quem foi pulado, em minúsculas para entrar na frase ("sem atendimento
 * agendado"); com motivos diferentes, `null` (a lista "Ver quem foi pulado" mostra cada um).
 */
export function skippedReasonSummary(
  skipped: ReadonlyArray<{ reason: BroadcastSkipReason }>,
): string | null {
  const reasons = new Set(skipped.map((item) => item.reason));
  if (reasons.size !== 1) return null;
  const label = broadcastSkipReasonLabels[[...reasons][0]!];
  return `${label.charAt(0).toLocaleLowerCase("pt-BR")}${label.slice(1)}`;
}

export type CampaignFilterGroup =
  "tags" | "profile" | "dates" | "agenda" | "plans" | "repeat";

/** Filtros da campanha sem nada ligado, só com "ativos" (o começo mais comum). */
export function emptyCampaignSegment(): WhatsappCampaignSegment {
  return { tags: [], birthdayMonth: false, status: "active" };
}

/** Quantos filtros estão ligados em cada grupo (o "ativos" padrão conta). */
export function filterGroupCounts(
  segment: WhatsappCampaignSegment,
): Record<CampaignFilterGroup, number> {
  const has = (value: unknown) =>
    Array.isArray(value)
      ? value.length > 0
      : value !== undefined && value !== false && value !== "";
  const count = (...values: unknown[]) => values.filter(has).length;
  return {
    tags: count(segment.tags, segment.excludeTags),
    profile: count(
      segment.status,
      segment.gender,
      segment.ageMin,
      segment.ageMax,
      segment.city,
      segment.neighborhood,
      segment.source,
      segment.occupation,
      segment.interest,
      segment.level,
    ),
    dates: count(
      segment.birthdayMonth,
      segment.birthMonth,
      segment.newClientDays,
    ),
    agenda: count(
      segment.serviceIds,
      segment.professionalIds,
      segment.absentDays,
      segment.visitedWithinDays,
      segment.appointmentFrom || segment.appointmentTo,
      segment.noUpcomingAppointment,
    ),
    plans: count(
      segment.activePlan,
      segment.planExpiringDays,
      segment.maxRemainingSessions,
      segment.overdue,
    ),
    repeat: count(segment.excludeContactedDays),
  };
}

function shiftIsoDate(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthBounds(isoDate: string, offset: number) {
  const [year, month] = isoDate.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(year, month - 1 + offset, 1));
  const last = new Date(Date.UTC(year, month + offset, 0));
  return {
    from: first.toISOString().slice(0, 10),
    to: last.toISOString().slice(0, 10),
  };
}

export interface AppointmentPeriodPreset {
  label: string;
  from: string;
  to: string;
}

/** Atalhos do filtro de período de atendimento, a partir de `today` (aaaa-mm-dd). */
export function appointmentPeriodPresets(
  today: string,
): AppointmentPeriodPreset[] {
  const tomorrow = shiftIsoDate(today, 1);
  return [
    { label: "Hoje", from: today, to: today },
    { label: "Amanhã", from: tomorrow, to: tomorrow },
    { label: "Próximos 7 dias", from: today, to: shiftIsoDate(today, 6) },
    { label: "Este mês", ...monthBounds(today, 0) },
    { label: "Mês passado", ...monthBounds(today, -1) },
    { label: "Últimos 30 dias", from: shiftIsoDate(today, -29), to: today },
  ];
}

export function activeFilterCount(segment: WhatsappCampaignSegment) {
  return Object.values(filterGroupCounts(segment)).reduce(
    (total, value) => total + value,
    0,
  );
}

export const filterGroupLabels: Record<CampaignFilterGroup, string> = {
  tags: "Etiquetas",
  profile: "Perfil do cliente",
  dates: "Aniversário e cadastro",
  agenda: "Atendimentos e frequência",
  plans: "Planos e financeiro",
  repeat: "Evitar repetição",
};

/** Promoção da campanha manual como o formulário edita. */
export interface CampaignPromotionDraft {
  promotional: boolean;
  /** `days` = dias depois do envio; `date` = até uma data final. */
  validity: "days" | "date";
  validDays: string;
  validUntil: string;
}

export const emptyCampaignPromotion = (): CampaignPromotionDraft => ({
  promotional: false,
  validity: "days",
  validDays: "7",
  validUntil: "",
});

/** Promoção para a API; `undefined` quando a campanha não é promocional. */
export function campaignPromotionInput(
  draft: CampaignPromotionDraft,
): WhatsappCampaignPromotion | undefined {
  if (!draft.promotional) return undefined;
  return draft.validity === "date"
    ? { validUntil: draft.validUntil }
    : { validDays: Number(draft.validDays) };
}

/** Falta algo para criar a campanha promocional? */
export function campaignPromotionIncomplete(
  draft: CampaignPromotionDraft,
  today: string,
) {
  if (!draft.promotional) return false;
  if (draft.validity === "date")
    return !draft.validUntil || draft.validUntil < today;
  const days = Number(draft.validDays);
  return !Number.isInteger(days) || days < 1 || days > 365;
}

/** Validade da promoção em texto ("até 30 de nov." ou "7 dias depois do envio"). */
export function campaignPromotionLabel(promotion: WhatsappCampaignPromotion) {
  if (promotion.validUntil)
    return `até ${shortDate.format(new Date(`${promotion.validUntil}T12:00:00`))}`;
  const days = promotion.validDays ?? 0;
  return `${days} ${days === 1 ? "dia" : "dias"} depois do envio`;
}

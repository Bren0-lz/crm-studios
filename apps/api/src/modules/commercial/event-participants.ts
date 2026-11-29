import {
  matchingContactFields,
  type ContactDuplicateCandidate,
  type EventImportAnalysis,
  type ExtraFields,
  type LeadInput,
} from "@crm/contracts";
import { DomainError } from "../../repository.js";

/** Participante vindo da planilha: o lead e o "Outros" da linha. */
export type EventParticipantImport = LeadInput & { extraFields?: ExtraFields };

/** Cliente para o vínculo: `canonicalId` segue o `merged_into_patient_id`. */
export interface EventImportPatient extends ContactDuplicateCandidate {
  canonicalId: string;
}

export type EventParticipantPlan =
  | { kind: "create"; input: EventParticipantImport }
  | { kind: "link"; input: EventParticipantImport; patientId: string }
  | { kind: "skip" };

export interface EventImportCounts {
  created: number;
  linked: number;
  skipped: number;
}

const contactOf = (input: EventParticipantImport) => ({
  phone: input.phone,
  email: input.email,
  cpf: input.cpf,
});

/**
 * EN1 (entrega 1): decide cada linha da importação de participantes.
 * - Já é participante do evento (mesmo telefone, e-mail ou CPF, comparados normalizados; inclui
 *   as linhas anteriores do arquivo) → ignorada.
 * - Já é cliente (mesma regra) → participante criado já ligado ao cliente, sem cliente novo.
 * - Senão → participante novo. Só o nome não basta para dizer que é a mesma pessoa.
 */
export function planEventParticipants(
  inputs: readonly EventParticipantImport[],
  patients: readonly EventImportPatient[],
  participants: readonly ContactDuplicateCandidate[],
): EventParticipantPlan[] {
  const seen: ContactDuplicateCandidate[] = [...participants];
  return inputs.map((input, index) => {
    const query = contactOf(input);
    if (seen.some((item) => matchingContactFields(query, item).length))
      return { kind: "skip" };
    seen.push({ id: `row-${index}`, fullName: input.fullName, ...query });
    const patient = patients.find(
      (item) => matchingContactFields(query, item).length,
    );
    return patient
      ? { kind: "link", input, patientId: patient.canonicalId }
      : { kind: "create", input };
  });
}

/**
 * RE2: participante digitado no evento (`POST /leads` com `eventId`) segue a mesma regra da
 * importação; o repetido no evento é recusado (409) em vez de ignorado.
 */
export function planEventParticipant(
  input: EventParticipantImport,
  patients: readonly EventImportPatient[],
  participants: readonly ContactDuplicateCandidate[],
): Exclude<EventParticipantPlan, { kind: "skip" }> {
  const [plan] = planEventParticipants([input], patients, participants);
  if (!plan || plan.kind === "skip")
    throw new DomainError(
      "EVENT_PARTICIPANT_EXISTS",
      "Essa pessoa já participa do evento (mesmo telefone, e-mail ou CPF).",
      409,
    );
  return plan;
}

/**
 * EV6: prévia dos duplicados antes de gravar. Cada linha válida recebe o destino da gravação
 * (`planEventParticipants`, a mesma regra e os mesmos dados) e o motivo em `warnings`.
 */
export function annotateEventImportDuplicates(
  analysis: EventImportAnalysis,
  patients: readonly EventImportPatient[],
  participants: readonly ContactDuplicateCandidate[],
): EventImportAnalysis {
  const rows = analysis.rows.filter(
    (row) => row.status === "valid" && row.input,
  );
  const plans = planEventParticipants(
    rows.map((row) => row.input!),
    patients,
    participants,
  );
  const label = (candidate?: ContactDuplicateCandidate) =>
    candidate?.fullName.trim() || "sem nome";
  rows.forEach((row, index) => {
    const plan = plans[index]!;
    row.plan = plan.kind;
    const query = contactOf(row.input!);
    const match = (candidate: ContactDuplicateCandidate) =>
      matchingContactFields(query, candidate).length > 0;
    if (plan.kind === "link")
      row.warnings = [
        `Já é cliente: ${label(patients.find((item) => item.id === plan.patientId))}. Entra ligado ao cadastro.`,
      ];
    else if (plan.kind === "skip") {
      const participant = participants.find(match);
      const previous = rows
        .slice(0, index)
        .find(
          (other, position) =>
            plans[position]!.kind !== "skip" &&
            match({
              id: "",
              fullName: other.fullName,
              ...contactOf(other.input!),
            }),
        );
      row.warnings = [
        participant
          ? `Já participa do evento: ${label(participant)}. Não será importada.`
          : `Repete a linha ${previous?.line ?? "anterior"}. Não será importada.`,
      ];
    }
  });
  return analysis;
}

export function countEventParticipantPlans(
  plans: readonly EventParticipantPlan[],
): EventImportCounts {
  return {
    created: plans.filter((plan) => plan.kind === "create").length,
    linked: plans.filter((plan) => plan.kind === "link").length,
    skipped: plans.filter((plan) => plan.kind === "skip").length,
  };
}

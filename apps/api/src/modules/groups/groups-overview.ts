import {
  describeGroupSchedule,
  type ExternalGroupRow,
  type GroupRevenueRow,
  groupRevenueOverview,
  isOverdueReceivable,
  type Receivable,
  saoPauloToday,
  type ServiceBusinessLine,
  singlePlanSessionPrices,
} from "@crm/contracts";
import type { ClinicRepository } from "../../repository.js";

/**
 * Visão geral das turmas (ocupação, faturamento e inadimplência), compartilhada pela API
 * externa (`/external/v1/groups`, `/external/v1/overdue`) e pelo backup do painel em Excel
 * (`/reports/dashboard-backup.xlsx`).
 */

export const percent = (part: number, total: number) =>
  total > 0 ? Math.round((part / total) * 100) : 0;

/** Parcelas vencidas somadas por cliente (`isOverdueReceivable`, fuso da clínica). */
export interface PatientOverdue {
  name: string;
  amount: number;
  installments: number;
  oldest: string;
}

export function overdueByPatient(
  receivables: readonly Receivable[],
  today: string,
): Map<string, PatientOverdue> {
  const byPatient = new Map<string, PatientOverdue>();
  for (const receivable of receivables) {
    if (!isOverdueReceivable(receivable, today)) continue;
    const current = byPatient.get(receivable.patientId);
    if (current) {
      current.amount += receivable.amountInCents;
      current.installments += 1;
      if (receivable.dueDate < current.oldest)
        current.oldest = receivable.dueDate;
    } else
      byPatient.set(receivable.patientId, {
        name: receivable.patientName,
        amount: receivable.amountInCents,
        installments: 1,
        oldest: receivable.dueDate,
      });
  }
  return byPatient;
}

/** Dias corridos entre o vencimento mais antigo e hoje (aaaa-mm-dd). */
export function daysSince(oldest: string, today: string) {
  return Math.round(
    (Date.parse(`${today}T00:00:00.000Z`) -
      Date.parse(`${oldest}T00:00:00.000Z`)) /
      86_400_000,
  );
}

/**
 * Linha da turma. `businessLine` vem do serviço da turma (`null` sem classificação); a
 * inadimplência (matriculados ativos com parcela vencida e a soma delas) só entra quando
 * `overdue` é informado (acesso ao Financeiro).
 */
export function groupRow(
  {
    group,
    members,
    enrolled,
    freeSeats,
    sessionsPerMonth,
    currentInCents,
    potentialInCents,
  }: GroupRevenueRow,
  businessLines: ReadonlyMap<string, ServiceBusinessLine | null>,
  overdue?: ReadonlyMap<string, PatientOverdue>,
): ExternalGroupRow {
  const late = overdue
    ? members.flatMap(({ enrollment }) => {
        const item = overdue.get(enrollment.patientId);
        return item ? [item] : [];
      })
    : [];
  return {
    id: group.id,
    ...(group.branchId ? { branchId: group.branchId } : {}),
    name: group.name,
    active: group.active,
    serviceId: group.serviceId,
    serviceName: group.serviceName,
    professionalId: group.professionalId,
    professionalName: group.professionalName,
    roomId: group.roomId,
    roomName: group.roomName,
    schedule: describeGroupSchedule(group.weeklySlots ?? []),
    weeklySlots: group.weeklySlots ?? [],
    capacity: group.capacity,
    enrolled,
    freeSeats,
    waitlistCount: group.waitlistCount,
    // `members` vem por nome; o painel mostra na ordem de inscrição (sort estável no empate).
    memberNames: [...members]
      .sort((left, right) =>
        left.enrollment.enrolledAt.localeCompare(right.enrollment.enrolledAt),
      )
      .map(({ enrollment }) => enrollment.patientName),
    occupancyPercent: percent(enrolled, group.capacity),
    sessionsPerMonth,
    monthlyRevenueInCents: currentInCents,
    potentialMonthlyRevenueInCents: potentialInCents,
    // Serviço sem classificação ou não encontrado: `null` ("Outros" no painel).
    businessLine: businessLines.get(group.serviceId) ?? null,
    ...(overdue
      ? {
          overdueMembers: late.length,
          overdueInCents: late.reduce((total, item) => total + item.amount, 0),
        }
      : {}),
  };
}

/** Turmas com ocupação e faturamento, pelo mesmo cálculo da aba "Visão geral" de Turmas. */
export async function groupsOverview(
  repository: ClinicRepository,
  clinicId: string,
  actorUserId: string,
  includeInactive: boolean,
) {
  const today = saoPauloToday();
  const from = `${today}T00:00:00.000Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  await repository.renewDuePatientPlans(clinicId, actorUserId);
  const [workspace, plans, templates, registry] = await Promise.all([
    repository.getGroupWorkspace(clinicId, from, to),
    repository.listPatientPlans(clinicId),
    repository.listPlanTemplates(clinicId),
    repository.getAdministrativeRegistry(clinicId),
  ]);
  const groups = workspace.groups
    .filter((group) => includeInactive || group.active)
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
  return {
    today,
    workspace,
    plans,
    services: new Map(
      registry.services.map((service) => [service.id, service]),
    ),
    businessLines: new Map(
      registry.services.map((service) => [service.id, service.businessLine]),
    ),
    rows: groupRevenueOverview(
      groups,
      workspace.enrollments,
      plans,
      singlePlanSessionPrices(templates),
      today,
    ),
  };
}

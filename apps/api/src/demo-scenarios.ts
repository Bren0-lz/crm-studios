import type {
  Appointment,
  AvailabilityInterval,
  GroupAttendance,
  GroupClass,
  GroupEnrollment,
  GroupSession,
  PatientPlan,
  PlanTemplate,
  Professional,
  Receivable,
  Room,
  Service,
  SessionMovement,
} from "@crm/contracts";
import { groupClassName } from "@crm/contracts";
import { demoPatients } from "./demo-patients.js";
import { createSignatureToken } from "./modules/signatures/signature-evidence.js";

export const demoClinicId = "11111111-1111-4111-8111-111111111111";
export const demoUserId = "22222222-2222-4222-8222-222222222222";
const id = (type: number, number: number) =>
  `e${type.toString(16).padStart(7, "0")}-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const localToday = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const date = (offset: number) => {
  const result = new Date(`${localToday()}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + offset);
  return result.toISOString().slice(0, 10);
};
const stamp = (offset: number, hour = 12) =>
  `${date(offset)}T${String(hour).padStart(2, "0")}:00:00-03:00`;

// Vínculos realistas (QM3): Dançaterapia com Clara na Sala de Dança, Pilates com Beatriz na
// Sala Pilates; Depilação e Massoterapia com Carolina na Sala Estética. No painel, Depilação é
// Estética e Massoterapia fica sem classificação ("Outros").
export const demoServices: Service[] = [
  {
    id: id(1, 1),
    clinicId: demoClinicId,
    name: "Dançaterapia",
    businessLine: "studio",
    durationMinutes: 60,
    professionalIds: [id(2, 1)],
    roomIds: [id(3, 1)],
    active: true,
  },
  {
    id: id(1, 2),
    clinicId: demoClinicId,
    name: "Pilates individual",
    businessLine: "studio",
    durationMinutes: 50,
    professionalIds: [id(2, 2)],
    roomIds: [id(3, 2)],
    active: true,
  },
  {
    id: id(1, 3),
    clinicId: demoClinicId,
    name: "Depilação pernas",
    businessLine: "aesthetics",
    durationMinutes: 45,
    professionalIds: [id(2, 3)],
    roomIds: [id(3, 3)],
    active: true,
  },
  {
    id: id(1, 4),
    clinicId: demoClinicId,
    name: "Depilação axilas",
    businessLine: "aesthetics",
    durationMinutes: 30,
    professionalIds: [id(2, 3)],
    roomIds: [id(3, 3)],
    active: true,
  },
  {
    id: id(1, 5),
    clinicId: demoClinicId,
    name: "Massoterapia",
    businessLine: null,
    durationMinutes: 60,
    professionalIds: [id(2, 3)],
    roomIds: [id(3, 3)],
    active: true,
  },
];
/** Serviço não tem preço: a sessão avulsa de cada serviço é vendida como plano avulso. */
export const demoPlanTemplates: PlanTemplate[] = (
  [
    [1, 7500],
    [2, 15000],
    [3, 12000],
    [4, 5500],
    [5, 17000],
  ] as const
).map(([number, value]) => {
  const service = demoServices[number - 1]!;
  return {
    id: id(13, number),
    clinicId: demoClinicId,
    name: `${service.name} (avulso)`,
    totalValueInCents: value,
    services: [
      { serviceId: service.id, totalSessions: 1, totalValueInCents: value },
    ],
    planType: "single",
    kind: "single",
    active: true,
    createdAt: "2026-01-01T12:00:00.000Z",
    updatedAt: "2026-01-01T12:00:00.000Z",
  };
});
export const demoProfessionals: Professional[] = [
  {
    id: id(2, 1),
    clinicId: demoClinicId,
    fullName: "Clara Mendes",
    crefito: "CREFITO-3 112233-F",
    specialty: "Dançaterapia",
    color: "#9a6bc4",
    active: true,
  },
  {
    id: id(2, 2),
    clinicId: demoClinicId,
    fullName: "Beatriz Lima",
    crefito: "CREFITO-3 223344-F",
    specialty: "Pilates",
    color: "#6699a1",
    active: true,
  },
  {
    id: id(2, 3),
    clinicId: demoClinicId,
    fullName: "Carolina Rocha",
    crefito: "CREFITO-3 334455-F",
    specialty: "Estética",
    color: "#db8290",
    active: true,
  },
];
export const demoRooms: Room[] = [
  {
    id: id(3, 1),
    clinicId: demoClinicId,
    name: "Sala de Dança",
    capacity: 12,
    active: true,
  },
  {
    id: id(3, 2),
    clinicId: demoClinicId,
    name: "Sala Pilates",
    capacity: 1,
    active: true,
  },
  {
    id: id(3, 3),
    clinicId: demoClinicId,
    name: "Sala Estética",
    capacity: 1,
    active: true,
  },
];

/**
 * Expediente semanal das profissionais da demonstração (DP1): dias úteis com pausa para o
 * almoço; Clara também no sábado de manhã. Ids fixos: rodar a demonstração de novo não duplica.
 */
export const demoProfessionalAvailability: (AvailabilityInterval & {
  id: string;
  clinicId: string;
  professionalId: string;
})[] = (
  [
    [0, [1, 2, 3, 4, 5], ["08:00-12:00", "14:00-18:00"]],
    [0, [6], ["08:00-12:00"]],
    [1, [1, 3, 5], ["07:00-11:00", "15:00-20:00"]],
    [2, [2, 4], ["09:00-13:00", "14:00-17:00"]],
  ] satisfies [number, number[], string[]][]
)
  .flatMap(([professional, weekdays, intervals]) =>
    weekdays.flatMap((weekday) =>
      intervals.map((interval) => {
        const [start = "", end = ""] = interval.split("-");
        return {
          id: "",
          clinicId: demoClinicId,
          professionalId: demoProfessionals[professional]!.id,
          weekday,
          start,
          end,
        };
      }),
    ),
  )
  .map((item, index) => ({ ...item, id: id(15, index + 1) }));

export type DemoFinancialEvent = {
  id: string;
  receivableId: string;
  kind: "created" | "payment" | "cancellation";
  amountInCents: number;
  createdAt: string;
};
/** Recibo para assinatura de uma parcela paga da demonstração (RC3), ainda não enviado. */
export type DemoReceiptSignature = {
  id: string;
  clinicId: string;
  receivableId: string;
  patientId: string;
  paidAt: string;
  amountInCents: number;
  token: string;
  createdAt: string;
};
export type DemoData = {
  plans: PatientPlan[];
  appointments: Appointment[];
  movements: SessionMovement[];
  receivables: Receivable[];
  financialEvents: DemoFinancialEvent[];
  /** Um recibo por parcela paga, para o "Enviar recibo pelo WhatsApp". */
  receiptSignatures: DemoReceiptSignature[];
  groups: GroupClass[];
  enrollments: GroupEnrollment[];
  sessions: GroupSession[];
  attendance: GroupAttendance[];
};

export function buildDemoScenarios(): DemoData {
  const plans: PatientPlan[] = [],
    appointments: Appointment[] = [],
    movements: SessionMovement[] = [];
  const receivables: Receivable[] = [],
    financialEvents: DemoFinancialEvent[] = [];
  const groups: GroupClass[] = [],
    enrollments: GroupEnrollment[] = [];
  const sessions: GroupSession[] = [],
    attendance: GroupAttendance[] = [];
  const groupId = id(8, 1);
  groups.push({
    id: groupId,
    clinicId: demoClinicId,
    name: groupClassName(demoServices[0]!.name, 1),
    sequence: 1,
    serviceId: demoServices[0]!.id,
    serviceName: demoServices[0]!.name,
    professionalId: demoProfessionals[0]!.id,
    professionalName: demoProfessionals[0]!.fullName,
    roomId: demoRooms[0]!.id,
    roomName: demoRooms[0]!.name,
    capacity: 12,
    weeklySlots: [
      { weekday: 2, startTime: "18:00", endTime: "19:00" },
      { weekday: 4, startTime: "18:00", endTime: "19:00" },
    ],
    activeEnrollments: 8,
    waitlistCount: 0,
    active: true,
    createdAt: stamp(-90),
  });

  // Six weeks of past classes and three upcoming weeks, always on Tuesdays and Thursdays.
  const weekday = new Date(`${localToday()}T12:00:00Z`).getUTCDay();
  const mondayOffset = -((weekday + 6) % 7);
  for (let week = -6; week <= 2; week += 1) {
    for (const weekdayOffset of [1, 3]) {
      const dayOffset = mondayOffset + week * 7 + weekdayOffset;
      const number = (week + 6) * 2 + (weekdayOffset === 1 ? 1 : 2);
      sessions.push({
        id: id(9, number),
        clinicId: demoClinicId,
        groupId,
        groupName: groups[0]!.name,
        professionalId: groups[0]!.professionalId,
        professionalName: groups[0]!.professionalName,
        roomId: groups[0]!.roomId,
        roomName: groups[0]!.roomName,
        startsAt: stamp(dayOffset, 18),
        endsAt: stamp(dayOffset, 19),
        status: dayOffset < 0 ? "completed" : "scheduled",
        attendanceCount: 0,
        createdAt: stamp(-49),
      });
    }
  }

  for (let index = 0; index < 56; index += 1) {
    const patient = demoPatients[index]!;
    const cohort = Math.floor(index / 8);
    // Cohorts: frequent dance, frequent Pilates, active physiotherapy, single depilation,
    // cancelled dance, lapsed physiotherapy, and Pilates with overdue installments.
    const dance = cohort === 0 || cohort === 4;
    const service = dance
      ? demoServices[0]!
      : cohort === 1 || cohort === 6
        ? demoServices[1]!
        : cohort === 3
          ? demoServices[index % 2 ? 3 : 2]!
          : {
              id: "77777777-7777-4777-8777-777777777777",
              name: "Fisioterapia individual",
            };
    const planId = id(4, index + 1);
    const cancelled = cohort === 4,
      lapsed = cohort === 5,
      overdue = cohort === 6;
    const single = cohort === 3;
    const totalSessions = dance
      ? 24
      : single
        ? 1
        : cohort === 2 || lapsed
          ? 10
          : 12;
    const consumed = dance
      ? cancelled
        ? 5
        : 11
      : single
        ? 1
        : lapsed
          ? 4
          : overdue
            ? 3
            : 5;
    const start = cancelled || lapsed ? -100 : single ? -15 : -50;
    const kind: PatientPlan["kind"] = single
      ? "single"
      : dance || cohort === 1 || overdue
        ? "recurring"
        : "fixed_package";
    // Recorrente: uma cobrança por ciclo; pacotes fixos em 2 parcelas.
    const installments = kind === "fixed_package" ? 2 : 1;
    const totalValue = dance
      ? 149700
      : single
        ? service.id === demoServices[2]!.id
          ? 12000
          : 5500
        : cohort === 2 || lapsed
          ? 150000
          : 120000;
    const name = dance
      ? "Dançaterapia 2x/semana · trimestre"
      : single
        ? `${service.name} · sessão avulsa`
        : cohort === 2 || lapsed
          ? "Fisioterapia · pacote 10 sessões"
          : "Pilates individual · mensalidade";
    const createdAt = stamp(start - 2 + (index % 5));
    const cancelledAt = cancelled ? stamp(-25) : undefined;
    const plan: PatientPlan = {
      id: planId,
      clinicId: demoClinicId,
      patientId: patient.id,
      patientName: patient.fullName,
      serviceId: service.id,
      serviceName: service.name,
      services: [
        {
          serviceId: service.id,
          serviceName: service.name,
          totalSessions,
          remainingSessions: totalSessions - consumed,
          totalValueInCents: totalValue,
        },
      ],
      name,
      kind,
      totalSessions,
      remainingSessions: totalSessions - consumed,
      validFrom: date(start),
      validUntil: date(lapsed ? -10 : cancelled ? 0 : 45),
      totalValueInCents: totalValue,
      installments,
      firstDueDate: date(start + 10),
      status: cancelled ? "cancelled" : lapsed ? "expired" : "active",
      autoRenew:
        !single && !cancelled && !lapsed && (dance || cohort === 1 || overdue),
      ...(cancelledAt ? { cancelledAt, cancelledValueInCents: 99800 } : {}),
      createdAt,
      updatedAt: cancelledAt ?? createdAt,
    };
    plans.push(plan);
    movements.push({
      id: id(6, index * 100 + 1),
      planId,
      serviceId: service.id,
      kind: "credit",
      quantity: totalSessions,
      reason: "Crédito inicial do plano",
      createdAt,
    });

    const base = Math.floor(totalValue / installments);
    for (let installment = 0; installment < installments; installment += 1) {
      const amount = base + (installment < totalValue % installments ? 1 : 0);
      const number = index * 3 + installment + 1,
        receivableId = id(5, number);
      const dueOffset = start + 10 + installment * 30;
      const paid =
        (single && index % 4 !== 0) ||
        // A cobrança do ciclo dos atrasados fica em aberto (vencida).
        (!single && installment === 0 && !overdue) ||
        (!cancelled && !overdue && !lapsed && installment === 1);
      const status =
        cancelled && installment > 0 ? "cancelled" : paid ? "paid" : "open";
      const paidAt = status === "paid" ? stamp(dueOffset - 2, 14) : undefined;
      receivables.push({
        id: receivableId,
        clinicId: demoClinicId,
        patientId: patient.id,
        planId,
        patientName: patient.fullName,
        description: `${name} · ${installment + 1}/${installments}`,
        installmentNumber: installment + 1,
        installmentCount: installments,
        dueDate: date(dueOffset),
        amountInCents: amount,
        status,
        overdue: status === "open" && dueOffset < 0,
        ...(paidAt
          ? { paidAt, paymentMethod: installment % 2 ? "card" : "pix" }
          : {}),
        createdAt,
        updatedAt: paidAt ?? cancelledAt ?? createdAt,
      });
      financialEvents.push({
        id: id(7, number * 3),
        receivableId,
        kind: "created",
        amountInCents: amount,
        createdAt,
      });
      if (paidAt)
        financialEvents.push({
          id: id(7, number * 3 + 1),
          receivableId,
          kind: "payment",
          amountInCents: amount,
          createdAt: paidAt,
        });
      if (status === "cancelled")
        financialEvents.push({
          id: id(7, number * 3 + 2),
          receivableId,
          kind: "cancellation",
          amountInCents: -amount,
          createdAt: cancelledAt!,
        });
    }

    if (dance) {
      enrollments.push({
        id: id(10, index + 1),
        clinicId: demoClinicId,
        groupId,
        patientId: patient.id,
        patientName: patient.fullName,
        status: cancelled ? "cancelled" : "active",
        enrolledAt: stamp(start),
        startsOn: date(start),
        ...(cancelled ? { endedOn: date(-25) } : {}),
        updatedAt: cancelledAt ?? stamp(start),
      });
      const pastSessions = sessions.filter(
        (session) => session.status === "completed",
      );
      for (let visit = 0; visit < (cancelled ? 5 : 11); visit += 1) {
        const session =
          pastSessions[visit + (cancelled ? 0 : pastSessions.length - 11)]!;
        attendance.push({
          id: id(11, index * 20 + visit + 1),
          clinicId: demoClinicId,
          sessionId: session.id,
          patientId: patient.id,
          patientName: patient.fullName,
          status: "present",
          recordedAt: session.endsAt,
        });
        movements.push({
          id: id(6, index * 100 + visit + 2),
          planId,
          serviceId: service.id,
          kind: "consumption",
          quantity: -1,
          reason: "Presença em dançaterapia",
          createdAt: session.endsAt,
        });
      }
      if (!cancelled && index % 4 === 0) {
        const session = pastSessions[0]!;
        attendance.push({
          id: id(11, index * 20 + 19),
          clinicId: demoClinicId,
          sessionId: session.id,
          patientId: patient.id,
          patientName: patient.fullName,
          status: "excused_absence",
          notes: "Avisou com antecedência",
          recordedAt: session.endsAt,
        });
      }
    } else {
      const professional = single
        ? demoProfessionals[2]!
        : cohort === 1 || overdue
          ? demoProfessionals[1]!
          : {
              id: "33333333-3333-4333-8333-333333333333",
              fullName: "Dra. Ana Martins",
            };
      const room = single
        ? demoRooms[2]!
        : cohort === 1 || overdue
          ? demoRooms[1]!
          : {
              id: "55555555-5555-4555-8555-555555555555",
              name: "Sala Movimento",
            };
      for (let visit = 0; visit < consumed; visit += 1) {
        const dayOffset =
          (lapsed ? -95 : overdue ? -44 : single ? -9 : -42) +
          visit * (single ? 1 : 7) +
          (index % 8);
        const hour = 9 + Math.floor(index % 8) * 1;
        const appointmentId = id(12, index * 20 + visit + 1);
        appointments.push({
          id: appointmentId,
          clinicId: demoClinicId,
          patientId: patient.id,
          patientName: patient.fullName,
          professionalId: professional.id,
          professionalName: professional.fullName,
          professionalColor: single
            ? demoProfessionals[2]!.color
            : cohort === 1 || overdue
              ? demoProfessionals[1]!.color
              : "#5c6f68",
          roomId: room.id,
          roomName: room.name,
          serviceId: service.id,
          serviceName: service.name,
          startsAt: stamp(dayOffset, hour),
          endsAt: `${date(dayOffset)}T${String(hour).padStart(2, "0")}:${single && service.id === demoServices[3]!.id ? "30" : "50"}:00-03:00`,
          status:
            visit === consumed - 1 && index % 11 === 0
              ? "no_show"
              : "completed",
          visitType: "regular",
          createdAt: stamp(dayOffset - 7),
          updatedAt: stamp(dayOffset, hour + 1),
        });
        if (!(visit === consumed - 1 && index % 11 === 0))
          movements.push({
            id: id(6, index * 100 + visit + 2),
            planId,
            serviceId: service.id,
            appointmentId,
            kind: "consumption",
            quantity: -1,
            reason: "Atendimento concluído",
            createdAt: stamp(dayOffset, hour + 1),
          });
      }
      if (!single && !lapsed && !overdue) {
        const dayOffset = 3 + (index % 8);
        const hour = 9 + Math.floor(index % 8);
        appointments.push({
          id: id(12, index * 20 + 19),
          clinicId: demoClinicId,
          patientId: patient.id,
          patientName: patient.fullName,
          professionalId: professional.id,
          professionalName: professional.fullName,
          professionalColor:
            cohort === 1 ? demoProfessionals[1]!.color : "#5c6f68",
          roomId: room.id,
          roomName: room.name,
          serviceId: service.id,
          serviceName: service.name,
          startsAt: stamp(dayOffset, hour),
          endsAt: `${date(dayOffset)}T${String(hour).padStart(2, "0")}:50:00-03:00`,
          status: "confirmed",
          visitType: "regular",
          createdAt: stamp(-2),
          updatedAt: stamp(-2),
        });
      }
      if (index % 11 === 0) {
        plan.remainingSessions += 1;
        plan.services[0]!.remainingSessions += 1;
      } // The last visit was a no-show.
    }
  }
  for (const session of sessions)
    session.attendanceCount = attendance.filter(
      (item) => item.sessionId === session.id,
    ).length;
  const receiptSignatures = receivables
    .filter((item) => item.status === "paid" && item.paidAt)
    .map((item, index) => ({
      id: id(14, index + 1),
      clinicId: item.clinicId,
      receivableId: item.id,
      patientId: item.patientId,
      paidAt: item.paidAt!,
      amountInCents: item.amountInCents,
      token: createSignatureToken(),
      createdAt: item.paidAt!,
    }));
  return {
    plans,
    appointments,
    movements,
    receivables,
    financialEvents,
    receiptSignatures,
    groups,
    enrollments,
    sessions,
    attendance,
  };
}

/** Mensagens padrão de exemplo para as campanhas de WhatsApp (sem imagens). */
export const demoMessageTemplates = [
  {
    id: "7e5a0c10-0000-4000-8000-000000000001",
    title: "Convite para aula experimental",
    body: "Olá, {{nome}}! Tudo bem? 😊\nAbrimos novos horários de *Pilates* e queremos te convidar para uma aula experimental gratuita. Quer que eu reserve um horário para você?",
  },
  {
    id: "7e5a0c10-0000-4000-8000-000000000002",
    title: "Sentimos sua falta",
    body: "Oi, {{nome}}! Sentimos sua falta por aqui 💚\nQue tal voltar a cuidar do corpo com a gente? Esta semana temos condições especiais para retorno.",
  },
  {
    id: "7e5a0c10-0000-4000-8000-000000000003",
    title: "Aviso de feriado",
    body: "Olá, {{nome}}! Passando para avisar que no feriado o estúdio estará fechado. Suas aulas seguem normalmente nos outros dias. Qualquer dúvida, é só chamar!",
  },
] as const;

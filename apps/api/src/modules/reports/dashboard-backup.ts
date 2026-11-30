import {
  availabilityMinutes,
  availabilityTime,
  availabilityWeekdayLabels,
  type Appointment,
  type ExternalGroupRow,
  type GroupClass,
  type GroupEnrollment,
  type GroupSession,
  type Holiday,
  type Professional,
  type ProfessionalAvailability,
  type ScheduleBlock,
  type WaitlistEntry,
  waitlistStatusLabels,
} from "@crm/contracts";
import {
  addTableSheet,
  createWorkbook,
  sheetDate,
  workbookBuffer,
  type SheetColumn,
} from "../../infrastructure/spreadsheet.js";
import { clinicDateOf } from "../finance/daily-cash.js";
import { daysSince } from "../groups/groups-overview.js";

/**
 * Backup do painel em Excel (EN13): turmas, calendário das profissionais com os horários
 * livres e lista de espera. Os horários livres saem do expediente cadastrado (DP1) menos
 * atendimentos, aulas de turma da profissional, bloqueios da agenda e feriados; sem
 * expediente, não há horário livre.
 */

/** Trecho de um dia em minutos desde a meia-noite (fuso da clínica), fim exclusivo. */
export interface MinuteRange {
  start: number;
  end: number;
}

export interface BusyRange extends MinuteRange {
  label: string;
}

export interface CalendarDayRow {
  /** aaaa-mm-dd no fuso da clínica. */
  date: string;
  weekday: number;
  professionalId: string;
  professionalName: string;
  /** Expediente do dia da semana; vazio = sem expediente cadastrado nesse dia. */
  work: MinuteRange[];
  /** Atendimentos, aulas e bloqueios do dia, em ordem de início. */
  busy: BusyRange[];
  /** Expediente menos o que está ocupado; vazio em feriado. */
  free: MinuteRange[];
  holiday?: string;
}

export interface CalendarSources {
  from: string;
  to: string;
  timeZone: string;
  /** Profissionais ativas das filiais da leitura, na ordem desejada. */
  availability: readonly ProfessionalAvailability[];
  professionals: readonly Pick<Professional, "id" | "fullName">[];
  appointments: readonly Appointment[];
  sessions: readonly GroupSession[];
  blocks: readonly ScheduleBlock[];
  holidays: readonly Pick<Holiday, "date" | "name">[];
}

const dayMinutes = 24 * 60;

/** Data (aaaa-mm-dd) e minutos desde a meia-noite de um instante no fuso da clínica. */
function localMoment(timestamp: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(timestamp))
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

/** Datas do período, das duas pontas inclusive. */
export function periodDates(from: string, to: string) {
  const dates: string[] = [];
  for (
    let time = Date.parse(`${from}T00:00:00.000Z`);
    time <= Date.parse(`${to}T00:00:00.000Z`);
    time += 86_400_000
  )
    dates.push(new Date(time).toISOString().slice(0, 10));
  return dates;
}

/** Parte de um item [início, fim) que cai na data, em minutos; `null` se não cai. */
function rangeOnDate(
  item: { startsAt: string; endsAt: string },
  date: string,
  timeZone: string,
): MinuteRange | null {
  const start = localMoment(item.startsAt, timeZone),
    end = localMoment(item.endsAt, timeZone);
  if (start.date > date || end.date < date) return null;
  const range = {
    start: start.date < date ? 0 : start.minutes,
    end: end.date > date ? dayMinutes : end.minutes,
  };
  return range.end > range.start ? range : null;
}

/** `ranges` menos `taken` (todos em minutos), mantendo a ordem. */
export function subtractRanges(
  ranges: readonly MinuteRange[],
  taken: readonly MinuteRange[],
): MinuteRange[] {
  let result = ranges.map(({ start, end }) => ({ start, end }));
  for (const cut of taken)
    result = result.flatMap((range) =>
      cut.end <= range.start || cut.start >= range.end
        ? [range]
        : [
            ...(cut.start > range.start
              ? [{ start: range.start, end: cut.start }]
              : []),
            ...(cut.end < range.end
              ? [{ start: cut.end, end: range.end }]
              : []),
          ],
    );
  return result;
}

/** Calendário por dia e profissional; só entram dias com expediente ou com algo ocupado. */
export function buildCalendarRows(sources: CalendarSources): CalendarDayRow[] {
  const names = new Map(
    sources.professionals.map((item) => [item.id, item.fullName]),
  );
  const holidays = new Map(
    sources.holidays.map((item) => [item.date, item.name]),
  );
  const busyItems = [
    ...sources.appointments
      .filter((item) => item.status !== "cancelled")
      .map((item) => ({
        professionalId: item.professionalId,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        label: `Atendimento: ${item.patientName} (${item.serviceName})`,
      })),
    ...sources.sessions
      .filter((item) => item.status !== "cancelled")
      .map((item) => ({
        professionalId: item.professionalId,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        label: `Turma: ${item.groupName}`,
      })),
    ...sources.blocks
      .filter((item) => item.status === "active" && item.professionalId)
      .map((item) => ({
        professionalId: item.professionalId!,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        label: `Bloqueio: ${item.reason}`,
      })),
  ];
  const rows: CalendarDayRow[] = [];
  for (const date of periodDates(sources.from, sources.to)) {
    const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay(),
      holiday = holidays.get(date);
    for (const { professionalId, intervals } of sources.availability) {
      const work = intervals
        .filter((interval) => interval.weekday === weekday)
        .map((interval) => ({
          start: availabilityMinutes(interval.start),
          end: availabilityMinutes(interval.end),
        }));
      const busy = busyItems
        .filter((item) => item.professionalId === professionalId)
        .flatMap((item) => {
          const range = rangeOnDate(item, date, sources.timeZone);
          return range ? [{ ...range, label: item.label }] : [];
        })
        .sort(
          (left, right) => left.start - right.start || left.end - right.end,
        );
      if (!work.length && !busy.length) continue;
      rows.push({
        date,
        weekday,
        professionalId,
        professionalName: names.get(professionalId) ?? "Profissional",
        work,
        busy,
        free: holiday ? [] : subtractRanges(work, busy),
        ...(holiday ? { holiday } : {}),
      });
    }
  }
  return rows;
}

export interface WaitlistBackupRow {
  patientName: string;
  kind: "service" | "group";
  itemName: string;
  professionalName: string;
  /** aaaa-mm-dd no fuso da clínica. */
  since: string;
  daysWaiting: number;
  status: string;
  queuePosition?: number;
  notes: string;
}

/**
 * Quem está esperando: entradas de serviço ainda na fila (aguardando ou avisado) e a espera
 * das turmas ativas (matrículas `waitlisted`), da espera mais antiga para a mais nova
 * (pelo instante da entrada na fila).
 */
export function buildWaitlistRows(
  entries: readonly WaitlistEntry[],
  groups: readonly GroupClass[],
  enrollments: readonly GroupEnrollment[],
  today: string,
  timeZone: string,
): WaitlistBackupRow[] {
  const activeGroups = new Map(
    groups.filter((group) => group.active).map((group) => [group.id, group]),
  );
  const rows: (WaitlistBackupRow & { at: string })[] = [
    ...entries
      .filter(
        (entry) =>
          entry.kind === "service" &&
          (entry.status === "waiting" || entry.status === "contacted"),
      )
      .map((entry) => {
        const since = clinicDateOf(entry.createdAt, timeZone);
        return {
          at: entry.createdAt,
          patientName: entry.patientName,
          kind: "service" as const,
          itemName: entry.itemName,
          professionalName: "",
          since,
          daysWaiting: daysSince(since, today),
          status: waitlistStatusLabels[entry.status],
          notes: entry.notes,
        };
      }),
    ...enrollments.flatMap((enrollment) => {
      const group = activeGroups.get(enrollment.groupId);
      if (!group || enrollment.status !== "waitlisted") return [];
      const since = clinicDateOf(enrollment.enrolledAt, timeZone);
      return [
        {
          at: enrollment.enrolledAt,
          patientName: enrollment.patientName,
          kind: "group" as const,
          itemName: group.name,
          professionalName: group.professionalName,
          since,
          daysWaiting: daysSince(since, today),
          status: "Na fila da turma",
          ...(enrollment.queuePosition === undefined
            ? {}
            : { queuePosition: enrollment.queuePosition }),
          notes: "",
        },
      ];
    }),
  ];
  return rows
    .sort(
      (left, right) =>
        left.at.localeCompare(right.at) ||
        left.patientName.localeCompare(right.patientName, "pt-BR"),
    )
    .map((row): WaitlistBackupRow => {
      const { at, ...rest } = row;
      void at;
      return rest;
    });
}

export interface GroupBackupRow extends ExternalGroupRow {
  /** Aulas não canceladas da turma no período. */
  sessionsInPeriod: number;
}

export interface DashboardBackup {
  groups: GroupBackupRow[];
  calendar: CalendarDayRow[];
  waitlist: WaitlistBackupRow[];
  /** Valores (faturamento e inadimplência) só com `finance.view`. */
  showFinance: boolean;
}

const rangeText = ({ start, end }: MinuteRange) =>
  `${availabilityTime(start)}–${availabilityTime(end)}`;
const hours = (ranges: readonly MinuteRange[]) =>
  Math.round(
    (ranges.reduce((total, range) => total + range.end - range.start, 0) / 60) *
      100,
  ) / 100;
const money = (cents: number | undefined) =>
  cents === undefined ? null : cents / 100;
/** Segunda primeiro, como na agenda. */
const weekOrder = (weekday: number) => (weekday + 6) % 7;

export function groupSlotsText(slots: ExternalGroupRow["weeklySlots"]) {
  return [...slots]
    .sort(
      (left, right) =>
        weekOrder(left.weekday) - weekOrder(right.weekday) ||
        left.startTime.localeCompare(right.startTime),
    )
    .map(
      (slot) =>
        `${availabilityWeekdayLabels[slot.weekday]} ${slot.startTime}–${slot.endTime}`,
    )
    .join("\n");
}

function calendarNote(row: CalendarDayRow) {
  if (row.holiday) return `Feriado: ${row.holiday}`;
  if (!row.work.length) return "Sem expediente cadastrado neste dia";
  return null;
}

export async function dashboardBackupToXlsx(
  backup: DashboardBackup,
): Promise<Buffer> {
  const workbook = createWorkbook();
  const groupColumns: SheetColumn<GroupBackupRow>[] = [
    { header: "Turma", value: (row) => row.name },
    { header: "Serviço", value: (row) => row.serviceName },
    { header: "Profissional", value: (row) => row.professionalName },
    { header: "Sala", value: (row) => row.roomName },
    { header: "Horários", value: (row) => groupSlotsText(row.weeklySlots) },
    { header: "Situação", value: (row) => (row.active ? "Ativa" : "Inativa") },
    { header: "Vagas", kind: "integer", value: (row) => row.capacity },
    { header: "Alunos ativos", kind: "integer", value: (row) => row.enrolled },
    { header: "Vagas livres", kind: "integer", value: (row) => row.freeSeats },
    {
      header: "Ocupação",
      kind: "percent",
      value: (row) => (row.capacity > 0 ? row.enrolled / row.capacity : 0),
    },
    {
      header: "Lista de espera",
      kind: "integer",
      value: (row) => row.waitlistCount,
    },
    {
      header: "Aulas no período",
      kind: "integer",
      value: (row) => row.sessionsInPeriod,
    },
    { header: "Alunos", value: (row) => row.memberNames.join("\n") },
    ...(backup.showFinance
      ? ([
          {
            header: "Faturamento mensal",
            kind: "currency",
            value: (row) => money(row.monthlyRevenueInCents),
          },
          {
            header: "Faturamento potencial",
            kind: "currency",
            value: (row) => money(row.potentialMonthlyRevenueInCents),
          },
          {
            header: "Alunos inadimplentes",
            kind: "integer",
            value: (row) => row.overdueMembers ?? 0,
          },
          {
            header: "Valor em atraso",
            kind: "currency",
            value: (row) => money(row.overdueInCents ?? 0),
          },
        ] satisfies SheetColumn<GroupBackupRow>[])
      : []),
  ];
  addTableSheet(workbook, "Turmas", groupColumns, backup.groups);

  addTableSheet<CalendarDayRow>(
    workbook,
    "Calendário",
    [
      { header: "Data", kind: "date", value: (row) => sheetDate(row.date) },
      {
        header: "Dia da semana",
        value: (row) => availabilityWeekdayLabels[row.weekday],
      },
      { header: "Profissional", value: (row) => row.professionalName },
      {
        header: "Expediente",
        value: (row) => row.work.map(rangeText).join("\n") || null,
      },
      {
        header: "Ocupado",
        value: (row) =>
          row.busy
            .map((item) => `${rangeText(item)} ${item.label}`)
            .join("\n") || null,
      },
      {
        header: "Horários livres",
        value: (row) => row.free.map(rangeText).join("\n") || null,
      },
      {
        header: "Horas de expediente",
        kind: "decimal",
        value: (row) => hours(row.work),
      },
      {
        header: "Horas livres",
        kind: "decimal",
        value: (row) => hours(row.free),
      },
      { header: "Observação", value: calendarNote },
    ],
    backup.calendar,
  );

  addTableSheet<WaitlistBackupRow>(
    workbook,
    "Lista de espera",
    [
      { header: "Cliente", value: (row) => row.patientName },
      {
        header: "Tipo",
        value: (row) => (row.kind === "group" ? "Turma" : "Serviço"),
      },
      { header: "Serviço ou turma", value: (row) => row.itemName },
      {
        header: "Profissional",
        value: (row) => row.professionalName || null,
      },
      { header: "Desde", kind: "date", value: (row) => sheetDate(row.since) },
      {
        header: "Dias de espera",
        kind: "integer",
        value: (row) => row.daysWaiting,
      },
      { header: "Situação", value: (row) => row.status },
      {
        header: "Posição na fila",
        kind: "integer",
        value: (row) => row.queuePosition,
      },
      { header: "Observações", value: (row) => row.notes || null },
    ],
    backup.waitlist,
  );
  return workbookBuffer(workbook);
}

import type {
  Appointment,
  GroupClass,
  GroupEnrollment,
  GroupSession,
  ScheduleBlock,
  WaitlistEntry,
} from "@crm/contracts";
import { describe, expect, it } from "vitest";
import {
  buildCalendarRows,
  buildWaitlistRows,
  groupSlotsText,
  periodDates,
  subtractRanges,
} from "./dashboard-backup.js";

const ana = "33333333-3333-4333-8333-333333333333",
  paulo = "44444444-4444-4444-8444-444444444444",
  timeZone = "America/Sao_Paulo";

// 2026-11-30 é segunda-feira; São Paulo está em UTC−3.
const appointment = (
  startsAt: string,
  endsAt: string,
  status: Appointment["status"] = "scheduled",
  professionalId = ana,
) =>
  ({
    professionalId,
    startsAt,
    endsAt,
    status,
    patientName: "Helena Almeida",
    serviceName: "Pilates",
  }) as Appointment;
const session = (startsAt: string, endsAt: string, professionalId = ana) =>
  ({
    professionalId,
    startsAt,
    endsAt,
    status: "scheduled",
    groupName: "Pilates Turma A",
  }) as GroupSession;
const block = (startsAt: string, endsAt: string, professionalId?: string) =>
  ({
    ...(professionalId ? { professionalId } : {}),
    startsAt,
    endsAt,
    status: "active",
    reason: "Curso",
  }) as ScheduleBlock;

const base = {
  from: "2026-11-30",
  to: "2026-12-02",
  timeZone,
  professionals: [
    { id: ana, fullName: "Dra. Ana Martins" },
    { id: paulo, fullName: "Dr. Paulo Nunes" },
  ],
  availability: [
    {
      professionalId: ana,
      intervals: [
        { weekday: 1, start: "08:00", end: "12:00" },
        { weekday: 1, start: "14:00", end: "16:00" },
        { weekday: 3, start: "08:00", end: "12:00" },
      ],
    },
    { professionalId: paulo, intervals: [] },
  ],
  appointments: [] as Appointment[],
  sessions: [] as GroupSession[],
  blocks: [] as ScheduleBlock[],
  holidays: [] as { date: string; name: string }[],
};

describe("backup do painel: horários livres", () => {
  it("lista as datas do período e subtrai trechos", () => {
    expect(periodDates("2026-11-30", "2026-12-02")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
    expect(
      subtractRanges(
        [{ start: 480, end: 720 }],
        [
          { start: 540, end: 600 },
          { start: 700, end: 800 },
          { start: 100, end: 200 },
        ],
      ),
    ).toEqual([
      { start: 480, end: 540 },
      { start: 600, end: 700 },
    ]);
  });

  it("desconta atendimentos, aulas da profissional e bloqueios do expediente, no fuso da clínica", () => {
    const rows = buildCalendarRows({
      ...base,
      appointments: [
        appointment("2026-11-30T12:00:00.000Z", "2026-11-30T12:50:00.000Z"),
        // Cancelado e de outra profissional não ocupam a Ana.
        appointment(
          "2026-11-30T17:00:00.000Z",
          "2026-11-30T18:00:00.000Z",
          "cancelled",
        ),
        appointment(
          "2026-11-30T11:00:00.000Z",
          "2026-11-30T12:00:00.000Z",
          "scheduled",
          paulo,
        ),
      ],
      sessions: [
        session("2026-11-30T13:00:00.000Z", "2026-11-30T14:00:00.000Z"),
      ],
      blocks: [
        block("2026-11-30T14:30:00.000Z", "2026-11-30T15:00:00.000Z", ana),
        // Bloqueio só da sala não ocupa a profissional.
        block("2026-11-30T17:00:00.000Z", "2026-11-30T19:00:00.000Z"),
      ],
    });
    const monday = rows.filter((row) => row.date === "2026-11-30");
    expect(monday.map((row) => row.professionalName)).toEqual([
      "Dra. Ana Martins",
      "Dr. Paulo Nunes",
    ]);
    expect(monday[0]).toMatchObject({
      weekday: 1,
      work: [
        { start: 480, end: 720 },
        { start: 840, end: 960 },
      ],
      busy: [
        {
          start: 540,
          end: 590,
          label: "Atendimento: Helena Almeida (Pilates)",
        },
        { start: 600, end: 660, label: "Turma: Pilates Turma A" },
        { start: 690, end: 720, label: "Bloqueio: Curso" },
      ],
      free: [
        { start: 480, end: 540 },
        { start: 590, end: 600 },
        { start: 660, end: 690 },
        { start: 840, end: 960 },
      ],
    });
    // Paulo não tem expediente: aparece pelo atendimento, sem horário livre inventado.
    expect(monday[1]).toMatchObject({ work: [], free: [] });
    // Terça sem expediente nem ocupação: nenhuma linha; quarta só a Ana.
    expect(rows.filter((row) => row.date === "2026-12-01")).toEqual([]);
    expect(
      rows
        .filter((row) => row.date === "2026-12-02")
        .map((row) => [row.professionalName, row.free]),
    ).toEqual([["Dra. Ana Martins", [{ start: 480, end: 720 }]]]);
  });

  it("feriado zera os horários livres do dia", () => {
    const rows = buildCalendarRows({
      ...base,
      holidays: [{ date: "2026-12-02", name: "Aniversário da cidade" }],
    });
    expect(rows.find((row) => row.date === "2026-12-02")).toMatchObject({
      holiday: "Aniversário da cidade",
      work: [{ start: 480, end: 720 }],
      free: [],
    });
  });

  it("item que atravessa a meia-noite ocupa o fim de um dia e o começo do outro", () => {
    const rows = buildCalendarRows({
      ...base,
      blocks: [
        block("2026-12-01T02:00:00.000Z", "2026-12-02T12:00:00.000Z", ana),
      ],
    });
    expect(rows.find((row) => row.date === "2026-11-30")?.busy).toEqual([
      { start: 1380, end: 1440, label: "Bloqueio: Curso" },
    ]);
    expect(rows.find((row) => row.date === "2026-12-01")?.busy).toEqual([
      { start: 0, end: 1440, label: "Bloqueio: Curso" },
    ]);
    expect(rows.find((row) => row.date === "2026-12-02")?.free).toEqual([
      { start: 540, end: 720 },
    ]);
  });

  it("escreve os horários das turmas a partir de segunda", () => {
    expect(
      groupSlotsText([
        { weekday: 0, startTime: "09:00", endTime: "10:00" },
        { weekday: 3, startTime: "18:00", endTime: "19:00" },
        { weekday: 1, startTime: "07:00", endTime: "08:00" },
      ]),
    ).toBe("Segunda 07:00–08:00\nQuarta 18:00–19:00\nDomingo 09:00–10:00");
  });
});

describe("backup do painel: lista de espera", () => {
  it("junta a espera de serviços na fila e a das turmas ativas, da mais antiga à mais nova", () => {
    const entry = (
      patientName: string,
      status: WaitlistEntry["status"],
      createdAt: string,
      kind: WaitlistEntry["kind"] = "service",
    ) =>
      ({
        patientName,
        status,
        createdAt,
        kind,
        itemName: "Pilates",
        notes: "Prefere manhã",
      }) as WaitlistEntry;
    const group = (id: string, active: boolean) =>
      ({
        id,
        active,
        name: `Turma ${id}`,
        professionalName: "Dra. Ana Martins",
      }) as GroupClass;
    const enrollment = (
      groupId: string,
      patientName: string,
      status: GroupEnrollment["status"],
      enrolledAt: string,
    ) =>
      ({
        groupId,
        patientName,
        status,
        enrolledAt,
        queuePosition: 1,
      }) as GroupEnrollment;
    const rows = buildWaitlistRows(
      [
        entry("Bruna", "contacted", "2026-11-20T15:00:00.000Z"),
        // 02:00 UTC de 10/11 ainda é 09/11 em São Paulo.
        entry("Ana Clara", "waiting", "2026-11-10T02:00:00.000Z"),
        entry("Atendida", "served", "2026-11-01T12:00:00.000Z"),
        entry("Produto", "waiting", "2026-11-01T12:00:00.000Z", "product"),
      ],
      [group("A", true), group("B", false)],
      [
        enrollment("A", "Carla", "waitlisted", "2026-11-15T12:00:00.000Z"),
        enrollment("A", "Ativa", "active", "2026-11-01T12:00:00.000Z"),
        enrollment("B", "Inativa", "waitlisted", "2026-11-01T12:00:00.000Z"),
      ],
      "2026-11-29",
      timeZone,
    );
    expect(rows).toEqual([
      {
        patientName: "Ana Clara",
        kind: "service",
        itemName: "Pilates",
        professionalName: "",
        since: "2026-11-09",
        daysWaiting: 20,
        status: "Aguardando",
        notes: "Prefere manhã",
      },
      {
        patientName: "Carla",
        kind: "group",
        itemName: "Turma A",
        professionalName: "Dra. Ana Martins",
        since: "2026-11-15",
        daysWaiting: 14,
        status: "Na fila da turma",
        queuePosition: 1,
        notes: "",
      },
      {
        patientName: "Bruna",
        kind: "service",
        itemName: "Pilates",
        professionalName: "",
        since: "2026-11-20",
        daysWaiting: 9,
        status: "Avisado",
        notes: "Prefere manhã",
      },
    ]);
  });
});

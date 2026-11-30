import type { PermissionKey } from "@crm/contracts";
import ExcelJS from "exceljs";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../app.js";
import { MemoryClinicRepository } from "../../memory-repository.js";
import "../../test-support/legacy-setup.js";

const clinicId = "11111111-1111-4111-8111-111111111111",
  actorId = "22222222-2222-4222-8222-222222222222",
  ana = "33333333-3333-4333-8333-333333333333",
  helena = "99999999-9999-4999-8999-999999999999",
  lucas = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  room = "55555555-5555-4555-8555-555555555555",
  studio = "66666666-6666-4666-8666-666666666666",
  service = "77777777-7777-4777-8777-777777777777",
  apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** Próxima segunda-feira depois de amanhã (São Paulo): as aulas da turma já estão geradas. */
function nextMonday() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
  let date = addDays(today, 2);
  while (new Date(`${date}T00:00:00.000Z`).getUTCDay() !== 1)
    date = addDays(date, 1);
  return date;
}

async function setup() {
  const repository = new MemoryClinicRepository(false),
    app = await buildApp({ repository, logger: false });
  apps.push(app);
  const headers = (sub: string, role: "admin" | "user") => ({
    authorization: `Bearer ${app.jwt.sign({ sub, clinicId, role })}`,
  });
  let users = 0;
  const user = async (permissions: PermissionKey[]) => {
    users += 1;
    const created = await repository.createAdminUser(
      clinicId,
      actorId,
      {
        fullName: `Relatórios ${users}`,
        email: `relatorios${users}@example.com`,
        password: "Password123",
        role: "user",
        permissions,
      },
      "unused",
    );
    return headers(created.id, "user");
  };
  const monday = nextMonday(),
    wednesday = addDays(monday, 2),
    at = (date: string, time: string) => `${date}T${time}:00-03:00`;
  await repository.saveProfessionalAvailability(clinicId, actorId, ana, {
    intervals: [
      { weekday: 1, start: "08:00", end: "12:00" },
      { weekday: 3, start: "08:00", end: "12:00" },
    ],
  });
  await repository.createAppointment(clinicId, {
    patientId: helena,
    professionalId: ana,
    roomId: room,
    serviceId: service,
    startsAt: at(monday, "09:00"),
    notes: "",
    visitType: "regular",
  });
  const group = await repository.createGroupClass(clinicId, {
    serviceId: service,
    professionalId: ana,
    roomId: studio,
    capacity: 1,
    weeklySlots: [{ weekday: 1, startTime: "10:00", endTime: "11:00" }],
  });
  await repository.createGroupEnrollment(clinicId, {
    groupId: group.id,
    patientId: helena,
  });
  await repository.createGroupEnrollment(clinicId, {
    groupId: group.id,
    patientId: lucas,
  });
  await repository.createScheduleBlock(clinicId, {
    professionalId: ana,
    startsAt: at(monday, "11:30"),
    endsAt: at(monday, "12:00"),
    reason: "Reunião de equipe",
  });
  await repository.createHoliday(clinicId, {
    date: wednesday,
    name: "Feriado municipal",
  });
  await repository.createWaitlistEntry(clinicId, actorId, {
    patientId: lucas,
    kind: "service",
    serviceId: service,
    productId: null,
    notes: "Prefere manhã",
  });
  const download = (
    query: string,
    requestHeaders = headers(actorId, "admin"),
  ) =>
    app.inject({
      method: "GET",
      url: `/reports/dashboard-backup.xlsx?${query}`,
      headers: requestHeaders,
    });
  return { repository, user, download, monday, wednesday, group };
}

async function workbookOf(payload: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(payload as unknown as ExcelJS.Buffer);
  return workbook;
}

/** Linhas da aba como objetos `{ cabeçalho: valor }`. */
function sheetRows(workbook: ExcelJS.Workbook, name: string) {
  const sheet = workbook.getWorksheet(name)!;
  const headers = (sheet.getRow(1).values as unknown[]).slice(1) as string[];
  const rows: Record<string, unknown>[] = [];
  for (let number = 2; number <= sheet.rowCount; number += 1) {
    const values = sheet.getRow(number).values as unknown[];
    rows.push(
      Object.fromEntries(
        headers.map((header, index) => [header, values[index + 1] ?? null]),
      ),
    );
  }
  return { headers, rows };
}

describe("GET /reports/dashboard-backup.xlsx", () => {
  it("gera as abas Turmas, Calendário e Lista de espera com os horários livres do expediente", async () => {
    const { download, repository, monday, wednesday } = await setup();
    const from = monday,
      to = addDays(monday, 6);
    const response = await download(`from=${from}&to=${to}`);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("spreadsheetml.sheet");
    expect(response.headers["content-disposition"]).toContain(
      `backup-painel-${from}-${to}.xlsx`,
    );
    const workbook = await workbookOf(response.rawPayload);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Turmas",
      "Calendário",
      "Lista de espera",
    ]);

    const groups = sheetRows(workbook, "Turmas");
    expect(groups.headers).toEqual([
      "Turma",
      "Serviço",
      "Profissional",
      "Sala",
      "Horários",
      "Situação",
      "Vagas",
      "Alunos ativos",
      "Vagas livres",
      "Ocupação",
      "Lista de espera",
      "Aulas no período",
      "Alunos",
      "Faturamento mensal",
      "Faturamento potencial",
      "Alunos inadimplentes",
      "Valor em atraso",
    ]);
    expect(groups.rows).toHaveLength(1);
    expect(groups.rows[0]).toMatchObject({
      Serviço: "Fisioterapia individual",
      Profissional: "Dra. Ana Martins",
      Sala: "Estúdio 1",
      Horários: "Segunda 10:00–11:00",
      Situação: "Ativa",
      Vagas: 1,
      "Alunos ativos": 1,
      "Vagas livres": 0,
      Ocupação: 1,
      "Lista de espera": 1,
      "Aulas no período": 1,
      Alunos: "Helena Almeida",
      "Alunos inadimplentes": 0,
      "Valor em atraso": 0,
    });

    const calendar = sheetRows(workbook, "Calendário");
    expect(calendar.headers).toEqual([
      "Data",
      "Dia da semana",
      "Profissional",
      "Expediente",
      "Ocupado",
      "Horários livres",
      "Horas de expediente",
      "Horas livres",
      "Observação",
    ]);
    // Só a Ana tem expediente; o Paulo não tem nada na semana e não aparece.
    expect(calendar.rows.map((row) => row["Profissional"])).toEqual([
      "Dra. Ana Martins",
      "Dra. Ana Martins",
    ]);
    expect(calendar.rows[0]).toMatchObject({
      Data: new Date(`${monday}T00:00:00.000Z`),
      "Dia da semana": "Segunda",
      Expediente: "08:00–12:00",
      Ocupado: [
        "09:00–09:50 Atendimento: Helena Almeida (Fisioterapia individual)",
        "10:00–11:00 Turma: Fisioterapia individual Turma A",
        "11:30–12:00 Bloqueio: Reunião de equipe",
      ].join("\n"),
      "Horários livres": "08:00–09:00\n09:50–10:00\n11:00–11:30",
      "Horas de expediente": 4,
      "Horas livres": 1.67,
      Observação: null,
    });
    expect(calendar.rows[1]).toMatchObject({
      Data: new Date(`${wednesday}T00:00:00.000Z`),
      "Dia da semana": "Quarta",
      "Horários livres": null,
      "Horas livres": 0,
      Observação: "Feriado: Feriado municipal",
    });

    const waitlist = sheetRows(workbook, "Lista de espera");
    expect(waitlist.headers).toEqual([
      "Cliente",
      "Tipo",
      "Serviço ou turma",
      "Profissional",
      "Desde",
      "Dias de espera",
      "Situação",
      "Posição na fila",
      "Observações",
    ]);
    // A matrícula e a entrada de serviço podem ser gravadas no mesmo milissegundo,
    // então a ordem entre as duas não é garantida aqui (a ordem por data é coberta no
    // teste unitário de `buildWaitlistRows`).
    expect(waitlist.rows).toHaveLength(2);
    expect(
      waitlist.rows.map((row) => [
        row["Cliente"],
        row["Tipo"],
        row["Serviço ou turma"],
        row["Situação"],
        row["Dias de espera"],
      ]),
    ).toEqual(
      expect.arrayContaining([
        [
          "Lucas Ribeiro",
          "Turma",
          "Fisioterapia individual Turma A",
          "Na fila da turma",
          0,
        ],
        [
          "Lucas Ribeiro",
          "Serviço",
          "Fisioterapia individual",
          "Aguardando",
          0,
        ],
      ]),
    );

    const audit = await repository.listAdminAuditEvents(clinicId);
    expect(
      audit.some(
        (event) => event.action === "reports.dashboard_backup_exported",
      ),
    ).toBe(true);
  });

  it("sem acesso ao Financeiro não leva faturamento nem inadimplência", async () => {
    const { download, user, monday } = await setup();
    const headers = await user([
      "reports.view",
      "reports.management",
      "reports.management_export",
    ]);
    const response = await download(`from=${monday}&to=${monday}`, headers);
    expect(response.statusCode).toBe(200);
    const { headers: columns } = sheetRows(
      await workbookOf(response.rawPayload),
      "Turmas",
    );
    expect(columns).not.toContain("Faturamento mensal");
    expect(columns).not.toContain("Valor em atraso");
    expect(columns.at(-1)).toBe("Alunos");
  });

  it("exige a permissão de exportar o relatório gerencial", async () => {
    const { download, user, monday } = await setup();
    const denied = await download(
      `from=${monday}&to=${monday}`,
      await user(["reports.view", "reports.management"]),
    );
    expect(denied.statusCode).toBe(403);
  });

  it("recusa período acima de 31 dias ou invertido", async () => {
    const { download, monday } = await setup();
    const tooLong = await download(`from=${monday}&to=${addDays(monday, 31)}`);
    expect(tooLong.statusCode).toBe(400);
    expect(tooLong.body).toContain("até 31 dias");
    expect(
      (await download(`from=${monday}&to=${addDays(monday, 30)}`)).statusCode,
    ).toBe(200);
    expect(
      (await download(`from=${monday}&to=${addDays(monday, -1)}`)).statusCode,
    ).toBe(400);
  });
});

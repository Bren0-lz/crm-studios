import { randomUUID } from "node:crypto";
import type {
  GroupClass,
  GroupSession,
  GroupWorkspace,
  PatientPlan,
  Room,
} from "@crm/contracts";
import type { MemoryClinicRepository } from "../apps/api/src/memory-repository.js";
import type { MemoryRepositoryContext } from "../apps/api/src/storage/memory/context.js";
import { addLegacyTabService } from "../apps/api/src/test-support/legacy-tab-service.js";
import {
  test,
  expect,
  login,
  seedPatient,
  seedPatientPlan,
  selectPatient,
  clinicToday,
} from "./fixtures.js";

/**
 * Regressão dos críticos da rodada 8 (QR1): QC1, QC3, QC4, QC5, QC6 e QC8. Nenhum cenário
 * depende da hora do dia (QF1): "passado" é sempre um dia anterior e "futuro" um dia seguinte,
 * no fuso da clínica.
 */

const day = 86_400_000;

/** Data (AAAA-MM-DD) no fuso da clínica deslocada `days` dias a partir de hoje. */
function clinicDay(days: number) {
  const [year, month, date] = clinicToday().split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + days))
    .toISOString()
    .slice(0, 10);
}

function clinicDateOf(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date(value));
}

/** Dados que a API não deixa criar no passado ficam no repositório em memória do teste. */
function memoryContext(repository: MemoryClinicRepository) {
  return (repository as unknown as { context: MemoryRepositoryContext })
    .context;
}

/**
 * Encontros só são gerados daqui para a frente: copia o primeiro encontro futuro (a partir de
 * amanhã) da turma para ontem, no mesmo horário, como um encontro que já aconteceu.
 */
function addPastGroupSession(
  repository: MemoryClinicRepository,
  groupId: string,
): GroupSession {
  const context = memoryContext(repository);
  const tomorrow = clinicDay(1);
  const future = context.groupSessions
    .filter(
      (item) =>
        item.groupId === groupId && clinicDateOf(item.startsAt) >= tomorrow,
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]!;
  const shift =
    (Date.parse(`${clinicDateOf(future.startsAt)}T12:00:00Z`) -
      Date.parse(`${clinicDay(-1)}T12:00:00Z`)) /
    day;
  const past: GroupSession = {
    ...future,
    id: randomUUID(),
    startsAt: new Date(Date.parse(future.startsAt) - shift * day).toISOString(),
    endsAt: new Date(Date.parse(future.endsAt) - shift * day).toISOString(),
    attendanceCount: 0,
  };
  expect(clinicDateOf(past.startsAt)).toBe(clinicDay(-1));
  context.groupSessions.push(past);
  return past;
}

const everyDay = (startTime: string, endTime: string) =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime, endTime }));

async function groupResources(api: Parameters<typeof seedPatient>[0]) {
  const [service] = await (await api.get("/services")).json();
  const [professional] = await (await api.get("/professionals")).json();
  const rooms: Room[] = await (await api.get("/rooms")).json();
  const room = rooms.find((item) => item.active && item.capacity >= 2)!;
  expect(room).toBeDefined();
  return { service, professional, room };
}

async function readGroupWorkspace(
  api: Parameters<typeof seedPatient>[0],
): Promise<GroupWorkspace> {
  const from = new Date(Date.now() - 3 * day).toISOString();
  // Mesma janela que a tela de turmas consulta (até 120 dias à frente).
  const to = new Date(Date.now() + 130 * day).toISOString();
  const response = await api.get("/groups/workspace", {
    params: { from, to },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

test("QC1: negative previous sales show no impossible percentage", async ({
  page,
  api,
  apiServer,
}) => {
  const patient = await seedPatient(api, "Cliente Base Negativa");
  const [service] = await (await api.get("/services")).json();
  const sell = async (name: string, totalValueInCents: number) => {
    const services = [
      { serviceId: service.id, totalSessions: 4, totalValueInCents },
    ];
    const template = await api.post("/plan-templates", {
      data: { name, kind: "fixed_package", totalValueInCents, services },
    });
    expect(template.status(), await template.text()).toBe(201);
    const plan = await api.post("/plans", {
      data: {
        patientId: patient.id,
        planTemplateId: (await template.json()).id,
        name,
        kind: "fixed_package",
        services,
        totalValueInCents,
        installments: 1,
        validFrom: clinicToday(),
        firstDueDate: clinicToday(),
      },
    });
    expect(plan.status(), await plan.text()).toBe(201);
    return (await plan.json()) as PatientPlan;
  };
  // Ontem: venda de R$ 7.000 cancelada no mesmo dia com estorno de R$ 14.000, como nos
  // registros antigos do QA de 17/10 (a tela não cria isso hoje): base anterior de −R$ 7.000.
  const refunded = await sell("Plano estornado", 700_000);
  const cancelled = await api.patch(`/plans/${refunded.id}/status`, {
    data: { status: "cancelled" },
  });
  expect(cancelled.ok(), await cancelled.text()).toBe(true);
  const stored = memoryContext(apiServer.repository).patientPlans.find(
    (item) => item.id === refunded.id,
  )!;
  stored.createdAt = `${clinicDay(-1)}T13:00:00.000Z`;
  stored.cancelledAt = `${clinicDay(-1)}T15:00:00.000Z`;
  stored.cancelledValueInCents = 1_400_000;
  // Hoje: R$ 490 vendidos.
  await sell("Plano de hoje", 49_000);
  const report = await api.get("/reports/sales/period", {
    params: { from: clinicToday(), to: clinicToday() },
  });
  expect(report.ok(), await report.text()).toBe(true);
  expect(await report.json()).toMatchObject({
    summary: { netSalesInCents: 49_000 },
    previous: { netSalesInCents: -700_000 },
    changeInCents: 749_000,
    changePercent: null,
  });

  await login(page);
  await page.goto("/relatorios");
  await page.getByLabel("De", { exact: true }).fill(clinicToday());
  await page.getByLabel("Até", { exact: true }).fill(clinicToday());
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  const kpi = page
    .locator(".reports-sales .reports-kpis article")
    .filter({ hasText: "Vendido líquido" });
  await expect(kpi.locator("strong")).toContainText("490,00");
  const badge = kpi.locator(".trend-badge");
  await expect(badge).toHaveText(/^Sem base de comparação · \+R\$\s7\.490,00$/);
  await expect(badge).not.toContainText("%");
  // Subiu em relação ao período anterior: seta para cima e cor de melhora, nunca vermelha.
  await expect(badge).toHaveClass(/\bbetter\b/);
  await expect(badge).not.toHaveClass(/\bworse\b/);
  await expect(badge.locator("svg.lucide-arrow-up")).toHaveCount(1);
});

test("QC3: a future appointment cannot be marked as completed", async ({
  page,
  api,
}) => {
  const patient = await seedPatient(api, "Cliente Atendimento Futuro");
  const [service] = await (await api.get("/services")).json();
  const [professional] = await (await api.get("/professionals")).json();
  const [room] = await (await api.get("/rooms")).json();
  const plan = await seedPatientPlan(api, patient.id, service.id);
  // Primeiro dia a partir de amanhã que não seja feriado.
  let appointment: { id: string; startsAt: string } | undefined;
  let daysAhead = 0;
  while (!appointment && daysAhead < 10) {
    daysAhead += 1;
    const created = await api.post("/appointments", {
      data: {
        patientId: patient.id,
        planId: plan.id,
        serviceId: service.id,
        professionalId: professional.id,
        roomId: room.id,
        startsAt: `${clinicDay(daysAhead)}T10:00:00-03:00`,
      },
    });
    if (created.status() === 201) appointment = await created.json();
    else expect((await created.json()).code).toBe("HOLIDAY");
  }
  expect(appointment).toBeDefined();
  const [, month, date] = clinicDay(daysAhead).split("-");
  const hint = `Disponível a partir de ${date}/${month} às 09:45`;

  await login(page);
  await page.goto("/agenda");
  for (let index = 0; index < daysAhead; index += 1)
    await page
      .getByRole("button", { name: "Próximo dia", exact: true })
      .click();
  await page
    .getByRole("button", {
      name: `Detalhes de ${patient.fullName}`,
      exact: true,
    })
    .click();
  const completed = page.getByRole("button", {
    name: "Marcar como realizado",
    exact: true,
  });
  await expect(completed).toBeDisabled();
  await expect(completed).toHaveAccessibleDescription(hint);
  await expect(
    page.getByRole("button", { name: "Marcar falta", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText(hint, { exact: true })).toBeVisible();

  // A API recusa mesmo sem passar pela tela.
  for (const status of ["completed", "no_show"]) {
    const response = await api.patch(
      `/appointments/${appointment!.id}/status`,
      { data: { status } },
    );
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "APPOINTMENT_NOT_STARTED",
      message: `${hint}.`,
    });
  }
  const [stored] = (
    await (
      await api.get("/appointments", {
        params: {
          from: `${clinicDay(daysAhead)}T00:00:00-03:00`,
          to: `${clinicDay(daysAhead)}T23:59:59-03:00`,
        },
      })
    ).json()
  ).filter((item: { id: string }) => item.id === appointment!.id);
  expect(stored.status).toBe("scheduled");
});

test("QC4: an enrollment starting today stays out of past meetings", async ({
  page,
  api,
  apiServer,
}) => {
  const patient = await seedPatient(api, "Cliente Matrícula Nova");
  const { service, professional, room } = await groupResources(api);
  const created = await api.post("/groups", {
    data: {
      name: "Turma Matrícula Nova",
      serviceId: service.id,
      professionalId: professional.id,
      roomId: room.id,
      capacity: 2,
      weeklySlots: everyDay("19:00", "20:00"),
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const group: GroupClass = await created.json();
  const past = addPastGroupSession(apiServer.repository, group.id);
  const future = (await readGroupWorkspace(api)).sessions.find(
    (item) =>
      item.groupId === group.id && clinicDateOf(item.startsAt) > clinicToday(),
  )!;
  expect(future).toBeDefined();

  await login(page);
  await page.goto("/turmas");
  // Matrícula pela tela, com o início padrão (hoje).
  await page.getByRole("button", { name: "Matricular cliente" }).click();
  const enrollment = page.getByRole("dialog", { name: "Nova matrícula" });
  await enrollment
    .getByRole("combobox", { name: "Turma" })
    .selectOption(group.id);
  await selectPatient(enrollment, patient.fullName);
  await expect(enrollment.getByLabel("Início da matrícula")).toHaveValue(
    clinicToday(),
  );
  await enrollment
    .getByRole("button", { name: "Matricular", exact: true })
    .click();
  await expect(enrollment).toHaveCount(0);

  const meeting = page.getByRole("dialog", { name: group.name, exact: true });
  const participant = meeting.getByRole("combobox", {
    name: `Frequência de ${patient.fullName}`,
  });
  // Encontro de amanhã: a cliente participa.
  await page.goto(`/turmas?sessionId=${future.id}`);
  await expect(page.locator('[role="dialog"]')).toHaveCount(2);
  await expect(participant).toBeVisible();
  // Encontro de ontem, antes do início da matrícula: a cliente não aparece.
  await page.goto(`/turmas?sessionId=${past.id}`);
  await expect(page.locator('[role="dialog"]')).toHaveCount(2);
  await expect(
    meeting.getByRole("combobox", { name: "Profissional deste encontro" }),
  ).toBeVisible();
  await expect(participant).toHaveCount(0);
  await expect(meeting.getByText(patient.fullName)).toHaveCount(0);

  // Presença no encontro anterior à matrícula também é recusada pela API.
  const attendance = await api.put(
    `/group-sessions/${past.id}/attendance/${patient.id}`,
    { data: { status: "present" } },
  );
  expect(attendance.ok()).toBe(false);
  const workspace = await readGroupWorkspace(api);
  expect(
    workspace.attendance.filter((item) => item.sessionId === past.id),
  ).toEqual([]);
});

test("QC5: replacements are offered and booked only in future meetings", async ({
  page,
  api,
  apiServer,
}) => {
  const patient = await seedPatient(api, "Bruna Reposição Futura");
  const { service, professional, room } = await groupResources(api);
  const groups: GroupClass[] = [];
  for (const [name, slots] of [
    ["Turma da Falta", everyDay("07:00", "08:00")],
    ["Turma da Reposição", everyDay("20:00", "21:00")],
  ] as const) {
    const response = await api.post("/groups", {
      data: {
        name,
        serviceId: service.id,
        professionalId: professional.id,
        roomId: room.id,
        capacity: 2,
        weeklySlots: slots,
      },
    });
    expect(response.status(), await response.text()).toBe(201);
    groups.push(await response.json());
  }
  const [source, target] = groups as [GroupClass, GroupClass];
  const enrolled = await api.post("/group-enrollments", {
    data: { groupId: source.id, patientId: patient.id },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(201);
  const past = addPastGroupSession(apiServer.repository, target.id);
  const before = await readGroupWorkspace(api);
  const futureOf = (groupId: string) =>
    before.sessions.filter(
      (item) =>
        item.groupId === groupId && clinicDateOf(item.startsAt) > clinicToday(),
    );
  const absence = futureOf(source.id)[0]!;
  const destination = futureOf(target.id)[0]!;
  const excused = await api.put(
    `/group-sessions/${absence.id}/attendance/${patient.id}`,
    { data: { status: "excused_absence" } },
  );
  expect(excused.ok(), await excused.text()).toBe(true);
  const credit = (await readGroupWorkspace(api)).replacementCredits.find(
    (item) => item.patientId === patient.id && item.status === "available",
  )!;
  expect(credit).toBeDefined();

  // A API recusa o encontro que já passou e o próprio encontro da falta.
  for (const [sessionId, message] of [
    [past.id, "Escolha um encontro futuro."],
    [absence.id, "A reposição precisa ser em outro encontro, não no da falta."],
  ] as const) {
    const refused = await api.post("/group-replacements/book", {
      data: { creditId: credit.id, sessionId },
    });
    expect(refused.status()).toBe(409);
    expect(await refused.json()).toMatchObject({
      code: "REPLACEMENT_NOT_AVAILABLE",
      message,
    });
  }

  await login(page);
  await page.goto("/turmas");
  await page
    .locator(".group-card")
    .filter({ hasText: source.name })
    .getByRole("button", { name: "Abrir turma" })
    .click();
  const dialog = page.getByRole("dialog", { name: source.name, exact: true });
  await dialog.getByRole("tab", { name: "Frequência e reposições" }).click();
  await dialog
    .getByLabel("Crédito de reposição")
    .selectOption({ label: patient.fullName });
  const options = dialog.getByLabel("Encontro de reposição");
  await expect(options.locator(`option[value="${past.id}"]`)).toHaveCount(0);
  await expect(options.locator(`option[value="${absence.id}"]`)).toHaveCount(0);
  const [, month, date] = clinicDateOf(destination.startsAt).split("-");
  await expect(options.locator(`option[value="${destination.id}"]`)).toHaveText(
    `${target.name} · ${date}/${month} · 20:00 · 2 vagas`,
  );
  // Toda opção é um encontro que ainda não começou.
  const offered = await options
    .locator("option")
    .evaluateAll((items) =>
      items.map((item) => (item as HTMLOptionElement).value).filter(Boolean),
    );
  expect(offered.length).toBeGreaterThan(0);
  for (const id of offered) {
    const session = before.sessions.find((item) => item.id === id)!;
    expect(Date.parse(session.startsAt)).toBeGreaterThan(Date.now());
  }
  await options.selectOption(destination.id);
  await dialog.getByRole("button", { name: "Reservar reposição" }).click();
  await expect(
    dialog.getByRole("status").filter({
      hasText: `Reposição de Bruna marcada para ${date}/${month}`,
    }),
  ).toBeVisible();
  await expect(
    dialog.getByText("Nenhum crédito de reposição disponível"),
  ).toBeVisible();
  const after = await readGroupWorkspace(api);
  expect(
    after.attendance.filter(
      (item) => item.patientId === patient.id && item.status === "replacement",
    ),
  ).toEqual([expect.objectContaining({ sessionId: destination.id })]);
});

test("QC6: the client's financial tab shows a new sale without reloading", async ({
  page,
  api,
}) => {
  const patient = await seedPatient(api, "Cliente Financeiro Atualizado");
  const [service] = await (await api.get("/services")).json();
  const template = await api.post("/plan-templates", {
    data: {
      name: "Pacote Sem Recarregar",
      kind: "fixed_package",
      totalValueInCents: 30_000,
      services: [
        { serviceId: service.id, totalSessions: 4, totalValueInCents: 30_000 },
      ],
    },
  });
  expect(template.status(), await template.text()).toBe(201);
  const { id: templateId } = await template.json();

  await login(page);
  await page.goto(`/clientes/${patient.id}`);
  await expect(
    page.getByRole("heading", { name: patient.fullName, exact: true }),
  ).toBeVisible();
  // Marca a página: um recarregamento apagaria a marca.
  await page.evaluate(() => {
    (window as unknown as { qr1Marker?: boolean }).qr1Marker = true;
  });
  await page.getByRole("tab", { name: "Financeiro", exact: true }).click();
  await expect(page.getByText("Nenhuma parcela registrada.")).toBeVisible();

  await page.getByRole("tab", { name: "Planos", exact: true }).click();
  await page
    .getByRole("button", { name: "Plano recorrente", exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Novo plano recorrente",
    exact: true,
  });
  await dialog
    .getByRole("combobox", { name: "Plano cadastrado", exact: true })
    .selectOption(templateId);
  await dialog.getByLabel("Parcelas", { exact: true }).fill("2");
  await dialog
    .getByLabel("Primeiro vencimento", { exact: true })
    .fill(clinicToday());
  await dialog
    .getByRole("button", { name: "Criar plano e parcelas", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);

  await page.getByRole("tab", { name: "Financeiro", exact: true }).click();
  await expect(page.getByText("2 parcelas", { exact: true })).toBeVisible();
  await expect(page.getByText("Nenhuma parcela registrada.")).toHaveCount(0);
  await expect(
    page.locator(".patient-tab-items li").filter({ hasText: "Em aberto" }),
  ).toHaveCount(2);
  expect(
    await page.evaluate(
      () => (window as unknown as { qr1Marker?: boolean }).qr1Marker,
    ),
  ).toBe(true);
});

test("QC8: the tab credit is consumed once, before any other plan", async ({
  page,
  api,
  apiServer,
}) => {
  const patient = await seedPatient(api, "Cliente Crédito da Comanda");
  const [service] = await (await api.get("/services")).json();
  const [professional] = await (await api.get("/professionals")).json();
  const [room] = await (await api.get("/rooms")).json();
  const opened = await api.post("/patient-tabs", {
    data: { patientId: patient.id },
  });
  expect(opened.status(), await opened.text()).toBe(201);
  const tab = await opened.json();
  // Serviço na comanda (fluxo antigo, sem rota nova): o atendimento foi ontem às 10h.
  const withService = await addLegacyTabService(
    apiServer.repository,
    undefined,
    patient.clinicId,
    tab.id,
    {
      professionalId: professional.id,
      roomId: room.id,
      serviceId: service.id,
      startsAt: new Date(`${clinicDay(-1)}T10:00:00-03:00`).toISOString(),
      visitType: "regular",
      notes: "",
    },
    15_000,
  );
  const appointmentId = withService.services![0]!.appointmentId;
  const closed = await api.post(`/patient-tabs/${tab.id}/close`, {
    data: { settlement: "receivable", dueDate: clinicToday() },
  });
  expect(closed.ok(), await closed.text()).toBe(true);
  // Outro plano válido para o mesmo serviço, com saldo, contratado depois.
  const regular = await seedPatientPlan(api, patient.id, service.id);
  const plansOf = async (): Promise<PatientPlan[]> =>
    (await api.get(`/plans?patientId=${patient.id}`)).json();
  const credit = (await plansOf()).find((item) => item.sourceTabId)!;
  expect(credit).toMatchObject({
    name: `${service.name} · pago na comanda`,
    sourceAppointmentId: appointmentId,
    remainingSessions: 1,
  });

  await login(page);
  await page.goto(`/clientes/${patient.id}`);
  await page.getByRole("tab", { name: "Planos", exact: true }).click();
  const creditCard = page
    .locator(".plans-grid > *")
    .filter({ hasText: `${service.name} · pago na comanda` });
  await expect(creditCard).toContainText("Aguarda atendimento");

  await page.goto("/agenda");
  await page.getByRole("button", { name: "Dia anterior", exact: true }).click();
  await page
    .getByRole("button", {
      name: `Detalhes de ${patient.fullName}`,
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Marcar como realizado", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Marcar como realizado", exact: true }),
  ).toHaveCount(0);
  // Repetir o "realizado" não consome de novo.
  const again = await api.patch(`/appointments/${appointmentId}/status`, {
    data: { status: "completed" },
  });
  expect(again.ok(), await again.text()).toBe(true);

  const plans = await plansOf();
  expect(plans.find((item) => item.id === credit.id)).toMatchObject({
    remainingSessions: 0,
  });
  expect(plans.find((item) => item.id === regular.id)).toMatchObject({
    remainingSessions: 32,
  });
  const ledger = await apiServer.repository.listSessionMovements(
    patient.clinicId,
    credit.id,
  );
  expect(ledger.filter((item) => item.quantity < 0)).toHaveLength(1);
  expect(
    await apiServer.repository.listSessionMovements(
      patient.clinicId,
      regular.id,
    ),
  ).toEqual(
    expect.not.arrayContaining([expect.objectContaining({ quantity: -1 })]),
  );

  await page.goto(`/clientes/${patient.id}`);
  await page.getByRole("tab", { name: "Planos", exact: true }).click();
  await expect(creditCard).toContainText("Utilizado");
  await expect(creditCard).not.toContainText("Aguarda atendimento");
});

import type {
  AdminAuditEvent,
  AdminAuditPage,
  PatientPlan,
} from "@crm/contracts";
import { saoPauloToday } from "@crm/contracts";
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { buildApp } from "../app.js";
import type { ClinicRepository } from "../repository.js";
import { nextTestCpf } from "./cpf.js";
import { configuredPlan } from "./legacy-fixtures.js";
import { withAppointmentPlan } from "./appointment-plan.js";

/**
 * Histórico agrupado por ação (QM16), igual na memória e no MySQL: cada ação junta só os
 * registros do próprio comando da API — nunca de outro comando, mesmo concorrente ou sobre
 * o mesmo registro (as sondas que reprovaram as versões por janela de tempo e por vínculo).
 */
export const historyClinicId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";

type Headers = { authorization: string };

/**
 * Início de um atendimento que já pode ser concluído (10 min atrás), sem sair do dia de hoje
 * em São Paulo (os planos dos testes começam hoje).
 */
const recentStart = () =>
  new Date(
    Math.max(
      Date.now() - 10 * 60_000,
      Date.parse(`${saoPauloToday()}T00:01:00-03:00`),
    ),
  ).toISOString();

/** Registros de uma ação: o exibido e os agrupados nele. */
export const recordsOf = (event: AdminAuditEvent) => [
  event,
  ...(event.groupedEvents ?? []),
];

const ids = (event: AdminAuditEvent) =>
  recordsOf(event).map((record) => record.entityId);

export async function historyActionsApp(repository: ClinicRepository) {
  const app = await buildApp({ repository, logger: false });
  const clinicId = historyClinicId;
  const owner: Headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: ownerId, clinicId, role: "admin" })}`,
  };
  const second = await repository.createAdminUser(
    clinicId,
    ownerId,
    {
      fullName: "Bruna Concorrente",
      email: `bruna.${randomUUID().slice(0, 8)}@teste.local`,
      password: "SenhaForte123",
      role: "admin",
    },
    "unused-hash",
  );
  const other: Headers = {
    authorization: `Bearer ${app.jwt.sign({ sub: second.id, clinicId, role: "admin" })}`,
  };
  const get = async <T>(url: string, headers = owner) => {
    const response = await app.inject({ url, headers });
    expect(response.statusCode, response.body).toBe(200);
    return response.json<T>();
  };
  const send = async <T = { id: string }>(
    method: "POST" | "PATCH" | "PUT",
    url: string,
    payload: object,
    headers = owner,
  ) => {
    const response = await app.inject({ method, url, headers, payload });
    expect(
      response.statusCode,
      `${method} ${url}: ${response.body}`,
    ).toBeLessThan(300);
    return response.json<T>();
  };
  /** As ações das 3 primeiras páginas do histórico (as mais novas). */
  const history = async () => {
    const items: AdminAuditEvent[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 3; page++) {
      const result: AdminAuditPage = await get<AdminAuditPage>(
        `/history/audit-events${cursor ? `?cursor=${cursor}` : ""}`,
      );
      items.push(...result.items);
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    // Invariante: uma ação só tem registros de um comando (ou de nenhum).
    for (const item of items) {
      const commands = new Set(
        recordsOf(item)
          .map((record) => record.metadata.operationId)
          .filter(Boolean),
      );
      expect(commands.size, JSON.stringify(item)).toBeLessThanOrEqual(1);
    }
    // Nenhum registro aparece em duas ações.
    const seen = items.flatMap(recordsOf).map((record) => record.id);
    expect(new Set(seen).size).toBe(seen.length);
    return items;
  };
  /** A ação com o registro `entityId` (precisa existir e ser uma só). */
  const actionWith = (items: AdminAuditEvent[], entityId: string) => {
    const found = items.filter((item) => ids(item).includes(entityId));
    expect(found, entityId).toHaveLength(1);
    return found[0]!;
  };
  /** A ação cujo registro exibido é `action` do registro `entityId` (ex.: o cadastro). */
  const shownAs = (
    items: AdminAuditEvent[],
    action: string,
    entityId: string,
  ) => {
    const found = items.filter(
      (item) => item.action === action && item.entityId === entityId,
    );
    expect(found, `${action} ${entityId}`).toHaveLength(1);
    return found[0]!;
  };
  /** A ação do comando `method route` feito por `actorUserId`, a mais nova. */
  const commandAction = (
    items: AdminAuditEvent[],
    route: string,
    actorUserId: string,
  ) => {
    const found = items.find(
      (item) =>
        item.metadata.route === route && item.actorUserId === actorUserId,
    );
    expect(found, route).toBeDefined();
    return found!;
  };
  const [services, professionals, rooms, patients] = await Promise.all([
    get<{ id: string; name: string }[]>("/services"),
    get<{ id: string }[]>("/professionals"),
    get<{ id: string }[]>("/rooms"),
    get<{ id: string; status: string; fullName: string }[]>("/patients"),
  ]);
  const service = services[0]!;
  const slot = {
    professionalId: professionals[0]!.id,
    roomId: rooms[0]!.id,
    serviceId: service.id,
  };
  const newPatient = (fullName: string, headers = owner) =>
    send<{ id: string; fullName: string }>(
      "POST",
      "/patients",
      {
        cpf: nextTestCpf(),
        fullName,
        phone: "11955554444",
        whatsapp: "11955554444",
        emergencyContactName: fullName,
        emergencyContactPhone: "11955554444",
        emergencyContactWhatsapp: "11955554444",
        tags: [],
      },
      headers,
    );
  return {
    app,
    repository,
    clinicId,
    owner,
    other,
    ownerId,
    otherId: second.id,
    get,
    send,
    history,
    actionWith,
    shownAs,
    commandAction,
    service,
    slot,
    patients: patients.filter((patient) => patient.status === "active"),
    newPatient,
  };
}

type HistoryApp = Awaited<ReturnType<typeof historyActionsApp>>;

/** Sonda 1: B cadastra cliente durante a recorrência de A (comandos sobrepostos). */
export async function verifyConcurrentUsers(h: HistoryApp) {
  const patient = await h.newPatient("Cliente da Recorrência");
  // 2039-03-07 é segunda: 8 segundas às 9h de São Paulo.
  const series = await withAppointmentPlan(
    h.app,
    {
      ...h.slot,
      patientId: patient.id,
      startsAt: new Date("2039-03-07T09:00:00-03:00").toISOString(),
      occurrences: 8,
      intervalWeeks: 1,
    },
    h.owner,
  );
  const [recurring, created] = await Promise.all([
    h.send<{ id: string }[]>("POST", "/appointments/recurring", series),
    h.newPatient("Cliente da Bruna", h.other),
  ]);
  expect(recurring).toHaveLength(8);
  const items = await h.history();
  const ofA = h.actionWith(items, recurring[0]!.id);
  expect(
    recordsOf(ofA)
      .map((record) => record.entityId)
      .sort(),
  ).toEqual(expect.arrayContaining(recurring.map((item) => item.id).sort()));
  expect(
    recordsOf(ofA).filter((record) => record.action === "appointment.created"),
  ).toHaveLength(8);
  expect(ids(ofA)).not.toContain(created.id);
  expect(ofA.actorUserId).toBe(h.ownerId);
  expect(ofA.summary).toBe(
    `8 atendimentos agendados para Cliente da Recorrência (${h.service.name}, seg 9h)`,
  );
  const ofB = h.actionWith(items, created.id);
  expect(ofB).toMatchObject({
    action: "patient.created",
    actorUserId: h.otherId,
    summary: "Cliente cadastrado — Cliente da Bruna",
  });
  for (const appointment of recurring)
    expect(ids(ofB)).not.toContain(appointment.id);
}

/** Sonda 2: renovação automática do plano (A) × conclusão de atendimento do plano (B). */
export async function verifyRenewalAndCompletion(h: HistoryApp) {
  const today = saoPauloToday();
  const previousEnd = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  previousEnd.setUTCDate(0);
  const end = previousEnd.toISOString().slice(0, 10),
    start = `${end.slice(0, 7)}-01`;
  const patient = await h.newPatient("Cliente da Renovação");
  const input = await configuredPlan(h.app, {
    patientId: patient.id,
    serviceId: h.service.id,
    name: "Plano Renovável",
    kind: "recurring" as const,
    totalSessions: 4,
    validFrom: start,
    validUntil: end,
    totalValueInCents: 40_000,
    installments: 1,
    firstDueDate: start,
    autoRenew: true,
  });
  const plan = await h.repository.createPatientPlan(
    h.clinicId,
    h.ownerId,
    input,
  );
  // Atendimento de hoje, no plano vigente da cliente (os dois comandos mexem no saldo).
  const appointment = await h.send(
    "POST",
    "/appointments",
    await withAppointmentPlan(
      h.app,
      {
        ...h.slot,
        patientId: patient.id,
        startsAt: recentStart(),
      },
      h.owner,
    ),
  );
  const [plans] = await Promise.all([
    h.get<PatientPlan[]>("/plans"),
    h.send(
      "PATCH",
      `/appointments/${appointment.id}/status`,
      {
        status: "completed",
      },
      h.other,
    ),
  ]);
  const successor = plans.find((item) => item.renewedFromPlanId === plan.id);
  expect(successor).toBeDefined();
  const items = await h.history();
  const completion = h.commandAction(
    items,
    "/appointments/:id/status",
    h.otherId,
  );
  expect(ids(completion)).not.toContain(successor!.id);
  const renewal = h.actionWith(items, successor!.id);
  expect(renewal).not.toBe(completion);
  for (const record of recordsOf(renewal)) {
    expect(record.metadata.route).toBeUndefined();
    expect(record.actorUserId).not.toBe(h.otherId);
  }
}

/** Sonda 3: edição (A) × conclusão (B) do mesmo atendimento. */
export async function verifyEditAndCompletion(h: HistoryApp) {
  const patient = await h.newPatient("Cliente da Edição");
  const startsAt = recentStart();
  const payload = await withAppointmentPlan(
    h.app,
    { ...h.slot, patientId: patient.id, startsAt },
    h.owner,
  );
  const appointment = await h.send("POST", "/appointments", payload);
  // Em seguida, sem intervalo (a edição só vale antes da conclusão).
  await h.send("PATCH", `/appointments/${appointment.id}`, {
    serviceId: h.slot.serviceId,
    roomId: h.slot.roomId,
    notes: "Editado por A",
  });
  await h.send(
    "PATCH",
    `/appointments/${appointment.id}/status`,
    { status: "completed" },
    h.other,
  );
  const items = await h.history();
  const edit = h.commandAction(items, "/appointments/:id", h.ownerId);
  const completion = h.commandAction(
    items,
    "/appointments/:id/status",
    h.otherId,
  );
  expect(edit).not.toBe(completion);
  for (const record of recordsOf(edit))
    expect(record.action).not.toMatch(/^session\.|^appointment\.created$/);
  for (const record of recordsOf(completion))
    expect(record.action).not.toBe("appointment.created");
  // O cadastro continua na própria ação ("1 atendimento agendado").
  const creation = h.shownAs(items, "appointment.created", appointment.id);
  expect(creation.action).toBe("appointment.created");
  expect(creation.summary).toContain(
    "1 atendimento agendado para Cliente da Edição",
  );
  expect(edit.summary ?? "").not.toContain("agendado");
  expect(completion.summary ?? "").not.toContain("agendado");
}

/** Sonda 4: matricular e logo cancelar a matrícula. */
export async function verifyEnrollmentCancel(h: HistoryApp) {
  const group = await h.send("POST", "/groups", {
    capacity: 1,
    ...h.slot,
    weeklySlots: [{ weekday: 0, startTime: "21:00", endTime: "22:00" }],
  });
  const patient = await h.newPatient("Cliente da Turma");
  const enrollment = await h.send("POST", "/group-enrollments", {
    groupId: group.id,
    patientId: patient.id,
  });
  await h.send("POST", `/group-enrollments/${enrollment.id}/cancel`, {});
  const items = await h.history();
  const enrolled = h.shownAs(items, "group.enrolled", enrollment.id);
  expect(enrolled).toMatchObject({
    action: "group.enrolled",
    description: "Cliente matriculado em turma",
  });
  expect(enrolled.metadata.route).toBe("/group-enrollments");
  const cancel = h.commandAction(
    items,
    "/group-enrollments/:id/cancel",
    h.ownerId,
  );
  expect(cancel).not.toBe(enrolled);
  expect(cancel.action).not.toBe("group.enrolled");
  expect(cancel.description).not.toBe("Cliente matriculado em turma");
}

/**
 * Sonda 5: criar e logo depois `POST /:id` sobre o mesmo registro (renovar, link de
 * assinatura, confirmar, concluir), com um usuário e com dois.
 */
export async function verifyCreateThenAct(
  h: HistoryApp,
  actor: "same" | "other",
) {
  const headers = actor === "same" ? h.owner : h.other;
  const actorId = actor === "same" ? h.ownerId : h.otherId;
  const patient = await h.newPatient(`Cliente Sequência ${actor}`);
  const today = saoPauloToday();
  // Renovar o plano recém-vendido.
  const plan = await h.send<PatientPlan>(
    "POST",
    "/plans",
    await configuredPlan(h.app, {
      patientId: patient.id,
      serviceId: h.service.id,
      name: `Plano Sequência ${actor}`,
      kind: "fixed_package" as const,
      totalSessions: 2,
      validFrom: today,
      totalValueInCents: 20_000,
      installments: 1,
      firstDueDate: today,
    }),
  );
  const renewed = await h.send<PatientPlan>(
    "POST",
    `/plans/${plan.id}/renew`,
    {
      services: [
        {
          serviceId: h.service.id,
          totalSessions: 2,
          totalValueInCents: 20_000,
        },
      ],
      name: `Plano Sequência ${actor}`,
      totalSessions: 2,
      validFrom: today,
      totalValueInCents: 20_000,
      installments: 1,
      firstDueDate: today,
    },
    headers,
  );
  // Link de assinatura do contrato recém-emitido.
  const template = await h.repository.createDocumentTemplate(h.clinicId, {
    name: `Contrato ${actor}`,
    kind: "contract",
    body: "Contrato de {{paciente_nome}}.",
  });
  const document = await h.send("POST", "/documents", {
    patientId: patient.id,
    templateId: template.id,
    title: `Contrato ${actor}`,
  });
  await h.repository.updateIssuedDocumentStatus(
    h.clinicId,
    document.id,
    "issued",
  );
  await h.send("POST", `/documents/${document.id}/signature-link`, {}, headers);
  // Confirmar a vaga de quem estava na lista de espera.
  const group = await h.send("POST", "/groups", {
    capacity: 1,
    ...h.slot,
    weeklySlots: [{ weekday: 0, startTime: "20:00", endTime: "21:00" }],
  });
  const seated = await h.send("POST", "/group-enrollments", {
    groupId: group.id,
    patientId: h.patients[0]!.id,
  });
  const waiting = await h.send<{ id: string; status: string }>(
    "POST",
    "/group-enrollments",
    { groupId: group.id, patientId: patient.id },
  );
  expect(waiting.status).toBe("waitlisted");
  await h.send("POST", `/group-enrollments/${seated.id}/cancel`, {});
  await h.send("POST", `/group-enrollments/${waiting.id}/confirm`, {}, headers);
  // Concluir o atendimento recém-agendado.
  const appointment = await h.send(
    "POST",
    "/appointments",
    await withAppointmentPlan(
      h.app,
      {
        ...h.slot,
        patientId: patient.id,
        startsAt: recentStart(),
      },
      h.owner,
    ),
  );
  await h.send(
    "PATCH",
    `/appointments/${appointment.id}/status`,
    { status: "completed" },
    headers,
  );

  const items = await h.history();
  // O cadastro do plano fica na venda; a renovação tem só o plano novo.
  const sale = h.shownAs(items, "plan.created", plan.id);
  const renewal = h.commandAction(items, "/plans/:id/renew", actorId);
  expect(ids(renewal)).toContain(renewed.id);
  expect(ids(renewal)).not.toContain(plan.id);
  expect(renewal).not.toBe(sale);
  // O contrato fica na emissão; o link não vira "Contrato registrado".
  const issued = h.shownAs(items, "contract.created", document.id);
  const link = h.commandAction(items, "/documents/:id/signature-link", actorId);
  expect(link).not.toBe(issued);
  expect(link.action).not.toBe("contract.created");
  // A confirmação é a matrícula do Histórico (o instante passa a ser o dela): uma vez só.
  const confirm = h.commandAction(
    items,
    "/group-enrollments/:id/confirm",
    actorId,
  );
  expect(h.shownAs(items, "group.enrolled", waiting.id)).toBe(confirm);
  expect(confirm.action).toBe("group.enrolled");
  // O agendamento fica no cadastro; a conclusão não vira "Atendimento agendado".
  const booking = h.shownAs(items, "appointment.created", appointment.id);
  const completion = h.commandAction(
    items,
    "/appointments/:id/status",
    actorId,
  );
  expect(completion).not.toBe(booking);
  for (const record of recordsOf(completion))
    expect(record.action).not.toBe("appointment.created");
}

/** Venda de plano com atendimentos e pagamento parcial: resumo com cliente, valor e objeto. */
export async function verifySaleAndPartialPayment(h: HistoryApp) {
  const patient = await h.newPatient("Cliente da Venda");
  const plan = await configuredPlan(h.app, {
    patientId: patient.id,
    serviceId: h.service.id,
    name: "Pilates 2x",
    kind: "fixed_package" as const,
    totalSessions: 8,
    validFrom: "2039-03-01",
    totalValueInCents: 48_000,
    installments: 2,
    firstDueDate: "2039-03-01",
  });
  // 2039-03-07 é segunda e 2039-03-09, quarta.
  const purchase = await h.send<{
    plan: PatientPlan;
    appointments: { id: string }[];
  }>("POST", "/plans/purchases", {
    idempotencyKey: randomUUID(),
    plan,
    appointments: ["2039-03-07", "2039-03-09"].map((date) => ({
      ...h.slot,
      startsAt: new Date(`${date}T09:00:00-03:00`).toISOString(),
      visitType: "regular",
      notes: "",
    })),
  });
  const receivables = (
    await h.get<{
      summary: {
        receivables: {
          id: string;
          planId?: string;
          description: string;
          installmentNumber: number;
        }[];
      };
    }>("/finance/workspace")
  ).summary.receivables
    .filter((item) => item.planId === purchase.plan.id)
    .sort((a, b) => a.installmentNumber - b.installmentNumber);
  expect(receivables).toHaveLength(2);
  const first = receivables[0]!;
  await h.send(
    "POST",
    `/finance/receivables/${first.id}/pay`,
    {
      paymentMethod: "cash",
      receivedInCents: 10_000,
      balanceDueDate: "2039-04-01",
    },
    h.other,
  );
  const items = await h.history();
  const sale = h.actionWith(items, purchase.plan.id);
  expect(sale.actorUserId).toBe(h.ownerId);
  expect(sale.summary).toBe(
    `Venda do plano Pilates 2x — Cliente da Venda — R$ 480,00 · 2 atendimentos agendados (${h.service.name}, seg/qua 9h)`,
  );
  for (const appointment of purchase.appointments)
    expect(ids(sale)).toContain(appointment.id);
  const payment = h.commandAction(
    items,
    "/finance/receivables/:id/pay",
    h.otherId,
  );
  expect(payment.summary).toBe(
    `Pagamento recebido — ${first.description} — Cliente da Venda — R$ 100,00`,
  );
  expect(ids(payment)).not.toContain(purchase.plan.id);
}

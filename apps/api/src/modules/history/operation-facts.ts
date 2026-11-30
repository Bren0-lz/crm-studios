/**
 * Fatos do resumo de uma ação do histórico (QM16), tirados da resposta do comando e gravados
 * no registro da operação (`metadata.facts`). Nunca usados no módulo clínico (quem chama
 * confere). Sem fato conhecido, o resumo fica só com o rótulo da ação.
 */
export interface OperationFacts {
  patientName?: string;
  amountInCents?: number;
  objectName?: string;
  serviceName?: string;
  /** Atendimentos criados pelo comando (só nas rotas que criam atendimento). */
  appointmentCount?: number;
  /** Dias e horários dos atendimentos criados, ex.: "seg/qua 9h". */
  schedule?: string;
}

/** Rotas que criam atendimentos: só nelas a resposta com `startsAt` conta como agendamento. */
const createsAppointments = new Set([
  "POST /appointments",
  "POST /appointments/recurring",
  "POST /appointments/:id/successor",
  "POST /leads/:id/appointments",
  "POST /plans/purchases",
  "POST /patients/guided",
]);

type Data = Record<string, unknown>;

const isObject = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const cents = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const weekdays = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Dia da semana e hora no fuso da clínica (São Paulo), ex.: `{ day: 1, time: "9h30" }`. */
function localSlot(startsAt: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(startsAt));
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    part("weekday"),
  );
  const hour = Number(part("hour"));
  const minute = part("minute");
  return { day, time: `${hour}h${minute === "00" ? "" : minute}` };
}

/** "seg/qua 9h" (mesmo horário) ou "seg 9h, qua 10h" (horários diferentes). */
export function scheduleSummary(startsAt: readonly string[]) {
  const slots = startsAt
    .filter((value) => !Number.isNaN(Date.parse(value)))
    .map(localSlot)
    .filter((slot) => slot.day >= 0);
  const byTime = new Map<string, Set<number>>();
  for (const slot of slots) {
    const days = byTime.get(slot.time) ?? new Set<number>();
    days.add(slot.day);
    byTime.set(slot.time, days);
  }
  // Semana começando na segunda.
  const order = (day: number) => (day + 6) % 7;
  return [...byTime.entries()]
    .map(([time, days]) => ({
      first: Math.min(...[...days].map(order)),
      label: `${[...days]
        .sort((a, b) => order(a) - order(b))
        .map((day) => weekdays[day])
        .join("/")} ${time}`,
    }))
    .sort((a, b) => a.first - b.first)
    .map((item) => item.label)
    .join(", ");
}

/** Fatos do resumo a partir da resposta (objeto ou lista) do comando `method route`. */
export function operationFacts(
  method: string,
  route: string,
  result: unknown,
): OperationFacts {
  const facts: OperationFacts = {};
  const items = Array.isArray(result) ? result.filter(isObject) : [];
  const root = isObject(result) ? result : items[0];
  if (!root) return facts;
  const plan = isObject(root.plan) ? root.plan : undefined;
  const appointments = Array.isArray(result)
    ? items
    : Array.isArray(root.appointments)
      ? root.appointments.filter(isObject)
      : typeof root.startsAt === "string"
        ? [root]
        : [];
  const main = plan ?? root;

  const patient = isObject(root.patient) ? root.patient : undefined;
  const patientName =
    text(main.patientName) ??
    text(patient?.fullName) ??
    text(appointments[0]?.patientName) ??
    (route.startsWith("/patients") ? text(root.fullName) : undefined);
  if (patientName) facts.patientName = patientName;

  const amount =
    cents(main.totalValueInCents) ??
    cents(main.totalInCents) ??
    cents(main.amountInCents);
  if (amount !== undefined) facts.amountInCents = amount;

  const products = Array.isArray(main.items)
    ? main.items
        .filter(isObject)
        .map((item) => text(item.productName))
        .filter((name): name is string => Boolean(name))
    : [];
  const objectName =
    (plan ? text(plan.name) : undefined) ??
    (route.startsWith("/plans") ? text(root.name) : undefined) ??
    text(root.description) ??
    (products.length ? [...new Set(products)].join(", ") : undefined) ??
    text(root.title);
  if (objectName) facts.objectName = objectName;

  const serviceName =
    text(appointments[0]?.serviceName) ?? text(main.serviceName);
  if (serviceName) facts.serviceName = serviceName;

  if (createsAppointments.has(`${method} ${route}`) && appointments.length) {
    facts.appointmentCount = appointments.length;
    const schedule = scheduleSummary(
      appointments
        .map((item) => item.startsAt)
        .filter((value): value is string => typeof value === "string"),
    );
    if (schedule) facts.schedule = schedule;
  }
  return facts;
}

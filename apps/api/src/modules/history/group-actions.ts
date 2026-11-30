import type { AdminAuditEvent } from "@crm/contracts";
import type { OperationFacts } from "./operation-facts.js";

/**
 * Histórico agrupado por ação (QM16). Cada requisição da API tem um id (`operationId`,
 * `storage/operation-scope.ts`) e tudo o que ela grava leva esse id: o registro da operação
 * ("Ação realizada: …", com o responsável e os fatos da resposta) e os registros do domínio
 * (cliente, plano, atendimentos, pagamento…). Registros com o mesmo id são uma ação; sem id
 * (antigos, gravados fora de requisição ou de tabela sem a coluna) ficam soltos. Não há
 * janela de tempo nem pareamento por entidade: registros de comandos diferentes nunca se
 * juntam, mesmo concorrentes ou sobre o mesmo registro.
 */

export const operationIdOf = (event: AdminAuditEvent) =>
  typeof event.metadata.operationId === "string"
    ? event.metadata.operationId
    : undefined;

export const isOperation = (event: AdminAuditEvent) =>
  event.action.startsWith("operation.");

const money = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
    .format(cents / 100)
    .replace(/\s/g, " ");

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

function factsOf(operation: AdminAuditEvent): OperationFacts {
  const facts = operation.metadata.facts;
  return typeof facts === "object" && facts !== null && !Array.isArray(facts)
    ? (facts as OperationFacts)
    : {};
}

const join = (parts: (string | undefined)[]) =>
  parts.filter((part): part is string => Boolean(part)).join(" — ");

/** "2 atendimentos agendados (Pilates, seg/qua 9h)". */
function scheduled(facts: OperationFacts, patient?: string) {
  if (!facts.appointmentCount) return undefined;
  const details = [facts.serviceName, facts.schedule].filter(Boolean);
  return `${plural(facts.appointmentCount, "atendimento agendado", "atendimentos agendados")}${
    patient ? ` para ${patient}` : ""
  }${details.length ? ` (${details.join(", ")})` : ""}`;
}

/**
 * Resumo da ação pela rota do comando, com cliente, valor e objeto. Registro de operação
 * antigo (sem fatos) e sem outros registros: sem resumo (fica o rótulo).
 */
export function actionSummary(
  operation: AdminAuditEvent,
  head: AdminAuditEvent,
  records: readonly AdminAuditEvent[],
): string | undefined {
  const facts = factsOf(operation);
  if (!Object.keys(facts).length) return undefined;
  const route = `${String(operation.metadata.method ?? "")} ${String(operation.metadata.route ?? "")}`;
  const amount =
    facts.amountInCents === undefined ? undefined : money(facts.amountInCents);
  switch (route) {
    case "POST /plans/purchases": {
      const sale = join([
        facts.objectName
          ? `Venda do plano ${facts.objectName}`
          : "Venda de plano",
        facts.patientName,
        amount,
      ]);
      const appointments = scheduled(facts);
      return appointments ? `${sale} · ${appointments}` : sale;
    }
    case "POST /appointments":
    case "POST /appointments/recurring":
    case "POST /appointments/:id/successor":
    case "POST /leads/:id/appointments":
      return scheduled(facts, facts.patientName) ?? undefined;
    case "POST /finance/receivables/:id/pay": {
      // Valor do próprio pagamento (baixa parcial = valor recebido), não o da parcela.
      const payment = records.find(
        (record) => record.action === "financial.payment",
      );
      const paid =
        typeof payment?.metadata.amountInCents === "number"
          ? money(payment.metadata.amountInCents)
          : amount;
      return join([
        "Pagamento recebido",
        facts.objectName,
        facts.patientName,
        paid,
      ]);
    }
    case "POST /product-sales":
      return join(["Venda de produtos", facts.patientName, amount]);
    case "POST /patient-tabs":
      return join(["Comanda aberta", facts.patientName]);
    case "POST /patient-tabs/:id/items":
      return join(["Itens adicionados à comanda", facts.patientName, amount]);
    case "POST /patient-tabs/:id/close":
      return join(["Comanda fechada", facts.patientName, amount]);
    case "POST /patients":
    case "POST /patients/guided": {
      const appointments = scheduled(facts);
      const created = join(["Cliente cadastrado", facts.patientName]);
      return appointments ? `${created} · ${appointments}` : created;
    }
  }
  const label = head.description ?? operation.description;
  const object =
    facts.objectName && facts.objectName !== facts.patientName
      ? facts.objectName
      : undefined;
  return join([label, object, facts.patientName, amount]);
}

/** Junta o registro da operação ao registro principal do domínio (responsável, edição). */
function withOperation(
  head: AdminAuditEvent,
  operation: AdminAuditEvent,
): AdminAuditEvent {
  if (head === operation) return head;
  const metadata = { ...head.metadata };
  delete metadata.actorUnavailable;
  return {
    ...head,
    ...(operation.actorUserId ? { actorUserId: operation.actorUserId } : {}),
    ...(operation.actorName ? { actorName: operation.actorName } : {}),
    metadata: {
      ...(typeof operation.metadata.subjectName === "string"
        ? { subjectName: operation.metadata.subjectName }
        : {}),
      ...metadata,
      // Comando que gravou a ação.
      method: operation.metadata.method,
      route: operation.metadata.route,
      // Campos alterados e motivo informados na edição ficam no registro exibido.
      ...(operation.metadata.changes === undefined
        ? {}
        : { changes: operation.metadata.changes }),
      ...(typeof operation.metadata.reason === "string"
        ? { reason: operation.metadata.reason }
        : {}),
    },
  };
}

/**
 * Uma ação: os registros de um comando (mais novo primeiro) viram um evento. `passed`: com
 * filtros na listagem, os ids dos registros que passaram neles — o exibido precisa ser um
 * deles (o principal, se passou; senão o mais novo que passou).
 */
function buildAction(
  records: readonly AdminAuditEvent[],
  passed?: ReadonlySet<string>,
): AdminAuditEvent {
  if (records.length === 1) {
    const [only] = records;
    const summary = isOperation(only!)
      ? actionSummary(only!, only!, records)
      : undefined;
    return summary ? { ...only!, summary } : only!;
  }
  const operation = records.find(isOperation);
  // Registro principal: o do domínio com o id que o comando devolveu (ou da rota); sem ele,
  // o da operação; sem operação (comando que não grava operação), o mais novo.
  const preferred =
    (operation?.entityId &&
      records.find(
        (record) =>
          !isOperation(record) && record.entityId === operation.entityId,
      )) ||
    operation ||
    records[0]!;
  const head =
    !passed || passed.has(preferred.id)
      ? preferred
      : (records.find((record) => passed.has(record.id)) ?? preferred);
  const event = operation ? withOperation(head, operation) : head;
  // Registro sem responsável é do mesmo comando: herda o responsável da operação.
  const groupedEvents = records
    .filter((record) => record !== head && record !== operation)
    .map((record) =>
      record.actorUserId || !operation?.actorUserId
        ? record
        : {
            ...record,
            actorUserId: operation.actorUserId,
            ...(operation.actorName ? { actorName: operation.actorName } : {}),
          },
    );
  const summary = operation
    ? actionSummary(operation, head, records)
    : undefined;
  return {
    ...event,
    ...(summary ? { summary } : {}),
    ...(groupedEvents.length ? { groupedEvents } : {}),
  };
}

/**
 * Agrupa a página do histórico por comando.
 * - `related`: todos os registros dos comandos da página (sem filtros), mais novo primeiro;
 * - `anchors`: os mesmos com os filtros da listagem. A ação aparece na posição do registro
 *   mais novo dela que passa nos filtros: se ele ficou numa página anterior, a ação já foi
 *   mostrada lá e os registros dela que caíram nesta página saem (nenhum se perde: estão
 *   todos na ação). Com filtros (`filtered`), o registro exibido é um que passou neles.
 *   Registro sem comando fica como está.
 */
export function groupActions(
  items: readonly AdminAuditEvent[],
  related: readonly AdminAuditEvent[],
  anchors: readonly AdminAuditEvent[],
  { filtered = false }: { filtered?: boolean } = {},
): AdminAuditEvent[] {
  const anchorOf = new Map<string, string>();
  const passed = new Set([...anchors, ...items].map((event) => event.id));
  for (const event of anchors) {
    const operationId = operationIdOf(event);
    if (operationId && !anchorOf.has(operationId))
      anchorOf.set(operationId, event.id);
  }
  const groups = new Map<string, AdminAuditEvent[]>();
  for (const event of [...related, ...items]) {
    const operationId = operationIdOf(event);
    if (!operationId) continue;
    const group = groups.get(operationId) ?? [];
    if (!group.some((record) => record.id === event.id)) group.push(event);
    groups.set(operationId, group);
  }
  const shown = new Set<string>();
  const result: AdminAuditEvent[] = [];
  for (const item of items) {
    const operationId = operationIdOf(item);
    if (!operationId) {
      result.push(item);
      continue;
    }
    if (shown.has(operationId)) continue;
    // Âncora fora da leitura (limite de registros): a ação fica no primeiro desta página.
    const anchor = anchorOf.get(operationId) ?? item.id;
    if (anchor !== item.id) continue;
    shown.add(operationId);
    const records = groups.get(operationId) ?? [item];
    // Com filtros, o registro exibido é um dos que passaram neles (ex.: filtro por ação).
    result.push(buildAction(records, filtered ? passed : undefined));
  }
  return result;
}

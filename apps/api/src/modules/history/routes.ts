import { auditHistoryQuerySchema } from "@crm/contracts";
import type { RouteContext } from "../../infrastructure/route-context.js";
import type { FastifyRequest } from "fastify";
import type { AdminAuditEvent } from "@crm/contracts";
import { groupActions, operationIdOf } from "./group-actions.js";
import { mergeOperationEvents } from "./merge-operation-events.js";

export function registerHistoryRoutes(context: RouteContext) {
  const { app, authenticate, repository, visibleHistory } = context;

  /** `visibleHistory` vale também para os registros agrupados na ação. */
  const visibleEvent = (
    request: FastifyRequest,
    event: AdminAuditEvent,
  ): AdminAuditEvent => {
    const visible = visibleHistory(request, event);
    return event.groupedEvents
      ? {
          ...visible,
          groupedEvents: event.groupedEvents.map((item) =>
            visibleHistory(request, item),
          ),
        }
      : visible;
  };

  app.get(
    "/history/audit-events",
    { preHandler: authenticate },
    async (request) => {
      const { cursor, ...filters } = auditHistoryQuerySchema.parse(
        request.query,
      );
      const clinicId = request.user.clinicId;
      const page = await repository.listAdminAuditPage(
        clinicId,
        cursor,
        filters,
      );
      // Ação = registros do mesmo comando (QM16, `group-actions.ts`). Lê todos os registros
      // dos comandos da página (até `HISTORY_OPERATION_LIMIT`) e, com filtros, também os que
      // passam neles, para mostrar cada ação uma vez só, na página do registro mais novo.
      const operationIds = [
        ...new Set(
          page.items
            .map(operationIdOf)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const related = await repository.listHistoryByOperations(
        clinicId,
        operationIds,
      );
      const filtered = Object.values(filters).some(
        (value) => value !== undefined && value !== "",
      );
      const anchors = filtered
        ? await repository.listHistoryByOperations(
            clinicId,
            operationIds,
            filters,
          )
        : related;
      return {
        ...page,
        items: mergeOperationEvents(
          groupActions(page.items, related, anchors, { filtered }),
        ).map((event) => visibleEvent(request, event)),
      };
    },
  );

  app.get("/history/actors", { preHandler: authenticate }, async (request) =>
    repository.listHistoryActors(request.user.clinicId),
  );
}

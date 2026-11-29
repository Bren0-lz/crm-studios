import {
  groupWaitlistItems,
  type GroupWaitlistItem,
  type WaitlistOptions,
  waitlistEntryInputSchema,
  waitlistEntryUpdateSchema,
  waitlistPageQuerySchema,
  type WaitlistSummary,
} from "@crm/contracts";
import { z } from "zod";
import type { RouteContext } from "../../infrastructure/route-context.js";
import { DomainError } from "../../repository.js";

/** Lista de espera: clientes aguardando turma de um serviço ou reposição de um produto. */
export function registerWaitlistRoutes({
  app,
  authenticate,
  repository,
}: RouteContext) {
  const idParams = z.object({ id: z.uuid() });
  const notFound = () =>
    new DomainError(
      "WAITLIST_ENTRY_NOT_FOUND",
      "Entrada da lista de espera não encontrada.",
      404,
    );
  app.get("/waitlist", { preHandler: authenticate }, async (request) =>
    repository.listWaitlist(request.user.clinicId),
  );
  // Lista paginada (PG8): entradas e espera das turmas, com busca, item e situação no banco.
  app.get("/waitlist/page", { preHandler: authenticate }, async (request) =>
    repository.listWaitlistPage(
      request.user.clinicId,
      waitlistPageQuerySchema.parse(request.query),
    ),
  );
  // "Maior procura", opções do filtro "Item" e total da lista, agregados no banco.
  app.get(
    "/waitlist/summary",
    { preHandler: authenticate },
    async (request): Promise<WaitlistSummary> =>
      repository.getWaitlistSummary(request.user.clinicId),
  );
  // Espera das turmas (RE14): matrículas `waitlisted` das turmas cheias, com a turma, para a
  // tela mostrar junto da lista do serviço. Ofertar e remover usam as rotas de Turmas.
  app.get(
    "/waitlist/groups",
    { preHandler: authenticate },
    async (request): Promise<GroupWaitlistItem[]> => {
      const now = new Date().toISOString();
      const workspace = await repository.getGroupWorkspace(
        request.user.clinicId,
        now,
        now,
      );
      return groupWaitlistItems(workspace);
    },
  );
  // Quem só acessa a lista de espera também precisa escolher o serviço ou o produto.
  app.get(
    "/waitlist/options",
    { preHandler: authenticate },
    async (request): Promise<WaitlistOptions> => {
      const [services, inventory] = await Promise.all([
        repository.listServices(request.user.clinicId),
        repository.getInventoryWorkspace(request.user.clinicId),
      ]);
      const byName = (left: { name: string }, right: { name: string }) =>
        left.name.localeCompare(right.name, "pt-BR");
      return {
        services: services
          .filter((item) => item.active)
          .map(({ id, name }) => ({ id, name }))
          .sort(byName),
        products: inventory.products
          .filter((item) => item.active)
          .map(({ id, name, currentStock }) => ({ id, name, currentStock }))
          .sort(byName),
      };
    },
  );
  app.post("/waitlist", { preHandler: authenticate }, async (request, reply) =>
    reply
      .status(201)
      .send(
        await repository.createWaitlistEntry(
          request.user.clinicId,
          request.user.sub,
          waitlistEntryInputSchema.parse(request.body),
        ),
      ),
  );
  app.patch("/waitlist/:id", { preHandler: authenticate }, async (request) => {
    const { id } = idParams.parse(request.params);
    const entry = await repository.updateWaitlistEntry(
      request.user.clinicId,
      request.user.sub,
      id,
      waitlistEntryUpdateSchema.parse(request.body),
    );
    if (!entry) throw notFound();
    return entry;
  });
  app.delete(
    "/waitlist/:id",
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = idParams.parse(request.params);
      if (!(await repository.deleteWaitlistEntry(request.user.clinicId, id)))
        throw notFound();
      return reply.status(204).send();
    },
  );
}
